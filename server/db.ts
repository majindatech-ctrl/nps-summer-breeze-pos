import { Prisma, PrismaClient } from '@prisma/client';
import type { Response } from 'express';
import { detectRuntimeMode, validateDatabaseUrl } from './config';

declare global {
  // eslint-disable-next-line no-var
  var __npsPrismaClient: PrismaClient | undefined;
}

export const hasDatabaseUrl = Boolean((process.env.DATABASE_URL || '').trim());

export const prisma: PrismaClient =
  globalThis.__npsPrismaClient ||
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalThis.__npsPrismaClient = prisma;
}

let dbConnected = false;
let lastDbError: string | null = null;
let lastCheckedAtIso: string | null = null;

export async function checkPostgresConnection(): Promise<boolean> {
  lastCheckedAtIso = new Date().toISOString();
  const validation = validateDatabaseUrl();
  const mode = detectRuntimeMode();

  if (validation.status === 'not_required_in_preview') {
    dbConnected = false;
    lastDbError =
      mode === 'ai_studio_preview'
        ? 'AI Studio Preview Mode active (using browser IndexedDB; PostgreSQL runs on the Windows server).'
        : 'DATABASE_URL is not configured';
    return false;
  }

  if (!validation.valid) {
    dbConnected = false;
    lastDbError = validation.error || 'DATABASE_URL is invalid or missing.';
    return false;
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbConnected = true;
    lastDbError = null;
    return true;
  } catch (err) {
    dbConnected = false;
    lastDbError = err instanceof Error ? err.message : 'Database connection failed';
    return false;
  }
}

export function getDatabaseStatus(): {
  configured: boolean;
  connected: boolean;
  host?: string;
  port?: string;
  databaseName?: string;
  lastError: string | null;
  lastCheckedAtIso: string | null;
} {
  const validation = validateDatabaseUrl();
  return {
    configured: validation.configured,
    connected: dbConnected,
    host: validation.host,
    port: validation.port,
    databaseName: validation.databaseName,
    lastError: lastDbError,
    lastCheckedAtIso,
  };
}

export function markDatabaseDisconnected(reason: string): void {
  dbConnected = false;
  lastDbError = reason;
  lastCheckedAtIso = new Date().toISOString();
}

export function handlePrismaError(
  err: unknown,
  res: Response,
  fallbackMessage = 'Database operation failed.'
): void {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        ok: false,
        code: 'DUPLICATE_RECORD',
        error: 'A record with this unique identifier already exists.',
      });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({
        ok: false,
        code: 'NOT_FOUND',
        error: 'Requested record was not found in PostgreSQL.',
      });
      return;
    }
    if (err.code === 'P2003') {
      res.status(400).json({
        ok: false,
        code: 'INVALID_REFERENCE',
        error: 'Referenced parent record does not exist.',
      });
      return;
    }
    if (err.code === 'P1001' || err.code === 'P1002' || err.code === 'P1017') {
      markDatabaseDisconnected(`PostgreSQL connection lost (${err.code})`);
      res.status(503).json({
        ok: false,
        code: 'DB_UNAVAILABLE',
        error: 'PostgreSQL connection temporarily unavailable. Changes are queued locally.',
      });
      return;
    }
  }
  if (err instanceof Prisma.PrismaClientInitializationError) {
    markDatabaseDisconnected(err.message);
    res.status(503).json({
      ok: false,
      code: 'DB_UNAVAILABLE',
      error: 'Central PostgreSQL database is unreachable.',
    });
    return;
  }

  console.error('[DB] Unhandled operation error:', err);
  res.status(500).json({
    ok: false,
    error: fallbackMessage,
  });
}

export async function closeDatabase(): Promise<void> {
  try {
    await prisma.$disconnect();
  } catch {
    // ignore disconnect errors during shutdown
  }
}
