import { DeviceConfigRecord, DeviceMode, StaffMember, StaffRole } from '../types/pos';
import { AppTabId, canStaffAccessTab } from './permissions';
import { persistKeyEverywhere } from './offlineDb';

export interface DeviceModeMeta {
  id: DeviceMode;
  label: string;
  shortLabel: string;
  description: string;
  allowedTabs: AppTabId[];
}

export const DEVICE_MODES: DeviceModeMeta[] = [
  {
    id: 'unrestricted',
    label: 'Unrestricted (All Role Tabs)',
    shortLabel: 'All Tabs',
    description: 'Device allows every interface permitted by the logged-in user role.',
    allowedTabs: [
      'register',
      'menu',
      'tables',
      'bnb',
      'delivery',
      'kitchen',
      'inventory',
      'qrmenu',
      'customer',
      'staff',
      'admin',
    ],
  },
  {
    id: 'till',
    label: 'Till (POS Register)',
    shortLabel: 'Till',
    description: 'Locked to Till, Table Map, Delivery Dispatch, and Payments.',
    allowedTabs: ['register', 'tables', 'delivery'],
  },
  {
    id: 'waiter',
    label: 'Waiter (Tables & Orders)',
    shortLabel: 'Waiter',
    description: 'Locked to order taking and Table Map only.',
    allowedTabs: ['register', 'tables'],
  },
  {
    id: 'bar',
    label: 'Bar (Bar Till & Bar Bumper)',
    shortLabel: 'Bar',
    description: 'Locked to Bar Till and Bar Bumper drink station.',
    allowedTabs: ['register', 'kitchen'],
  },
  {
    id: 'kitchen',
    label: 'Kitchen (Kitchen Bumper)',
    shortLabel: 'Kitchen',
    description: 'Locked exclusively to the live Kitchen Bumper screen.',
    allowedTabs: ['kitchen'],
  },
  {
    id: 'reception',
    label: 'Reception (BNB Rooms & Front Desk)',
    shortLabel: 'Reception',
    description: 'Locked to BNB Rooms, Housekeeping, and Table Map.',
    allowedTabs: ['bnb', 'tables'],
  },
  {
    id: 'back_office',
    label: 'Back Office (Admin, Stock, HR & Reports)',
    shortLabel: 'Back Office',
    description: 'Locked to management functions: Inventory, QR Menu, HR/Staff, and Admin.',
    allowedTabs: ['menu', 'inventory', 'qrmenu', 'staff', 'admin', 'tables', 'bnb'],
  },
];

export const DEVICE_ID_STORAGE_KEY = 'nps_summerbreeze_device_id_v1';
export const DEVICE_CONFIG_STORAGE_KEY = 'nps_summerbreeze_device_config_v1';
export const ACTIVE_SESSIONS_STORAGE_KEY = 'nps_summerbreeze_active_sessions_v1';
export const LOCAL_AUDIT_LOGS_STORAGE_KEY = 'nps_summerbreeze_audit_logs_v1';

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function getDeviceModeMeta(mode: DeviceMode): DeviceModeMeta {
  return DEVICE_MODES.find((m) => m.id === mode) ?? DEVICE_MODES[0];
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,120}$/.test(existing)) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)
        : Math.random().toString(36).slice(2, 12);
    const id = `dev_${randomPart}_${Date.now().toString(36)}`;
    persistKeyEverywhere(DEVICE_ID_STORAGE_KEY, id);
    return id;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function readLocalDeviceConfig(): DeviceConfigRecord {
  const deviceId = getOrCreateDeviceId();
  const fallbackName = `Terminal-${deviceId.slice(4, 8).toUpperCase()}`;
  const fallback: DeviceConfigRecord = {
    deviceId,
    deviceName: fallbackName,
    mode: 'unrestricted',
    lockedBy: 'System',
    updatedAtIso: new Date().toISOString(),
  };
  try {
    const raw = localStorage.getItem(DEVICE_CONFIG_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DeviceConfigRecord>;
    const validModes: DeviceMode[] = [
      'unrestricted',
      'till',
      'waiter',
      'bar',
      'kitchen',
      'reception',
      'back_office',
    ];
    const mode: DeviceMode =
      parsed.mode && validModes.includes(parsed.mode) ? parsed.mode : 'unrestricted';
    return {
      deviceId,
      deviceName:
        typeof parsed.deviceName === 'string' && parsed.deviceName.trim()
          ? parsed.deviceName.trim().slice(0, 80)
          : fallbackName,
      mode,
      lockedBy:
        typeof parsed.lockedBy === 'string' && parsed.lockedBy.trim()
          ? parsed.lockedBy.trim().slice(0, 80)
          : 'System',
      lastStaffName:
        typeof parsed.lastStaffName === 'string' ? parsed.lastStaffName.slice(0, 80) : undefined,
      updatedAtIso:
        typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : fallback.updatedAtIso,
    };
  } catch {
    return fallback;
  }
}

export function saveLocalDeviceConfig(config: DeviceConfigRecord): void {
  persistKeyEverywhere(DEVICE_CONFIG_STORAGE_KEY, config);
}

export function isTabAllowedForDevice(
  mode: DeviceMode,
  tab: AppTabId | 'orders'
): boolean {
  if (mode === 'unrestricted') return true;
  if (tab === 'orders') {
    return mode === 'back_office' || mode === 'till' || mode === 'reception';
  }
  const meta = getDeviceModeMeta(mode);
  return meta.allowedTabs.includes(tab);
}

export function getDefaultTabForDeviceAndStaff(
  mode: DeviceMode,
  staff: StaffMember | null | undefined
): AppTabId {
  const priority: AppTabId[] =
    mode === 'kitchen'
      ? ['kitchen']
      : mode === 'bar'
        ? ['register', 'kitchen']
        : mode === 'reception'
          ? ['bnb', 'tables']
          : mode === 'back_office'
            ? ['admin', 'staff', 'inventory', 'qrmenu', 'menu', 'tables', 'bnb']
            : mode === 'waiter'
              ? ['register', 'tables']
              : mode === 'till'
                ? ['register', 'tables', 'delivery']
                : [
                    'register',
                    'kitchen',
                    'menu',
                    'delivery',
                    'bnb',
                    'inventory',
                    'staff',
                    'tables',
                    'qrmenu',
                    'admin',
                  ];

  if (staff) {
    for (const tab of priority) {
      if (isTabAllowedForDevice(mode, tab) && canStaffAccessTab(staff, tab)) {
        return tab;
      }
    }
    // Admin can always access Admin & Security to unlock or adjust a device
    if (staff.role === 'Admin') return 'admin';
  }
  return priority[0] ?? 'register';
}

export const PRIVILEGED_OVERRIDE_ROLES: StaffRole[] = [
  'Admin',
  'Manager',
  'Supervisor',
];

export function canPerformPrivilegedAction(
  staff: StaffMember | null | undefined,
  allowedRoles: StaffRole[] = PRIVILEGED_OVERRIDE_ROLES
): boolean {
  if (!staff) return false;
  return allowedRoles.includes(staff.role);
}
