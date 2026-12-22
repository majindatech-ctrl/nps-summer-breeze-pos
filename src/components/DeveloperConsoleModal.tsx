import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  PauseCircle,
  Phone,
  Play,
  PlayCircle,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  AuditActionType,
  AuditLogEntry,
  LicenseDeviceType,
  LicenseModuleType,
  LicensePlan,
  LicenseRecord,
} from '../types/pos';
import {
  addDaysToDateString,
  ALL_LICENSE_DEVICES,
  ALL_LICENSE_MODULES,
  computeLicenseEvaluation,
  generateLicenseKey,
  getBuiltInPrototypeKeys,
  getStatusBadgeStyle,
  toDateInputString,
} from '../utils/licenseManager';
import {
  DEV_SESSION_TIMEOUT_MS,
  readDeveloperAuth,
  updateDeveloperCredentials,
  verifyDeveloperCredentials,
} from '../utils/developerAuth';
import {
  BnbRoom,
  DeviceConfigRecord,
  DeviceMode,
  FloorAreaConfig,
  RestaurantTable,
  StaffMember,
} from '../types/pos';
import {
  AdminAccessStore,
  readAdminAccessStore,
} from '../utils/adminAccessControl';
import {
  downloadFullSystemBackup,
  parseAndApplyFullBackup,
} from '../utils/offlineDb';
import {
  CUSTOM_TECH_LOGO_KEY,
  SPLASH_DURATION_OPTIONS,
  SplashDurationSeconds,
  SupportDetails,
} from '../utils/systemSettings';
import {
  DepartmentRouting,
  DevNetworkConfig,
  DevPrinterConfig,
  DevScreenConfig,
  DevSystemConfig,
  readAreaRoutingMap,
  readDevNetworkConfig,
  readDevPrinters,
  readDevScreens,
  readDevSystemConfig,
  saveAreaRoutingMap,
  saveDevNetworkConfig,
  saveDevPrinters,
  saveDevScreens,
  saveDevSystemConfig,
} from '../utils/developerSystemConfig';
import {
  DevAdminAccessSection,
  DevDevicesSection,
  DevLayoutSection,
  DevMasterRecoveryCard,
  DevPrintersSection,
  DevScreensSection,
  DevSystemSection,
  Download,
} from './DeveloperConsoleSections';
import { ServerBackupPanel } from './ServerBackupPanel';
import { SplashScreen } from './SplashScreen';

interface DeveloperConsoleModalProps {
  license: LicenseRecord;
  registry: LicenseRecord[];
  onSaveLicense: (next: LicenseRecord) => void;
  onAddRegistryKey: (entry: LicenseRecord) => void;
  supportDetails: SupportDetails;
  onSaveSupportDetails: (next: SupportDetails) => void;
  splashDurationSeconds: SplashDurationSeconds;
  onChangeSplashDuration: (seconds: SplashDurationSeconds) => void;
  auditLogs: AuditLogEntry[];
  onAuditDeveloperEvent: (actionType: AuditActionType, summary: string) => void;
  customLogo: string;
  onCustomLogoChange: (nextLogo: string) => void;
  onClose: () => void;
  restaurantName?: string;
  taxRate?: number;
  onUpdateRestaurantName?: (next: string) => void;
  onUpdateTaxRate?: (next: number) => void;
  areas?: FloorAreaConfig[];
  tables?: RestaurantTable[];
  rooms?: BnbRoom[];
  onAddArea?: (name: string, subtitle?: string) => void;
  onRenameArea?: (oldName: string, newName: string) => void;
  onDeleteArea?: (areaName: string) => void;
  onAddTable?: (t: Omit<RestaurantTable, 'id'>) => void;
  onUpdateTablePosition?: (
    tableId: string,
    x: number,
    y: number,
    updates?: Partial<Pick<RestaurantTable, 'area' | 'seats' | 'tableNumber' | 'locationNote'>>
  ) => void;
  onDeleteTable?: (tableId: string) => void;
  deviceConfig?: DeviceConfigRecord;
  connectedDevices?: DeviceConfigRecord[];
  onUpdateDeviceConfig?: (next: {
    deviceName: string;
    mode: DeviceMode;
    approvedBy: string;
  }) => void;
  staffList?: StaffMember[];
  adminAccessStore?: AdminAccessStore;
  onUpdateAdminAccessStore?: (next: AdminAccessStore, auditSummary: string) => void;
  onAddStaff?: (member: Omit<StaffMember, 'id'>) => void | Promise<void>;
  onUpdateStaff?: (
    staffId: string,
    updates: {
      name: string;
      title?: string;
      role: import('../types/pos').StaffRole;
      permissions: import('../types/pos').DepartmentPermission[];
      pinHash: string;
      active: boolean;
    }
  ) => void | Promise<void>;
  onRestoreFullBackup?: () => void;
  migrationSnapshot?: {
    categories: string[];
    products: import('../types/pos').Product[];
    orders: import('../types/pos').PosOrder[];
  };
}

type DevTab =
  | 'system'
  | 'layout'
  | 'devices'
  | 'printers'
  | 'screens'
  | 'security'
  | 'admin_access';
type SecuritySubTab = 'license' | 'audit' | 'master' | 'splash' | 'support';
type DevStage = 'login' | 'force_change' | 'console';

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const DeveloperConsoleModal: React.FC<DeveloperConsoleModalProps> = ({
  license,
  registry,
  onSaveLicense,
  onAddRegistryKey,
  supportDetails,
  onSaveSupportDetails,
  splashDurationSeconds,
  onChangeSplashDuration,
  auditLogs,
  onAuditDeveloperEvent,
  customLogo,
  onCustomLogoChange,
  onClose,
  restaurantName = 'NPS Summerbreeze',
  taxRate = 15,
  onUpdateRestaurantName,
  onUpdateTaxRate,
  areas = [],
  tables = [],
  rooms = [],
  onAddArea,
  onRenameArea,
  onDeleteArea,
  onAddTable,
  onUpdateTablePosition,
  onDeleteTable,
  deviceConfig,
  connectedDevices = [],
  onUpdateDeviceConfig,
  staffList = [],
  adminAccessStore,
  onUpdateAdminAccessStore,
  onAddStaff,
  onUpdateStaff,
  onRestoreFullBackup,
  migrationSnapshot,
}) => {
  const effectiveAdminAccessStore = adminAccessStore ?? readAdminAccessStore();
  const [stage, setStage] = useState<DevStage>('login');
  const [activeTab, setActiveTab] = useState<DevTab>('system');
  const [securitySubTab, setSecuritySubTab] = useState<SecuritySubTab>('license');
  const [systemConfig, setSystemConfig] = useState<DevSystemConfig>(readDevSystemConfig);
  const [networkConfig, setNetworkConfig] = useState<DevNetworkConfig>(readDevNetworkConfig);
  const [printers, setPrinters] = useState<DevPrinterConfig[]>(readDevPrinters);
  const [screens, setScreens] = useState<DevScreenConfig[]>(readDevScreens);
  const [areaRouting, setAreaRouting] = useState<Record<string, DepartmentRouting>>(
    readAreaRoutingMap
  );
  const [devUsername, setDevUsername] = useState('');
  const [devSecret, setDevSecret] = useState('');
  const [pendingCurrentSecret, setPendingCurrentSecret] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggedInUser, setLoggedInUser] = useState('');

  // First-login forced username/password/PIN change
  const [newUsername, setNewUsername] = useState('');
  const [newSecret, setNewSecret] = useState('');
  const [confirmSecret, setConfirmSecret] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [changeError, setChangeError] = useState('');

  // In-console password / username change
  const [curSecretEdit, setCurSecretEdit] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editNewSecret, setEditNewSecret] = useState('');
  const [editConfirmSecret, setEditConfirmSecret] = useState('');
  const [editCredError, setEditCredError] = useState('');

  // 2-minute session auto-lock timer
  const [remainingMs, setRemainingMs] = useState<number>(DEV_SESSION_TIMEOUT_MS);
  const lastActivityRef = useRef<number>(Date.now());
  const [previewSplash, setPreviewSplash] = useState(false);
  const [previewRunId, setPreviewRunId] = useState(1);

  // License & Subscription form state
  const [businessName, setBusinessName] = useState(license.businessName);
  const [plan, setPlan] = useState<LicensePlan>(license.plan);
  const [startDate, setStartDate] = useState(license.startDate);
  const [expiryDate, setExpiryDate] = useState(license.expiryDate);
  const [devices, setDevices] = useState<LicenseDeviceType[]>(license.devicesAllowed);
  const [modules, setModules] = useState<LicenseModuleType[]>(license.modulesAllowed);
  const [newPlan, setNewPlan] = useState<LicensePlan>('Annual');
  const [newDays, setNewDays] = useState(365);
  const [copiedKey, setCopiedKey] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [backupError, setBackupError] = useState('');
  const [pendingImportFile, setPendingImportFile] = useState<{
    name: string;
    raw: string;
  } | null>(null);
  const [isApplyingBackup, setIsApplyingBackup] = useState(false);
  const importBackupRef = useRef<HTMLInputElement>(null);

  // Support details edit state
  const [supCompany, setSupCompany] = useState(supportDetails.companyName);
  const [supPhone, setSupPhone] = useState(supportDetails.phone);
  const [supEmail, setSupEmail] = useState(supportDetails.email);
  const [supWebsite, setSupWebsite] = useState(supportDetails.website);

  // Security / Audit filter
  const [auditSearch, setAuditSearch] = useState('');
  const [auditOnlyDev, setAuditOnlyDev] = useState(false);
  const logoUploadRef = useRef<HTMLInputElement>(null);

  const evaluation = computeLicenseEvaluation(license);
  const builtInKeys = useMemo(() => getBuiltInPrototypeKeys(), []);
  const allKeys = useMemo(() => [...registry, ...builtInKeys], [registry, builtInKeys]);

  const flashMsg = (text: string) => {
    setStatusMsg(text);
    window.setTimeout(() => setStatusMsg(''), 3500);
  };

  // Auto-lock Developer session after 2 minutes idle
  useEffect(() => {
    if (stage !== 'console' || previewSplash) return;

    lastActivityRef.current = Date.now();
    setRemainingMs(DEV_SESSION_TIMEOUT_MS);

    const resetActivity = (throttleMs = 0) => {
      const now = Date.now();
      if (throttleMs > 0 && now - lastActivityRef.current < throttleMs) return;
      lastActivityRef.current = now;
      setRemainingMs(DEV_SESSION_TIMEOUT_MS);
    };

    const onPointerDown = () => resetActivity();
    const onKeyDown = () => resetActivity();
    const onTouchStart = () => resetActivity();
    const onMouseMove = () => resetActivity(500);
    const onScroll = () => resetActivity(300);

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('touchstart', onTouchStart, true);
    window.addEventListener('mousemove', onMouseMove, true);
    window.addEventListener('scroll', onScroll, true);

    const intervalId = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const left = DEV_SESSION_TIMEOUT_MS - elapsed;
      if (left <= 0) {
        onAuditDeveloperEvent(
          'logout',
          `Developer session (${loggedInUser || 'developer'}) auto-locked after 2 minutes idle`
        );
        setStage('login');
        setDevSecret('');
        setLoginError('Developer session auto-locked after 2 minutes of inactivity.');
        setRemainingMs(0);
      } else {
        setRemainingMs(left);
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('touchstart', onTouchStart, true);
      window.removeEventListener('mousemove', onMouseMove, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [stage, previewSplash, loggedInUser, onAuditDeveloperEvent]);

  const handleDeveloperLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const res = verifyDeveloperCredentials(devUsername, devSecret);
    if (!res.ok) {
      onAuditDeveloperEvent(
        'login',
        `Failed Developer login attempt (username: "${devUsername.trim() || 'blank'}")`
      );
      setLoginError('Invalid Developer username or password / PIN.');
      setDevSecret('');
      return;
    }

    setLoginError('');
    setLoggedInUser(res.record.username);
    if (res.record.mustChangePassword) {
      setPendingCurrentSecret(devSecret);
      setDevSecret('');
      setChangeError('');
      setStage('force_change');
      onAuditDeveloperEvent(
        'login',
        `Developer "${res.record.username}" authenticated (password change required on first login)`
      );
    } else {
      setDevSecret('');
      lastActivityRef.current = Date.now();
      setRemainingMs(DEV_SESSION_TIMEOUT_MS);
      setEditUsername(res.record.username);
      setStage('console');
      onAuditDeveloperEvent(
        'login',
        `Developer "${res.record.username}" signed into Developer Console`
      );
    }
  };

  const handleForceChangeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = updateDeveloperCredentials({
      currentSecret: pendingCurrentSecret,
      newUsername,
      newSecret,
      confirmSecret,
      newPin,
      confirmPin,
      requireDifferentUsername: true,
      requirePin: true,
    });
    if (!res.ok || !res.record) {
      setChangeError(res.message);
      return;
    }
    setChangeError('');
    setPendingCurrentSecret('');
    setNewUsername('');
    setNewSecret('');
    setConfirmSecret('');
    setNewPin('');
    setConfirmPin('');
    setLoggedInUser(res.record.username);
    setEditUsername(res.record.username);
    lastActivityRef.current = Date.now();
    setRemainingMs(DEV_SESSION_TIMEOUT_MS);
    setStage('console');
    onAuditDeveloperEvent(
      'override',
      `Developer updated username to "${res.record.username}", password, and PIN on recovery login`
    );
    flashMsg('Developer username, password and PIN saved. Temporary login disabled.');
  };

  const handleInConsoleCredentialChange = (e: React.FormEvent) => {
    e.preventDefault();
    const res = updateDeveloperCredentials({
      currentSecret: curSecretEdit,
      newUsername: editUsername || loggedInUser || readDeveloperAuth().username,
      newSecret: editNewSecret,
      confirmSecret: editConfirmSecret,
      requireDifferentUsername: false,
    });
    if (!res.ok || !res.record) {
      setEditCredError(res.message);
      return;
    }
    setEditCredError('');
    setCurSecretEdit('');
    setEditNewSecret('');
    setEditConfirmSecret('');
    setLoggedInUser(res.record.username);
    setEditUsername(res.record.username);
    onAuditDeveloperEvent(
      'override',
      `Developer "${res.record.username}" changed password from Developer Console`
    );
    flashMsg('Developer password updated.');
  };

  const handleManualLock = () => {
    if (stage === 'console') {
      onAuditDeveloperEvent(
        'logout',
        `Developer "${loggedInUser || 'developer'}" locked & closed Developer Console`
      );
    }
    onClose();
  };

  const toggleDevice = (dev: LicenseDeviceType) => {
    setDevices((prev) =>
      prev.includes(dev)
        ? prev.length > 1
          ? prev.filter((d) => d !== dev)
          : prev
        : [...prev, dev]
    );
  };

  const toggleModule = (mod: LicenseModuleType) => {
    setModules((prev) =>
      prev.includes(mod)
        ? prev.length > 1
          ? prev.filter((m) => m !== mod)
          : prev
        : [...prev, mod]
    );
  };

  const handleApplyLicense = () => {
    onSaveLicense({
      ...license,
      businessName: businessName.trim() || license.businessName,
      plan,
      startDate,
      expiryDate,
      devicesAllowed: devices,
      modulesAllowed: modules,
      updatedBy: `Developer (${loggedInUser || 'developer'})`,
    });
    onAuditDeveloperEvent(
      'override',
      `Developer updated license/subscription (${plan}, expiry ${expiryDate})`
    );
    flashMsg(`License saved (Expiry: ${expiryDate}).`);
  };

  const handleExtendDays = (days: number) => {
    const base = expiryDate > toDateInputString() ? expiryDate : toDateInputString();
    const nextExpiry = addDaysToDateString(base, days);
    setExpiryDate(nextExpiry);
    onSaveLicense({
      ...license,
      expiryDate: nextExpiry,
      suspended: false,
      updatedBy: `Developer (${loggedInUser || 'developer'})`,
    });
    onAuditDeveloperEvent(
      'override',
      `Developer extended license by +${days} days (new expiry ${nextExpiry})`
    );
    flashMsg(`Extended license to ${nextExpiry}.`);
  };

  const handleToggleSuspend = () => {
    const nextSuspended = !license.suspended;
    onSaveLicense({
      ...license,
      suspended: nextSuspended,
      updatedBy: `Developer (${loggedInUser || 'developer'})`,
    });
    onAuditDeveloperEvent(
      'override',
      `Developer ${nextSuspended ? 'suspended' : 'reactivated'} license`
    );
    flashMsg(nextSuspended ? 'License suspended.' : 'License reactivated.');
  };

  const applyLicensePreset = (daysFromToday: number, suspended: boolean, label: string) => {
    const nextExpiry = addDaysToDateString(toDateInputString(), daysFromToday);
    setExpiryDate(nextExpiry);
    onSaveLicense({
      ...license,
      expiryDate: nextExpiry,
      suspended,
      updatedBy: `Developer (${loggedInUser || 'developer'})`,
    });
    onAuditDeveloperEvent('override', `Developer set test license state: ${label}`);
    flashMsg(`Applied test state: ${label} (Expiry: ${nextExpiry}).`);
  };

  const handleGenerateKey = () => {
    const startDateVal = toDateInputString();
    const expiryDateVal = addDaysToDateString(startDateVal, Math.max(1, newDays));
    const key = generateLicenseKey(newPlan, expiryDateVal);
    const entry: LicenseRecord = {
      businessName: businessName.trim() || license.businessName,
      licenseKey: key,
      plan: newPlan,
      startDate: startDateVal,
      expiryDate: expiryDateVal,
      devicesAllowed: [...devices],
      modulesAllowed: [...modules],
      suspended: false,
      activatedAtIso: new Date().toISOString(),
      updatedBy: `Developer (${loggedInUser || 'developer'})`,
    };
    onAddRegistryKey(entry);
    onAuditDeveloperEvent('override', `Developer generated ${newPlan} key ${key}`);
    flashMsg(`Generated key: ${key}`);
  };

  const handleCopyKey = (key: string) => {
    try {
      void navigator.clipboard.writeText(key);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveSupport = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSupportDetails({
      companyName: supCompany.trim() || 'Majinda Tech',
      phone: supPhone.trim(),
      email: supEmail.trim(),
      website: supWebsite.trim(),
    });
    onAuditDeveloperEvent(
      'override',
      `Developer updated support details (${supCompany.trim() || 'Majinda Tech'})`
    );
    flashMsg('Support details saved and updated across Login & Admin Settings.');
  };

  const handleUploadLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      if (result) {
        onCustomLogoChange(result);
        try {
          localStorage.setItem(CUSTOM_TECH_LOGO_KEY, result);
        } catch {
          // ignore storage quota
        }
        onAuditDeveloperEvent('override', 'Developer uploaded custom MAJINDA TECH logo');
        flashMsg('Custom MAJINDA TECH logo saved.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      const isDev =
        entry.actorRole.toLowerCase() === 'developer' ||
        entry.summary.toLowerCase().includes('developer');
      if (auditOnlyDev && !isDev) return false;
      if (!q) return true;
      return (
        entry.summary.toLowerCase().includes(q) ||
        entry.actorName.toLowerCase().includes(q) ||
        entry.deviceName.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditOnlyDev, auditSearch]);

  if (previewSplash) {
    return (
      <SplashScreen
        key={previewRunId}
        durationSeconds={splashDurationSeconds}
        contextLabel="Developer Preview — Splash Screen"
        onFinish={() => setPreviewSplash(false)}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-[90] bg-[#072A1F]/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Developer Console"
    >
      <div
        className={`bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-2xl w-full overflow-hidden shadow-2xl flex flex-col ${
          stage === 'console' ? 'max-w-4xl max-h-[92vh]' : 'max-w-md'
        }`}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Shield className="w-5 h-5 text-[#C9A227] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-[#C9A227] truncate">
                {stage === 'login'
                  ? 'Developer Login'
                  : stage === 'force_change'
                    ? 'Change Developer Username & Password'
                    : 'MAJINDA TECH · Developer Console'}
              </h2>
              {stage === 'console' && (
                <p className="text-[11px] text-[#F5EEDD]/75">
                  Signed in as <strong>{loggedInUser}</strong> · License Status:{' '}
                  <strong>{evaluation.status}</strong>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap justify-end">
            {stage === 'console' && (
              <>
                <input
                  ref={importBackupRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setBackupError('');
                    try {
                      const raw = await file.text();
                      setPendingImportFile({ name: file.name, raw });
                    } catch {
                      setBackupError('Could not read the selected backup file.');
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    setBackupError('');
                    void downloadFullSystemBackup().then((res) => {
                      onAuditDeveloperEvent(
                        'override',
                        `Developer exported full POS backup (${res.keyCount} data sections)`
                      );
                      flashMsg(`Full POS backup exported (${res.keyCount} sections).`);
                    });
                  }}
                  title="Export all POS data, users, permissions, products, recipes, stock, tables, orders, cash-ups & settings into one file"
                  className="min-h-[34px] px-2.5 rounded-lg bg-[#C9A227] text-[#0B3D2E] text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Backup</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBackupError('');
                    importBackupRef.current?.click();
                  }}
                  title="Import full POS backup JSON file"
                  className="min-h-[34px] px-2.5 rounded-lg bg-white/15 hover:bg-white/25 border border-[#C9A227]/60 text-[#F5EEDD] text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 text-[#C9A227]" />
                  <span>Import Backup</span>
                </button>
                <span
                  className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border inline-flex items-center gap-1 ${
                    remainingMs <= 30_000
                      ? 'bg-red-700 border-red-400 text-white'
                      : 'bg-white/10 border-[#C9A227]/45 text-[#C9A227]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {formatCountdown(remainingMs)}
                </span>
              </>
            )}
            <button
              type="button"
              onClick={handleManualLock}
              aria-label="Lock and close Developer Console"
              className="min-h-[34px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[#F5EEDD] text-xs font-bold inline-flex items-center gap-1"
            >
              {stage === 'console' ? (
                <>
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Lock</span>
                </>
              ) : (
                <X className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* STAGE 1: Developer Login */}
        {stage === 'login' && (
          <form onSubmit={handleDeveloperLogin} className="p-5 sm:p-6 space-y-4 text-xs">
            <p className="text-[#4A5D54]">
              Restricted software provider area. Enter your Developer username and password or PIN to continue.
            </p>

            <div>
              <label htmlFor="dev-username" className="block font-bold mb-1">
                Developer Username
              </label>
              <input
                id="dev-username"
                type="text"
                autoComplete="username"
                value={devUsername}
                onChange={(e) => setDevUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full min-h-[44px] px-3.5 rounded-xl border-2 border-[#D4C8AA] bg-white text-sm font-semibold focus:outline-none focus:border-[#0B3D2E]"
              />
            </div>

            <div>
              <label htmlFor="dev-secret" className="block font-bold mb-1">
                Developer Password / PIN
              </label>
              <input
                id="dev-secret"
                type="password"
                autoComplete="current-password"
                value={devSecret}
                onChange={(e) => setDevSecret(e.target.value)}
                placeholder="Enter password or PIN"
                className="w-full min-h-[44px] px-3.5 rounded-xl border-2 border-[#D4C8AA] bg-white font-mono text-sm font-bold focus:outline-none focus:border-[#0B3D2E]"
              />
            </div>

            {loginError && (
              <p className="text-red-800 bg-red-50 border border-red-300 rounded-xl px-3 py-2 font-bold">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-extrabold inline-flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              Sign In to Developer Console
            </button>
          </form>
        )}

        {/* STAGE 2: Forced First-Login Username & Password Change */}
        {stage === 'force_change' && (
          <form onSubmit={handleForceChangeSubmit} className="p-5 sm:p-6 space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <p className="font-semibold">
                Temporary login detected. You must set a new Developer username, password and PIN before accessing the Developer Console. The temporary credentials will stop working immediately after saving.
              </p>
            </div>

            <div>
              <label htmlFor="dev-new-username" className="block font-bold mb-1">
                New Developer Username
              </label>
              <input
                id="dev-new-username"
                type="text"
                autoComplete="username"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="Choose a new username (min 3 chars)"
                className="w-full min-h-[44px] px-3.5 rounded-xl border-2 border-[#D4C8AA] bg-white text-sm font-semibold focus:outline-none focus:border-[#0B3D2E]"
              />
            </div>

            <div>
              <label htmlFor="dev-new-secret" className="block font-bold mb-1">
                New Password
              </label>
              <input
                id="dev-new-secret"
                type="password"
                autoComplete="new-password"
                value={newSecret}
                onChange={(e) => setNewSecret(e.target.value)}
                placeholder="Min 6 characters"
                className="w-full min-h-[44px] px-3.5 rounded-xl border-2 border-[#D4C8AA] bg-white font-mono text-sm font-bold focus:outline-none focus:border-[#0B3D2E]"
              />
            </div>

            <div>
              <label htmlFor="dev-confirm-secret" className="block font-bold mb-1">
                Confirm New Password
              </label>
              <input
                id="dev-confirm-secret"
                type="password"
                autoComplete="new-password"
                value={confirmSecret}
                onChange={(e) => setConfirmSecret(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full min-h-[44px] px-3.5 rounded-xl border-2 border-[#D4C8AA] bg-white font-mono text-sm font-bold focus:outline-none focus:border-[#0B3D2E]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="dev-new-pin" className="block font-bold mb-1">
                  New PIN (4-8 digits)
                </label>
                <input
                  id="dev-new-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  autoComplete="new-password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="Enter new PIN"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border-2 border-[#D4C8AA] bg-white font-mono text-sm font-bold focus:outline-none focus:border-[#0B3D2E]"
                />
              </div>

              <div>
                <label htmlFor="dev-confirm-pin" className="block font-bold mb-1">
                  Confirm New PIN
                </label>
                <input
                  id="dev-confirm-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  autoComplete="new-password"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="Re-enter new PIN"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border-2 border-[#D4C8AA] bg-white font-mono text-sm font-bold focus:outline-none focus:border-[#0B3D2E]"
                />
              </div>
            </div>

            {changeError && (
              <p className="text-red-800 bg-red-50 border border-red-300 rounded-xl px-3 py-2 font-bold">
                {changeError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-extrabold inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              Save New Credentials &amp; Continue
            </button>
          </form>
        )}

        {/* STAGE 3: Unlocked Developer Console */}
        {stage === 'console' && (
          <>
            <div className="bg-[#0B3D2E] border-t border-[#C9A227]/30 px-4 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
              {(
                [
                  { id: 'system', label: '1. System' },
                  { id: 'layout', label: '2. Layout Editor' },
                  { id: 'devices', label: '3. Devices / Network' },
                  { id: 'printers', label: '4. Printers' },
                  { id: 'screens', label: '5. Screens' },
                  { id: 'security', label: '6. Security / License' },
                  { id: 'admin_access', label: '7. Admin Access' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                    activeTab === tab.id
                      ? 'bg-[#C9A227] text-[#0B3D2E]'
                      : 'text-[#F5EEDD]/85 hover:bg-[#114D3A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs flex-1">
              {pendingImportFile && (
                <div className="p-3.5 rounded-xl bg-amber-50 border-2 border-[#C9A227] text-[#0B3D2E] space-y-2">
                  <p className="font-extrabold text-xs">
                    Confirm Full Backup Import: <span className="font-mono">{pendingImportFile.name}</span>
                  </p>
                  <p className="text-[11px] text-[#4A5D54]">
                    Importing will restore all saved users, permissions, products, recipes, stock, tables, orders, cash-ups, and system settings into local storage &amp; IndexedDB.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isApplyingBackup}
                      onClick={async () => {
                        setIsApplyingBackup(true);
                        setBackupError('');
                        try {
                          const res = await parseAndApplyFullBackup(pendingImportFile.raw);
                          if (!res.ok) {
                            setBackupError(res.message);
                          } else {
                            setPendingImportFile(null);
                            setSystemConfig(readDevSystemConfig());
                            setNetworkConfig(readDevNetworkConfig());
                            setPrinters(readDevPrinters());
                            setScreens(readDevScreens());
                            setAreaRouting(readAreaRoutingMap());
                            onRestoreFullBackup?.();
                            onAuditDeveloperEvent(
                              'override',
                              `Developer imported full backup "${pendingImportFile.name}" (${res.restoredKeys} sections)`
                            );
                            flashMsg(res.message);
                          }
                        } finally {
                          setIsApplyingBackup(false);
                        }
                      }}
                      className="min-h-[36px] px-3.5 rounded-lg bg-[#0B3D2E] disabled:opacity-50 text-[#C9A227] text-xs font-extrabold"
                    >
                      {isApplyingBackup ? 'Restoring...' : 'Confirm & Restore Backup'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingImportFile(null)}
                      className="min-h-[36px] px-3 rounded-lg border border-[#D4C8AA] bg-white text-[#4A5D54] text-xs font-bold"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {backupError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-800 font-bold">
                  {backupError}
                </div>
              )}

              {statusMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {statusMsg}
                </div>
              )}

              {/* 1. SYSTEM */}
              {activeTab === 'system' && (
                <DevSystemSection
                  restaurantName={restaurantName}
                  taxRate={taxRate}
                  systemConfig={systemConfig}
                  customLogo={customLogo}
                  onUpdateRestaurantName={(next) => onUpdateRestaurantName?.(next)}
                  onUpdateTaxRate={(next) => onUpdateTaxRate?.(next)}
                  onSaveSystemConfig={(next) => {
                    setSystemConfig(next);
                    saveDevSystemConfig(next);
                  }}
                  onCustomLogoChange={onCustomLogoChange}
                  onAudit={(summary) => onAuditDeveloperEvent('override', summary)}
                  onFlash={flashMsg}
                />
              )}

              {/* 2. LAYOUT EDITOR */}
              {activeTab === 'layout' && (
                <DevLayoutSection
                  areas={areas}
                  tables={tables}
                  rooms={rooms}
                  areaRouting={areaRouting}
                  onSaveAreaRouting={(next) => {
                    setAreaRouting(next);
                    saveAreaRoutingMap(next);
                  }}
                  onAddArea={(name, subtitle) => onAddArea?.(name, subtitle)}
                  onRenameArea={(oldName, newName) => onRenameArea?.(oldName, newName)}
                  onDeleteArea={(areaName) => onDeleteArea?.(areaName)}
                  onAddTable={(t) => onAddTable?.(t)}
                  onUpdateTablePosition={(id, x, y, updates) =>
                    onUpdateTablePosition?.(id, x, y, updates)
                  }
                  onDeleteTable={(id) => onDeleteTable?.(id)}
                  onAudit={(summary) => onAuditDeveloperEvent('override', summary)}
                  onFlash={flashMsg}
                />
              )}

              {/* 3. DEVICES / NETWORK & LOCAL SERVER */}
              {activeTab === 'devices' && (
                <div className="space-y-4">
                  <ServerBackupPanel
                    migrationSnapshot={migrationSnapshot}
                    onAudit={(summary) => onAuditDeveloperEvent('device', summary)}
                    onFlash={flashMsg}
                  />
                  <DevDevicesSection
                    networkConfig={networkConfig}
                    deviceConfig={
                      deviceConfig || {
                        deviceId: 'local',
                        deviceName: 'Current Terminal',
                        mode: 'unrestricted',
                        lockedBy: 'Developer',
                        updatedAtIso: new Date().toISOString(),
                      }
                    }
                    connectedDevices={connectedDevices}
                    onSaveNetworkConfig={(next) => {
                      setNetworkConfig(next);
                      saveDevNetworkConfig(next);
                    }}
                    onUpdateDeviceConfig={(next) => onUpdateDeviceConfig?.(next)}
                    onAudit={(summary) => onAuditDeveloperEvent('device', summary)}
                    onFlash={flashMsg}
                  />
                </div>
              )}

              {/* 4. PRINTERS */}
              {activeTab === 'printers' && (
                <DevPrintersSection
                  printers={printers}
                  areas={areas}
                  onSavePrinters={(next) => {
                    setPrinters(next);
                    saveDevPrinters(next);
                  }}
                  onAudit={(summary) => onAuditDeveloperEvent('override', summary)}
                  onFlash={flashMsg}
                />
              )}

              {/* 5. SCREENS */}
              {activeTab === 'screens' && (
                <DevScreensSection
                  screens={screens}
                  currencySymbol={systemConfig.currencySymbol}
                  onSaveScreens={(next) => {
                    setScreens(next);
                    saveDevScreens(next);
                  }}
                  onAudit={(summary) => onAuditDeveloperEvent('override', summary)}
                  onFlash={flashMsg}
                />
              )}

              {/* 7. ADMIN ACCESS CONTROL */}
              {activeTab === 'admin_access' && (
                <DevAdminAccessSection
                  staffList={staffList}
                  adminAccessStore={effectiveAdminAccessStore}
                  devUsername={loggedInUser || readDeveloperAuth().username}
                  onSaveStore={(next, auditSummary) => {
                    onUpdateAdminAccessStore?.(next, auditSummary);
                  }}
                  onFlash={flashMsg}
                  onAddStaff={onAddStaff}
                  onUpdateStaff={onUpdateStaff}
                />
              )}

              {/* 6. SECURITY / LICENSE SUB-BAR */}
              {activeTab === 'security' && (
                <div className="flex flex-wrap gap-1.5 pb-2 border-b border-[#D4C8AA]">
                  {(
                    [
                      { id: 'license', label: 'License & Subscription' },
                      { id: 'master', label: 'Master Recovery Key' },
                      { id: 'audit', label: `Audit & Password (${auditLogs.length})` },
                      { id: 'splash', label: 'Splash Screen' },
                      { id: 'support', label: 'Support Details' },
                    ] as const
                  ).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setSecuritySubTab(sub.id)}
                      className={`min-h-[32px] px-3 rounded-lg border text-[11px] font-bold ${
                        securitySubTab === sub.id
                          ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                          : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>
              )}

              {/* MASTER RECOVERY KEY */}
              {activeTab === 'security' && securitySubTab === 'master' && (
                <DevMasterRecoveryCard
                  devUsername={loggedInUser || readDeveloperAuth().username}
                  onAudit={(summary) => onAuditDeveloperEvent('override', summary)}
                  onFlash={flashMsg}
                />
              )}

              {/* LICENSE & SUBSCRIPTION */}
              {activeTab === 'security' && securitySubTab === 'license' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-white border border-[#D4C8AA]">
                    <div>
                      <p className="font-bold text-[#6B6352] uppercase text-[10px]">
                        Current Subscription Status
                      </p>
                      <p className="font-mono font-extrabold text-sm mt-0.5 break-all">
                        {license.licenseKey}
                      </p>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-lg border text-xs font-extrabold uppercase ${getStatusBadgeStyle(
                        evaluation.status
                      )}`}
                    >
                      {evaluation.status} ({evaluation.daysRemaining}d)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold mb-1">Business Name</label>
                      <input
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-white font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Plan</label>
                      <select
                        value={plan}
                        onChange={(e) => setPlan(e.target.value as LicensePlan)}
                        className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-white font-semibold"
                      >
                        <option value="Trial">Trial</option>
                        <option value="Monthly">Monthly</option>
                        <option value="Annual">Annual</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Start Date</label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Expiry Date</label>
                      <input
                        type="date"
                        value={expiryDate}
                        onChange={(e) => setExpiryDate(e.target.value)}
                        className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-white font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="font-bold">Devices Allowed</p>
                    <div className="flex flex-wrap gap-2">
                      {ALL_LICENSE_DEVICES.map((d) => (
                        <label
                          key={d}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#D4C8AA] font-semibold cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={devices.includes(d)}
                            onChange={() => toggleDevice(d)}
                          />
                          {d}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="font-bold">Modules Allowed</p>
                    <div className="flex flex-wrap gap-2">
                      {ALL_LICENSE_MODULES.map((m) => (
                        <label
                          key={m}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#D4C8AA] font-semibold cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={modules.includes(m)}
                            onChange={() => toggleModule(m)}
                          />
                          {m}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleApplyLicense}
                      className="min-h-[38px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold"
                    >
                      Save License Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExtendDays(30)}
                      className="min-h-[38px] px-3 rounded-xl bg-white border border-[#0B3D2E]/40 font-bold"
                    >
                      Extend +30d
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExtendDays(365)}
                      className="min-h-[38px] px-3 rounded-xl bg-white border border-[#0B3D2E]/40 font-bold"
                    >
                      Extend +1 Yr
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleSuspend}
                      className={`min-h-[38px] px-3 rounded-xl font-bold inline-flex items-center gap-1 ${
                        license.suspended
                          ? 'bg-emerald-700 text-white'
                          : 'bg-red-700 text-white'
                      }`}
                    >
                      {license.suspended ? (
                        <>
                          <PlayCircle className="w-3.5 h-3.5" /> Reactivate
                        </>
                      ) : (
                        <>
                          <PauseCircle className="w-3.5 h-3.5" /> Suspend
                        </>
                      )}
                    </button>
                  </div>

                  <div className="pt-3 border-t border-[#D4C8AA] space-y-2">
                    <p className="font-bold text-[#6B6352] uppercase text-[10px]">
                      Quick Prototype Test States
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyLicensePreset(30, false, 'Active (30 days left)')}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold"
                      >
                        Active (30d)
                      </button>
                      <button
                        type="button"
                        onClick={() => applyLicensePreset(7, false, 'Warning (7 days left)')}
                        className="px-2.5 py-1.5 rounded-lg bg-[#FAF4E6] border border-[#C9A227] text-[#0B3D2E] font-bold"
                      >
                        Warning (7d)
                      </button>
                      <button
                        type="button"
                        onClick={() => applyLicensePreset(-3, false, 'Grace (expired 3d ago)')}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-400 text-amber-900 font-bold"
                      >
                        Grace (-3d)
                      </button>
                      <button
                        type="button"
                        onClick={() => applyLicensePreset(-10, false, 'Expired / Locked (-10d)')}
                        className="px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-300 text-red-900 font-bold"
                      >
                        Expired (-10d)
                      </button>
                    </div>
                  </div>

                  {/* Generate Keys */}
                  <div className="pt-3 border-t border-[#D4C8AA] space-y-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <div>
                        <label className="block font-bold mb-1">New Key Plan</label>
                        <select
                          value={newPlan}
                          onChange={(e) => {
                            const p = e.target.value as LicensePlan;
                            setNewPlan(p);
                            setNewDays(p === 'Trial' ? 14 : p === 'Monthly' ? 30 : 365);
                          }}
                          className="min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-white font-semibold"
                        >
                          <option value="Trial">Trial (14d)</option>
                          <option value="Monthly">Monthly (30d)</option>
                          <option value="Annual">Annual (365d)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold mb-1">Days</label>
                        <input
                          type="number"
                          min={1}
                          value={newDays}
                          onChange={(e) => setNewDays(Number(e.target.value))}
                          className="w-24 min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-white font-mono"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleGenerateKey}
                        className="min-h-[38px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold inline-flex items-center gap-1"
                      >
                        <Plus className="w-4 h-4" />
                        Generate Key
                      </button>
                    </div>

                    <div className="max-h-44 overflow-y-auto space-y-1.5">
                      {allKeys.map((k) => (
                        <div
                          key={k.licenseKey}
                          className="p-2.5 rounded-xl bg-white border border-[#D4C8AA] flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-mono font-bold text-[#0B3D2E] break-all">
                              {k.licenseKey}
                            </p>
                            <p className="text-[10px] text-[#6B6352]">
                              {k.plan} · Expiry: {k.expiryDate}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyKey(k.licenseKey)}
                            className="px-2.5 py-1 rounded-lg border border-[#D4C8AA] bg-[#FAF8F2] text-[10px] font-bold inline-flex items-center gap-1"
                          >
                            <Copy className="w-3 h-3" />
                            {copiedKey === k.licenseKey ? 'Copied!' : 'Copy'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* SECURITY & AUDIT LOG */}
              {activeTab === 'security' && securitySubTab === 'audit' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-4 h-4 text-[#6B6352] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={auditSearch}
                        onChange={(e) => setAuditSearch(e.target.value)}
                        placeholder="Search audit events, users, devices..."
                        className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-[#D4C8AA] bg-white font-semibold"
                      />
                    </div>
                    <label className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl bg-white border border-[#D4C8AA] font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={auditOnlyDev}
                        onChange={(e) => setAuditOnlyDev(e.target.checked)}
                      />
                      Developer Events Only
                    </label>
                  </div>

                  <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                    {filteredLogs.length === 0 ? (
                      <p className="text-center py-6 text-[#6B6352]">No matching security events.</p>
                    ) : (
                      filteredLogs.slice(0, 80).map((entry) => (
                        <div
                          key={entry.id}
                          className="p-2.5 rounded-xl bg-white border border-[#D4C8AA] flex flex-wrap items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-[#0B3D2E]">{entry.summary}</p>
                            <p className="text-[10px] text-[#6B6352] mt-0.5">
                              {entry.actorName} ({entry.actorRole}) · {entry.deviceName}
                            </p>
                          </div>
                          <span className="font-mono text-[10px] text-[#6B6352] shrink-0">
                            {new Date(entry.createdAtIso).toLocaleString()}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Change Developer Password / Username Anytime */}
                  <form
                    onSubmit={handleInConsoleCredentialChange}
                    className="p-4 rounded-xl bg-white border border-[#D4C8AA] space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-[#0B3D2E]" />
                      <p className="font-bold text-sm">Change Developer Password</p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label htmlFor="dev-edit-cur" className="block font-bold mb-1">
                          Current Password
                        </label>
                        <input
                          id="dev-edit-cur"
                          type="password"
                          autoComplete="current-password"
                          value={curSecretEdit}
                          onChange={(e) => setCurSecretEdit(e.target.value)}
                          placeholder="Enter current password"
                          className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono"
                        />
                      </div>
                      <div>
                        <label htmlFor="dev-edit-user" className="block font-bold mb-1">
                          Username
                        </label>
                        <input
                          id="dev-edit-user"
                          type="text"
                          autoComplete="username"
                          value={editUsername}
                          onChange={(e) => setEditUsername(e.target.value)}
                          className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
                        />
                      </div>
                      <div>
                        <label htmlFor="dev-edit-new" className="block font-bold mb-1">
                          New Password
                        </label>
                        <input
                          id="dev-edit-new"
                          type="password"
                          autoComplete="new-password"
                          value={editNewSecret}
                          onChange={(e) => setEditNewSecret(e.target.value)}
                          placeholder="Min 6 characters"
                          className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono"
                        />
                      </div>
                      <div>
                        <label htmlFor="dev-edit-confirm" className="block font-bold mb-1">
                          Confirm New Password
                        </label>
                        <input
                          id="dev-edit-confirm"
                          type="password"
                          autoComplete="new-password"
                          value={editConfirmSecret}
                          onChange={(e) => setEditConfirmSecret(e.target.value)}
                          placeholder="Re-enter new password"
                          className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono"
                        />
                      </div>
                    </div>
                    {editCredError && (
                      <p className="text-red-800 bg-red-50 border border-red-300 rounded-xl px-3 py-2 font-bold">
                        {editCredError}
                      </p>
                    )}
                    <button
                      type="submit"
                      className="min-h-[38px] px-4 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] font-bold inline-flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Update Developer Password
                    </button>
                  </form>

                  <div className="pt-3 border-t border-[#D4C8AA] grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-white border border-[#D4C8AA] space-y-2">
                      <p className="font-bold">Custom MAJINDA TECH Logo</p>
                      <input
                        ref={logoUploadRef}
                        type="file"
                        accept="image/*"
                        onChange={handleUploadLogo}
                        className="hidden"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => logoUploadRef.current?.click()}
                          className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold inline-flex items-center justify-center gap-1.5"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          Upload Logo
                        </button>
                        {customLogo && (
                          <button
                            type="button"
                            onClick={() => {
                              onCustomLogoChange('');
                              localStorage.removeItem(CUSTOM_TECH_LOGO_KEY);
                              flashMsg('Reset logo to default.');
                            }}
                            className="min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] font-semibold"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 space-y-2">
                      <p className="font-bold text-red-900">Factory Reset Prototype Storage</p>
                      <button
                        type="button"
                        onClick={() => {
                          onAuditDeveloperEvent('override', 'Developer triggered factory reset');
                          Object.keys(localStorage).forEach((k) => {
                            if (k.startsWith('nps_summerbreeze_')) {
                              localStorage.removeItem(k);
                            }
                          });
                          window.location.reload();
                        }}
                        className="w-full min-h-[38px] px-3 rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Factory Reset Demo Storage
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* SPLASH SETTINGS */}
              {activeTab === 'security' && securitySubTab === 'splash' && (
                <div className="bg-white rounded-2xl border border-[#D4C8AA] p-5 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">MAJINDA TECH Splash Duration</h3>
                      <p className="text-xs text-[#4A5D54] mt-0.5">
                        Developer-only setting. Plays non-skippably on software open, every user login, and auto-lock PIN unlock.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    {SPLASH_DURATION_OPTIONS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          onChangeSplashDuration(sec);
                          onAuditDeveloperEvent(
                            'override',
                            `Developer set splash screen duration to ${sec} seconds`
                          );
                          flashMsg(`Splash duration set to ${sec} seconds.`);
                        }}
                        className={`min-h-[42px] px-5 rounded-xl border-2 text-sm font-extrabold ${
                          splashDurationSeconds === sec
                            ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                            : 'bg-[#FAF8F2] border-[#D4C8AA] text-[#0B3D2E]'
                        }`}
                      >
                        {sec} seconds{sec === 10 ? ' (Default)' : ''}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setPreviewRunId((n) => n + 1);
                      setPreviewSplash(true);
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] font-extrabold inline-flex items-center gap-1.5"
                  >
                    <Play className="w-4 h-4" />
                    Preview {splashDurationSeconds}-Second Splash
                  </button>
                </div>
              )}

              {/* SUPPORT DETAILS (EDITABLE ONLY HERE) */}
              {activeTab === 'security' && securitySubTab === 'support' && (
                <form
                  onSubmit={handleSaveSupport}
                  className="bg-white rounded-2xl border border-[#D4C8AA] p-5 space-y-4"
                >
                  <div>
                    <h3 className="text-sm font-bold">Edit Software Support Details</h3>
                    <p className="text-xs text-[#4A5D54] mt-0.5">
                      Changes reflect immediately on the Login footer and Admin&apos;s read-only Support Details view.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="dev-sup-company" className="block font-bold mb-1">
                        Provider Name
                      </label>
                      <input
                        id="dev-sup-company"
                        type="text"
                        maxLength={60}
                        value={supCompany}
                        onChange={(e) => setSupCompany(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
                      />
                    </div>
                    <div>
                      <label htmlFor="dev-sup-phone" className="block font-bold mb-1">
                        <Phone className="w-3.5 h-3.5 inline mr-1" />
                        Phone / WhatsApp
                      </label>
                      <input
                        id="dev-sup-phone"
                        type="text"
                        maxLength={40}
                        value={supPhone}
                        onChange={(e) => setSupPhone(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label htmlFor="dev-sup-email" className="block font-bold mb-1">
                        <Mail className="w-3.5 h-3.5 inline mr-1" />
                        Email
                      </label>
                      <input
                        id="dev-sup-email"
                        type="email"
                        maxLength={120}
                        value={supEmail}
                        onChange={(e) => setSupEmail(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
                      />
                    </div>
                    <div>
                      <label htmlFor="dev-sup-web" className="block font-bold mb-1">
                        <Globe className="w-3.5 h-3.5 inline mr-1" />
                        Website
                      </label>
                      <input
                        id="dev-sup-web"
                        type="text"
                        maxLength={160}
                        value={supWebsite}
                        onChange={(e) => setSupWebsite(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="min-h-[42px] px-5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] font-extrabold inline-flex items-center gap-1.5"
                  >
                    <Save className="w-4 h-4" />
                    Save Support Details
                  </button>
                </form>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
