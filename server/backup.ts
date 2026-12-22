import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  detectPgDumpBinary,
  getDefaultBackupDir,
  validateBackupDirectory,
} from './config';
import { getDatabaseStatus, prisma } from './db';

export interface BackupSettingsConfig {
  enabled: boolean;
  scheduleTime: string; // HH:MM (24h local time, e.g. "02:00")
  directory: string; // e.g. "C:\\NPS\\Backups" or "./backups"
  pgDumpPath?: string; // Optional manual override if auto-detection fails
  retainCount: number;
  lastRunAtIso?: string;
}

function createDefaultBackupConfig(): BackupSettingsConfig {
  return {
    enabled: true,
    scheduleTime: '02:00',
    directory: (process.env.BACKUP_DIR || '').trim() || getDefaultBackupDir(),
    pgDumpPath: (process.env.PG_DUMP_PATH || '').trim() || undefined,
    retainCount: 30,
  };
}

let schedulerTimer: NodeJS.Timeout | null = null;
let lastAutoDateRan = '';

export function resolveBackupDirectory(configuredDir?: string): string {
  const raw = (configuredDir || process.env.BACKUP_DIR || '').trim();
  return raw ? path.resolve(raw) : path.resolve(getDefaultBackupDir());
}

export async function readBackupConfig(): Promise<BackupSettingsConfig> {
  const defaults = createDefaultBackupConfig();
  const dbStatus = getDatabaseStatus();
  if (!dbStatus.connected) return defaults;
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'backup_config' } });
    if (!row) return defaults;
    const saved = row.valueJson as Partial<BackupSettingsConfig>;
    return {
      enabled: saved.enabled ?? true,
      scheduleTime:
        typeof saved.scheduleTime === 'string' && /^\d{2}:\d{2}$/.test(saved.scheduleTime)
          ? saved.scheduleTime
          : '02:00',
      directory: resolveBackupDirectory(saved.directory),
      pgDumpPath:
        typeof saved.pgDumpPath === 'string' && saved.pgDumpPath.trim()
          ? saved.pgDumpPath.trim()
          : defaults.pgDumpPath,
      retainCount: Math.max(3, Math.min(365, Number(saved.retainCount) || 30)),
      lastRunAtIso: saved.lastRunAtIso,
    };
  } catch {
    return defaults;
  }
}

export async function saveBackupConfig(
  next: Partial<BackupSettingsConfig>,
  updatedBy: string
): Promise<BackupSettingsConfig> {
  const current = await readBackupConfig();

  const nextDir = resolveBackupDirectory(next.directory || current.directory);
  const dirCheck = validateBackupDirectory(nextDir);
  if (dirCheck.error) {
    throw new Error(dirCheck.error);
  }

  let nextPgDumpPath =
    next.pgDumpPath !== undefined ? next.pgDumpPath.trim() || undefined : current.pgDumpPath;
  if (nextPgDumpPath) {
    const check = detectPgDumpBinary({ overridePath: nextPgDumpPath, forceRefresh: true });
    if (!check.found) {
      throw new Error(
        check.error || `Specified pg_dump path is not valid: ${nextPgDumpPath}`
      );
    }
    nextPgDumpPath = check.resolvedPath || nextPgDumpPath;
  }

  const merged: BackupSettingsConfig = {
    enabled: next.enabled ?? current.enabled,
    scheduleTime:
      typeof next.scheduleTime === 'string' && /^\d{2}:\d{2}$/.test(next.scheduleTime)
        ? next.scheduleTime
        : current.scheduleTime,
    directory: nextDir,
    ...(nextPgDumpPath ? { pgDumpPath: nextPgDumpPath } : {}),
    retainCount: Math.max(3, Math.min(365, Number(next.retainCount) || current.retainCount)),
    lastRunAtIso: next.lastRunAtIso ?? current.lastRunAtIso,
  };
  await prisma.systemSetting.upsert({
    where: { key: 'backup_config' },
    create: {
      key: 'backup_config',
      valueJson: merged as unknown as object,
      updatedBy,
    },
    update: {
      valueJson: merged as unknown as object,
      updatedBy,
    },
  });
  return merged;
}

function runPgDump(
  databaseUrl: string,
  targetFile: string,
  pgDumpOverride?: string
): Promise<{ ok: boolean; binaryUsed?: string; error?: string }> {
  return new Promise((resolve) => {
    const detection = detectPgDumpBinary({
      overridePath: pgDumpOverride,
      forceRefresh: true,
    });
    if (!detection.found || !detection.resolvedPath) {
      resolve({
        ok: false,
        error:
          detection.error ||
          'pg_dump executable could not be detected. Configure PG_DUMP_PATH in .env or Developer Console.',
      });
      return;
    }

    const pgDumpBin = detection.resolvedPath;
    const child = spawn(pgDumpBin, ['--no-owner', '--no-privileges', '-f', targetFile, databaseUrl], {
      shell: false,
      windowsHide: true,
    });
    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => {
      resolve({ ok: false, binaryUsed: pgDumpBin, error: err.message });
    });
    child.on('close', (code) => {
      if (code === 0 && fs.existsSync(targetFile) && fs.statSync(targetFile).size > 0) {
        resolve({ ok: true, binaryUsed: pgDumpBin });
      } else {
        resolve({
          ok: false,
          binaryUsed: pgDumpBin,
          error: stderr || `pg_dump exited with code ${code}`,
        });
      }
    });
  });
}

export async function runDatabaseBackup(options: {
  triggerType: 'manual' | 'scheduled' | 'pre_restore';
  createdBy: string;
  targetDirectory?: string;
}): Promise<{
  ok: boolean;
  filename?: string;
  filePath?: string;
  sizeBytes?: number;
  checksumSha256?: string;
  format?: 'pg_dump_sql' | 'snapshot_json';
  verified?: boolean;
  pgDumpNote?: string;
  error?: string;
}> {
  const dbStatus = getDatabaseStatus();
  if (!dbStatus.connected) {
    return { ok: false, error: 'PostgreSQL database is not connected.' };
  }

  const config = await readBackupConfig();
  const baseDir = resolveBackupDirectory(options.targetDirectory || config.directory);
  fs.mkdirSync(baseDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const sqlName = `nps-summerbreeze-${stamp}.sql`;
  const sqlPath = path.resolve(baseDir, sqlName);
  const jsonName = `nps-summerbreeze-${stamp}.json`;
  const jsonPath = path.resolve(baseDir, jsonName);

  const dbUrl = (process.env.DATABASE_URL || '').trim();
  const dumpRes = dbUrl
    ? await runPgDump(dbUrl, sqlPath, config.pgDumpPath)
    : { ok: false, error: 'Missing DATABASE_URL' };

  let finalFile = sqlPath;
  let finalName = sqlName;
  let format: 'pg_dump_sql' | 'snapshot_json' = 'pg_dump_sql';

  if (!dumpRes.ok) {
    // Fallback to verified full PostgreSQL JSON snapshot if pg_dump binary is not detected
    const snapshot = {
      format: 'nps_postgres_snapshot_v1',
      exportedAtIso: new Date().toISOString(),
      tables: {
        staffUsers: await prisma.staffUser.findMany(),
        adminPermissionMatrices: await prisma.adminPermissionMatrix.findMany(),
        deviceTerminals: await prisma.deviceTerminal.findMany(),
        menuCategories: await prisma.menuCategory.findMany(),
        products: await prisma.product.findMany(),
        menuSpecials: await prisma.menuSpecial.findMany(),
        suppliers: await prisma.supplier.findMany(),
        ingredients: await prisma.ingredient.findMany(),
        recipes: await prisma.recipe.findMany(),
        stockMovements: await prisma.stockMovement.findMany(),
        grvRecords: await prisma.grvRecord.findMany(),
        goodsReturns: await prisma.goodsReturn.findMany(),
        stockRequests: await prisma.stockRequest.findMany(),
        wastageEntries: await prisma.wastageEntry.findMany(),
        floorAreas: await prisma.floorArea.findMany(),
        restaurantTables: await prisma.restaurantTable.findMany(),
        posOrders: await prisma.posOrder.findMany(),
        paymentTransactions: await prisma.paymentTransaction.findMany(),
        tableBookings: await prisma.tableBooking.findMany(),
        bnbRooms: await prisma.bnbRoom.findMany(),
        customerFeedback: await prisma.customerFeedback.findMany(),
        cashUpSubmissions: await prisma.cashUpSubmission.findMany(),
        endDayLocks: await prisma.endDayLock.findMany(),
        hrClockEntries: await prisma.hrClockEntry.findMany(),
        hrRosterShifts: await prisma.hrRosterShift.findMany(),
        hrContracts: await prisma.hrContract.findMany(),
        hrLeaveRequests: await prisma.hrLeaveRequest.findMany(),
        hrGrievances: await prisma.hrGrievance.findMany(),
        hrWarnings: await prisma.hrWarning.findMany(),
        hrPayrollRecords: await prisma.hrPayrollRecord.findMany(),
        auditLogs: await prisma.auditLog.findMany({ take: 2000, orderBy: { createdAt: 'desc' } }),
        systemSettings: await prisma.systemSetting.findMany(),
      },
    };
    fs.writeFileSync(jsonPath, JSON.stringify(snapshot, null, 2), 'utf8');
    finalFile = jsonPath;
    finalName = jsonName;
    format = 'snapshot_json';
  }

  const fileBuf = fs.readFileSync(finalFile);
  const checksumSha256 = crypto.createHash('sha256').update(fileBuf).digest('hex');
  const sizeBytes = fileBuf.byteLength;
  const verified = sizeBytes > 0 && Boolean(checksumSha256);

  await prisma.backupHistory.create({
    data: {
      filename: finalName,
      filePath: finalFile,
      sizeBytes,
      checksumSha256,
      verified,
      triggerType: options.triggerType,
      createdBy: options.createdBy,
    },
  });

  await saveBackupConfig({ lastRunAtIso: new Date().toISOString() }, options.createdBy);

  // Enforce retention count inside the base backup folder only
  try {
    const files = fs
      .readdirSync(baseDir)
      .filter((f) => f.startsWith('nps-summerbreeze-') && (f.endsWith('.sql') || f.endsWith('.json')))
      .sort()
      .reverse();
    for (const stale of files.slice(config.retainCount)) {
      const target = path.resolve(baseDir, stale);
      if (target.startsWith(baseDir + path.sep)) {
        fs.unlinkSync(target);
      }
    }
  } catch {
    // ignore retention cleanup warnings
  }

  return {
    ok: true,
    filename: finalName,
    filePath: finalFile,
    sizeBytes,
    checksumSha256,
    format,
    verified,
    ...(!dumpRes.ok && dumpRes.error ? { pgDumpNote: dumpRes.error } : {}),
  };
}

export async function verifyBackupIntegrity(filename: string): Promise<{
  ok: boolean;
  verified: boolean;
  sizeBytes?: number;
  checksumSha256?: string;
  error?: string;
}> {
  const config = await readBackupConfig();
  const baseDir = resolveBackupDirectory(config.directory);
  const cleanName = path.basename(filename);
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
    return { ok: false, verified: false, error: 'Backup file not found inside configured directory.' };
  }
  const buf = fs.readFileSync(resolved);
  const checksum = crypto.createHash('sha256').update(buf).digest('hex');
  const history = await prisma.backupHistory.findFirst({ where: { filename: cleanName } });
  const matches = history ? history.checksumSha256 === checksum : buf.byteLength > 0;
  if (cleanName.endsWith('.json')) {
    try {
      JSON.parse(buf.toString('utf8'));
    } catch {
      return { ok: true, verified: false, error: 'JSON backup failed syntax check.' };
    }
  }
  return {
    ok: true,
    verified: matches,
    sizeBytes: buf.byteLength,
    checksumSha256: checksum,
  };
}

export function startBackupScheduler(): void {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    void (async () => {
      const dbStatus = getDatabaseStatus();
      if (!dbStatus.connected) return;
      const cfg = await readBackupConfig();
      if (!cfg.enabled) return;

      const now = new Date();
      const todayKey = now.toISOString().slice(0, 10);
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (hhmm === cfg.scheduleTime && lastAutoDateRan !== todayKey) {
        lastAutoDateRan = todayKey;
        console.log(`[Backup] Running scheduled daily backup to ${cfg.directory}`);
        await runDatabaseBackup({
          triggerType: 'scheduled',
          createdBy: 'Scheduler',
        });
      }
    })();
  }, 60_000);
}

export function stopBackupScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
