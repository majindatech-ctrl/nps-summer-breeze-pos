import { DeviceMode, LicenseModuleType } from '../types/pos';
import { hashStaffPin } from './pinHash';
import { persistKeyEverywhere } from './offlineDb';

export const DEV_SYSTEM_CONFIG_KEY = 'nps_dev_system_config_v1';
export const DEV_NETWORK_CONFIG_KEY = 'nps_dev_network_config_v1';
export const DEV_PRINTERS_KEY = 'nps_dev_printers_v1';
export const DEV_SCREENS_KEY = 'nps_dev_screens_v1';
export const DEV_MASTER_KEY_STORAGE_KEY = 'nps_dev_master_recovery_v1';
export const DEV_LAYOUT_ROUTING_KEY = 'nps_dev_layout_routing_v1';

export interface CurrencyOption {
  code: string;
  symbol: string;
  label: string;
}

export const CURRENCY_OPTIONS: CurrencyOption[] = [
  { code: 'ZAR', symbol: 'R', label: 'South African Rand (R / ZAR)' },
  { code: 'USD', symbol: '$', label: 'US Dollar ($ / USD)' },
  { code: 'EUR', symbol: '€', label: 'Euro (€ / EUR)' },
  { code: 'GBP', symbol: '£', label: 'British Pound (£ / GBP)' },
];

export const LANGUAGE_OPTIONS = [
  { code: 'en-ZA', label: 'English (South Africa)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'af-ZA', label: 'Afrikaans' },
  { code: 'xh-ZA', label: 'isiXhosa' },
  { code: 'zu-ZA', label: 'isiZulu' },
];

export const TIMEZONE_OPTIONS = [
  'Africa/Johannesburg',
  'Africa/Cape_Town',
  'UTC',
  'Europe/London',
  'America/New_York',
];

export interface DevSystemConfig {
  currencyCode: string;
  currencySymbol: string;
  timezone: string;
  address: string;
  geoLat: string;
  geoLng: string;
  language: string;
  enabledFunctions: Record<LicenseModuleType | 'QR Menu' | 'Delivery', boolean>;
}

export const DEFAULT_DEV_SYSTEM_CONFIG: DevSystemConfig = {
  currencyCode: 'ZAR',
  currencySymbol: 'R',
  timezone: 'Africa/Johannesburg',
  address: '7, 11th Avenue, Summerstrand, Gqeberha',
  geoLat: '-33.9844',
  geoLng: '25.6626',
  language: 'en-ZA',
  enabledFunctions: {
    Restaurant: true,
    Bar: true,
    Rooms: true,
    Stock: true,
    Reports: true,
    'QR Menu': true,
    Delivery: true,
  },
};

export interface DevNetworkConfig {
  serverIp: string;
  cloudAddress: string;
  lastTestStatus: 'untested' | 'ok' | 'fail';
  lastTestAtIso?: string;
  lastTestLatencyMs?: number;
}

export const DEFAULT_DEV_NETWORK_CONFIG: DevNetworkConfig = {
  serverIp: '192.168.1.50:3000',
  cloudAddress: 'firestore://ai-studio-de7aec14-a55b-41e7-acaf-cc0efa8a8664',
  lastTestStatus: 'untested',
};

export type PrinterRole = 'receipt' | 'kitchen' | 'bar';
export type PrinterConnection = 'usb' | 'network';
export type PrinterPaperSize = '58mm' | '80mm' | 'A4';

export interface DevPrinterConfig {
  id: string;
  name: string;
  role: PrinterRole;
  connection: PrinterConnection;
  ipAddress: string;
  port: string;
  paperSize: PrinterPaperSize;
  departmentArea: string;
  copies: number;
  autoPrintOrder: boolean;
  autoPrintBill: boolean;
  lastTestPrintIso?: string;
}

export const DEFAULT_DEV_PRINTERS: DevPrinterConfig[] = [
  {
    id: 'prt_receipt_1',
    name: 'Main Till Receipt Printer',
    role: 'receipt',
    connection: 'usb',
    ipAddress: 'USB001',
    port: '',
    paperSize: '80mm',
    departmentArea: 'All',
    copies: 1,
    autoPrintOrder: false,
    autoPrintBill: true,
  },
  {
    id: 'prt_kitchen_1',
    name: 'Kitchen Pass Printer',
    role: 'kitchen',
    connection: 'network',
    ipAddress: '192.168.1.120',
    port: '9100',
    paperSize: '80mm',
    departmentArea: 'Kitchen',
    copies: 1,
    autoPrintOrder: true,
    autoPrintBill: false,
  },
  {
    id: 'prt_bar_1',
    name: 'Bar Order Printer',
    role: 'bar',
    connection: 'network',
    ipAddress: '192.168.1.121',
    port: '9100',
    paperSize: '80mm',
    departmentArea: 'Bar',
    copies: 1,
    autoPrintOrder: true,
    autoPrintBill: false,
  },
];

export type ScreenType =
  | 'main_till'
  | 'customer_display'
  | 'kitchen_display'
  | 'bar_display';

export interface DevScreenConfig {
  id: string;
  name: string;
  type: ScreenType;
  deviceMode: DeviceMode;
  enabled: boolean;
  showItems: boolean;
  showTotal: boolean;
  showPayment: boolean;
}

export const DEFAULT_DEV_SCREENS: DevScreenConfig[] = [
  {
    id: 'scr_main_till',
    name: 'Main Till Screen',
    type: 'main_till',
    deviceMode: 'till',
    enabled: true,
    showItems: true,
    showTotal: true,
    showPayment: true,
  },
  {
    id: 'scr_customer_dual',
    name: 'Customer Double Screen',
    type: 'customer_display',
    deviceMode: 'till',
    enabled: true,
    showItems: true,
    showTotal: true,
    showPayment: true,
  },
  {
    id: 'scr_kitchen',
    name: 'Kitchen Display (KDS)',
    type: 'kitchen_display',
    deviceMode: 'kitchen',
    enabled: true,
    showItems: true,
    showTotal: false,
    showPayment: false,
  },
  {
    id: 'scr_bar',
    name: 'Bar Display (BDS)',
    type: 'bar_display',
    deviceMode: 'bar',
    enabled: true,
    showItems: true,
    showTotal: false,
    showPayment: false,
  },
];

export interface MasterRecoveryState {
  keyHash: string;
  generatedAtIso: string;
  last4: string;
}

export type DepartmentRouting = 'kitchen' | 'bar' | 'both';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function readDevSystemConfig(): DevSystemConfig {
  const saved = readJson<Partial<DevSystemConfig>>(DEV_SYSTEM_CONFIG_KEY, {});
  return {
    ...DEFAULT_DEV_SYSTEM_CONFIG,
    ...saved,
    enabledFunctions: {
      ...DEFAULT_DEV_SYSTEM_CONFIG.enabledFunctions,
      ...(saved.enabledFunctions || {}),
    },
  };
}

export function saveDevSystemConfig(next: DevSystemConfig): void {
  persistKeyEverywhere(DEV_SYSTEM_CONFIG_KEY, next);
}

export function readDevNetworkConfig(): DevNetworkConfig {
  return {
    ...DEFAULT_DEV_NETWORK_CONFIG,
    ...readJson<Partial<DevNetworkConfig>>(DEV_NETWORK_CONFIG_KEY, {}),
  };
}

export function saveDevNetworkConfig(next: DevNetworkConfig): void {
  persistKeyEverywhere(DEV_NETWORK_CONFIG_KEY, next);
}

export function readDevPrinters(): DevPrinterConfig[] {
  const saved = readJson<DevPrinterConfig[] | null>(DEV_PRINTERS_KEY, null);
  return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_DEV_PRINTERS;
}

export function saveDevPrinters(next: DevPrinterConfig[]): void {
  persistKeyEverywhere(DEV_PRINTERS_KEY, next);
}

export function readDevScreens(): DevScreenConfig[] {
  const saved = readJson<DevScreenConfig[] | null>(DEV_SCREENS_KEY, null);
  return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_DEV_SCREENS;
}

export function saveDevScreens(next: DevScreenConfig[]): void {
  persistKeyEverywhere(DEV_SCREENS_KEY, next);
}

export function readAreaRoutingMap(): Record<string, DepartmentRouting> {
  return readJson<Record<string, DepartmentRouting>>(DEV_LAYOUT_ROUTING_KEY, {});
}

export function saveAreaRoutingMap(next: Record<string, DepartmentRouting>): void {
  persistKeyEverywhere(DEV_LAYOUT_ROUTING_KEY, next);
}

export function readMasterRecoveryState(): MasterRecoveryState | null {
  const saved = readJson<Partial<MasterRecoveryState> | null>(
    DEV_MASTER_KEY_STORAGE_KEY,
    null
  );
  if (
    saved &&
    typeof saved.keyHash === 'string' &&
    saved.keyHash &&
    typeof saved.generatedAtIso === 'string' &&
    typeof saved.last4 === 'string'
  ) {
    return saved as MasterRecoveryState;
  }
  return null;
}

export function generateMasterRecoveryKey(): {
  plainKeyOnce: string;
  state: MasterRecoveryState;
} {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  const plainKeyOnce = `MSTR-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(
    8,
    12
  )}-${chars.slice(12, 16)}`;
  const state: MasterRecoveryState = {
    keyHash: hashStaffPin(plainKeyOnce),
    generatedAtIso: new Date().toISOString(),
    last4: chars.slice(12, 16),
  };
  persistKeyEverywhere(DEV_MASTER_KEY_STORAGE_KEY, state);
  return { plainKeyOnce, state };
}

export function verifyMasterRecoveryKeyForRecovery(input: string): boolean {
  const saved = readMasterRecoveryState();
  if (!saved) return false;
  const clean = input.trim().toUpperCase();
  if (!clean) return false;
  return hashStaffPin(clean) === saved.keyHash;
}

export function downloadDeveloperConfigBackup(): void {
  const snapshot: Record<string, unknown> = {
    exportedAtIso: new Date().toISOString(),
    type: 'nps_developer_config_backup',
    system: readDevSystemConfig(),
    network: readDevNetworkConfig(),
    printers: readDevPrinters(),
    screens: readDevScreens(),
    areaRouting: readAreaRoutingMap(),
    masterKeyMeta: readMasterRecoveryState()
      ? {
          generatedAtIso: readMasterRecoveryState()?.generatedAtIso,
          last4: readMasterRecoveryState()?.last4,
        }
      : null,
  };
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nps-developer-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
