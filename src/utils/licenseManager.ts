import {
  LicenseDeviceType,
  LicenseEvaluation,
  LicenseModuleType,
  LicensePlan,
  LicenseRecord,
  LicenseStatus,
} from '../types/pos';
import { hashStaffPin } from './pinHash';
import { persistKeyEverywhere } from './offlineDb';

export const LICENSE_STORAGE_KEY = 'nps_summerbreeze_license_v1';
export const LICENSE_REGISTRY_STORAGE_KEY = 'nps_summerbreeze_license_registry_v1';

// Separate Developer Console passcode hash (prototype: MAJINDA-DEV-2026)
export const DEV_LICENSE_PASSCODE_HASH = hashStaffPin('MAJINDA-DEV-2026');

export const ALL_LICENSE_DEVICES: LicenseDeviceType[] = [
  'Back Office',
  'Till',
  'Bar',
  'Waiter Tablet',
];

export const ALL_LICENSE_MODULES: LicenseModuleType[] = [
  'Restaurant',
  'Bar',
  'Rooms',
  'Stock',
  'Reports',
];

export const GRACE_PERIOD_DAYS = 7;

export function toDateInputString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateString(baseDateStr: string, days: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return toDateInputString(dt);
}

export function parseLocalDateStart(dateStr: string): Date {
  const [y, m, d] = (dateStr || toDateInputString()).split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function createDefaultLicense(): LicenseRecord {
  const today = toDateInputString();
  const oneYearLater = addDaysToDateString(today, 365);
  return {
    businessName: 'NPS SUMMERBREEZE',
    licenseKey: `NPS-ANN-${oneYearLater.replace(/-/g, '')}-BREE`,
    plan: 'Annual',
    startDate: today,
    expiryDate: oneYearLater,
    suspended: false,
    devicesAllowed: [...ALL_LICENSE_DEVICES],
    modulesAllowed: [...ALL_LICENSE_MODULES],
    activatedAtIso: new Date().toISOString(),
    updatedBy: 'System',
  };
}

export function computeLicenseEvaluation(
  license: LicenseRecord,
  now: Date = new Date()
): LicenseEvaluation {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const expiryStart = parseLocalDateStart(license.expiryDate);
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysRemaining = Math.round((expiryStart.getTime() - todayStart.getTime()) / msPerDay);

  if (license.suspended) {
    return {
      status: 'Suspended',
      daysRemaining,
      graceDaysLeft: 0,
      warningLevel: 'suspended',
      isBlocked: true,
      isGrace: false,
      isWarning: true,
    };
  }

  if (daysRemaining >= 0) {
    let warningLevel: LicenseEvaluation['warningLevel'] = 'none';
    if (daysRemaining <= 1) warningLevel = '1d';
    else if (daysRemaining <= 7) warningLevel = '7d';
    else if (daysRemaining <= 14) warningLevel = '14d';

    return {
      status: 'Active',
      daysRemaining,
      graceDaysLeft: 0,
      warningLevel,
      isBlocked: false,
      isGrace: false,
      isWarning: warningLevel !== 'none',
    };
  }

  const daysPastExpiry = Math.abs(daysRemaining);
  if (daysPastExpiry <= GRACE_PERIOD_DAYS) {
    return {
      status: 'Grace',
      daysRemaining,
      graceDaysLeft: GRACE_PERIOD_DAYS - daysPastExpiry,
      warningLevel: 'grace',
      isBlocked: false,
      isGrace: true,
      isWarning: true,
    };
  }

  return {
    status: 'Expired',
    daysRemaining,
    graceDaysLeft: 0,
    warningLevel: 'expired',
    isBlocked: true,
    isGrace: false,
    isWarning: true,
  };
}

export function readLicenseState(): LicenseRecord {
  try {
    const raw = localStorage.getItem(LICENSE_STORAGE_KEY);
    if (!raw) {
      const def = createDefaultLicense();
      persistKeyEverywhere(LICENSE_STORAGE_KEY, def);
      return def;
    }
    const parsed = JSON.parse(raw) as Partial<LicenseRecord>;
    if (!parsed.licenseKey || !parsed.expiryDate) {
      const def = createDefaultLicense();
      persistKeyEverywhere(LICENSE_STORAGE_KEY, def);
      return def;
    }
    return {
      businessName: parsed.businessName || 'NPS SUMMERBREEZE',
      licenseKey: parsed.licenseKey,
      plan: (['Trial', 'Monthly', 'Annual'].includes(String(parsed.plan))
        ? parsed.plan
        : 'Annual') as LicensePlan,
      startDate: parsed.startDate || toDateInputString(),
      expiryDate: parsed.expiryDate,
      suspended: Boolean(parsed.suspended),
      devicesAllowed:
        Array.isArray(parsed.devicesAllowed) && parsed.devicesAllowed.length > 0
          ? parsed.devicesAllowed
          : [...ALL_LICENSE_DEVICES],
      modulesAllowed:
        Array.isArray(parsed.modulesAllowed) && parsed.modulesAllowed.length > 0
          ? parsed.modulesAllowed
          : [...ALL_LICENSE_MODULES],
      activatedAtIso: parsed.activatedAtIso || new Date().toISOString(),
      updatedBy: parsed.updatedBy,
    };
  } catch {
    return createDefaultLicense();
  }
}

export function saveLicenseState(record: LicenseRecord): void {
  persistKeyEverywhere(LICENSE_STORAGE_KEY, record);
}

export function readLicenseRegistry(): LicenseRecord[] {
  try {
    const raw = localStorage.getItem(LICENSE_REGISTRY_STORAGE_KEY);
    if (!raw) return getBuiltInPrototypeKeys();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? (parsed as LicenseRecord[])
      : getBuiltInPrototypeKeys();
  } catch {
    return getBuiltInPrototypeKeys();
  }
}

export function saveLicenseRegistry(records: LicenseRecord[]): void {
  persistKeyEverywhere(LICENSE_REGISTRY_STORAGE_KEY, records);
}

export function generateLicenseKey(plan: LicensePlan, expiryDate: string): string {
  const planCode = plan === 'Trial' ? 'TRI' : plan === 'Monthly' ? 'MON' : 'ANN';
  const datePart = (expiryDate || toDateInputString()).replace(/-/g, '').slice(0, 8);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `NPS-${planCode}-${datePart}-${suffix}`;
}

export function getBuiltInPrototypeKeys(): LicenseRecord[] {
  const today = toDateInputString();
  return [
    {
      businessName: 'NPS SUMMERBREEZE',
      licenseKey: 'NPS-ANN-RENEW-2027',
      plan: 'Annual',
      startDate: today,
      expiryDate: addDaysToDateString(today, 365),
      suspended: false,
      devicesAllowed: [...ALL_LICENSE_DEVICES],
      modulesAllowed: [...ALL_LICENSE_MODULES],
      activatedAtIso: new Date().toISOString(),
      updatedBy: 'Developer Prototype',
    },
    {
      businessName: 'NPS SUMMERBREEZE',
      licenseKey: 'NPS-MON-TEST-0030',
      plan: 'Monthly',
      startDate: today,
      expiryDate: addDaysToDateString(today, 30),
      suspended: false,
      devicesAllowed: [...ALL_LICENSE_DEVICES],
      modulesAllowed: [...ALL_LICENSE_MODULES],
      activatedAtIso: new Date().toISOString(),
      updatedBy: 'Developer Prototype',
    },
    {
      businessName: 'NPS SUMMERBREEZE',
      licenseKey: 'NPS-TRI-TEST-0014',
      plan: 'Trial',
      startDate: today,
      expiryDate: addDaysToDateString(today, 14),
      suspended: false,
      devicesAllowed: ['Back Office', 'Till', 'Bar'],
      modulesAllowed: ['Restaurant', 'Bar', 'Reports'],
      activatedAtIso: new Date().toISOString(),
      updatedBy: 'Developer Prototype',
    },
    {
      businessName: 'NPS SUMMERBREEZE',
      licenseKey: 'NPS-GRACE-TEST-003',
      plan: 'Monthly',
      startDate: addDaysToDateString(today, -33),
      expiryDate: addDaysToDateString(today, -3),
      suspended: false,
      devicesAllowed: [...ALL_LICENSE_DEVICES],
      modulesAllowed: [...ALL_LICENSE_MODULES],
      activatedAtIso: new Date().toISOString(),
      updatedBy: 'Developer Prototype',
    },
    {
      businessName: 'NPS SUMMERBREEZE',
      licenseKey: 'NPS-EXPIRED-TEST-10',
      plan: 'Monthly',
      startDate: addDaysToDateString(today, -40),
      expiryDate: addDaysToDateString(today, -10),
      suspended: false,
      devicesAllowed: [...ALL_LICENSE_DEVICES],
      modulesAllowed: [...ALL_LICENSE_MODULES],
      activatedAtIso: new Date().toISOString(),
      updatedBy: 'Developer Prototype',
    },
  ];
}

export function resolveLicenseKey(
  rawKey: string,
  registry: LicenseRecord[]
): LicenseRecord | null {
  const clean = rawKey.trim().toUpperCase();
  if (!clean) return null;

  // 1. Check developer-issued registry first
  const fromRegistry = registry.find((r) => r.licenseKey.toUpperCase() === clean);
  if (fromRegistry) {
    return {
      ...fromRegistry,
      activatedAtIso: new Date().toISOString(),
    };
  }

  // 2. Check built-in prototype keys
  const builtIn = getBuiltInPrototypeKeys().find(
    (r) => r.licenseKey.toUpperCase() === clean
  );
  if (builtIn) {
    return {
      ...builtIn,
      activatedAtIso: new Date().toISOString(),
    };
  }

  // 3. Support deterministic prototype format: NPS-(TRI|MON|ANN)-YYYYMMDD-XXXX
  const match = clean.match(/^NPS-(TRI|MON|ANN)-(\d{4})(\d{2})(\d{2})-([A-Z0-9]{4})$/);
  if (match) {
    const [, planCode, yyyy, mm, dd] = match;
    const plan: LicensePlan =
      planCode === 'TRI' ? 'Trial' : planCode === 'MON' ? 'Monthly' : 'Annual';
    const expiryDate = `${yyyy}-${mm}-${dd}`;
    const dt = parseLocalDateStart(expiryDate);
    if (!Number.isNaN(dt.getTime())) {
      return {
        businessName: 'NPS SUMMERBREEZE',
        licenseKey: clean,
        plan,
        startDate: toDateInputString(),
        expiryDate,
        suspended: false,
        devicesAllowed: [...ALL_LICENSE_DEVICES],
        modulesAllowed: [...ALL_LICENSE_MODULES],
        activatedAtIso: new Date().toISOString(),
        updatedBy: 'Key Activation',
      };
    }
  }

  return null;
}

export function getStatusBadgeStyle(status: LicenseStatus): string {
  switch (status) {
    case 'Active':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    case 'Grace':
      return 'bg-amber-100 text-amber-900 border-amber-400';
    case 'Expired':
      return 'bg-red-100 text-red-800 border-red-300';
    case 'Suspended':
      return 'bg-rose-100 text-rose-900 border-rose-400';
  }
}

export function verifyDeveloperPasscode(input: string): boolean {
  return hashStaffPin(input.trim()) === DEV_LICENSE_PASSCODE_HASH;
}
