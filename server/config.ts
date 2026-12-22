import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export type RuntimeEnvironmentMode =
  | 'ai_studio_preview'
  | 'windows_server_production'
  | 'local_development';

export interface PgDumpDetectionResult {
  found: boolean;
  resolvedPath: string | null;
  source: 'configured' | 'windows_program_files' | 'path' | 'not_found';
  version?: string;
  error?: string;
  searchedLocations: string[];
}

export interface DatabaseUrlValidation {
  configured: boolean;
  valid: boolean;
  status: 'ok' | 'not_required_in_preview' | 'missing' | 'invalid';
  protocol?: string;
  host?: string;
  port?: string;
  databaseName?: string;
  error?: string;
}

export interface BackupDirValidation {
  rawValue: string;
  resolvedPath: string;
  isDefault: boolean;
  exists: boolean;
  writable: boolean;
  error?: string;
}

export interface ServerConfigValidationReport {
  runtimeMode: RuntimeEnvironmentMode;
  environmentLabel: string;
  requiresWindowsSecrets: boolean;
  platform: NodeJS.Platform;
  nodeVersion: string;
  valid: boolean;
  issues: string[];
  warnings: string[];
  databaseUrl: DatabaseUrlValidation;
  backupDir: BackupDirValidation;
  pgDump: PgDumpDetectionResult;
  adminBootstrapPinConfigured: boolean;
  sessionSecretConfigured: boolean;
}

let cachedPgDumpDetection: { checkedAtMs: number; key: string; result: PgDumpDetectionResult } | null =
  null;

export function detectRuntimeMode(): RuntimeEnvironmentMode {
  const isWindows = process.platform === 'win32';
  const isProd = process.env.NODE_ENV === 'production';
  const hasDb = Boolean((process.env.DATABASE_URL || '').trim());
  const appUrl = (process.env.APP_URL || '').trim();
  const isCloudContainer = Boolean(
    process.env.K_SERVICE ||
      process.env.CLOUD_RUN_JOB ||
      process.env.AI_STUDIO ||
      appUrl.includes('.run.app') ||
      appUrl.includes('aistudio')
  );

  if (isWindows && (isProd || hasDb)) {
    return 'windows_server_production';
  }
  if (!isWindows && (isCloudContainer || (!isProd && !hasDb))) {
    return 'ai_studio_preview';
  }
  return 'local_development';
}

export function getRuntimeEnvironmentLabel(mode: RuntimeEnvironmentMode): string {
  switch (mode) {
    case 'windows_server_production':
      return 'Windows Server Production Mode';
    case 'ai_studio_preview':
      return 'Google AI Studio Development / Preview Mode (Offline-First)';
    default:
      return 'Local Development Server Mode';
  }
}

export function getDefaultBackupDir(): string {
  if (process.platform === 'win32') {
    return 'C:\\NPS\\Backups';
  }
  return path.resolve(process.cwd(), 'backups');
}

export function validateDatabaseUrl(rawInput?: string): DatabaseUrlValidation {
  const raw = (rawInput ?? process.env.DATABASE_URL ?? '').trim();
  const mode = detectRuntimeMode();

  if (!raw) {
    if (mode === 'ai_studio_preview') {
      return {
        configured: false,
        valid: true,
        status: 'not_required_in_preview',
      };
    }
    return {
      configured: false,
      valid: false,
      status: 'missing',
      error:
        'DATABASE_URL is not configured. Run scripts\\windows\\install.bat (or scripts\\windows\\configure-server.bat) on your Windows server after installing PostgreSQL.',
    };
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
      return {
        configured: true,
        valid: false,
        status: 'invalid',
        error: `DATABASE_URL must use postgresql:// or postgres:// (received ${parsed.protocol}).`,
      };
    }
    if (!parsed.hostname) {
      return {
        configured: true,
        valid: false,
        status: 'invalid',
        error: 'DATABASE_URL is missing a PostgreSQL hostname.',
      };
    }
    const dbName = parsed.pathname.replace(/^\/+/, '');
    if (!dbName) {
      return {
        configured: true,
        valid: false,
        status: 'invalid',
        error: 'DATABASE_URL is missing the database name.',
      };
    }
    const decodedPassword = decodeURIComponent(parsed.password || '');
    if (
      decodedPassword === 'CHANGE_PASSWORD' ||
      decodedPassword === 'CHANGE_THIS_DB_PASSWORD' ||
      decodedPassword === 'MY_PASSWORD'
    ) {
      return {
        configured: true,
        valid: false,
        status: 'invalid',
        host: parsed.hostname,
        port: parsed.port || '5432',
        databaseName: dbName,
        error:
          'DATABASE_URL still contains a placeholder password. Run the Windows Setup Wizard to set your real PostgreSQL password.',
      };
    }
    return {
      configured: true,
      valid: true,
      status: 'ok',
      protocol: parsed.protocol.replace(':', ''),
      host: parsed.hostname,
      port: parsed.port || '5432',
      databaseName: dbName,
    };
  } catch {
    return {
      configured: true,
      valid: false,
      status: 'invalid',
      error:
        'DATABASE_URL is malformed. Expected format: postgresql://user:password@127.0.0.1:5432/nps_summerbreeze?schema=public',
    };
  }
}

export function validateBackupDirectory(configuredDir?: string): BackupDirValidation {
  const envDir = (process.env.BACKUP_DIR || '').trim();
  const raw = (configuredDir || envDir || '').trim();
  const isDefault = !raw;
  const effectiveRaw = raw || getDefaultBackupDir();
  const resolvedPath = path.resolve(effectiveRaw);

  let exists = false;
  let writable = false;
  let error: string | undefined;

  try {
    exists = fs.existsSync(resolvedPath);
    if (exists) {
      fs.accessSync(resolvedPath, fs.constants.W_OK);
      writable = true;
    } else {
      // Check nearest existing parent directory writability without creating directories passively
      let probe = path.dirname(resolvedPath);
      while (probe && !fs.existsSync(probe)) {
        const next = path.dirname(probe);
        if (next === probe) break;
        probe = next;
      }
      if (probe && fs.existsSync(probe)) {
        fs.accessSync(probe, fs.constants.W_OK);
        writable = true;
      } else {
        error = `Parent path for backup directory "${resolvedPath}" does not exist or is inaccessible.`;
      }
    }
  } catch (err) {
    writable = false;
    error =
      err instanceof Error
        ? `Backup directory "${resolvedPath}" is not writable: ${err.message}`
        : `Backup directory "${resolvedPath}" is not writable.`;
  }

  return {
    rawValue: effectiveRaw,
    resolvedPath,
    isDefault,
    exists,
    writable,
    error,
  };
}

function isAllowedPgDumpFilename(candidatePath: string): boolean {
  const base = path.basename(candidatePath.trim()).toLowerCase();
  return base === 'pg_dump' || base === 'pg_dump.exe';
}

function testPgDumpBinary(binaryPath: string): { ok: boolean; version?: string; error?: string } {
  if (!isAllowedPgDumpFilename(binaryPath)) {
    return { ok: false, error: 'PG_DUMP_PATH must point to pg_dump or pg_dump.exe.' };
  }
  try {
    const out = execFileSync(binaryPath, ['--version'], {
      timeout: 3000,
      windowsHide: true,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, version: out.trim() };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to execute pg_dump binary.',
    };
  }
}

function findWindowsPostgreSqlBinCandidates(): string[] {
  const roots = [
    process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'PostgreSQL') : '',
    process.env['ProgramFiles(x86)']
      ? path.join(process.env['ProgramFiles(x86)'], 'PostgreSQL')
      : '',
    'C:\\Program Files\\PostgreSQL',
    'C:\\Program Files (x86)\\PostgreSQL',
    'C:\\PostgreSQL',
  ].filter(Boolean);

  const uniqueRoots = Array.from(new Set(roots));
  const candidates: string[] = [];

  for (const root of uniqueRoots) {
    try {
      if (!fs.existsSync(root)) continue;
      const entries = fs
        .readdirSync(root, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const ver of entries) {
        candidates.push(path.join(root, ver, 'bin', 'pg_dump.exe'));
      }
    } catch {
      // ignore inaccessible directories
    }
  }

  return Array.from(new Set(candidates));
}

export function detectPgDumpBinary(options?: {
  overridePath?: string;
  forceRefresh?: boolean;
}): PgDumpDetectionResult {
  const envRaw = (options?.overridePath ?? process.env.PG_DUMP_PATH ?? '').trim();
  const cacheKey = `${process.platform}:${envRaw}`;
  if (
    !options?.forceRefresh &&
    cachedPgDumpDetection &&
    cachedPgDumpDetection.key === cacheKey &&
    Date.now() - cachedPgDumpDetection.checkedAtMs < 60_000
  ) {
    return cachedPgDumpDetection.result;
  }

  const searchedLocations: string[] = [];

  // 1. Explicit configured PG_DUMP_PATH (other than bare 'pg_dump' fallback)
  if (envRaw && envRaw !== 'pg_dump' && envRaw !== 'pg_dump.exe') {
    const resolved = path.resolve(envRaw);
    searchedLocations.push(resolved);
    if (!isAllowedPgDumpFilename(resolved)) {
      const res: PgDumpDetectionResult = {
        found: false,
        resolvedPath: null,
        source: 'not_found',
        error: 'PG_DUMP_PATH must point strictly to pg_dump or pg_dump.exe.',
        searchedLocations,
      };
      cachedPgDumpDetection = { checkedAtMs: Date.now(), key: cacheKey, result: res };
      return res;
    }
    if (fs.existsSync(resolved)) {
      const tested = testPgDumpBinary(resolved);
      if (tested.ok) {
        const res: PgDumpDetectionResult = {
          found: true,
          resolvedPath: resolved,
          source: 'configured',
          version: tested.version,
          searchedLocations,
        };
        cachedPgDumpDetection = { checkedAtMs: Date.now(), key: cacheKey, result: res };
        return res;
      }
      const res: PgDumpDetectionResult = {
        found: false,
        resolvedPath: null,
        source: 'not_found',
        error: `Configured PG_DUMP_PATH ("${resolved}") failed to execute: ${tested.error}`,
        searchedLocations,
      };
      cachedPgDumpDetection = { checkedAtMs: Date.now(), key: cacheKey, result: res };
      return res;
    }
    const res: PgDumpDetectionResult = {
      found: false,
      resolvedPath: null,
      source: 'not_found',
      error: `Configured PG_DUMP_PATH does not exist: ${resolved}`,
      searchedLocations,
    };
    cachedPgDumpDetection = { checkedAtMs: Date.now(), key: cacheKey, result: res };
    return res;
  }

  // 2. Auto-detect standard Windows PostgreSQL installation folders
  const winCandidates = findWindowsPostgreSqlBinCandidates();
  for (const cand of winCandidates) {
    searchedLocations.push(cand);
    if (fs.existsSync(cand)) {
      const tested = testPgDumpBinary(cand);
      if (tested.ok) {
        const res: PgDumpDetectionResult = {
          found: true,
          resolvedPath: cand,
          source: 'windows_program_files',
          version: tested.version,
          searchedLocations,
        };
        cachedPgDumpDetection = { checkedAtMs: Date.now(), key: cacheKey, result: res };
        return res;
      }
    }
  }

  // 3. Probe PATH via where/which without invoking a shell
  const locator = process.platform === 'win32' ? 'where' : 'which';
  const lookup = spawnSync(locator, ['pg_dump'], {
    shell: false,
    windowsHide: true,
    encoding: 'utf8',
  });
  if (lookup.status === 0 && lookup.stdout) {
    const firstMatch = lookup.stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    if (firstMatch && isAllowedPgDumpFilename(firstMatch)) {
      searchedLocations.push(firstMatch);
      const tested = testPgDumpBinary(firstMatch);
      if (tested.ok) {
        const res: PgDumpDetectionResult = {
          found: true,
          resolvedPath: firstMatch,
          source: 'path',
          version: tested.version,
          searchedLocations,
        };
        cachedPgDumpDetection = { checkedAtMs: Date.now(), key: cacheKey, result: res };
        return res;
      }
    }
  }

  const res: PgDumpDetectionResult = {
    found: false,
    resolvedPath: null,
    source: 'not_found',
    error:
      process.platform === 'win32'
        ? 'pg_dump.exe was not auto-detected in C:\\Program Files\\PostgreSQL or PATH. Set PG_DUMP_PATH manually or re-run scripts\\windows\\configure-server.bat.'
        : 'pg_dump binary not present in container/PATH.',
    searchedLocations,
  };
  cachedPgDumpDetection = { checkedAtMs: Date.now(), key: cacheKey, result: res };
  return res;
}

export function validateBootstrapPinFormat(pin: string): { valid: boolean; error?: string } {
  const clean = pin.trim();
  if (!clean) {
    return { valid: false, error: 'Admin bootstrap PIN cannot be empty.' };
  }
  if (clean.length < 4 || clean.length > 16) {
    return { valid: false, error: 'Admin bootstrap PIN must be between 4 and 16 characters.' };
  }
  if (/^(0000|1111|1234)$/.test(clean)) {
    return {
      valid: false,
      error: 'Choose a more secure PIN instead of trivial sequences like 1234 or 0000.',
    };
  }
  return { valid: true };
}

export function validateServerConfiguration(options?: {
  backupDirOverride?: string;
  pgDumpOverride?: string;
  forceRefresh?: boolean;
}): ServerConfigValidationReport {
  const runtimeMode = detectRuntimeMode();
  const environmentLabel = getRuntimeEnvironmentLabel(runtimeMode);
  const requiresWindowsSecrets = runtimeMode === 'windows_server_production';

  const databaseUrl = validateDatabaseUrl();
  const backupDir = validateBackupDirectory(options?.backupDirOverride);
  const pgDump = detectPgDumpBinary({
    overridePath: options?.pgDumpOverride,
    forceRefresh: options?.forceRefresh,
  });

  const adminBootstrapPinRaw = (process.env.ADMIN_BOOTSTRAP_PIN || '').trim();
  const sessionSecretConfigured = (process.env.SESSION_SECRET || '').trim().length >= 16;

  const issues: string[] = [];
  const warnings: string[] = [];

  if (databaseUrl.status === 'missing' || databaseUrl.status === 'invalid') {
    if (runtimeMode === 'ai_studio_preview') {
      warnings.push(
        databaseUrl.error ||
          'Running in AI Studio Preview mode without PostgreSQL (using browser IndexedDB).'
      );
    } else {
      issues.push(databaseUrl.error || 'DATABASE_URL configuration is invalid.');
    }
  }

  if (backupDir.error) {
    if (runtimeMode === 'ai_studio_preview') {
      warnings.push(backupDir.error);
    } else {
      issues.push(backupDir.error);
    }
  }

  if (!pgDump.found) {
    if (runtimeMode === 'windows_server_production') {
      warnings.push(
        pgDump.error ||
          'pg_dump.exe was not detected. SQL backups will fall back to verified PostgreSQL JSON snapshots unless PG_DUMP_PATH is set.'
      );
    }
  }

  if (adminBootstrapPinRaw) {
    const pinCheck = validateBootstrapPinFormat(adminBootstrapPinRaw);
    if (!pinCheck.valid && pinCheck.error) {
      warnings.push(`ADMIN_BOOTSTRAP_PIN warning: ${pinCheck.error}`);
    }
  }

  if (runtimeMode === 'windows_server_production' && !sessionSecretConfigured) {
    warnings.push(
      'SESSION_SECRET is not persisted in .env; active staff logins will reset if the server restarts. Run configure-server.bat to generate one.'
    );
  }

  return {
    runtimeMode,
    environmentLabel,
    requiresWindowsSecrets,
    platform: process.platform,
    nodeVersion: process.version,
    valid: issues.length === 0,
    issues,
    warnings,
    databaseUrl,
    backupDir,
    pgDump,
    adminBootstrapPinConfigured: Boolean(adminBootstrapPinRaw),
    sessionSecretConfigured,
  };
}
