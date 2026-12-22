import { StaffMember } from '../types/pos';
import { AppTabId } from './permissions';
import { persistKeyEverywhere } from './offlineDb';

export type AdminFunctionKey =
  | 'reports'
  | 'pricing'
  | 'buyer'
  | 'stock'
  | 'staff'
  | 'tables_areas'
  | 'menu_edit'
  | 'till'
  | 'bar'
  | 'bnb'
  | 'delivery'
  | 'cash_up'
  | 'settings';

export type AdminAccessLevel = 'none' | 'view' | 'manage' | 'operate' | 'approve';

export type AdminAccessMap = Record<AdminFunctionKey, AdminAccessLevel>;

export interface AdminUserAccessRecord {
  enabled: boolean;
  staffName: string;
  staffRole?: 'Admin' | 'Manager' | 'Supervisor';
  access: AdminAccessMap;
  updatedAtIso: string;
  updatedBy: string;
}

export interface AdminAccessStore {
  defaultProfile: AdminAccessMap;
  users: Record<string, AdminUserAccessRecord>;
  updatedAtIso: string;
  updatedBy: string;
}

export interface AdminFunctionMeta {
  key: AdminFunctionKey;
  label: string;
  description: string;
  group: 'Management' | 'Operations';
  allowedLevels: AdminAccessLevel[];
}

export const ADMIN_FUNCTION_META: AdminFunctionMeta[] = [
  {
    key: 'reports',
    label: 'Reports View',
    description: 'Sales analytics, order history, peak hours & exports',
    group: 'Management',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'pricing',
    label: 'Pricing View / Edit',
    description: 'Product prices, area/table QR % markups & reservation deposit rules',
    group: 'Management',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'buyer',
    label: 'Buyer / Purchasing',
    description: 'Suppliers, purchase requests, GRV receiving & goods returns',
    group: 'Management',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'stock',
    label: 'Stock',
    description: 'Ingredients, stock levels, recipes & wastage tracking',
    group: 'Management',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'staff',
    label: 'Staff',
    description: 'Staff accounts, roles, HR, contracts, roster & payroll',
    group: 'Management',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'tables_areas',
    label: 'Tables / Areas Add/Edit/Move',
    description: 'Floor areas, table layout editing, bookings & seating',
    group: 'Management',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'menu_edit',
    label: 'Menu Edit',
    description: 'Adding, editing, hiding & categorising menu items and specials',
    group: 'Management',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'till',
    label: 'Till',
    description: 'Register checkout, adding items, creating orders & taking payments',
    group: 'Operations',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'bar',
    label: 'Bar',
    description: 'Bar Bumper, Kitchen stations & bar drink operations',
    group: 'Operations',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'bnb',
    label: 'BnB / Rooms',
    description: 'Room bookings, check-in/out, folio charges & room service',
    group: 'Operations',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'delivery',
    label: 'Delivery',
    description: 'Creating delivery orders, dispatch & driver assignment',
    group: 'Operations',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'cash_up',
    label: 'Cash-Up',
    description: 'Shift cash-up submission, clearing staff & End Day lock',
    group: 'Operations',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
  {
    key: 'settings',
    label: 'Settings',
    description: 'Device Setup, QR Codes, Reservations Policy, Backup & Auto-Lock',
    group: 'Management',
    allowedLevels: ['none', 'view', 'manage', 'operate', 'approve'],
  },
];

export const ADMIN_ACCESS_LEVEL_META: Record<
  AdminAccessLevel,
  {
    label: string;
    shortLabel: string;
    description: string;
    activeClass: string;
    badgeClass: string;
  }
> = {
  none: {
    label: 'No Access',
    shortLabel: 'None',
    description: 'Hidden from menu and blocked.',
    activeClass: 'bg-red-700 text-white border-red-800',
    badgeClass: 'bg-red-100 text-red-800 border-red-300',
  },
  view: {
    label: 'View Only',
    shortLabel: 'View',
    description: 'Can view data only; action controls disabled.',
    activeClass: 'bg-amber-600 text-white border-amber-700',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  manage: {
    label: 'Manage / Edit',
    shortLabel: 'Manage',
    description: 'Setup, add, edit & configure records (no POS sales).',
    activeClass: 'bg-[#0B3D2E] text-[#C9A227] border-[#072A1F]',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  operate: {
    label: 'Operate / Sell',
    shortLabel: 'Operate',
    description: 'Full operational access including sales, orders & bookings.',
    activeClass: 'bg-[#16A34A] text-white border-[#15803D]',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
  },
  approve: {
    label: 'Approve',
    shortLabel: 'Approve',
    description: 'Includes Operate plus approvals, cancellations & refunds.',
    activeClass: 'bg-indigo-700 text-white border-indigo-800',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  },
};

export const ADMIN_ACCESS_LEVEL_ORDER: AdminAccessLevel[] = [
  'none',
  'view',
  'manage',
  'operate',
  'approve',
];

const LEVEL_RANK: Record<AdminAccessLevel, number> = {
  none: 0,
  view: 1,
  manage: 2,
  operate: 3,
  approve: 4,
};

export const VIEW_ONLY_BLOCK_MESSAGE = 'View only permission. Contact Developer.';

export type AdminDepartmentChoice = 'none' | 'view' | 'full';

export type AdminDepartmentKey =
  | 'till'
  | 'tables'
  | 'bnb'
  | 'delivery'
  | 'kitchen'
  | 'stock'
  | 'reports'
  | 'cash_up'
  | 'settings';

export interface AdminDepartmentMeta {
  id: AdminDepartmentKey;
  label: string;
  description: string;
  primaryKey: AdminFunctionKey;
  linkedKeys: AdminFunctionKey[];
}

export const ADMIN_DEPARTMENTS: AdminDepartmentMeta[] = [
  {
    id: 'till',
    label: 'Till',
    description: 'Register checkout, adding items, creating orders & taking payments',
    primaryKey: 'till',
    linkedKeys: ['till'],
  },
  {
    id: 'tables',
    label: 'Tables',
    description: 'Floor areas, table layout editing, bookings & seating',
    primaryKey: 'tables_areas',
    linkedKeys: ['tables_areas'],
  },
  {
    id: 'bnb',
    label: 'B&B',
    description: 'Room bookings, check-in/out, folio charges & room service',
    primaryKey: 'bnb',
    linkedKeys: ['bnb'],
  },
  {
    id: 'delivery',
    label: 'Delivery',
    description: 'Creating delivery orders, dispatch & driver assignment',
    primaryKey: 'delivery',
    linkedKeys: ['delivery'],
  },
  {
    id: 'kitchen',
    label: 'Kitchen',
    description: 'Kitchen & Bar display tickets, prep stages & bumping',
    primaryKey: 'bar',
    linkedKeys: ['bar'],
  },
  {
    id: 'stock',
    label: 'Stock',
    description: 'Ingredients, suppliers, recipes, purchasing, GRV & wastage',
    primaryKey: 'stock',
    linkedKeys: ['stock', 'buyer'],
  },
  {
    id: 'reports',
    label: 'Reports',
    description: 'Sales analytics, order history, peak hours & exports',
    primaryKey: 'reports',
    linkedKeys: ['reports'],
  },
  {
    id: 'cash_up',
    label: 'Cash-up',
    description: 'Shift cash-up submission, clearing staff & End Day lock',
    primaryKey: 'cash_up',
    linkedKeys: ['cash_up'],
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Device setup, menu/pricing, QR codes, reservations policy & backup',
    primaryKey: 'settings',
    linkedKeys: ['settings', 'menu_edit', 'pricing'],
  },
];

export const ADMIN_DEPARTMENT_CHOICES: Array<{
  id: AdminDepartmentChoice;
  label: string;
  description: string;
  activeClass: string;
  badgeClass: string;
}> = [
  {
    id: 'none',
    label: 'No Access',
    description: 'Cannot see department.',
    activeClass: 'bg-red-700 text-white border-red-800',
    badgeClass: 'bg-red-100 text-red-800 border-red-300',
  },
  {
    id: 'view',
    label: 'View Only',
    description: 'Can see/open & monitor, cannot sell, create, edit, delete, approve, refund or cash-up.',
    activeClass: 'bg-amber-600 text-white border-amber-700',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  {
    id: 'full',
    label: 'Full Access',
    description: 'Can see and operate normally.',
    activeClass: 'bg-[#16A34A] text-white border-[#15803D]',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
];

export function levelToDepartmentChoice(level: AdminAccessLevel): AdminDepartmentChoice {
  if (level === 'none') return 'none';
  if (level === 'view') return 'view';
  return 'full';
}

export function departmentChoiceToLevel(choice: AdminDepartmentChoice): AdminAccessLevel {
  if (choice === 'none') return 'none';
  if (choice === 'view') return 'view';
  return 'approve';
}

export function applyDepartmentChoice(
  map: AdminAccessMap,
  deptId: AdminDepartmentKey,
  choice: AdminDepartmentChoice
): AdminAccessMap {
  const meta = ADMIN_DEPARTMENTS.find((d) => d.id === deptId);
  if (!meta) return map;
  const lvl = departmentChoiceToLevel(choice);
  const next: AdminAccessMap = { ...map };
  meta.linkedKeys.forEach((k) => {
    next[k] = lvl;
  });
  return next;
}

export function getDepartmentChoiceLabel(choice: AdminDepartmentChoice): string {
  return ADMIN_DEPARTMENT_CHOICES.find((c) => c.id === choice)?.label ?? choice;
}

/**
 * Default Admin rule:
 * View Only for Till, Tables, B&B, Delivery, Kitchen (and Reports/Cash-up) until Developer changes it.
 * Staff/permission changes remain Developer-only.
 */
export const DEFAULT_ADMIN_FUNCTION_ACCESS: AdminAccessMap = {
  reports: 'view',
  pricing: 'approve',
  buyer: 'approve',
  stock: 'approve',
  staff: 'view',
  tables_areas: 'view',
  menu_edit: 'approve',
  till: 'view',
  bar: 'view',
  bnb: 'view',
  delivery: 'view',
  cash_up: 'view',
  settings: 'approve',
};

export const DEFAULT_MANAGER_FUNCTION_ACCESS: AdminAccessMap = {
  reports: 'view',
  pricing: 'view',
  buyer: 'view',
  stock: 'approve',
  staff: 'view',
  tables_areas: 'approve',
  menu_edit: 'view',
  till: 'approve',
  bar: 'approve',
  bnb: 'approve',
  delivery: 'approve',
  cash_up: 'approve',
  settings: 'view',
};

export const DEFAULT_SUPERVISOR_FUNCTION_ACCESS: AdminAccessMap = {
  reports: 'none',
  pricing: 'none',
  buyer: 'none',
  stock: 'none',
  staff: 'none',
  tables_areas: 'approve',
  menu_edit: 'none',
  till: 'approve',
  bar: 'approve',
  bnb: 'approve',
  delivery: 'approve',
  cash_up: 'approve',
  settings: 'view',
};

export const ADMIN_ACCESS_STORAGE_KEY = 'nps_admin_access_control_v1';

export function isControlledManagementRole(
  staff: StaffMember | null | undefined
): staff is StaffMember & { role: 'Admin' | 'Manager' | 'Supervisor' } {
  return Boolean(
    staff &&
      (staff.role === 'Admin' ||
        staff.role === 'Manager' ||
        staff.role === 'Supervisor')
  );
}

function isValidLevel(v: unknown): v is AdminAccessLevel {
  return (
    v === 'none' ||
    v === 'view' ||
    v === 'manage' ||
    v === 'operate' ||
    v === 'approve'
  );
}

export function getBaseProfileForRole(
  role: string | undefined,
  defaultProfile?: Partial<Record<string, unknown>> | null
): AdminAccessMap {
  if (role === 'Manager') return { ...DEFAULT_MANAGER_FUNCTION_ACCESS };
  if (role === 'Supervisor') return { ...DEFAULT_SUPERVISOR_FUNCTION_ACCESS };
  return normalizeAdminAccessMap(defaultProfile, DEFAULT_ADMIN_FUNCTION_ACCESS);
}

export function normalizeAdminAccessMap(
  raw?: Partial<Record<string, unknown>> | null,
  base: AdminAccessMap = DEFAULT_ADMIN_FUNCTION_ACCESS
): AdminAccessMap {
  const next: AdminAccessMap = { ...base };
  if (!raw || typeof raw !== 'object') return next;
  // Backward compatibility with v1 key `tables` -> `tables_areas`
  if (raw.tables_areas === undefined && isValidLevel(raw.tables)) {
    next.tables_areas = raw.tables;
  }
  (Object.keys(DEFAULT_ADMIN_FUNCTION_ACCESS) as AdminFunctionKey[]).forEach((k) => {
    const val = raw[k];
    if (isValidLevel(val)) {
      next[k] = val;
    }
  });
  return next;
}

export function createDefaultAdminAccessStore(): AdminAccessStore {
  return {
    defaultProfile: { ...DEFAULT_ADMIN_FUNCTION_ACCESS },
    users: {},
    updatedAtIso: new Date().toISOString(),
    updatedBy: 'System',
  };
}

export function parseAdminAccessStoreJson(raw: string | null | undefined): AdminAccessStore | null {
  if (!raw) return null;
  const fallback = createDefaultAdminAccessStore();
  try {
    const parsed = JSON.parse(raw) as Partial<AdminAccessStore>;
    const users: Record<string, AdminUserAccessRecord> = {};
    if (parsed.users && typeof parsed.users === 'object') {
      Object.entries(parsed.users).forEach(([id, entry]) => {
        if (entry && typeof entry === 'object') {
          const validRole =
            entry.staffRole === 'Manager' ||
            entry.staffRole === 'Admin' ||
            entry.staffRole === 'Supervisor'
              ? entry.staffRole
              : undefined;
          users[id] = {
            enabled: entry.enabled !== false,
            staffName: typeof entry.staffName === 'string' ? entry.staffName : id,
            staffRole: validRole,
            access: normalizeAdminAccessMap(
              entry.access as Partial<Record<string, unknown>>,
              getBaseProfileForRole(validRole)
            ),
            updatedAtIso:
              typeof entry.updatedAtIso === 'string'
                ? entry.updatedAtIso
                : fallback.updatedAtIso,
            updatedBy:
              typeof entry.updatedBy === 'string' ? entry.updatedBy : 'Developer',
          };
        }
      });
    }
    return {
      defaultProfile: normalizeAdminAccessMap(
        parsed.defaultProfile as Partial<Record<string, unknown>>
      ),
      users,
      updatedAtIso:
        typeof parsed.updatedAtIso === 'string'
          ? parsed.updatedAtIso
          : fallback.updatedAtIso,
      updatedBy:
        typeof parsed.updatedBy === 'string' ? parsed.updatedBy : 'System',
    };
  } catch {
    return null;
  }
}

export function readAdminAccessStore(): AdminAccessStore {
  const fallback = createDefaultAdminAccessStore();
  try {
    const parsed = parseAdminAccessStoreJson(
      localStorage.getItem(ADMIN_ACCESS_STORAGE_KEY)
    );
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveAdminAccessStore(store: AdminAccessStore): void {
  persistKeyEverywhere(ADMIN_ACCESS_STORAGE_KEY, store);
}

export function adminLevelAtLeast(
  actual: AdminAccessLevel,
  required: AdminAccessLevel
): boolean {
  return LEVEL_RANK[actual] >= LEVEL_RANK[required];
}

export function getEffectiveAdminAccess(
  store: AdminAccessStore,
  staff: StaffMember | null | undefined
): { enabled: boolean; access: AdminAccessMap; isCustom: boolean } | null {
  if (!isControlledManagementRole(staff)) return null;
  const baseProfile = getBaseProfileForRole(staff.role, store.defaultProfile);
  const userEntry = store.users[staff.id];
  if (userEntry) {
    return {
      enabled: userEntry.enabled,
      access: normalizeAdminAccessMap(
        userEntry.access as Partial<Record<string, unknown>>,
        baseProfile
      ),
      isCustom: true,
    };
  }
  return {
    enabled: true,
    access: baseProfile,
    isCustom: false,
  };
}

export function getAdminFunctionLevel(
  store: AdminAccessStore,
  staff: StaffMember | null | undefined,
  fnKey: AdminFunctionKey
): AdminAccessLevel {
  const effective = getEffectiveAdminAccess(store, staff);
  if (!effective) return 'approve'; // Non-Admin/Manager roles controlled by role permissions
  if (!effective.enabled) return 'none';
  return effective.access[fnKey];
}

export function mapTabToAdminFunction(
  tab: AppTabId | 'orders'
): AdminFunctionKey | null {
  switch (tab) {
    case 'register':
      return 'till';
    case 'tables':
      return 'tables_areas';
    case 'kitchen':
      return 'bar';
    case 'bnb':
      return 'bnb';
    case 'delivery':
      return 'delivery';
    case 'orders':
      return 'reports';
    case 'inventory':
      return 'stock';
    case 'menu':
      return 'menu_edit';
    case 'staff':
      return 'staff';
    case 'qrmenu':
    case 'admin':
      return 'settings';
    default:
      return null;
  }
}

export function isAdminTabVisible(
  store: AdminAccessStore,
  staff: StaffMember | null | undefined,
  tab: AppTabId | 'orders'
): boolean {
  if (!isControlledManagementRole(staff)) return true;
  if (tab === 'inventory') {
    return (
      getAdminFunctionLevel(store, staff, 'stock') !== 'none' ||
      getAdminFunctionLevel(store, staff, 'buyer') !== 'none'
    );
  }
  if (tab === 'menu') {
    return (
      getAdminFunctionLevel(store, staff, 'menu_edit') !== 'none' ||
      getAdminFunctionLevel(store, staff, 'pricing') !== 'none'
    );
  }
  if (tab === 'orders') {
    return (
      getAdminFunctionLevel(store, staff, 'reports') !== 'none' ||
      getAdminFunctionLevel(store, staff, 'cash_up') !== 'none'
    );
  }
  if (tab === 'qrmenu') {
    return (
      getAdminFunctionLevel(store, staff, 'settings') !== 'none' ||
      getAdminFunctionLevel(store, staff, 'pricing') !== 'none'
    );
  }
  const fnKey = mapTabToAdminFunction(tab);
  if (!fnKey) return true;
  return getAdminFunctionLevel(store, staff, fnKey) !== 'none';
}

export function getAdminFunctionLabel(key: AdminFunctionKey): string {
  return ADMIN_FUNCTION_META.find((m) => m.key === key)?.label ?? key;
}

export function getAdminLevelLabel(level: AdminAccessLevel): string {
  return ADMIN_ACCESS_LEVEL_META[level]?.label ?? level;
}
