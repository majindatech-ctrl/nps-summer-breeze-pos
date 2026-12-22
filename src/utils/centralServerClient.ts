import { AdminAccessStore } from './adminAccessControl';
import { idbGet, idbSet } from './offlineDb';
import { PosOrder, StaffMember } from '../types/pos';

export type ServerRuntimeMode =
  | 'ai_studio_preview'
  | 'windows_server_production'
  | 'local_development';

export interface CentralServerConfigSummary {
  valid: boolean;
  databaseStatus: 'ok' | 'not_required_in_preview' | 'missing' | 'invalid';
  backupDirConfigured: boolean;
  pgDumpDetected: boolean;
  pgDumpSource: 'configured' | 'windows_program_files' | 'path' | 'not_found';
  pgDumpVersion?: string;
  issues: string[];
  warnings: string[];
}

export interface CentralServerHealth {
  ok: boolean;
  server?: string;
  port?: number;
  runtimeMode?: ServerRuntimeMode;
  environmentLabel?: string;
  requiresWindowsSecrets?: boolean;
  lanUrls?: string[];
  databaseReady?: boolean;
  database?: {
    configured: boolean;
    connected: boolean;
    host?: string;
    port?: string;
    databaseName?: string;
    lastError: string | null;
  };
  configSummary?: CentralServerConfigSummary;
  connectedSockets?: number;
}

export interface CentralQueuedMutation {
  id: string;
  idempotencyKey: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
  createdAtIso: string;
  attempts: number;
}

const CENTRAL_QUEUE_IDB_KEY = 'nps_central_server_queue_v1';

// Held strictly in JS memory (never written to localStorage/sessionStorage)
let inMemoryBearerToken: string | null = null;
let lastHealthSnapshot: CentralServerHealth | null = null;

export function setCentralBearerToken(token: string | null): void {
  inMemoryBearerToken = token;
}

export function getCentralBearerToken(): string | null {
  return inMemoryBearerToken;
}

export function getLastCentralHealth(): CentralServerHealth | null {
  return lastHealthSnapshot;
}

async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryBearerToken) {
    headers.set('Authorization', `Bearer ${inMemoryBearerToken}`);
  }

  try {
    const res = await fetch(`/api/v1${path}`, {
      ...init,
      headers,
    });
    let json: Record<string, unknown> | null = null;
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      json = null;
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: json as T | null,
        error: typeof json?.error === 'string' ? json.error : `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      status: res.status,
      data: json as T,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Central server unreachable',
    };
  }
}

export async function checkCentralServerHealth(): Promise<CentralServerHealth> {
  const res = await apiFetch<CentralServerHealth>('/health', { method: 'GET' });
  if (res.ok && res.data) {
    lastHealthSnapshot = res.data;
    return res.data;
  }
  const down: CentralServerHealth = { ok: false, databaseReady: false };
  lastHealthSnapshot = down;
  return down;
}

export async function centralServerLogin(params: {
  staffId?: string;
  username?: string;
  pin?: string;
  password?: string;
  deviceId: string;
  deviceName: string;
  deviceRole?: string;
}): Promise<{
  ok: boolean;
  databaseUnavailable?: boolean;
  staff?: StaffMember;
  adminAccessStore?: AdminAccessStore;
  token?: string;
  error?: string;
}> {
  const res = await apiFetch<{
    ok: boolean;
    token?: string;
    staff?: StaffMember;
    adminAccessStore?: AdminAccessStore;
    error?: string;
  }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });

  if (res.status === 503 || res.status === 0) {
    return {
      ok: false,
      databaseUnavailable: true,
      error: res.error,
    };
  }

  if (!res.ok || !res.data?.token || !res.data?.staff) {
    return {
      ok: false,
      error: res.error || 'Authentication failed',
    };
  }

  setCentralBearerToken(res.data.token);
  return {
    ok: true,
    token: res.data.token,
    staff: res.data.staff,
    adminAccessStore: res.data.adminAccessStore,
  };
}

export async function centralServerLogout(): Promise<void> {
  if (inMemoryBearerToken) {
    await apiFetch('/auth/logout', { method: 'POST' });
  }
  setCentralBearerToken(null);
}

export async function fetchCentralBootstrap(): Promise<Record<string, unknown> | null> {
  if (!inMemoryBearerToken) return null;
  const res = await apiFetch<Record<string, unknown>>('/bootstrap', { method: 'GET' });
  return res.ok ? res.data : null;
}

/* ---------------- Reliable IndexedDB Sync Queue for Local Server ---------------- */
export async function readCentralSyncQueue(): Promise<CentralQueuedMutation[]> {
  const stored = await idbGet<CentralQueuedMutation[]>(CENTRAL_QUEUE_IDB_KEY);
  return Array.isArray(stored) ? stored : [];
}

export async function enqueueCentralMutation(
  mutation: Omit<CentralQueuedMutation, 'id' | 'createdAtIso' | 'attempts'>
): Promise<CentralQueuedMutation[]> {
  const existing = await readCentralSyncQueue();
  const deduped = existing.filter((m) => m.idempotencyKey !== mutation.idempotencyKey);
  const next: CentralQueuedMutation[] = [
    ...deduped,
    {
      ...mutation,
      id: `cq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      createdAtIso: new Date().toISOString(),
      attempts: 0,
    },
  ].slice(-300);
  await idbSet(CENTRAL_QUEUE_IDB_KEY, next);
  return next;
}

export async function centralMutateOrQueue(options: {
  idempotencyKey: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
}): Promise<{ synced: boolean; queued: boolean; data?: Record<string, unknown> | null }> {
  if (!inMemoryBearerToken) {
    await enqueueCentralMutation({ ...options, body: options.body ?? null });
    return { synced: false, queued: true };
  }

  const res = await apiFetch<Record<string, unknown>>(options.path, {
    method: options.method,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (res.ok) {
    return { synced: true, queued: false, data: res.data };
  }
  if (res.status === 0 || res.status >= 500) {
    await enqueueCentralMutation(options);
    return { synced: false, queued: true };
  }
  return { synced: false, queued: false, data: res.data };
}

export async function flushCentralSyncQueue(): Promise<{
  flushed: number;
  remaining: number;
}> {
  if (!inMemoryBearerToken) {
    const q = await readCentralSyncQueue();
    return { flushed: 0, remaining: q.length };
  }
  const queue = await readCentralSyncQueue();
  if (queue.length === 0) return { flushed: 0, remaining: 0 };

  let flushed = 0;
  const remaining: CentralQueuedMutation[] = [];

  for (const item of queue) {
    const res = await apiFetch<Record<string, unknown>>(item.path, {
      method: item.method,
      body: item.body !== null && item.body !== undefined ? JSON.stringify(item.body) : undefined,
    });
    if (res.ok) {
      flushed += 1;
    } else if (res.status >= 400 && res.status < 500 && res.status !== 401) {
      // Permanent validation error: do not block remaining queue
    } else if (item.attempts < 15) {
      remaining.push({ ...item, attempts: item.attempts + 1 });
    }
  }

  await idbSet(CENTRAL_QUEUE_IDB_KEY, remaining);
  return { flushed, remaining: remaining.length };
}

export async function centralSyncOrderCreate(order: PosOrder): Promise<{
  synced: boolean;
  queued: boolean;
}> {
  return centralMutateOrQueue({
    idempotencyKey: `order_create_${order.id}`,
    method: 'POST',
    path: '/orders',
    body: {
      ...order,
      clientMutationId: order.id,
      deductStockOnCreate: true,
    },
  });
}

export async function centralSyncOrderPatch(
  orderId: string,
  updates: Partial<PosOrder>
): Promise<{ synced: boolean; queued: boolean }> {
  return centralMutateOrQueue({
    idempotencyKey: `order_patch_${orderId}_${Date.now()}`,
    method: 'PATCH',
    path: `/orders/${encodeURIComponent(orderId)}`,
    body: updates,
  });
}

export async function centralSyncAdminMatrix(store: AdminAccessStore): Promise<boolean> {
  const res = await apiFetch('/permissions/admin-matrix', {
    method: 'PUT',
    body: JSON.stringify(store),
  });
  return res.ok;
}

export async function centralMigrateLocalSnapshot(payload: {
  categories: string[];
  products: unknown[];
  orders: unknown[];
}): Promise<{ ok: boolean; migratedCounts?: Record<string, number>; error?: string }> {
  const res = await apiFetch<{ ok: boolean; migratedCounts?: Record<string, number>; error?: string }>(
    '/migration/import',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return {
    ok: res.ok,
    migratedCounts: res.data?.migratedCounts,
    error: res.error,
  };
}

/* ---------------- Server Backups API Helpers ---------------- */
export interface ServerBackupHistoryEntry {
  id: string;
  filename: string;
  filePath: string;
  sizeBytes: number;
  checksumSha256: string;
  verified: boolean;
  triggerType: string;
  createdBy: string;
  createdAt: string;
}

export interface ServerBackupConfig {
  enabled: boolean;
  scheduleTime: string;
  directory: string;
  pgDumpPath?: string;
  retainCount: number;
  lastRunAtIso?: string;
}

export async function centralValidateConfig(payload: {
  backupDir?: string;
  pgDumpPath?: string;
}): Promise<{
  ok: boolean;
  issues?: string[];
  warnings?: string[];
  pgDump?: { found: boolean; resolvedPath: string | null; source: string; version?: string; error?: string };
  backupDir?: { resolvedPath: string; writable: boolean; error?: string };
  error?: string;
}> {
  const res = await apiFetch<{
    ok: boolean;
    issues?: string[];
    warnings?: string[];
    pgDump?: { found: boolean; resolvedPath: string | null; source: string; version?: string; error?: string };
    backupDir?: { resolvedPath: string; writable: boolean; error?: string };
  }>('/config/validate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    ok: Boolean(res.ok && res.data?.ok),
    issues: res.data?.issues,
    warnings: res.data?.warnings,
    pgDump: res.data?.pgDump,
    backupDir: res.data?.backupDir,
    error: res.error,
  };
}

export async function centralFetchBackups(): Promise<{
  ok: boolean;
  config?: ServerBackupConfig;
  history?: ServerBackupHistoryEntry[];
  error?: string;
}> {
  const res = await apiFetch<{
    ok: boolean;
    config: ServerBackupConfig;
    history: ServerBackupHistoryEntry[];
  }>('/backups', { method: 'GET' });
  if (!res.ok || !res.data) return { ok: false, error: res.error };
  return { ok: true, config: res.data.config, history: res.data.history };
}

export async function centralRunBackup(directory?: string): Promise<{
  ok: boolean;
  filename?: string;
  filePath?: string;
  sizeBytes?: number;
  verified?: boolean;
  error?: string;
}> {
  const res = await apiFetch<{
    ok: boolean;
    filename?: string;
    filePath?: string;
    sizeBytes?: number;
    verified?: boolean;
  }>('/backups/run', {
    method: 'POST',
    body: JSON.stringify(directory ? { directory } : {}),
  });
  return {
    ok: res.ok,
    filename: res.data?.filename,
    filePath: res.data?.filePath,
    sizeBytes: res.data?.sizeBytes,
    verified: res.data?.verified,
    error: res.error,
  };
}

export async function centralUpdateBackupConfig(
  cfg: Partial<ServerBackupConfig>
): Promise<{ ok: boolean; config?: ServerBackupConfig; error?: string }> {
  const res = await apiFetch<{ ok: boolean; config: ServerBackupConfig }>('/backups/config', {
    method: 'PUT',
    body: JSON.stringify(cfg),
  });
  return { ok: res.ok, config: res.data?.config, error: res.error };
}

export async function centralVerifyBackup(filename: string): Promise<{
  ok: boolean;
  verified?: boolean;
  error?: string;
}> {
  const res = await apiFetch<{ ok: boolean; verified: boolean }>('/backups/verify', {
    method: 'POST',
    body: JSON.stringify({ filename }),
  });
  return { ok: res.ok, verified: res.data?.verified, error: res.error };
}

export interface PublicQrMenuResponse {
  ok: boolean;
  restaurantName?: string;
  taxRate?: number;
  qrSettings?: Record<string, unknown> | null;
  table?: {
    id: string;
    tableNumber: string;
    area: string;
    seats: number;
    qrToken: string;
  } | null;
  categories?: string[];
  products?: Array<{
    id: string;
    name: string;
    description: string;
    category: string;
    price: number;
    available: boolean;
    imageUrl?: string | null;
    imageKey?: string | null;
    prepMinutes: number;
    portionSize?: string | null;
  }>;
  error?: string;
}

export async function fetchPublicQrMenu(params: {
  tableId?: string;
  token?: string;
}): Promise<PublicQrMenuResponse> {
  const qs = new URLSearchParams();
  if (params.tableId) qs.set('tableId', params.tableId);
  if (params.token) qs.set('token', params.token);
  const query = qs.toString();
  const res = await apiFetch<PublicQrMenuResponse>(
    `/public/qr/menu${query ? `?${query}` : ''}`,
    { method: 'GET' }
  );
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error || 'Unable to load menu from local server.' };
  }
  return res.data;
}

export async function centralSubmitPublicQrOrder(payload: {
  tableId?: string;
  tableNumber?: string;
  qrToken?: string;
  customerName?: string;
  notes?: string;
  tipPercent?: number;
  qrOrderMode?: string;
  items: Array<{ productId: string; quantity: number; optionsLabel?: string; itemNote?: string }>;
  clientMutationId: string;
}): Promise<{ ok: boolean; order?: PosOrder; error?: string }> {
  const res = await apiFetch<{ ok: boolean; order?: PosOrder; error?: string }>('/public/qr/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, order: res.data?.order, error: res.error };
}

export async function centralRequestQrBill(
  orderId: string,
  note?: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch<{ ok: boolean; error?: string }>(
    `/public/qr/orders/${encodeURIComponent(orderId)}/request-bill`,
    {
      method: 'POST',
      body: JSON.stringify(note ? { note } : {}),
    }
  );
  return { ok: res.ok, error: res.error };
}

export async function centralRequestStaffBill(
  orderId: string,
  note?: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch<{ ok: boolean; error?: string }>(
    `/orders/${encodeURIComponent(orderId)}/request-bill`,
    {
      method: 'POST',
      body: JSON.stringify(note ? { note } : {}),
    }
  );
  return { ok: res.ok, error: res.error };
}
