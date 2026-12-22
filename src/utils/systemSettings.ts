import { DeviceMode, StaffRole } from '../types/pos';
import { persistKeyEverywhere } from './offlineDb';

export const SUPPORT_DETAILS_KEY = 'nps_summerbreeze_support_details_v1';
export const AUTO_LOCK_SETTINGS_KEY = 'nps_summerbreeze_autolock_v1';
export const SPLASH_DURATION_KEY = 'nps_summerbreeze_splash_duration_v1';
export const CUSTOM_TECH_LOGO_KEY = 'nps_majinda_tech_logo_v1';

export type SplashDurationSeconds = 10 | 15;
export const SPLASH_DURATION_OPTIONS: SplashDurationSeconds[] = [10, 15];
export const DEFAULT_SPLASH_DURATION_SECONDS: SplashDurationSeconds = 10;

export interface SupportDetails {
  companyName: string;
  phone: string;
  email: string;
  website: string;
}

export const DEFAULT_SUPPORT_DETAILS: SupportDetails = {
  companyName: 'Majinda Tech',
  phone: '+27 61 887 2496',
  email: 'support@majindatech.co.za',
  website: 'https://majindatech.co.za',
};

export type AutoLockDeviceKey =
  | 'till'
  | 'bar'
  | 'waiter'
  | 'reception'
  | 'back_office';

export type AutoLockSettings = Record<AutoLockDeviceKey, number>; // seconds, 0 = Off

export const AUTO_LOCK_DEVICES: Array<{
  key: AutoLockDeviceKey;
  label: string;
  description: string;
}> = [
  { key: 'till', label: 'Till', description: 'Main POS register & checkout' },
  { key: 'bar', label: 'Bar', description: 'Bar till & bar station' },
  { key: 'waiter', label: 'Waiter Tablet', description: 'Tableside ordering tablets' },
  { key: 'reception', label: 'Reception', description: 'BNB rooms & front desk' },
  { key: 'back_office', label: 'Back Office', description: 'Admin, reports, stock & HR' },
];

export const AUTO_LOCK_PRESETS: Array<{ label: string; seconds: number }> = [
  { label: 'Off', seconds: 0 },
  { label: '5 sec', seconds: 5 },
  { label: '10 sec', seconds: 10 },
  { label: '30 sec', seconds: 30 },
  { label: '1 min', seconds: 60 },
  { label: '2 min', seconds: 120 },
  { label: '5 min', seconds: 300 },
];

export const DEFAULT_AUTO_LOCK_SETTINGS: AutoLockSettings = {
  till: 0,
  bar: 0,
  waiter: 0,
  reception: 0,
  back_office: 0,
};

export function readSupportDetails(): SupportDetails {
  try {
    const raw = localStorage.getItem(SUPPORT_DETAILS_KEY);
    if (!raw) return DEFAULT_SUPPORT_DETAILS;
    const parsed = JSON.parse(raw) as Partial<SupportDetails>;
    return {
      companyName:
        typeof parsed.companyName === 'string' && parsed.companyName.trim()
          ? parsed.companyName.trim().slice(0, 60)
          : DEFAULT_SUPPORT_DETAILS.companyName,
      phone:
        typeof parsed.phone === 'string'
          ? parsed.phone.trim().slice(0, 40)
          : DEFAULT_SUPPORT_DETAILS.phone,
      email:
        typeof parsed.email === 'string'
          ? parsed.email.trim().slice(0, 120)
          : DEFAULT_SUPPORT_DETAILS.email,
      website:
        typeof parsed.website === 'string'
          ? parsed.website.trim().slice(0, 160)
          : DEFAULT_SUPPORT_DETAILS.website,
    };
  } catch {
    return DEFAULT_SUPPORT_DETAILS;
  }
}

export function saveSupportDetails(details: SupportDetails): void {
  persistKeyEverywhere(SUPPORT_DETAILS_KEY, details);
}

export function normalizeSafeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return '';
}

export function readAutoLockSettings(): AutoLockSettings {
  try {
    const raw = localStorage.getItem(AUTO_LOCK_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_AUTO_LOCK_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AutoLockSettings>;
    const clean = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n <= 86400 ? Math.floor(n) : 0;
    };
    return {
      till: clean(parsed.till),
      bar: clean(parsed.bar),
      waiter: clean(parsed.waiter),
      reception: clean(parsed.reception),
      back_office: clean(parsed.back_office),
    };
  } catch {
    return { ...DEFAULT_AUTO_LOCK_SETTINGS };
  }
}

export function saveAutoLockSettings(settings: AutoLockSettings): void {
  persistKeyEverywhere(AUTO_LOCK_SETTINGS_KEY, settings);
}

export function resolveAutoLockDeviceKey(
  mode: DeviceMode,
  role?: StaffRole
): AutoLockDeviceKey | null {
  if (mode === 'till') return 'till';
  if (mode === 'bar') return 'bar';
  if (mode === 'waiter') return 'waiter';
  if (mode === 'reception') return 'reception';
  if (mode === 'back_office') return 'back_office';
  if (mode === 'kitchen') return null;

  // Unrestricted terminal maps by signed-in role
  if (role === 'Barman') return 'bar';
  if (role === 'Waiter') return 'waiter';
  if (role === 'Reception') return 'reception';
  if (role === 'Admin' || role === 'Manager' || role === 'HR' || role === 'Buyer') {
    return 'back_office';
  }
  return 'till';
}

export function formatAutoLockDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return 'Off';
  if (seconds < 60) return `${seconds} sec`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem === 0 ? `${mins} min` : `${mins}m ${rem}s`;
}

export function readCustomTechLogo(): string {
  try {
    return localStorage.getItem(CUSTOM_TECH_LOGO_KEY) || '';
  } catch {
    return '';
  }
}

export function readSplashDurationSeconds(): SplashDurationSeconds {
  try {
    const raw = localStorage.getItem(SPLASH_DURATION_KEY);
    return raw === '15' ? 15 : DEFAULT_SPLASH_DURATION_SECONDS;
  } catch {
    return DEFAULT_SPLASH_DURATION_SECONDS;
  }
}

export function saveSplashDurationSeconds(seconds: SplashDurationSeconds): void {
  persistKeyEverywhere(SPLASH_DURATION_KEY, String(seconds === 15 ? 15 : 10));
}

