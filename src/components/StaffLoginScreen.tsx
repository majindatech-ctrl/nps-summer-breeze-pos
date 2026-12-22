import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Delete,
  HelpCircle,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  Phone,
  QrCode,
  RefreshCw,
  Shield,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import majindaLogoDefault from '../assets/images/majinda_tech_logo_1797573516291.jpg';
import {
  AuditActionType,
  AuditLogEntry,
  BnbRoom,
  DeviceConfigRecord,
  DeviceMode,
  DeviceRoleType,
  FloorAreaConfig,
  LicenseRecord,
  RestaurantTable,
  StaffMember,
} from '../types/pos';
import { hashStaffPin } from '../utils/pinHash';
import {
  AdminAccessStore,
  getEffectiveAdminAccess,
  readAdminAccessStore,
} from '../utils/adminAccessControl';
import { DeveloperConsoleModal } from './DeveloperConsoleModal';
import { PWAInstallButton } from './PWAInstallButton';
import {
  CentralServerHealth,
  centralServerLogin,
} from '../utils/centralServerClient';
import {
  DEFAULT_SUPPORT_DETAILS,
  normalizeSafeUrl,
  SplashDurationSeconds,
  SupportDetails,
} from '../utils/systemSettings';

interface StaffLoginScreenProps {
  restaurantName: string;
  staffList: StaffMember[];
  cloudUser: User | null;
  authLoading: boolean;
  onCloudSignIn: () => void;
  onCloudEmailSignIn: (email: string, password: string) => Promise<void>;
  onCloudSignOut: () => void;
  onLoginSuccess: (staff: StaffMember) => void;
  onSubmitPinResetRequest: (username: string, note?: string) => void;
  onOpenCustomerTableMap?: () => void;
  onOpenCustomerQrMenu?: () => void;
  sessionNotice?: string;
  deviceLabel?: string;
  license?: LicenseRecord;
  licenseRegistry?: LicenseRecord[];
  licenseBlockedReason?: string;
  onSaveLicense?: (next: LicenseRecord) => void;
  onAddRegistryKey?: (entry: LicenseRecord) => void;
  supportDetails?: SupportDetails;
  onSaveSupportDetails?: (next: SupportDetails) => void;
  splashDurationSeconds?: SplashDurationSeconds;
  onChangeSplashDuration?: (seconds: SplashDurationSeconds) => void;
  auditLogs?: AuditLogEntry[];
  onAuditDeveloperEvent?: (actionType: AuditActionType, summary: string) => void;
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
  isBrowserOnline?: boolean;
  deviceRole?: DeviceRoleType | null;
  onRestoreFullBackup?: () => void;
  serverHealth?: CentralServerHealth | null;
  onCentralAuthenticated?: (payload: {
    staff: StaffMember;
    adminAccessStore?: AdminAccessStore;
  }) => void;
  migrationSnapshot?: {
    categories: string[];
    products: import('../types/pos').Product[];
    orders: import('../types/pos').PosOrder[];
  };
}

type LoginTab = 'pin' | 'cloud' | 'forgot';

const KEYPAD_NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const CUSTOM_TECH_LOGO_KEY = 'nps_majinda_tech_logo_v1';

export const StaffLoginScreen: React.FC<StaffLoginScreenProps> = ({
  restaurantName,
  staffList,
  cloudUser,
  authLoading,
  onCloudSignIn,
  onCloudEmailSignIn,
  onCloudSignOut,
  onLoginSuccess,
  onSubmitPinResetRequest,
  onOpenCustomerTableMap,
  onOpenCustomerQrMenu,
  sessionNotice,
  deviceLabel,
  license,
  licenseRegistry = [],
  licenseBlockedReason,
  onSaveLicense,
  onAddRegistryKey,
  supportDetails,
  onSaveSupportDetails,
  splashDurationSeconds,
  onChangeSplashDuration,
  auditLogs = [],
  onAuditDeveloperEvent,
  taxRate,
  onUpdateRestaurantName,
  onUpdateTaxRate,
  areas,
  tables,
  rooms,
  onAddArea,
  onRenameArea,
  onDeleteArea,
  onAddTable,
  onUpdateTablePosition,
  onDeleteTable,
  deviceConfig,
  connectedDevices,
  onUpdateDeviceConfig,
  adminAccessStore,
  onUpdateAdminAccessStore,
  onAddStaff,
  onUpdateStaff,
  isBrowserOnline = true,
  deviceRole,
  onRestoreFullBackup,
  serverHealth,
  onCentralAuthenticated,
  migrationSnapshot,
}) => {
  const support = supportDetails ?? DEFAULT_SUPPORT_DETAILS;
  const safeWebsiteUrl = normalizeSafeUrl(support.website);
  const [devConsoleOpen, setDevConsoleOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<LoginTab>('pin');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  // Cloud Sign In (Email + Password Admin/HR remote)
  const [cloudEmail, setCloudEmail] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [cloudError, setCloudError] = useState('');

  // Forgot PIN request state
  const [forgotUsername, setForgotUsername] = useState('');
  const [forgotNote, setForgotNote] = useState('');
  const [forgotSentMsg, setForgotSentMsg] = useState('');

  // MAJINDA TECH logo & hidden 5-tap / long-press Developer Login access
  const [customLogo, setCustomLogo] = useState<string>(() => {
    try {
      return localStorage.getItem(CUSTOM_TECH_LOGO_KEY) || '';
    } catch {
      return '';
    }
  });
  const tapTimestampsRef = useRef<number[]>([]);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef<boolean>(false);

  const openDeveloperConsole = useCallback(() => {
    tapTimestampsRef.current = [];
    setDevConsoleOpen(true);
  }, []);

  const handleTechLogoTap = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimestampsRef.current = recent;
    if (recent.length >= 5) {
      openDeveloperConsole();
    }
  };

  const handleTechLogoPointerDown = () => {
    longPressTriggeredRef.current = false;
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      longPressTimerRef.current = null;
      openDeveloperConsole();
    }, 800);
  };

  const cancelTechLogoLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const attemptLogin = useCallback(
    async (candidatePin: string, candidateUsername?: string) => {
      const cleanUser = (candidateUsername ?? username).trim();
      if (!cleanUser) {
        setError('Enter your username first before entering your PIN.');
        setPin('');
        return;
      }

      // 1. Try Central Local Server (PostgreSQL + backend RBAC + scrypt) when database is connected
      if (serverHealth?.databaseReady) {
        const serverAuth = await centralServerLogin({
          username: cleanUser,
          pin: candidatePin,
          deviceId: deviceConfig?.deviceId || 'local_terminal',
          deviceName: deviceConfig?.deviceName || deviceLabel || 'POS Terminal',
          deviceRole: deviceRole || undefined,
        });

        if (serverAuth.ok && serverAuth.staff) {
          if (serverAuth.staff.role === 'Admin' || serverAuth.staff.role === 'Manager' || serverAuth.staff.role === 'Supervisor') {
            const effAdmin = getEffectiveAdminAccess(
              serverAuth.adminAccessStore ?? adminAccessStore ?? readAdminAccessStore(),
              serverAuth.staff
            );
            if (effAdmin && !effAdmin.enabled) {
              setError(
                `Account "${serverAuth.staff.name}" is currently deactivated. Please contact your system administrator.`
              );
              setPin('');
              return;
            }
          }
          if (
            licenseBlockedReason &&
            serverAuth.staff.role !== 'Admin' &&
            serverAuth.staff.role !== 'Manager'
          ) {
            setError(
              `${licenseBlockedReason} New shifts are blocked — contact your software provider to renew the license. No data has been deleted.`
            );
            setPin('');
            return;
          }
          setError('');
          setPin('');
          onCentralAuthenticated?.({
            staff: serverAuth.staff,
            adminAccessStore: serverAuth.adminAccessStore,
          });
          onLoginSuccess(serverAuth.staff);
          return;
        }

        if (!serverAuth.databaseUnavailable) {
          setError(serverAuth.error || 'Incorrect username or PIN on central server.');
          setPin('');
          return;
        }
      }

      // 2. Offline / Preview Fallback against local IndexedDB staff store
      const candidateHash = hashStaffPin(candidatePin);
      const userMatches = staffList.filter(
        (s) => s.name.trim().toLowerCase() === cleanUser.toLowerCase()
      );

      if (userMatches.length === 0) {
        if (cleanUser.toLowerCase() === 'admin' && candidatePin === '1234' && staffList.length === 0) {
          setError('');
          setPin('');
          onLoginSuccess({
            id: 'staff_admin',
            name: 'Admin',
            role: 'Admin',
            pinHash: hashStaffPin('1234'),
            active: true,
          });
          return;
        }
        setError(`Username "${cleanUser}" not found. Check spelling or ask Admin to load this user.`);
        setPin('');
        return;
      }

      const activeMatches = userMatches.filter((s) => s.active);
      if (activeMatches.length === 0) {
        setError(`Account "${userMatches[0].name}" is currently disabled. Contact Admin.`);
        setPin('');
        return;
      }

      const matched = activeMatches.find((s) => s.pinHash === candidateHash);
      if (matched) {
        if (matched.role === 'Admin' || matched.role === 'Manager' || matched.role === 'Supervisor') {
          const effAdmin = getEffectiveAdminAccess(
            adminAccessStore ?? readAdminAccessStore(),
            matched
          );
          if (effAdmin && !effAdmin.enabled) {
            setError(
              `Account "${matched.name}" is currently deactivated. Please contact your system administrator.`
            );
            setPin('');
            return;
          }
        }
        if (
          licenseBlockedReason &&
          matched.role !== 'Admin' &&
          matched.role !== 'Manager'
        ) {
          setError(
            `${licenseBlockedReason} New shifts are blocked — contact your software provider to renew the license. No data has been deleted.`
          );
          setPin('');
          return;
        }
        setError('');
        setPin('');
        onLoginSuccess(matched);
        return;
      }

      setError(`Incorrect PIN for "${activeMatches[0].name}". Please check your 4-digit PIN and try again.`);
      setPin('');
    },
    [
      adminAccessStore,
      deviceConfig,
      deviceLabel,
      deviceRole,
      licenseBlockedReason,
      onCentralAuthenticated,
      onLoginSuccess,
      serverHealth?.databaseReady,
      staffList,
      username,
    ]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (activeTab !== 'pin') return;
      setError('');
      setPin((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + digit;
        if (next.length === 4) {
          window.setTimeout(() => attemptLogin(next), 90);
        }
        return next;
      });
    },
    [activeTab, attemptLogin]
  );

  const handleBackspace = useCallback(() => {
    setError('');
    setPin((prev) => prev.slice(0, -1));
  }, []);

  const handleClear = useCallback(() => {
    setError('');
    setPin('');
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTab !== 'pin' || devConsoleOpen) return;
      const target = e.target as HTMLElement | null;
      const isTypingInField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isTypingInField) {
        if (e.key === 'Enter' && pin.length === 4) {
          e.preventDefault();
          attemptLogin(pin);
        }
        return;
      }
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      } else if (e.key === 'Enter' && pin.length === 4) {
        e.preventDefault();
        attemptLogin(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, attemptLogin, devConsoleOpen, handleBackspace, handleClear, handleDigit, pin]);

  const handleCloudEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloudError('');
    if (!cloudEmail.trim() || !cloudPassword) {
      setCloudError('Enter your Admin/HR email and password.');
      return;
    }
    try {
      await onCloudEmailSignIn(cloudEmail.trim(), cloudPassword);
      setCloudPassword('');
    } catch (err) {
      setCloudError(
        err instanceof Error
          ? err.message
          : 'Unable to sign in with those credentials.'
      );
    }
  };

  const handleForgotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = forgotUsername.trim();
    if (!clean) return;
    onSubmitPinResetRequest(clean, forgotNote.trim() || undefined);
    setForgotSentMsg(
      `PIN reset request sent to Admin/HR for "${clean}". Admin will assign a new PIN in Staff & Clock.`
    );
    setForgotUsername('');
    setForgotNote('');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#072A1F] via-[#0B3D2E] to-[#114D3A] flex flex-col justify-between p-4 sm:p-6">
      {/* Top Quick Customer Access Bar */}
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap ${
              isBrowserOnline
                ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-200'
                : 'bg-amber-950/90 border-amber-400/80 text-amber-200'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isBrowserOnline ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {isBrowserOnline ? 'ONLINE' : 'OFFLINE'}
          </span>
          <span className="text-xs text-[#F5EEDD]/80 font-medium hidden sm:inline">
            NPS SUMMERBREEZE POS
          </span>
          {deviceRole && (
            <span className="px-2 py-0.5 rounded-lg bg-[#072A1F]/80 border border-[#C9A227]/45 text-[10px] font-bold text-[#F5EEDD] whitespace-nowrap">
              {deviceRole}
            </span>
          )}
          {deviceLabel && (
            <span className="px-2 py-0.5 rounded-lg bg-[#072A1F]/80 border border-[#C9A227]/45 text-[10px] font-bold text-[#C9A227] whitespace-nowrap">
              {deviceLabel}
            </span>
          )}
          {serverHealth?.ok && (
            <span
              className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold whitespace-nowrap ${
                serverHealth.databaseReady
                  ? 'bg-emerald-950/75 border-emerald-400/50 text-emerald-200'
                  : 'bg-[#072A1F]/80 border-[#C9A227]/45 text-[#C9A227]'
              }`}
            >
              {serverHealth.databaseReady
                ? 'PostgreSQL Ready'
                : serverHealth.runtimeMode === 'ai_studio_preview'
                  ? 'AI Studio Preview'
                  : 'Local Server'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 ml-auto flex-wrap">
          <PWAInstallButton compact />
          {onOpenCustomerTableMap && (
            <button
              type="button"
              onClick={onOpenCustomerTableMap}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#C9A227]/60 bg-[#072A1F]/70 hover:bg-[#114D3A] text-[#F5EEDD] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 text-[#C9A227]" />
              Table Map &amp; Book
            </button>
          )}
          {onOpenCustomerQrMenu && (
            <button
              type="button"
              onClick={onOpenCustomerQrMenu}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#C9A227]/60 bg-[#072A1F]/70 hover:bg-[#114D3A] text-[#C9A227] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              Customer QR Menu
            </button>
          )}
        </div>
      </div>

      {/* Centered Cream Card on Green Gradient */}
      <main className="flex-1 flex items-center justify-center py-5">
        <div className="w-full max-w-md bg-[#F5EEDD] border-2 border-[#C9A227]/70 rounded-3xl shadow-2xl overflow-hidden p-5 sm:p-7 space-y-4">
          {/* Big Dark Green Logo Box with Gold Serif NPS & SUMMERBREEZE */}
          <div className="bg-[#0B3D2E] border border-[#C9A227]/60 rounded-2xl px-6 py-4 text-center shadow-inner">
            <div className="font-serif-brand text-4xl sm:text-5xl font-bold tracking-wider text-[#C9A227] leading-none">
              NPS
            </div>
            <div className="mt-1 text-xs sm:text-sm font-semibold tracking-[0.28em] text-[#F5EEDD] uppercase">
              {restaurantName === 'NPS SUMMERBREEZE'
                ? 'SUMMERBREEZE'
                : restaurantName}
            </div>
            <p className="mt-1.5 text-[11px] text-[#C9A227]/90 font-medium">
              POS Cloud Based System
            </p>
          </div>

          {sessionNotice && (
            <div
              role="alert"
              className="rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900"
            >
              {sessionNotice}
            </div>
          )}

          {/* 3 Login Tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#E7DEC7] rounded-xl border border-[#D4C8AA]">
            <button
              type="button"
              onClick={() => {
                setActiveTab('pin');
                setError('');
              }}
              className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                activeTab === 'pin'
                  ? 'bg-[#0B3D2E] text-[#F5EEDD] shadow-xs'
                  : 'text-[#0B3D2E] hover:bg-[#F5EEDD]/70'
              }`}
            >
              PIN Login
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('cloud');
                setError('');
              }}
              className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                activeTab === 'cloud'
                  ? 'bg-[#0B3D2E] text-[#F5EEDD] shadow-xs'
                  : 'text-[#0B3D2E] hover:bg-[#F5EEDD]/70'
              }`}
            >
              Cloud Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('forgot');
                setError('');
                setForgotSentMsg('');
              }}
              className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                activeTab === 'forgot'
                  ? 'bg-[#0B3D2E] text-[#F5EEDD] shadow-xs'
                  : 'text-[#0B3D2E] hover:bg-[#F5EEDD]/70'
              }`}
            >
              Forgot PIN
            </button>
          </div>

          {/* TAB 1: USERNAME + PIN LOGIN */}
          {activeTab === 'pin' && (
            <div className="space-y-3.5">
              {/* Green Banner */}
              <div className="bg-[#0B3D2E] text-[#F5EEDD] rounded-xl px-4 py-2.5 text-center text-xs font-semibold border border-[#C9A227]/40">
                Enter your username and PIN
              </div>

              {/* Username Field Above PIN Boxes */}
              <div>
                <label
                  htmlFor="login-username-input"
                  className="block text-[11px] font-bold text-[#0B3D2E] mb-1 uppercase tracking-wide"
                >
                  Username
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#0B3D2E]/65 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-username-input"
                    type="text"
                    autoComplete="username"
                    maxLength={60}
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Type username (e.g. Admin, Cashier, Chef)"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-white border-2 border-[#D4C8AA] text-sm font-semibold text-[#0B3D2E] placeholder:text-[#8A7F66] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>
              </div>

              {/* 4 PIN Boxes */}
              <div
                className="flex items-center justify-center gap-3"
                aria-label="4-digit PIN entry"
              >
                {[0, 1, 2, 3].map((idx) => {
                  const char = pin[idx];
                  const isFilled = Boolean(char);
                  return (
                    <div
                      key={idx}
                      className={`w-13 h-14 rounded-xl border-2 flex items-center justify-center font-mono text-2xl font-bold transition-all ${
                        isFilled
                          ? 'bg-white border-[#0B3D2E] text-[#0B3D2E] shadow-xs'
                          : 'bg-white/80 border-[#CBBFA2] text-[#8A7F66]'
                      }`}
                    >
                      {isFilled ? '●' : ''}
                    </div>
                  );
                })}
              </div>

              {error && (
                <p className="text-center text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              {/* Number Pad 1-9, Clear gold button, 0, Delete */}
              <div className="grid grid-cols-3 gap-2.5">
                {KEYPAD_NUMBERS.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => handleDigit(num)}
                    className="min-h-[52px] rounded-xl bg-white hover:bg-[#FAF4E4] border border-[#D4C8AA] hover:border-[#C9A227] active:scale-95 font-mono text-xl font-bold text-[#0B3D2E] transition-all shadow-2xs"
                  >
                    {num}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={handleClear}
                  className="min-h-[52px] rounded-xl bg-[#C9A227] hover:bg-[#DFB943] active:scale-95 text-sm font-bold text-[#0B3D2E] transition-all shadow-2xs"
                >
                  Clear
                </button>

                <button
                  type="button"
                  onClick={() => handleDigit('0')}
                  className="min-h-[52px] rounded-xl bg-white hover:bg-[#FAF4E4] border border-[#D4C8AA] hover:border-[#C9A227] active:scale-95 font-mono text-xl font-bold text-[#0B3D2E] transition-all shadow-2xs"
                >
                  0
                </button>

                <button
                  type="button"
                  onClick={handleBackspace}
                  aria-label="Delete digit"
                  className="min-h-[52px] rounded-xl bg-white hover:bg-[#FAF4E4] border border-[#D4C8AA] active:scale-95 text-[#0B3D2E] flex items-center justify-center transition-all shadow-2xs"
                >
                  <Delete className="w-5 h-5" />
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: CLOUD SIGN IN (Email + Password Admin/HR Remote) */}
          {activeTab === 'cloud' && (
            <div className="space-y-4 bg-white rounded-2xl p-5 border border-[#D4C8AA]">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shrink-0">
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0B3D2E]">
                    Admin / HR Remote Cloud Sign In
                  </h2>
                  <p className="text-xs text-[#4A5D54] mt-0.5 leading-relaxed">
                    Sign in with your Admin or HR email &amp; password to sync NPS SUMMERBREEZE remotely.
                  </p>
                </div>
              </div>

              {cloudUser ? (
                <div className="p-3.5 rounded-xl bg-[#E7EFE9] border border-[#0B3D2E]/25 space-y-2.5">
                  <p className="text-xs font-semibold text-[#0B3D2E]">
                    Connected as {cloudUser.displayName || cloudUser.email}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('pin')}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#0B3D2E] text-[#F5EEDD] text-xs font-bold"
                    >
                      Continue to Staff Login
                    </button>
                    <button
                      type="button"
                      onClick={onCloudSignOut}
                      className="min-h-[42px] px-3 py-2 rounded-xl border border-[#0B3D2E]/30 text-[#0B3D2E] text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => void handleCloudEmailSubmit(e)} className="space-y-3">
                  <div>
                    <label
                      htmlFor="cloud-email"
                      className="block text-xs font-bold text-[#0B3D2E] mb-1"
                    >
                      Admin / HR Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#4A5D54] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="cloud-email"
                        type="email"
                        required
                        value={cloudEmail}
                        onChange={(e) => setCloudEmail(e.target.value)}
                        placeholder="admin@npssummerbreeze.co.za"
                        className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="cloud-password"
                      className="block text-xs font-bold text-[#0B3D2E] mb-1"
                    >
                      Password
                    </label>
                    <input
                      id="cloud-password"
                      type="password"
                      required
                      value={cloudPassword}
                      onChange={(e) => setCloudPassword(e.target.value)}
                      placeholder="Enter Admin/HR password"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                    />
                  </div>

                  {cloudError && (
                    <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {cloudError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Cloud className="w-4 h-4" />
                    {authLoading ? 'Signing In...' : 'Sign In (Admin / HR Remote)'}
                  </button>

                  <div className="pt-1 border-t border-[#EFE8DA]">
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={onCloudSignIn}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D4C8AA] hover:bg-[#FAF4E6] text-[#0B3D2E] text-xs font-semibold transition-colors"
                    >
                      Or Sync Workspace with Google
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 3: FORGOT PIN */}
          {activeTab === 'forgot' && (
            <div className="space-y-4 bg-white rounded-2xl p-5 border border-[#D4C8AA]">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#C9A227]/20 text-[#0B3D2E] flex items-center justify-center shrink-0">
                  <HelpCircle className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0B3D2E]">
                    Request PIN Reset
                  </h2>
                  <p className="text-xs text-[#4A5D54] mt-0.5 leading-relaxed">
                    Enter your username below to send a PIN reset request to Admin/HR. Admin will reset your PIN in Staff &amp; Clock.
                  </p>
                </div>
              </div>

              <form onSubmit={handleForgotSubmit} className="space-y-3">
                <div>
                  <label
                    htmlFor="forgot-username"
                    className="block text-xs font-bold text-[#0B3D2E] mb-1"
                  >
                    Username *
                  </label>
                  <input
                    id="forgot-username"
                    type="text"
                    required
                    maxLength={60}
                    value={forgotUsername}
                    onChange={(e) => setForgotUsername(e.target.value)}
                    placeholder="e.g. Kalonji"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="forgot-note"
                    className="block text-xs font-bold text-[#0B3D2E] mb-1"
                  >
                    Shift / Note (optional)
                  </label>
                  <input
                    id="forgot-note"
                    type="text"
                    maxLength={120}
                    value={forgotNote}
                    onChange={(e) => setForgotNote(e.target.value)}
                    placeholder="e.g. Evening Patio shift"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>

                {forgotSentMsg && (
                  <p className="text-xs font-semibold text-[#0B3D2E] bg-[#E7EFE9] border border-[#0B3D2E]/25 rounded-xl px-3 py-2.5">
                    {forgotSentMsg}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <KeyRound className="w-4 h-4" />
                  Send Reset Request to Admin/HR
                </button>
              </form>
            </div>
          )}

          {/* MAJINDA TECH Branding Footer Under Keypad (Hidden: 5 taps or long-press for Developer Login) */}
          <div className="pt-3 border-t border-[#D4C8AA] flex items-start gap-3">
            <button
              type="button"
              onClick={handleTechLogoTap}
              onPointerDown={handleTechLogoPointerDown}
              onPointerUp={cancelTechLogoLongPress}
              onPointerLeave={cancelTechLogoLongPress}
              onPointerCancel={cancelTechLogoLongPress}
              onContextMenu={(e) => e.preventDefault()}
              aria-label="MAJINDA TECH logo"
              className="w-11 h-11 rounded-xl overflow-hidden border border-[#C9A227]/70 bg-[#0B3D2E] shrink-0 active:scale-95 transition-transform focus:outline-none select-none touch-manipulation"
            >
              <img
                src={customLogo || majindaLogoDefault}
                alt="MAJINDA TECH"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
            <div className="min-w-0 text-[11px] leading-snug text-[#0B3D2E] space-y-0.5">
              <p className="font-bold">
                Powered by {support.companyName}
              </p>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[#4A5D54]">
                {support.phone && (
                  <a
                    href={`tel:${support.phone.replace(/[^\d+]/g, '')}`}
                    className="font-mono font-bold text-[#0B3D2E] underline decoration-[#C9A227]"
                  >
                    {support.phone}
                  </a>
                )}
                {support.email && (
                  <a
                    href={`mailto:${support.email}`}
                    className="hover:text-[#0B3D2E] underline decoration-[#C9A227]/70 break-all"
                  >
                    {support.email}
                  </a>
                )}
                {safeWebsiteUrl && (
                  <a
                    href={safeWebsiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[#0B3D2E] underline decoration-[#C9A227]/70"
                  >
                    {support.website.replace(/^https?:\/\//i, '')}
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Required Footer */}
      <footer className="text-center text-xs text-[#F5EEDD]/85 font-medium py-2">
        NPS SUMMERBREEZE - 7, 11th Avenue, Summerstrand, Gqeberha
      </footer>

      {/* Hidden Developer Login & Console (5 taps or long-press on MAJINDA TECH logo) */}
      {devConsoleOpen &&
        license &&
        onSaveLicense &&
        onAddRegistryKey &&
        onSaveSupportDetails &&
        onChangeSplashDuration &&
        onAuditDeveloperEvent && (
          <DeveloperConsoleModal
            license={license}
            registry={licenseRegistry}
            onSaveLicense={onSaveLicense}
            onAddRegistryKey={onAddRegistryKey}
            supportDetails={support}
            onSaveSupportDetails={onSaveSupportDetails}
            splashDurationSeconds={splashDurationSeconds ?? 10}
            onChangeSplashDuration={onChangeSplashDuration}
            auditLogs={auditLogs}
            onAuditDeveloperEvent={onAuditDeveloperEvent}
            customLogo={customLogo}
            onCustomLogoChange={setCustomLogo}
            onClose={() => setDevConsoleOpen(false)}
            restaurantName={restaurantName}
            taxRate={taxRate}
            onUpdateRestaurantName={onUpdateRestaurantName}
            onUpdateTaxRate={onUpdateTaxRate}
            areas={areas}
            tables={tables}
            rooms={rooms}
            onAddArea={onAddArea}
            onRenameArea={onRenameArea}
            onDeleteArea={onDeleteArea}
            onAddTable={onAddTable}
            onUpdateTablePosition={onUpdateTablePosition}
            onDeleteTable={onDeleteTable}
            deviceConfig={deviceConfig}
            connectedDevices={connectedDevices}
            onUpdateDeviceConfig={onUpdateDeviceConfig}
            staffList={staffList}
            adminAccessStore={adminAccessStore}
            onUpdateAdminAccessStore={onUpdateAdminAccessStore}
            onAddStaff={onAddStaff}
            onUpdateStaff={onUpdateStaff}
            onRestoreFullBackup={onRestoreFullBackup}
            migrationSnapshot={migrationSnapshot}
          />
        )}
    </div>
  );
};
