#!/usr/bin/env node
/**
 * NPS SUMMERBREEZE POS — Windows Local Server Configuration & Setup Wizard
 *
 * Generates and validates local `.env` configuration on the restaurant's Windows
 * server without exposing secrets to AI Studio, frontend bundles, or GitHub.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');

const args = new Set(process.argv.slice(2));
const CONFIG_ONLY = args.has('--config-only');
const CHECK_ONLY = args.has('--check');

function createPromptInterface() {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
}

function askQuestion(rl, promptText, defaultValue = '') {
  const suffix = defaultValue ? ` [${defaultValue}]` : '';
  return new Promise((resolve) => {
    rl.question(`${promptText}${suffix}: `, (answer) => {
      const trimmed = answer.trim();
      resolve(trimmed || defaultValue);
    });
  });
}

function askSecret(promptText, { allowEmpty = false } = {}) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      const rl = createPromptInterface();
      rl.question(`${promptText}: `, (ans) => {
        rl.close();
        resolve(ans.trim());
      });
      return;
    }

    process.stdout.write(`${promptText}: `);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    let value = '';

    const onData = (charBuf) => {
      const str = charBuf.toString('utf8');
      for (const ch of str) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          stdin.removeListener('data', onData);
          if (stdin.setRawMode) stdin.setRawMode(Boolean(wasRaw));
          stdin.pause();
          process.stdout.write('\n');
          if (!value && !allowEmpty) {
            resolve('');
          } else {
            resolve(value.trim());
          }
          return;
        }
        if (ch === '\u0003') {
          process.stdout.write('\nAborted by user.\n');
          process.exit(1);
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
        } else {
          value += ch;
          process.stdout.write('*');
        }
      }
    };

    if (stdin.setRawMode) stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

function parseDotEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function formatEnvValue(value) {
  const clean = String(value ?? '').replace(/[\r\n]/g, '');
  return `"${clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function testExecutable(binaryPath, argsList = ['--version']) {
  try {
    const out = execFileSync(binaryPath, argsList, {
      timeout: 4000,
      windowsHide: true,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, output: out.trim() };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function findPostgresBinaries(binaryName) {
  const exeName = process.platform === 'win32' ? `${binaryName}.exe` : binaryName;
  const candidates = [];

  if (process.platform === 'win32') {
    const roots = [
      process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'PostgreSQL') : '',
      process.env['ProgramFiles(x86)']
        ? path.join(process.env['ProgramFiles(x86)'], 'PostgreSQL')
        : '',
      'C:\\Program Files\\PostgreSQL',
      'C:\\Program Files (x86)\\PostgreSQL',
      'C:\\PostgreSQL',
    ].filter(Boolean);

    for (const root of new Set(roots)) {
      try {
        if (!fs.existsSync(root)) continue;
        const dirs = fs
          .readdirSync(root, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
        for (const ver of dirs) {
          candidates.push(path.join(root, ver, 'bin', exeName));
        }
      } catch {
        // ignore unreadable directories
      }
    }
  }

  // Also inspect PATH via where/which
  const locator = process.platform === 'win32' ? 'where' : 'which';
  const lookup = spawnSync(locator, [binaryName], {
    shell: false,
    windowsHide: true,
    encoding: 'utf8',
  });
  if (lookup.status === 0 && lookup.stdout) {
    for (const line of lookup.stdout.split(/\r?\n/)) {
      const p = line.trim();
      if (p) candidates.push(p);
    }
  }

  for (const cand of new Set(candidates)) {
    if (fs.existsSync(cand)) {
      const check = testExecutable(cand, ['--version']);
      if (check.ok) {
        return { found: true, path: cand, version: check.output };
      }
    }
  }
  return { found: false, path: null, version: null };
}

function validateSafePgIdentifier(name, label) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]{1,40}$/.test(name)) {
    throw new Error(
      `${label} "${name}" contains unsupported characters. Use letters, numbers, and underscores only.`
    );
  }
}

function sqlLiteral(val) {
  return `'${String(val).replace(/'/g, "''")}'`;
}

function runPsql({ psqlBin, host, port, user, password, database = 'postgres', sql }) {
  return spawnSync(
    psqlBin,
    ['-h', host, '-p', String(port), '-U', user, '-d', database, '-tAc', sql],
    {
      shell: false,
      windowsHide: true,
      encoding: 'utf8',
      env: {
        ...process.env,
        PGPASSWORD: password,
      },
    }
  );
}

function runCheckOnly() {
  const existing = parseDotEnvFile(ENV_PATH);
  const errors = [];

  if (!fs.existsSync(ENV_PATH)) {
    errors.push('.env file does not exist yet. Run scripts\\windows\\install.bat first.');
  }

  const dbUrl = existing.DATABASE_URL || '';
  if (!dbUrl) {
    errors.push('DATABASE_URL is missing in .env.');
  } else {
    try {
      const parsed = new URL(dbUrl);
      if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
        errors.push('DATABASE_URL must start with postgresql://');
      }
      const pwd = decodeURIComponent(parsed.password || '');
      if (!pwd || pwd === 'CHANGE_THIS_DB_PASSWORD' || pwd === 'CHANGE_PASSWORD') {
        errors.push('DATABASE_URL still uses a placeholder password.');
      }
    } catch {
      errors.push('DATABASE_URL is malformed.');
    }
  }

  const backupDir =
    existing.BACKUP_DIR || (process.platform === 'win32' ? 'C:\\NPS\\Backups' : './backups');
  try {
    fs.mkdirSync(path.resolve(backupDir), { recursive: true });
    fs.accessSync(path.resolve(backupDir), fs.constants.W_OK);
  } catch (err) {
    errors.push(
      `BACKUP_DIR (${backupDir}) is not writable: ${err instanceof Error ? err.message : err}`
    );
  }

  const pgDumpManual = existing.PG_DUMP_PATH || '';
  if (pgDumpManual) {
    const t = testExecutable(pgDumpManual, ['--version']);
    if (!t.ok) {
      errors.push(`PG_DUMP_PATH (${pgDumpManual}) is invalid: ${t.error}`);
    }
  } else {
    const auto = findPostgresBinaries('pg_dump');
    if (!auto.found) {
      errors.push('PG_DUMP_PATH is empty and pg_dump could not be auto-detected.');
    }
  }

  if (errors.length > 0) {
    console.error('[Config Check] Validation failed:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log('[Config Check] All Windows server configuration checks passed.');
  process.exit(0);
}

async function main() {
  if (CHECK_ONLY) {
    runCheckOnly();
    return;
  }

  console.log('');
  console.log('============================================================================');
  console.log('  NPS SUMMERBREEZE POS — Windows Local Server Setup Wizard');
  console.log('  Secrets remain strictly on this Windows machine inside local .env');
  console.log('============================================================================');
  console.log('');

  const existingEnv = parseDotEnvFile(ENV_PATH);
  const rl = createPromptInterface();

  try {
    // 1. Detect pg_dump & psql
    const detectedPsql = findPostgresBinaries('psql');
    const detectedPgDump = findPostgresBinaries('pg_dump');

    let pgDumpPath = existingEnv.PG_DUMP_PATH || '';
    if (detectedPgDump.found && detectedPgDump.path) {
      console.log(
        `[OK] Auto-detected pg_dump: ${detectedPgDump.path} (${detectedPgDump.version})`
      );
      if (!pgDumpPath) {
        pgDumpPath = detectedPgDump.path;
      } else {
        const customOverride = await askQuestion(
          rl,
          'Keep existing/detected pg_dump path or enter manual override',
          pgDumpPath
        );
        pgDumpPath = customOverride;
      }
    } else {
      console.log('[WARN] Could not auto-detect pg_dump.exe in C:\\Program Files\\PostgreSQL or PATH.');
      while (true) {
        const manual = await askQuestion(
          rl,
          'Enter full path to pg_dump.exe (or press Enter to allow JSON-snapshot fallback)',
          pgDumpPath
        );
        if (!manual) {
          pgDumpPath = '';
          break;
        }
        const cleaned = manual.replace(/^"+|"+$/g, '');
        const resolved = fs.existsSync(cleaned) && fs.statSync(cleaned).isDirectory()
          ? path.join(cleaned, process.platform === 'win32' ? 'pg_dump.exe' : 'pg_dump')
          : cleaned;
        const base = path.basename(resolved).toLowerCase();
        if (base !== 'pg_dump.exe' && base !== 'pg_dump') {
          console.log('[ERROR] Path must point to pg_dump.exe (or its containing bin directory).');
          continue;
        }
        const check = testExecutable(resolved, ['--version']);
        if (!check.ok) {
          console.log(`[ERROR] Could not run "${resolved}": ${check.error}`);
          continue;
        }
        console.log(`[OK] Verified manual pg_dump path: ${resolved} (${check.output})`);
        pgDumpPath = resolved;
        break;
      }
    }

    let psqlPath = detectedPsql.path || '';
    if (!psqlPath && pgDumpPath) {
      const sibling = path.join(
        path.dirname(pgDumpPath),
        process.platform === 'win32' ? 'psql.exe' : 'psql'
      );
      if (fs.existsSync(sibling)) psqlPath = sibling;
    }

    if (!psqlPath) {
      console.log(
        '[ERROR] psql.exe was not found. Install PostgreSQL 15/16/17 for Windows first: https://www.postgresql.org/download/windows/'
      );
      process.exit(1);
    }

    // 2. Server port
    let serverPort = existingEnv.PORT || '3000';
    while (true) {
      const inputPort = await askQuestion(rl, 'Local Server Port', serverPort);
      const portNum = Number(inputPort);
      if (Number.isInteger(portNum) && portNum >= 1024 && portNum <= 65535) {
        serverPort = String(portNum);
        break;
      }
      console.log('[ERROR] Port must be an integer between 1024 and 65535.');
    }

    // 3. BACKUP_DIR (default C:\NPS\Backups on Windows)
    const defaultBackup =
      existingEnv.BACKUP_DIR ||
      (process.platform === 'win32' ? 'C:\\NPS\\Backups' : path.resolve(ROOT_DIR, 'backups'));
    let backupDir = defaultBackup;
    while (true) {
      const inputDir = await askQuestion(
        rl,
        'Backup Folder (local Windows path or external drive, e.g. D:\\NPS\\Backups)',
        backupDir
      );
      const resolvedDir = path.resolve(inputDir);
      try {
        fs.mkdirSync(resolvedDir, { recursive: true });
        const probeFile = path.join(resolvedDir, `.nps_write_test_${Date.now()}`);
        fs.writeFileSync(probeFile, 'ok', 'utf8');
        fs.unlinkSync(probeFile);
        backupDir = inputDir;
        console.log(`[OK] Verified writable backup folder: ${resolvedDir}`);
        break;
      } catch (err) {
        console.log(
          `[ERROR] Cannot create or write to "${resolvedDir}": ${err instanceof Error ? err.message : err}`
        );
      }
    }

    // 4. PostgreSQL DATABASE_URL creation / verification
    let databaseUrl = existingEnv.DATABASE_URL || '';
    let configureDb = !databaseUrl;
    if (databaseUrl) {
      const answer = await askQuestion(
        rl,
        'Existing DATABASE_URL detected in .env. Reconfigure PostgreSQL connection? (y/N)',
        'N'
      );
      configureDb = answer.toLowerCase().startsWith('y');
    }

    if (configureDb) {
      const pgHost = await askQuestion(rl, 'PostgreSQL Host', '127.0.0.1');
      const pgPort = await askQuestion(rl, 'PostgreSQL Port', '5432');
      const pgDb = await askQuestion(rl, 'PostgreSQL Database Name', 'nps_summerbreeze');
      const pgAppUser = await askQuestion(rl, 'POS Application Database Role', 'nps_pos_app');

      validateSafePgIdentifier(pgDb, 'Database name');
      validateSafePgIdentifier(pgAppUser, 'Database role');

      rl.pause();
      let pgSuperPass = '';
      while (!pgSuperPass) {
        pgSuperPass = await askSecret("Enter existing PostgreSQL 'postgres' superuser password");
        if (!pgSuperPass) {
          console.log('[ERROR] PostgreSQL superuser password is required to provision the database.');
        }
      }

      const testSuper = runPsql({
        psqlBin: psqlPath,
        host: pgHost,
        port: pgPort,
        user: 'postgres',
        password: pgSuperPass,
        sql: 'SELECT 1;',
      });

      if (testSuper.status !== 0) {
        console.error(
          `[ERROR] Could not connect to PostgreSQL as 'postgres' on ${pgHost}:${pgPort}.`
        );
        if (testSuper.stderr) console.error(testSuper.stderr.trim());
        process.exit(1);
      }
      console.log('[OK] Connected to local PostgreSQL server.');

      let appPass = await askSecret(
        `Choose password for POS role '${pgAppUser}' (leave blank to auto-generate strong random password)`,
        { allowEmpty: true }
      );
      if (!appPass) {
        appPass = crypto.randomBytes(20).toString('hex');
        console.log(`[OK] Generated strong random database password for '${pgAppUser}'.`);
      }

      const roleCheck = runPsql({
        psqlBin: psqlPath,
        host: pgHost,
        port: pgPort,
        user: 'postgres',
        password: pgSuperPass,
        sql: `SELECT 1 FROM pg_roles WHERE rolname = ${sqlLiteral(pgAppUser)};`,
      });

      const roleSql =
        roleCheck.stdout && roleCheck.stdout.trim() === '1'
          ? `ALTER ROLE ${pgAppUser} WITH PASSWORD ${sqlLiteral(appPass)};`
          : `CREATE ROLE ${pgAppUser} WITH LOGIN PASSWORD ${sqlLiteral(appPass)};`;

      const roleRes = runPsql({
        psqlBin: psqlPath,
        host: pgHost,
        port: pgPort,
        user: 'postgres',
        password: pgSuperPass,
        sql: roleSql,
      });
      if (roleRes.status !== 0) {
        console.error('[ERROR] Failed to create/update PostgreSQL application role.');
        if (roleRes.stderr) console.error(roleRes.stderr.trim());
        process.exit(1);
      }

      const dbCheck = runPsql({
        psqlBin: psqlPath,
        host: pgHost,
        port: pgPort,
        user: 'postgres',
        password: pgSuperPass,
        sql: `SELECT 1 FROM pg_database WHERE datname = ${sqlLiteral(pgDb)};`,
      });
      if (!(dbCheck.stdout && dbCheck.stdout.trim() === '1')) {
        const dbRes = runPsql({
          psqlBin: psqlPath,
          host: pgHost,
          port: pgPort,
          user: 'postgres',
          password: pgSuperPass,
          sql: `CREATE DATABASE ${pgDb} OWNER ${pgAppUser};`,
        });
        if (dbRes.status !== 0) {
          console.error('[ERROR] Failed to create PostgreSQL database.');
          if (dbRes.stderr) console.error(dbRes.stderr.trim());
          process.exit(1);
        }
      }

      const testAppConn = runPsql({
        psqlBin: psqlPath,
        host: pgHost,
        port: pgPort,
        user: pgAppUser,
        password: appPass,
        database: pgDb,
        sql: 'SELECT 1;',
      });
      if (testAppConn.status !== 0) {
        console.error('[ERROR] Verification login as POS database role failed.');
        process.exit(1);
      }

      databaseUrl = `postgresql://${encodeURIComponent(pgAppUser)}:${encodeURIComponent(appPass)}@${pgHost}:${pgPort}/${pgDb}?schema=public`;
      console.log(`[OK] Verified PostgreSQL database '${pgDb}' and generated DATABASE_URL.`);
    }

    // 5. Write local .env cleanly (preserving optional existing keys like PayFast)
    const sessionSecret =
      existingEnv.SESSION_SECRET && existingEnv.SESSION_SECRET.length >= 32
        ? existingEnv.SESSION_SECRET
        : crypto.randomBytes(32).toString('hex');

    const preservedExtras = Object.entries(existingEnv).filter(
      ([k]) =>
        ![
          'NODE_ENV',
          'PORT',
          'DATABASE_URL',
          'SESSION_SECRET',
          'BACKUP_DIR',
          'PG_DUMP_PATH',
          'ADMIN_BOOTSTRAP_PIN',
        ].includes(k)
    );

    const envLines = [
      '# Generated locally by NPS SUMMERBREEZE Windows Setup Wizard',
      '# Keep this file strictly on the Windows server (never commit to GitHub).',
      `NODE_ENV=${formatEnvValue('production')}`,
      `PORT=${formatEnvValue(serverPort)}`,
      `DATABASE_URL=${formatEnvValue(databaseUrl)}`,
      `SESSION_SECRET=${formatEnvValue(sessionSecret)}`,
      `BACKUP_DIR=${formatEnvValue(backupDir)}`,
      `PG_DUMP_PATH=${formatEnvValue(pgDumpPath)}`,
      '',
    ];

    for (const [k, v] of preservedExtras) {
      envLines.push(`${k}=${formatEnvValue(v)}`);
    }

    fs.writeFileSync(ENV_PATH, `${envLines.join('\n')}\n`, 'utf8');
    console.log(`[OK] Wrote local server configuration to ${ENV_PATH}`);

    if (CONFIG_ONLY) {
      console.log('[OK] Windows configuration updated.');
      return;
    }

    // 6. Install deps, generate Prisma client, migrate schema
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

    console.log('');
    console.log('[1/4] Installing Node.js dependencies...');
    const installRes = spawnSync(npmCmd, ['install'], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: false,
    });
    if (installRes.status !== 0) {
      console.error('[ERROR] npm install failed.');
      process.exit(1);
    }

    console.log('[2/4] Generating Prisma Client & deploying PostgreSQL migrations...');
    const genRes = spawnSync(npxCmd, ['prisma', 'generate'], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: false,
    });
    if (genRes.status !== 0) {
      console.error('[ERROR] npx prisma generate failed.');
      process.exit(1);
    }

    const migRes = spawnSync(npxCmd, ['prisma', 'migrate', 'deploy'], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: false,
      env: { ...process.env, DATABASE_URL: databaseUrl },
    });
    if (migRes.status !== 0) {
      console.error('[ERROR] npx prisma migrate deploy failed. Verify PostgreSQL service & .env.');
      process.exit(1);
    }

    // 7. Securely request ADMIN_BOOTSTRAP_PIN ONLY if staff_users table is empty
    const staffCountCheck = runPsql({
      psqlBin: psqlPath,
      host: new URL(databaseUrl).hostname,
      port: new URL(databaseUrl).port || '5432',
      user: decodeURIComponent(new URL(databaseUrl).username),
      password: decodeURIComponent(new URL(databaseUrl).password),
      database: new URL(databaseUrl).pathname.replace(/^\/+/, ''),
      sql: 'SELECT COUNT(*) FROM staff_users;',
    });

    const staffCount = Number((staffCountCheck.stdout || '').trim() || '0');
    let bootstrapPin = '';
    if (staffCount === 0) {
      console.log('');
      console.log('[3/4] Initial Admin Security Setup');
      console.log('Choose a secure Admin PIN (4-16 digits/characters). It is hashed with scrypt');
      console.log('into PostgreSQL and is never written to disk or hardcoded.');
      while (true) {
        const pin1 = await askSecret('Enter initial Admin Bootstrap PIN');
        if (pin1.length < 4 || pin1.length > 16 || /^(0000|1111|1234)$/.test(pin1)) {
          console.log(
            '[ERROR] PIN must be 4-16 characters and must not be 1234, 0000, or 1111.'
          );
          continue;
        }
        const pin2 = await askSecret('Confirm initial Admin Bootstrap PIN');
        if (pin1 !== pin2) {
          console.log('[ERROR] PIN confirmation did not match. Please try again.');
          continue;
        }
        bootstrapPin = pin1;
        break;
      }
    } else {
      console.log('[3/4] Existing staff accounts detected — skipping initial Admin PIN prompt.');
    }

    const seedRes = spawnSync(npmCmd, ['run', 'prisma:seed'], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: false,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        NPS_REQUIRE_BOOTSTRAP_PIN: staffCount === 0 ? '1' : '0',
        ...(bootstrapPin ? { ADMIN_BOOTSTRAP_PIN: bootstrapPin } : {}),
      },
    });
    if (seedRes.status !== 0) {
      console.error('[ERROR] Database seed failed.');
      process.exit(1);
    }

    console.log('[4/4] Building production frontend & PWA Service Worker...');
    const buildRes = spawnSync(npmCmd, ['run', 'build'], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: false,
    });
    if (buildRes.status !== 0) {
      console.error('[ERROR] Frontend production build failed.');
      process.exit(1);
    }

    console.log('');
    console.log('[OK] Windows setup wizard completed successfully.');
  } finally {
    try {
      rl.close();
    } catch {
      // ignore close errors
    }
  }
}

void main();
