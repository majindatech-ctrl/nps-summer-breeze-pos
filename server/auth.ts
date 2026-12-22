import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { DepartmentPermission, StaffMember, StaffRole } from '../src/types/pos';
import {
  AdminAccessLevel,
  AdminAccessStore,
  AdminFunctionKey,
  adminLevelAtLeast,
  createDefaultAdminAccessStore,
  getAdminFunctionLevel,
  isControlledManagementRole,
} from '../src/utils/adminAccessControl';
import { ROLE_DEFAULT_PERMISSIONS, hasAnyPermission } from '../src/utils/permissions';
import { hashStaffPin } from '../src/utils/pinHash';
import { getDatabaseStatus, prisma } from './db';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = (process.env.SESSION_SECRET || '').trim();
  return configured.length >= 16 ? configured : EPHEMERAL_FALLBACK_SECRET;
}

export function hashSecretScrypt(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain.trim(), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifySecret(plain: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !plain) return false;
  const trimmed = plain.trim();
  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    try {
      const derived = crypto.scryptSync(trimmed, salt, 64);
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }
  // Backwards-compatible deterministic SHA-256 PIN hash check
  const sha = hashStaffPin(trimmed);
  try {
    return crypto.timingSafeEqual(Buffer.from(sha, 'utf8'), Buffer.from(storedHash, 'utf8'));
  } catch {
    return false;
  }
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export interface SignedTokenPayload {
  sid: string; // session id
  uid: string; // staff id
  role: string;
  dev: string; // device id
  exp: number; // epoch ms
}

export function signSessionToken(payload: SignedTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SignedTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  try {
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SignedTokenPayload;
    if (!decoded.uid || !decoded.sid || !decoded.exp || Date.now() > decoded.exp) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export interface AuthenticatedContext {
  sessionId: string;
  staff: StaffMember;
  deviceId: string;
  deviceName: string;
  isDeveloper?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authContext?: AuthenticatedContext;
    }
  }
}

export function sanitizeStaffUser(row: {
  id: string;
  name: string;
  title: string | null;
  role: string;
  department: string | null;
  permissionsJson: unknown;
  active: boolean;
  clockedIn: boolean;
  lastClockInAt: Date | null;
  passwordHash?: string | null;
}): Omit<StaffMember, 'pinHash'> & { hasPin: boolean; hasPassword: boolean } {
  const perms = Array.isArray(row.permissionsJson)
    ? (row.permissionsJson as DepartmentPermission[])
    : ROLE_DEFAULT_PERMISSIONS[row.role as StaffRole] || [];
  return {
    id: row.id,
    name: row.name,
    title: row.title || undefined,
    role: row.role as StaffRole,
    department: row.department || undefined,
    permissions: perms,
    active: row.active,
    clockedIn: row.clockedIn,
    lastClockInIso: row.lastClockInAt ? row.lastClockInAt.toISOString() : undefined,
    hasPin: true,
    hasPassword: Boolean(row.passwordHash),
  };
}

export async function readAdminAccessStoreFromDb(): Promise<AdminAccessStore> {
  const dbStatus = getDatabaseStatus();
  if (!dbStatus.connected) return createDefaultAdminAccessStore();
  try {
    const rows = await prisma.adminPermissionMatrix.findMany();
    const setting = await prisma.systemSetting.findUnique({
      where: { key: 'admin_access_default_profile' },
    });
    const users: AdminAccessStore['users'] = {};
    for (const r of rows) {
      users[r.staffId] = {
        enabled: r.enabled,
        staffName: r.staffName,
        access: r.matrixJson as AdminAccessStore['users'][string]['access'],
        updatedAtIso: r.updatedAt.toISOString(),
        updatedBy: r.updatedBy,
      };
    }
    const base = createDefaultAdminAccessStore();
    const defaultProfile =
      (setting?.valueJson as AdminAccessStore['defaultProfile'] | undefined) ||
      base.defaultProfile;
    return {
      defaultProfile,
      users,
      updatedAtIso: setting?.updatedAt?.toISOString() || base.updatedAtIso,
      updatedBy: setting?.updatedBy || 'PostgreSQL',
    };
  } catch {
    return createDefaultAdminAccessStore();
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const rawToken = extractBearerToken(req);
  if (!rawToken) {
    res.status(401).json({ ok: false, error: 'Authentication required.' });
    return;
  }

  const verified = verifySessionToken(rawToken);
  if (!verified) {
    res.status(401).json({ ok: false, error: 'Session expired or invalid.' });
    return;
  }

  const dbStatus = getDatabaseStatus();
  if (!dbStatus.connected) {
    res.status(503).json({
      ok: false,
      error: 'Central PostgreSQL database is not connected on this server.',
    });
    return;
  }

  try {
    const session = await prisma.staffSession.findUnique({
      where: { id: verified.sid },
      include: { staff: true },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() < Date.now() ||
      session.tokenHash !== hashToken(rawToken)
    ) {
      res.status(401).json({ ok: false, error: 'Session revoked or expired.' });
      return;
    }

    if (!session.staff || !session.staff.active) {
      res.status(403).json({ ok: false, error: 'Staff account is deactivated.' });
      return;
    }

    // Touch lastSeen asynchronously without blocking response
    void prisma.staffSession
      .update({
        where: { id: session.id },
        data: { lastSeenAt: new Date() },
      })
      .catch(() => {});

    const perms = Array.isArray(session.staff.permissionsJson)
      ? (session.staff.permissionsJson as DepartmentPermission[])
      : [];

    req.authContext = {
      sessionId: session.id,
      deviceId: session.deviceId,
      deviceName: session.deviceName,
      isDeveloper: verified.uid === 'developer',
      staff: {
        id: session.staff.id,
        name: session.staff.name,
        title: session.staff.title || undefined,
        role: session.staff.role as StaffRole,
        department: session.staff.department || undefined,
        permissions: perms,
        pinHash: '',
        active: session.staff.active,
        clockedIn: session.staff.clockedIn,
        lastClockInIso: session.staff.lastClockInAt?.toISOString(),
      },
    };
    next();
  } catch (err) {
    console.error('[Auth] Verification failed:', err);
    res.status(500).json({ ok: false, error: 'Authentication verification failed.' });
  }
}

export async function tryResolveOptionalAuth(
  req: Request
): Promise<AuthenticatedContext | null> {
  const rawToken = extractBearerToken(req);
  if (!rawToken) return null;
  const verified = verifySessionToken(rawToken);
  if (!verified || !getDatabaseStatus().connected) return null;
  try {
    const session = await prisma.staffSession.findUnique({
      where: { id: verified.sid },
      include: { staff: true },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() < Date.now() ||
      session.tokenHash !== hashToken(rawToken) ||
      !session.staff ||
      !session.staff.active
    ) {
      return null;
    }
    const perms = Array.isArray(session.staff.permissionsJson)
      ? (session.staff.permissionsJson as DepartmentPermission[])
      : [];
    return {
      sessionId: session.id,
      deviceId: session.deviceId,
      deviceName: session.deviceName,
      isDeveloper: verified.uid === 'developer',
      staff: {
        id: session.staff.id,
        name: session.staff.name,
        title: session.staff.title || undefined,
        role: session.staff.role as StaffRole,
        department: session.staff.department || undefined,
        permissions: perms,
        pinHash: '',
        active: session.staff.active,
        clockedIn: session.staff.clockedIn,
        lastClockInIso: session.staff.lastClockInAt?.toISOString(),
      },
    };
  } catch {
    return null;
  }
}

export function requireStaffAccess(options: {
  permissions?: DepartmentPermission[];
  adminFunction?: AdminFunctionKey;
  minAdminLevel?: AdminAccessLevel;
  developerOnly?: boolean;
}) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const ctx = req.authContext;
    if (!ctx) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }

    if (options.developerOnly && !ctx.isDeveloper && ctx.staff.role !== 'Admin') {
      res.status(403).json({ ok: false, error: 'Administrator / Developer access required.' });
      return;
    }

    if (isControlledManagementRole(ctx.staff) && options.adminFunction) {
      const store = await readAdminAccessStoreFromDb();
      const level = getAdminFunctionLevel(store, ctx.staff, options.adminFunction);
      const reqLevel = options.minAdminLevel || 'operate';
      if (!adminLevelAtLeast(level, reqLevel)) {
        res.status(403).json({
          ok: false,
          error:
            level === 'view'
              ? 'View only permission. Contact Developer.'
              : 'Access denied for this department.',
        });
        return;
      }
      next();
      return;
    }

    if (
      options.permissions &&
      options.permissions.length > 0 &&
      !hasAnyPermission(ctx.staff, options.permissions)
    ) {
      res.status(403).json({
        ok: false,
        error: 'Insufficient department permissions for this action.',
      });
      return;
    }

    next();
  };
}
