import { DeviceRoleType } from '../types/pos';

export const OFFLINE_DB_NAME = 'nps_summerbreeze_offline_db_v1';
export const OFFLINE_KV_STORE = 'kv';
export const DEVICE_ROLE_STORAGE_KEY = 'nps_summerbreeze_device_role_v1';
export const FULL_BACKUP_FORMAT = 'nps_summerbreeze_full_backup_v1';

export interface SavedDeviceRoleRecord {
  role: DeviceRoleType;
  configuredAtIso: string;
}

export const DEVICE_ROLE_OPTIONS: Array<{
  role: DeviceRoleType;
  title: string;
  description: string;
}> = [
  {
    role: 'Server/Back Office',
    title: 'Server / Back Office',
    description: 'Main office PC for stock, recipes, reports, cash-up, HR & device backups.',
  },
  {
    role: 'POS Till',
    title: 'POS Till',
    description: 'Fixed counter cashier or bar terminal for fast offline/online sales & receipts.',
  },
  {
    role: 'Tablet Till',
    title: 'Tablet Till',
    description: 'Mobile waiter/table-side tablet for taking orders, tables & kitchen sending.',
  },
];

// All localStorage keys used across the POS so full backup & IndexedDB mirror stay 100% complete
export const ALL_POS_STORAGE_KEYS: string[] = [
  'nps_summerbreeze_orders_v3',
  'nps_summerbreeze_menu_v3',
  'nps_summerbreeze_categories_v3',
  'nps_summerbreeze_local_photos_v3',
  'nps_summerbreeze_tax_v3',
  'nps_summerbreeze_store_name_v3',
  'nps_summerbreeze_staff_v4',
  'nps_summerbreeze_clock_entries_v3',
  'nps_summerbreeze_roster_v1',
  'nps_summerbreeze_contracts_v4',
  'nps_summerbreeze_leave_v4',
  'nps_summerbreeze_grievances_v1',
  'nps_summerbreeze_warnings_v1',
  'nps_summerbreeze_payroll_v4',
  'nps_summerbreeze_suppliers_v3',
  'nps_summerbreeze_ingredients_v3',
  'nps_summerbreeze_recipes_v3',
  'nps_summerbreeze_grvs_v3',
  'nps_summerbreeze_returns_v4',
  'nps_summerbreeze_stock_requests_v3',
  'nps_summerbreeze_wastage_v3',
  'nps_summerbreeze_tables_v4',
  'nps_summerbreeze_floor_areas_v1',
  'nps_summerbreeze_bookings_v3',
  'nps_summerbreeze_bnb_rooms_v3',
  'nps_summerbreeze_qr_settings_v3',
  'nps_summerbreeze_remembered_qr_v3',
  'nps_summerbreeze_sync_mode_v3',
  'nps_summerbreeze_pin_resets_v3',
  'nps_summerbreeze_feedback_v1',
  'nps_summerbreeze_till_draft_v1',
  'nps_summerbreeze_max_tip_v1',
  'nps_summerbreeze_universal_displays_v1',
  'nps_summerbreeze_specials_v1',
  'nps_summerbreeze_target_display_v1',
  'nps_summerbreeze_customer_display_enabled_v1',
  'nps_summerbreeze_cashups_v1',
  'nps_summerbreeze_locked_days_v1',
  'nps_summerbreeze_hidden_ids_v1',
  'nps_summerbreeze_device_config_v1',
  'nps_summerbreeze_device_id_v1',
  'nps_summerbreeze_active_sessions_v1',
  'nps_summerbreeze_audit_logs_v1',
  'nps_summerbreeze_offline_queue_v1',
  'nps_summerbreeze_reservation_policy_v1',
  'nps_reservation_policy_v1',
  'nps_majinda_admin_access_v2',
  'nps_majinda_license_v1',
  'nps_majinda_license_registry_v1',
  'nps_summerbreeze_license_v1',
  'nps_summerbreeze_license_registry_v1',
  'nps_majinda_support_details_v1',
  'nps_summerbreeze_support_details_v1',
  'nps_majinda_auto_lock_v1',
  'nps_summerbreeze_autolock_v1',
  'nps_majinda_splash_seconds_v1',
  'nps_summerbreeze_splash_duration_v1',
  'nps_majinda_tech_logo_v1',
  'nps_majinda_developer_auth_v3',
  'nps_dev_system_config_v1',
  'nps_dev_network_config_v1',
  'nps_dev_printers_v1',
  'nps_dev_screens_v1',
  'nps_dev_master_recovery_v1',
  'nps_dev_layout_routing_v1',
  DEVICE_ROLE_STORAGE_KEY,
];

export function generateUniqueId(prefix = 'rec'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'rec';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${cleanPrefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    }
  } catch {
    // fallback below
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const rand2 = Math.random().toString(36).slice(2, 6);
  return `${cleanPrefix}_${Date.now().toString(36)}_${rand}${rand2}`;
}

export function safeLocalStorageSet(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeLocalStorageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

let openDbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (openDbPromise) return openDbPromise;

  openDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(OFFLINE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OFFLINE_KV_STORE)) {
          db.createObjectStore(OFFLINE_KV_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return openDbPromise;
}

export async function idbSet(key: string, value: unknown): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_KV_STORE, 'readwrite');
      const store = tx.objectStore(OFFLINE_KV_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbSetMany(entries: Array<[string, unknown]>): Promise<boolean> {
  if (entries.length === 0) return true;
  const db = await openOfflineDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_KV_STORE, 'readwrite');
      const store = tx.objectStore(OFFLINE_KV_STORE);
      for (const [k, v] of entries) {
        store.put(v, k);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbGet<T = unknown>(key: string): Promise<T | undefined> {
  const db = await openOfflineDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_KV_STORE, 'readonly');
      const store = tx.objectStore(OFFLINE_KV_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function idbGetAll(): Promise<Record<string, unknown>> {
  const db = await openOfflineDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_KV_STORE, 'readonly');
      const store = tx.objectStore(OFFLINE_KV_STORE);
      const result: Record<string, unknown> = {};
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          result[String(cursor.key)] = cursor.value;
          cursor.continue();
        } else {
          resolve(result);
        }
      };
      req.onerror = () => resolve(result);
    } catch {
      resolve({});
    }
  });
}

export async function idbDelete(key: string): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_KV_STORE, 'readwrite');
      tx.objectStore(OFFLINE_KV_STORE).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export function persistKeyEverywhere(key: string, value: unknown): void {
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  safeLocalStorageSet(key, serialized);
  void idbSet(key, value);
}

export function readLocalDeviceRole(): SavedDeviceRoleRecord | null {
  try {
    const raw = safeLocalStorageGet(DEVICE_ROLE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedDeviceRoleRecord>;
    if (
      parsed.role === 'Server/Back Office' ||
      parsed.role === 'POS Till' ||
      parsed.role === 'Tablet Till'
    ) {
      return {
        role: parsed.role,
        configuredAtIso: parsed.configuredAtIso || new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function isDeviceRoleConfigured(): boolean {
  return readLocalDeviceRole() !== null;
}

export function saveLocalDeviceRole(role: DeviceRoleType): SavedDeviceRoleRecord {
  const record: SavedDeviceRoleRecord = {
    role,
    configuredAtIso: new Date().toISOString(),
  };
  safeLocalStorageSet(DEVICE_ROLE_STORAGE_KEY, JSON.stringify(record));
  void idbSet(DEVICE_ROLE_STORAGE_KEY, record);
  return record;
}

export interface FullSystemBackupPayload {
  backupFormat: typeof FULL_BACKUP_FORMAT;
  app: 'NPS SUMMERBREEZE POS';
  exportedAtIso: string;
  keyCount: number;
  data: Record<string, unknown>;
}

export async function buildFullBackupPayload(): Promise<FullSystemBackupPayload> {
  const idbData = await idbGetAll();
  const data: Record<string, unknown> = { ...idbData };

  // Merge any keys from localStorage (ensuring latest localStorage entries are captured)
  const keySet = new Set<string>(ALL_POS_STORAGE_KEYS);
  if (typeof localStorage !== 'undefined') {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('nps_') || k.startsWith('firebase'))) {
        keySet.add(k);
      }
    }
  }

  for (const key of keySet) {
    const lsRaw = safeLocalStorageGet(key);
    if (lsRaw !== null) {
      try {
        data[key] = JSON.parse(lsRaw);
      } catch {
        data[key] = lsRaw;
      }
    }
  }

  return {
    backupFormat: FULL_BACKUP_FORMAT,
    app: 'NPS SUMMERBREEZE POS',
    exportedAtIso: new Date().toISOString(),
    keyCount: Object.keys(data).length,
    data,
  };
}

export async function downloadFullSystemBackup(): Promise<FullSystemBackupPayload> {
  const payload = await buildFullBackupPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nps-summerbreeze-full-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  return payload;
}

export async function parseAndApplyFullBackup(rawText: string): Promise<{
  ok: boolean;
  message: string;
  restoredKeys: number;
}> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      message: 'Invalid backup file. Could not parse JSON.',
      restoredKeys: 0,
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, message: 'Backup file is empty or invalid.', restoredKeys: 0 };
  }

  const obj = parsed as Record<string, unknown>;
  const entriesToWrite: Array<[string, unknown]> = [];

  if (obj.backupFormat === FULL_BACKUP_FORMAT && obj.data && typeof obj.data === 'object') {
    const dataMap = obj.data as Record<string, unknown>;
    for (const [k, v] of Object.entries(dataMap)) {
      if (v !== undefined) {
        entriesToWrite.push([k, v]);
      }
    }
  } else if (obj.type === 'nps_developer_config_backup') {
    if (obj.system) entriesToWrite.push(['nps_dev_system_config_v1', obj.system]);
    if (obj.network) entriesToWrite.push(['nps_dev_network_config_v1', obj.network]);
    if (obj.printers) entriesToWrite.push(['nps_dev_printers_v1', obj.printers]);
    if (obj.screens) entriesToWrite.push(['nps_dev_screens_v1', obj.screens]);
    if (obj.areaRouting) entriesToWrite.push(['nps_dev_layout_routing_v1', obj.areaRouting]);
  } else if (Array.isArray(obj.orders) || Array.isArray(obj.products)) {
    // Support importing legacy USB POS backup format cleanly too
    if (obj.restaurantName) entriesToWrite.push(['nps_summerbreeze_store_name_v3', obj.restaurantName]);
    if (obj.syncMode) entriesToWrite.push(['nps_summerbreeze_sync_mode_v3', obj.syncMode]);
    if (obj.orders) entriesToWrite.push(['nps_summerbreeze_orders_v3', obj.orders]);
    if (obj.products) entriesToWrite.push(['nps_summerbreeze_menu_v3', obj.products]);
    if (obj.ingredients) entriesToWrite.push(['nps_summerbreeze_ingredients_v3', obj.ingredients]);
    if (obj.recipes) entriesToWrite.push(['nps_summerbreeze_recipes_v3', obj.recipes]);
    if (obj.suppliers) entriesToWrite.push(['nps_summerbreeze_suppliers_v3', obj.suppliers]);
    if (obj.grvs) entriesToWrite.push(['nps_summerbreeze_grvs_v3', obj.grvs]);
    if (obj.tables) entriesToWrite.push(['nps_summerbreeze_tables_v4', obj.tables]);
    if (obj.bookings) entriesToWrite.push(['nps_summerbreeze_bookings_v3', obj.bookings]);
    if (obj.bnbRooms) entriesToWrite.push(['nps_summerbreeze_bnb_rooms_v3', obj.bnbRooms]);
    if (obj.stockRequests) entriesToWrite.push(['nps_summerbreeze_stock_requests_v3', obj.stockRequests]);
    if (obj.wastageEntries) entriesToWrite.push(['nps_summerbreeze_wastage_v3', obj.wastageEntries]);
  } else {
    return {
      ok: false,
      message: 'Unrecognized backup format. Select an NPS Summer Breeze backup JSON file.',
      restoredKeys: 0,
    };
  }

  if (entriesToWrite.length === 0) {
    return { ok: false, message: 'Backup file contains no records to restore.', restoredKeys: 0 };
  }

  for (const [key, val] of entriesToWrite) {
    const strVal = typeof val === 'string' ? val : JSON.stringify(val);
    safeLocalStorageSet(key, strVal);
  }
  await idbSetMany(entriesToWrite);

  return {
    ok: true,
    message: `Restored ${entriesToWrite.length} data section(s) from backup.`,
    restoredKeys: entriesToWrite.length,
  };
}
