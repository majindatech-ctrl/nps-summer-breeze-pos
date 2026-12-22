import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BedDouble,
  Bell,
  Calendar,
  ChefHat,
  Clock,
  Cloud,
  CloudOff,
  HardDrive,
  Lock,
  LogOut,
  MapPin,
  Monitor,
  Package,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { DEFAULT_CATEGORIES, DEFAULT_PRODUCTS } from './data/defaultMenu';
import { DEFAULT_STAFF } from './data/defaultStaff';
import {
  DEFAULT_GRVS,
  DEFAULT_INGREDIENTS,
  DEFAULT_RECIPES,
  DEFAULT_STOCK_REQUESTS,
  DEFAULT_SUPPLIERS,
  DEFAULT_WASTAGE_ENTRIES,
} from './data/defaultInventory';
import { DEFAULT_BOOKINGS, DEFAULT_TABLES, DEFAULT_AREAS } from './data/defaultTables';
import { DEFAULT_BNB_ROOMS } from './data/defaultRooms';
import { DEFAULT_DRIVERS, DEFAULT_STARTER_ORDERS } from './data/defaultDeliveries';
import {
  DEFAULT_MENU_SPECIALS,
  DEFAULT_UNIVERSAL_DISPLAYS,
} from './data/defaultDisplays';
import {
  BnbRoom,
  BookingStatus,
  CartItem,
  CustomerFeedback,
  DeliveryStage,
  DepartmentPermission,
  DeviceMode,
  DeviceRoleType,
  DeviceConfigRecord,
  ActiveSessionRecord,
  AuditActionType,
  AuditLogEntry,
  OfflineQueueItem,
  LicenseRecord,
  DriverInfo,
  FloorArea,
  FloorAreaConfig,
  GoodsReturnLineItem,
  GoodsReturnRecord,
  GrvLineItem,
  GrvRecord,
  Ingredient,
  IngredientBaseUnit,
  KitchenTicketStage,
  MenuCategory,
  MenuSpecial,
  OrderLineItem,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PayrollRecord,
  PinResetRequest,
  PosOrder,
  Product,
  ProductComboItem,
  QrMenuSettings,
  Recipe,
  RecipeIngredientLine,
  RememberedCustomerOrder,
  ReservationPolicyConfig,
  RestaurantTable,
  RoomServiceDetails,
  SettlementMode,
  StaffClockEntry,
  StaffContract,
  StaffGrievance,
  StaffLeaveRequest,
  StaffMember,
  StaffRole,
  StaffRosterShift,
  StaffWarning,
  StockRequest,
  StockRequestStatus,
  Supplier,
  SyncMode,
  TableBooking,
  TableStatus,
  CashUpSubmission,
  EndDayLockRecord,
  UniversalDisplayConfig,
  UniversalDisplaySyncBundle,
  WastageEntry,
} from './types/pos';
import {
  canStaffAccessTab,
  getDefaultTabForStaff,
  hasAnyPermission,
  hasPermission,
  ROLE_DEFAULT_PERMISSIONS,
} from './utils/permissions';
import {
  ACTIVE_SESSIONS_STORAGE_KEY,
  getDefaultTabForDeviceAndStaff,
  getDeviceModeMeta,
  isTabAllowedForDevice,
  LOCAL_AUDIT_LOGS_STORAGE_KEY,
  readLocalDeviceConfig,
  sanitizeFirestoreId,
  saveLocalDeviceConfig,
} from './utils/deviceAccess';
import {
  adminLevelAtLeast,
  AdminAccessLevel,
  AdminAccessStore,
  AdminFunctionKey,
  getAdminFunctionLevel,
  getEffectiveAdminAccess,
  isAdminTabVisible,
  isControlledManagementRole,
  parseAdminAccessStoreJson,
  readAdminAccessStore,
  saveAdminAccessStore,
  VIEW_ONLY_BLOCK_MESSAGE,
} from './utils/adminAccessControl';
import {
  computeRefundEligibility,
  isHoldExpired,
  readReservationPolicy,
  saveReservationPolicy,
} from './utils/reservationPolicy';
import {
  commitBookingAtomically,
  confirmTableHolds,
  releaseTableHold,
  serializeBookingMetaJson,
} from './utils/reservationTransactions';
import {
  enqueueOfflineWrite,
  flushOfflineQueue,
  readOfflineQueue,
} from './utils/cloudSyncQueue';
import firebaseConfig from '../firebase-applet-config.json';
import {
  checkTableDoubleBooking,
  isBookingReserved,
} from './utils/bookingUtils';
import {
  calculateRecipePortions,
  computeStockDeductionsForItems,
  convertToBaseUnit,
  roundStock,
} from './utils/units';
import {
  ALL_POS_STORAGE_KEYS,
  generateUniqueId,
  idbGetAll,
  idbSet,
  idbSetMany,
  persistKeyEverywhere,
  readLocalDeviceRole,
  safeLocalStorageSet,
  saveLocalDeviceRole,
} from './utils/offlineDb';
import { computeInclusiveVat, formatRandComma } from './utils/rand';
import { isDrinkCategory, isDrinkProduct } from './utils/menuClassification';
import {
  calculateQueueEstimatedMinutes,
  formatOptionsLabel,
} from './utils/orderPreferences';
import {
  CustomerDisplayInteractionEvent,
  extractDisplaySlugFromLocation,
  pushDisplayBundleLocal,
  pushDisplayBundleServer,
  UNIVERSAL_DISPLAY_CHANNEL,
  UNIVERSAL_DISPLAY_INTERACTION_KEY,
} from './utils/displaySync';
import { ProductCard } from './components/ProductCard';
import { CartPanel, CheckoutPayload } from './components/CartPanel';
import { ReceiptModal } from './components/ReceiptModal';
import { OrdersView } from './components/OrdersView';
import { MenuManagerView } from './components/MenuManagerView';
import { KitchenDisplayView } from './components/KitchenDisplayView';
import { UniversalDisplayView } from './components/UniversalDisplayView';
import { StaffLoginScreen } from './components/StaffLoginScreen';
import { StaffManagerView } from './components/StaffManagerView';
import { InventoryRoleMode, InventoryView } from './components/InventoryView';
import { TableMapView } from './components/TableMapView';
import {
  BnbRoomsView,
  RoomBookingPayload,
  RoomCheckoutSettlement,
} from './components/BnbRoomsView';
import { DeliveryView } from './components/DeliveryView';
import { QrMenuView } from './components/QrMenuView';
import { AdminAccessPanel } from './components/AdminAccessPanel';
import { LicenseView } from './components/LicenseView';
import { SplashScreen } from './components/SplashScreen';
import { PinLockOverlay } from './components/PinLockOverlay';
import { DeviceRoleModal } from './components/DeviceRoleModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  CentralServerHealth,
  centralMutateOrQueue,
  centralRequestQrBill,
  centralServerLogout,
  centralSubmitPublicQrOrder,
  centralSyncAdminMatrix,
  centralSyncOrderCreate,
  centralSyncOrderPatch,
  checkCentralServerHealth,
  fetchCentralBootstrap,
  fetchPublicQrMenu,
  flushCentralSyncQueue,
  getCentralBearerToken,
  readCentralSyncQueue,
} from './utils/centralServerClient';
import {
  connectPosSocket,
  disconnectPosSocket,
  refreshSocketSubscriptions,
} from './utils/socketClient';
import {
  SettingsAutoLockPanel,
  SettingsBackupPanel,
  SettingsSupportPanel,
} from './components/SettingsExtrasPanel';
import { ReservationPolicyPanel } from './components/ReservationPolicyPanel';
import {
  AUTO_LOCK_DEVICES,
  AutoLockSettings,
  readAutoLockSettings,
  readSplashDurationSeconds,
  readSupportDetails,
  resolveAutoLockDeviceKey,
  saveAutoLockSettings,
  saveSplashDurationSeconds,
  saveSupportDetails,
  SplashDurationSeconds,
  SupportDetails,
} from './utils/systemSettings';
import {
  computeLicenseEvaluation,
  readLicenseRegistry,
  readLicenseState,
  resolveLicenseKey,
  saveLicenseRegistry,
  saveLicenseState,
} from './utils/licenseManager';

type ActiveTab =
  | 'register'
  | 'menu'
  | 'tables'
  | 'bnb'
  | 'delivery'
  | 'kitchen'
  | 'inventory'
  | 'qrmenu'
  | 'staff'
  | 'admin'
  | 'orders'
  | 'license'
  | 'customer';

const LIVE_DISPLAY_KEY = 'nps_summerbreeze_live_display_v2';
const DISPLAY_CHANNEL_NAME = 'nps_summerbreeze_customer_display_v2';

const LOCAL_ORDERS_KEY = 'nps_summerbreeze_orders_v3';
const LOCAL_MENU_KEY = 'nps_summerbreeze_menu_v3';
const LOCAL_CATEGORIES_KEY = 'nps_summerbreeze_categories_v3';
const LOCAL_PHOTOS_KEY = 'nps_summerbreeze_local_photos_v3';
const LOCAL_TAX_KEY = 'nps_summerbreeze_tax_v3';
const LOCAL_STORE_NAME_KEY = 'nps_summerbreeze_store_name_v3';
const LOCAL_STAFF_KEY = 'nps_summerbreeze_staff_v4';
const LOCAL_CLOCK_KEY = 'nps_summerbreeze_clock_entries_v3';
const LOCAL_ROSTER_KEY = 'nps_summerbreeze_roster_v1';
const LOCAL_CONTRACTS_KEY = 'nps_summerbreeze_contracts_v4';
const LOCAL_LEAVE_KEY = 'nps_summerbreeze_leave_v4';
const LOCAL_GRIEVANCES_KEY = 'nps_summerbreeze_grievances_v1';
const LOCAL_WARNINGS_KEY = 'nps_summerbreeze_warnings_v1';
const LOCAL_PAYROLL_KEY = 'nps_summerbreeze_payroll_v4';
const LOCAL_SUPPLIERS_KEY = 'nps_summerbreeze_suppliers_v3';
const LOCAL_INGREDIENTS_KEY = 'nps_summerbreeze_ingredients_v3';
const LOCAL_RECIPES_KEY = 'nps_summerbreeze_recipes_v3';
const LOCAL_GRVS_KEY = 'nps_summerbreeze_grvs_v3';
const LOCAL_RETURNS_KEY = 'nps_summerbreeze_returns_v4';
const LOCAL_STOCK_REQUESTS_KEY = 'nps_summerbreeze_stock_requests_v3';
const LOCAL_WASTAGE_KEY = 'nps_summerbreeze_wastage_v3';
const LOCAL_TABLES_KEY = 'nps_summerbreeze_tables_v4';
const LOCAL_AREAS_KEY = 'nps_summerbreeze_floor_areas_v1';
const LOCAL_BOOKINGS_KEY = 'nps_summerbreeze_bookings_v3';
const LOCAL_ROOMS_KEY = 'nps_summerbreeze_bnb_rooms_v3';
const LOCAL_QR_SETTINGS_KEY = 'nps_summerbreeze_qr_settings_v3';
const LOCAL_REMEMBERED_QR_KEY = 'nps_summerbreeze_remembered_qr_v3';
const LOCAL_SYNC_MODE_KEY = 'nps_summerbreeze_sync_mode_v3';
const LOCAL_PIN_RESETS_KEY = 'nps_summerbreeze_pin_resets_v3';
const LOCAL_FEEDBACK_KEY = 'nps_summerbreeze_feedback_v1';
const LOCAL_TILL_DRAFT_KEY = 'nps_summerbreeze_till_draft_v1';
const LOCAL_TIP_MAX_KEY = 'nps_summerbreeze_max_tip_v1';
const LOCAL_DISPLAYS_KEY = 'nps_summerbreeze_universal_displays_v1';
const LOCAL_SPECIALS_KEY = 'nps_summerbreeze_specials_v1';
const LOCAL_DISPLAY_TARGET_KEY = 'nps_summerbreeze_target_display_v1';
const LOCAL_DISPLAY_ENABLED_KEY = 'nps_summerbreeze_customer_display_enabled_v1';
const LOCAL_CASHUPS_KEY = 'nps_summerbreeze_cashups_v1';
const LOCAL_LOCKED_DAYS_KEY = 'nps_summerbreeze_locked_days_v1';
const LOCAL_HIDDEN_IDS_KEY = 'nps_summerbreeze_hidden_ids_v1';

const DEFAULT_STARTER_FEEDBACK: CustomerFeedback[] = [
  {
    id: 'fb_seed_1',
    orderId: 'seed_ord_1',
    orderNumber: '1038',
    tableOrCustomer: 'T2 · Inside Main Hall',
    staffId: 'staff_waiter',
    staffName: 'Waiter',
    staffRole: 'Waiter',
    serviceRating: 5,
    foodRating: 5,
    comment: 'Super friendly service and the Karoo lamb chops arrived sizzling hot!',
    createdAtIso: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'fb_seed_2',
    orderId: 'seed_ord_2',
    orderNumber: '1039',
    tableOrCustomer: 'T6 · Bar Lounge',
    staffId: 'staff_barman',
    staffName: 'Barman',
    staffRole: 'Barman',
    serviceRating: 5,
    foodRating: 4,
    comment: 'Ice cold craft cocktails and fast bar tab settlement.',
    createdAtIso: new Date(Date.now() - 2.5 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'fb_seed_3',
    orderId: 'seed_ord_3',
    orderNumber: '1040',
    tableOrCustomer: 'Takeaway Guest',
    staffId: 'staff_cashier',
    staffName: 'Cashier',
    staffRole: 'Cashier',
    serviceRating: 4,
    foodRating: 5,
    comment: 'Quick collection at counter, crisp chips and fresh hake.',
    createdAtIso: new Date(Date.now() - 90 * 60 * 1000).toISOString(),
  },
];

const DEFAULT_QR_SETTINGS: QrMenuSettings = {
  qrEnabled: true,
  paymentMode: 'hybrid_deposit',
  distributionMode: 'per_table',
  rememberLastOrder: true,
  depositAmount: 100,
};

function readJsonOrFallback<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readLocalTax(): number {
  try {
    const raw = localStorage.getItem(LOCAL_TAX_KEY);
    const parsed = raw ? parseFloat(raw) : 0.15;
    return Number.isNaN(parsed) ? 0.15 : parsed;
  } catch {
    return 0.15;
  }
}

function readLocalStoreName(): string {
  try {
    return localStorage.getItem(LOCAL_STORE_NAME_KEY) || 'NPS SUMMERBREEZE';
  } catch {
    return 'NPS SUMMERBREEZE';
  }
}

function readLocalSyncMode(): SyncMode {
  try {
    const raw = localStorage.getItem(LOCAL_SYNC_MODE_KEY);
    if (raw === 'usb_offline' || raw === 'cloud_hybrid' || raw === 'cloud_only') {
      return raw;
    }
    return 'cloud_hybrid';
  } catch {
    return 'cloud_hybrid';
  }
}

function matchTableByLabel(
  tables: RestaurantTable[],
  label: string
): RestaurantTable | undefined {
  const clean = label.trim().toLowerCase();
  if (!clean) return undefined;
  return tables.find((t) => {
    const num = t.tableNumber.trim().toLowerCase();
    const digits = num.replace(/^t/, '');
    return clean === num || clean === `table ${digits}`;
  });
}

function canAccessTab(staff: StaffMember | null | undefined, tab: ActiveTab): boolean {
  if (!staff) return false;
  if (tab === 'license') {
    return staff.role === 'Admin' || staff.role === 'Manager';
  }
  if (tab === 'orders') {
    return (
      staff.role === 'Admin' ||
      staff.role === 'Manager' ||
      hasPermission(staff, 'admin_security')
    );
  }
  return canStaffAccessTab(staff, tab);
}

function normalizeTableStatus(status: string | undefined): TableStatus {
  if (status === 'Free' || status === 'Available') return 'Available';
  if (status === 'Booked' || status === 'Reserved') return 'Reserved';
  if (status === 'Occupied') return 'Occupied';
  if (status === 'Pending Payment') return 'Pending Payment';
  if (status === 'Cleaning') return 'Cleaning';
  if (status === 'Out of Service') return 'Out of Service';
  return 'Available';
}

function isLegacyCombinedHrBuyer(s: Pick<StaffMember, 'name' | 'title'>): boolean {
  const name = (s.name || '').toLowerCase();
  const title = (s.title || '').toLowerCase();
  return name.includes('hr/buyer') || name.includes('hr & buyer') || title.includes('hr/buyer');
}

function normalizeStaffMember(s: StaffMember): StaffMember {
  if (s.id === 'staff_admin' || s.name === 'Johan' || s.title === 'Owner/Manager') {
    return {
      ...s,
      name: 'Admin',
      title: 'All Departments',
      role: 'Admin',
      permissions:
        s.permissions && s.permissions.length > 0
          ? s.permissions
          : [...ROLE_DEFAULT_PERMISSIONS.Admin],
    };
  }
  const perms = s.permissions ?? [];
  const hasLegacyMixed = perms.includes('recipes_stock_req');
  if (s.id === 'staff_chef' || (s.role === 'Chef' && hasLegacyMixed)) {
    const needsReset =
      perms.length === 0 ||
      hasLegacyMixed ||
      !perms.includes('food_menu') ||
      !perms.includes('kitchen_stock') ||
      perms.includes('bar_bumper') ||
      perms.includes('bar_till') ||
      perms.includes('drinks_menu');
    return {
      ...s,
      title: 'Kitchen Food, Recipes & Stock',
      permissions: needsReset ? [...ROLE_DEFAULT_PERMISSIONS.Chef] : perms,
    };
  }
  if (s.id === 'staff_barman' || (s.role === 'Barman' && hasLegacyMixed)) {
    const needsReset =
      perms.length === 0 ||
      hasLegacyMixed ||
      !perms.includes('bar_till') ||
      !perms.includes('drinks_menu') ||
      !perms.includes('bar_stock') ||
      perms.includes('kitchen_bumper') ||
      perms.includes('food_menu');
    return {
      ...s,
      title: 'Bar Till, Drinks Menu & Bar Stock',
      permissions: needsReset ? [...ROLE_DEFAULT_PERMISSIONS.Barman] : perms,
    };
  }
  if (s.id === 'staff_hr' || s.role === 'HR') {
    const cleaned = perms.filter((p) => p !== 'buyer_ordering' && p !== 'menu_till' && p !== 'till_payment');
    return {
      ...s,
      title: 'HR, Staff, Grievances & Payroll',
      permissions: cleaned.length > 0 ? cleaned : [...ROLE_DEFAULT_PERMISSIONS.HR],
    };
  }
  if (s.id === 'staff_buyer' || s.role === 'Buyer') {
    const cleaned = perms.filter((p) => p !== 'hr_management');
    return {
      ...s,
      title: 'Stock Requests, Ordering & Suppliers',
      permissions: cleaned.length > 0 ? cleaned : [...ROLE_DEFAULT_PERMISSIONS.Buyer],
    };
  }
  return {
    ...s,
    permissions:
      perms.length > 0
        ? perms
        : [...(ROLE_DEFAULT_PERMISSIONS[s.role] ?? ROLE_DEFAULT_PERMISSIONS.Cashier)],
  };
}

function mapFirestoreOrderType(orderType: OrderType): 'Dine-In' | 'Takeout' | 'Patio' {
  if (orderType === 'Takeaway' || orderType === 'Own Delivery' || orderType === 'Uber Eats' || orderType === 'Bolt Food' || orderType === 'Mr D') {
    return 'Takeout';
  }
  if (orderType === 'Patio') return 'Patio';
  return 'Dine-In';
}

function mapFirestorePayment(method: PaymentMethod): 'Cash' | 'Card' | 'EFT' | 'SnapScan' {
  if (method === 'Cash' || method === 'Card' || method === 'EFT' || method === 'SnapScan') {
    return method;
  }
  return 'Card';
}

function mapFirestoreStaffRole(role: StaffRole): StaffRole {
  return role;
}

function mapFirestoreTableArea(area: FloorArea): FloorArea {
  return area;
}

function mapFirestoreTableStatus(status: TableStatus): TableStatus {
  return status;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [syncMode, setSyncMode] = useState<SyncMode>(readLocalSyncMode);

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('display') === 'customer') return 'customer';
      return 'register';
    } catch {
      return 'register';
    }
  });
  const [scannedTableCode, setScannedTableCode] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('table');
    } catch {
      return null;
    }
  });
  const [scannedRoomCode, setScannedRoomCode] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('room');
    } catch {
      return null;
    }
  });
  const [customerGuestMapOpen, setCustomerGuestMapOpen] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (
        params.get('view') !== 'qrmenu' &&
        (Boolean(params.get('table')) || params.get('view') === 'tables')
      );
    } catch {
      return false;
    }
  });
  const [customerQrMenuOpen, setCustomerQrMenuOpen] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('view') === 'qrmenu' || Boolean(params.get('room'));
    } catch {
      return false;
    }
  });

  // Search, Category & Stock Yes/No Filter on Menu & Till
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [stockFilterInOnly, setStockFilterInOnly] = useState<boolean>(true);

  // Store Config & Catalog
  const [restaurantName, setRestaurantName] = useState<string>(readLocalStoreName);
  const [categories, setCategories] = useState<MenuCategory[]>(() =>
    readJsonOrFallback(LOCAL_CATEGORIES_KEY, DEFAULT_CATEGORIES)
  );
  const initialHiddenIds = useMemo(
    () =>
      readJsonOrFallback<{
        products?: string[];
        staff?: string[];
        suppliers?: string[];
        ingredients?: string[];
        recipes?: string[];
        tables?: string[];
      }>(LOCAL_HIDDEN_IDS_KEY, {}),
    []
  );
  const [hiddenDefaultIds, setHiddenDefaultIds] = useState<string[]>(
    () => initialHiddenIds.products ?? []
  );
  const [hiddenStaffIds, setHiddenStaffIds] = useState<string[]>(
    () => initialHiddenIds.staff ?? []
  );
  const [hiddenSupplierIds, setHiddenSupplierIds] = useState<string[]>(
    () => initialHiddenIds.suppliers ?? []
  );
  const [hiddenIngredientIds, setHiddenIngredientIds] = useState<string[]>(
    () => initialHiddenIds.ingredients ?? []
  );
  const [hiddenRecipeIds, setHiddenRecipeIds] = useState<string[]>(
    () => initialHiddenIds.recipes ?? []
  );
  const [hiddenTableIds, setHiddenTableIds] = useState<string[]>(
    () => initialHiddenIds.tables ?? []
  );
  const [localPhotos, setLocalPhotos] = useState<Record<string, string>>(() =>
    readJsonOrFallback(LOCAL_PHOTOS_KEY, {})
  );
  const [products, setProducts] = useState<Product[]>(() =>
    readJsonOrFallback(LOCAL_MENU_KEY, DEFAULT_PRODUCTS)
  );
  const [firestoreItemIds, setFirestoreItemIds] = useState<Set<string>>(new Set());

  // Staff, Clock Entries, HR Records & PIN Reset Requests
  const [staffList, setStaffList] = useState<StaffMember[]>(() =>
    readJsonOrFallback(LOCAL_STAFF_KEY, DEFAULT_STAFF)
      .filter((s) => !isLegacyCombinedHrBuyer(s))
      .map(normalizeStaffMember)
  );
  const [firestoreStaffIds, setFirestoreStaffIds] = useState<Set<string>>(new Set());
  const [clockEntries, setClockEntries] = useState<StaffClockEntry[]>(() =>
    readJsonOrFallback(LOCAL_CLOCK_KEY, [])
  );
  const [rosterShifts, setRosterShifts] = useState<StaffRosterShift[]>(() =>
    readJsonOrFallback(LOCAL_ROSTER_KEY, [])
  );
  const [contracts, setContracts] = useState<StaffContract[]>(() =>
    readJsonOrFallback(LOCAL_CONTRACTS_KEY, [])
  );
  const [leaveRequests, setLeaveRequests] = useState<StaffLeaveRequest[]>(() =>
    readJsonOrFallback(LOCAL_LEAVE_KEY, [])
  );
  const [grievances, setGrievances] = useState<StaffGrievance[]>(() =>
    readJsonOrFallback(LOCAL_GRIEVANCES_KEY, [])
  );
  const [warnings, setWarnings] = useState<StaffWarning[]>(() =>
    readJsonOrFallback(LOCAL_WARNINGS_KEY, [])
  );
  const [payrollRecords, setPayrollRecords] = useState<PayrollRecord[]>(() =>
    readJsonOrFallback(LOCAL_PAYROLL_KEY, [])
  );
  const [pinResetRequests, setPinResetRequests] = useState<PinResetRequest[]>(() =>
    readJsonOrFallback(LOCAL_PIN_RESETS_KEY, [])
  );
  const [cashUpRecords, setCashUpRecords] = useState<CashUpSubmission[]>(() =>
    readJsonOrFallback(LOCAL_CASHUPS_KEY, [])
  );
  const [lockedDays, setLockedDays] = useState<EndDayLockRecord[]>(() =>
    readJsonOrFallback(LOCAL_LOCKED_DAYS_KEY, [])
  );
  const [currentStaff, setCurrentStaff] = useState<StaffMember | null>(null);
  const [deviceConfig, setDeviceConfig] = useState<DeviceConfigRecord>(readLocalDeviceConfig);
  const [connectedDevices, setConnectedDevices] = useState<DeviceConfigRecord[]>([]);
  const [activeSessions, setActiveSessions] = useState<ActiveSessionRecord[]>(() => {
    const mapObj = readJsonOrFallback<Record<string, ActiveSessionRecord>>(
      ACTIVE_SESSIONS_STORAGE_KEY,
      {}
    );
    return Object.values(mapObj);
  });
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    readJsonOrFallback(LOCAL_AUDIT_LOGS_STORAGE_KEY, [])
  );
  const [sessionNotice, setSessionNotice] = useState<string>('');
  const [liveEventToast, setLiveEventToast] = useState<string>('');
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isFlushingQueue, setIsFlushingQueue] = useState<boolean>(false);
  const [pendingQueueCount, setPendingQueueCount] = useState<number>(
    () => readOfflineQueue().length
  );
  const [syncPopoverOpen, setSyncPopoverOpen] = useState<boolean>(false);
  const [adminSubTab, setAdminSubTab] = useState<
    'staff' | 'devices' | 'backup' | 'support' | 'autolock' | 'reservations'
  >('staff');
  const [reservationPolicy, setReservationPolicy] = useState<ReservationPolicyConfig>(
    readReservationPolicy
  );
  const [splashDurationSeconds, setSplashDurationSeconds] = useState<SplashDurationSeconds>(
    readSplashDurationSeconds
  );
  const [splashContext, setSplashContext] = useState<'boot' | 'login' | 'unlock' | 'preview' | null>(
    'boot'
  );
  const [splashRunId, setSplashRunId] = useState<number>(1);
  const [supportDetails, setSupportDetails] = useState<SupportDetails>(readSupportDetails);
  const [autoLockSettings, setAutoLockSettings] = useState<AutoLockSettings>(readAutoLockSettings);
  const [isScreenLocked, setIsScreenLocked] = useState<boolean>(false);
  const [license, setLicense] = useState<LicenseRecord>(readLicenseState);
  const [licenseRegistry, setLicenseRegistry] = useState<LicenseRecord[]>(readLicenseRegistry);
  const [licenseWarningDismissed, setLicenseWarningDismissed] = useState<boolean>(false);
  const [adminAccessStore, setAdminAccessStore] = useState<AdminAccessStore>(readAdminAccessStore);
  const [adminBlockNotice, setAdminBlockNotice] = useState<string>('');
  const [deviceRole, setDeviceRole] = useState<DeviceRoleType | null>(
    () => readLocalDeviceRole()?.role ?? null
  );
  const [serverHealth, setServerHealth] = useState<CentralServerHealth | null>(null);
  const [socketConnected, setSocketConnected] = useState<boolean>(false);
  const [centralQueueCount, setCentralQueueCount] = useState<number>(0);
  const offlineHydratedRef = useRef<boolean>(false);
  const localSessionIdRef = useRef<string | null>(null);
  const currentStaffRef = useRef<StaffMember | null>(null);
  const deviceConfigRef = useRef<DeviceConfigRecord>(deviceConfig);
  const firestoreCashUpIdsRef = useRef<Set<string>>(new Set());
  const firestoreRoomIdsRef = useRef<Set<string>>(new Set());
  const firestoreDeviceIdsRef = useRef<Set<string>>(new Set());
  const firestoreSessionIdsRef = useRef<Set<string>>(new Set());

  const triggerSplash = useCallback((ctx: 'boot' | 'login' | 'unlock' | 'preview') => {
    setSplashRunId((n) => n + 1);
    setSplashContext(ctx);
  }, []);

  const handleFinishSplash = useCallback(() => {
    setSplashContext(null);
  }, []);

  const handleSaveSplashDuration = useCallback((seconds: SplashDurationSeconds) => {
    setSplashDurationSeconds(seconds);
    saveSplashDurationSeconds(seconds);
  }, []);

  const handleSaveSupportDetails = useCallback((next: SupportDetails) => {
    setSupportDetails(next);
    saveSupportDetails(next);
  }, []);

  const flashAdminBlock = useCallback((message: string) => {
    setAdminBlockNotice(message);
    window.setTimeout(() => {
      setAdminBlockNotice((cur) => (cur === message ? '' : cur));
    }, 4500);
  }, []);

  const handleSaveAutoLockSettings = useCallback(
    (next: AutoLockSettings) => {
      const actor = currentStaffRef.current;
      if (
        isControlledManagementRole(actor) &&
        !adminLevelAtLeast(getAdminFunctionLevel(adminAccessStore, actor, 'settings'), 'manage')
      ) {
        flashAdminBlock(VIEW_ONLY_BLOCK_MESSAGE);
        return;
      }
      setAutoLockSettings(next);
      saveAutoLockSettings(next);
    },
    [adminAccessStore, flashAdminBlock]
  );

  const getActiveAdminLevel = useCallback(
    (fnKey: AdminFunctionKey): AdminAccessLevel => {
      const actor = currentStaffRef.current;
      if (!isControlledManagementRole(actor)) return 'approve';
      return getAdminFunctionLevel(adminAccessStore, actor, fnKey);
    },
    [adminAccessStore]
  );

  const canCurrentAdminOperate = useCallback(
    (fnKey: AdminFunctionKey, _actionLabel: string): boolean => {
      const actor = currentStaffRef.current;
      if (!isControlledManagementRole(actor)) return true;
      const lvl = getAdminFunctionLevel(adminAccessStore, actor, fnKey);
      if (adminLevelAtLeast(lvl, 'manage')) return true;
      flashAdminBlock(VIEW_ONLY_BLOCK_MESSAGE);
      return false;
    },
    [adminAccessStore, flashAdminBlock]
  );

  const currentAutoLockDeviceKey = useMemo(
    () => resolveAutoLockDeviceKey(deviceConfig.mode, currentStaff?.role),
    [deviceConfig.mode, currentStaff?.role]
  );

  const activeAutoLockSeconds = currentAutoLockDeviceKey
    ? autoLockSettings[currentAutoLockDeviceKey]
    : 0;

  // Per-device inactivity auto-lock (preserves open table, order, cart, and payment state)
  useEffect(() => {
    if (!currentStaff) {
      setIsScreenLocked(false);
      return;
    }
    // Pause auto-lock while screen is already locked or splash screen is displaying
    if (isScreenLocked || splashContext !== null || activeAutoLockSeconds <= 0) return;

    let timerId = window.setTimeout(() => {
      setIsScreenLocked(true);
    }, activeAutoLockSeconds * 1000);

    let lastReset = Date.now();
    const resetTimer = (throttleMs = 0) => {
      const now = Date.now();
      if (throttleMs > 0 && now - lastReset < throttleMs) return;
      lastReset = now;
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        setIsScreenLocked(true);
      }, activeAutoLockSeconds * 1000);
    };

    const onPointerDown = () => resetTimer();
    const onKeyDown = () => resetTimer();
    const onTouchStart = () => resetTimer();
    const onMouseMove = () => resetTimer(400);
    const onScroll = () => resetTimer(300);

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('touchstart', onTouchStart, true);
    window.addEventListener('mousemove', onMouseMove, true);
    window.addEventListener('scroll', onScroll, true);

    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('touchstart', onTouchStart, true);
      window.removeEventListener('mousemove', onMouseMove, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [currentStaff, isScreenLocked, splashContext, activeAutoLockSeconds]);

  useEffect(() => {
    currentStaffRef.current = currentStaff;
  }, [currentStaff]);
  useEffect(() => {
    deviceConfigRef.current = deviceConfig;
  }, [deviceConfig]);
  useEffect(() => {
    persistKeyEverywhere(LOCAL_AUDIT_LOGS_STORAGE_KEY, auditLogs.slice(0, 300));
  }, [auditLogs]);

  const licenseEval = useMemo(() => computeLicenseEvaluation(license), [license]);

  const handleSaveLicense = useCallback((next: LicenseRecord) => {
    setLicense(next);
    saveLicenseState(next);
    setLicenseWarningDismissed(false);
  }, []);

  const handleAddRegistryKey = useCallback((entry: LicenseRecord) => {
    setLicenseRegistry((prev) => {
      const next = [entry, ...prev.filter((k) => k.licenseKey !== entry.licenseKey)];
      saveLicenseRegistry(next);
      return next;
    });
  }, []);

  const handleActivateLicenseKey = useCallback(
    (rawKey: string, activatedBy: string): { ok: boolean; message: string } => {
      const resolved = resolveLicenseKey(rawKey, licenseRegistry);
      if (!resolved) {
        return {
          ok: false,
          message: 'Invalid license key. Please double-check the key or contact support.',
        };
      }
      const next: LicenseRecord = {
        ...resolved,
        updatedBy: activatedBy,
      };
      handleSaveLicense(next);
      const nextEval = computeLicenseEvaluation(next);
      return {
        ok: true,
        message: `License activated (${next.plan} Plan · Status: ${nextEval.status} · Expiry: ${next.expiryDate}).`,
      };
    },
    [handleSaveLicense, licenseRegistry]
  );

  // Inventory, GRVs, Goods Returns, Buyer Requests & Wastage
  const [suppliers, setSuppliers] = useState<Supplier[]>(() =>
    readJsonOrFallback(LOCAL_SUPPLIERS_KEY, DEFAULT_SUPPLIERS)
  );
  const [firestoreSupplierIds, setFirestoreSupplierIds] = useState<Set<string>>(new Set());
  const [ingredients, setIngredients] = useState<Ingredient[]>(() =>
    readJsonOrFallback(LOCAL_INGREDIENTS_KEY, DEFAULT_INGREDIENTS)
  );
  const [firestoreIngredientIds, setFirestoreIngredientIds] = useState<Set<string>>(new Set());
  const [recipes, setRecipes] = useState<Recipe[]>(() =>
    readJsonOrFallback(LOCAL_RECIPES_KEY, DEFAULT_RECIPES)
  );
  const [firestoreRecipeIds, setFirestoreRecipeIds] = useState<Set<string>>(new Set());
  const [grvs, setGrvs] = useState<GrvRecord[]>(() =>
    readJsonOrFallback(LOCAL_GRVS_KEY, DEFAULT_GRVS)
  );
  const [goodsReturns, setGoodsReturns] = useState<GoodsReturnRecord[]>(() =>
    readJsonOrFallback(LOCAL_RETURNS_KEY, [])
  );
  const [stockRequests, setStockRequests] = useState<StockRequest[]>(() =>
    readJsonOrFallback(LOCAL_STOCK_REQUESTS_KEY, DEFAULT_STOCK_REQUESTS)
  );
  const [wastageEntries, setWastageEntries] = useState<WastageEntry[]>(() =>
    readJsonOrFallback(LOCAL_WASTAGE_KEY, DEFAULT_WASTAGE_ENTRIES)
  );

  // Tables, Bookings, BNB Rooms, QR Settings, Orders
  const [tables, setTables] = useState<RestaurantTable[]>(() => {
    const raw = localStorage.getItem(LOCAL_TABLES_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as RestaurantTable[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((t) => {
            let area = t.area;
            if (area === 'Inside Main Hall') area = 'Conference Room';
            else if (area === 'Near Window' || area === 'Near Counter / Takeaway') area = 'Coffee Bar';
            else if (area === 'Outside / Patio') area = 'Patio';
            else if (area === 'VIP Corner') area = 'VIP Booths (2 booths)';
            return {
              ...t,
              area,
              status: normalizeTableStatus(t.status),
            };
          });
        }
      } catch {}
    }
    const rawV3 = localStorage.getItem('nps_summerbreeze_tables_v3');
    if (rawV3) {
      try {
        const parsedV3 = JSON.parse(rawV3) as RestaurantTable[];
        if (Array.isArray(parsedV3) && parsedV3.length > 0) {
          return parsedV3.map((t) => {
            let area = t.area;
            if (area === 'Inside Main Hall') area = 'Conference Room';
            else if (area === 'Near Window' || area === 'Near Counter / Takeaway') area = 'Coffee Bar';
            else if (area === 'Outside / Patio') area = 'Patio';
            else if (area === 'VIP Corner') area = 'VIP Booths (2 booths)';
            return {
              ...t,
              area,
              status: normalizeTableStatus(t.status),
            };
          });
        }
      } catch {}
    }
    return DEFAULT_TABLES;
  });
  const [areas, setAreas] = useState<FloorAreaConfig[]>(() =>
    readJsonOrFallback(LOCAL_AREAS_KEY, DEFAULT_AREAS)
  );
  const [firestoreTableIds, setFirestoreTableIds] = useState<Set<string>>(new Set());
  const [bookings, setBookings] = useState<TableBooking[]>(() =>
    readJsonOrFallback(LOCAL_BOOKINGS_KEY, DEFAULT_BOOKINGS)
  );
  const [firestoreBookingIds, setFirestoreBookingIds] = useState<Set<string>>(new Set());
  const [bnbRooms, setBnbRooms] = useState<BnbRoom[]>(() =>
    readJsonOrFallback(LOCAL_ROOMS_KEY, DEFAULT_BNB_ROOMS)
  );
  const [qrSettings, setQrSettings] = useState<QrMenuSettings>(() =>
    readJsonOrFallback(LOCAL_QR_SETTINGS_KEY, DEFAULT_QR_SETTINGS)
  );
  const [rememberedQrOrders, setRememberedQrOrders] = useState<RememberedCustomerOrder[]>(() =>
    readJsonOrFallback(LOCAL_REMEMBERED_QR_KEY, [])
  );
  const [orders, setOrders] = useState<PosOrder[]>(() =>
    readJsonOrFallback(LOCAL_ORDERS_KEY, DEFAULT_STARTER_ORDERS).map((o) =>
      o.cashierName === 'Johan' ? { ...o, cashierName: 'Admin' } : o
    )
  );
  const [feedbackEntries, setFeedbackEntries] = useState<CustomerFeedback[]>(() =>
    readJsonOrFallback(LOCAL_FEEDBACK_KEY, DEFAULT_STARTER_FEEDBACK)
  );
  const [maxTipPercent, setMaxTipPercent] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_TIP_MAX_KEY);
      const val = raw ? parseInt(raw, 10) : 20;
      return Number.isFinite(val) && val >= 0 && val <= 50 ? val : 20;
    } catch {
      return 20;
    }
  });
  const [activeBookingContext, setActiveBookingContext] = useState<TableBooking | null>(null);
  const [initialTillSettlementMode, setInitialTillSettlementMode] = useState<SettlementMode | null>(
    null
  );
  const [taxRate, setTaxRate] = useState<number>(readLocalTax);

  // Universal Displays & Specials State
  const [routeDisplaySlug, setRouteDisplaySlug] = useState<string | null>(() =>
    extractDisplaySlugFromLocation()
  );
  const [previewDisplaySlug, setPreviewDisplaySlug] = useState<string | null>(null);
  const [displays, setDisplays] = useState<UniversalDisplayConfig[]>(() =>
    readJsonOrFallback(LOCAL_DISPLAYS_KEY, DEFAULT_UNIVERSAL_DISPLAYS)
  );
  const [specials, setSpecials] = useState<MenuSpecial[]>(() =>
    readJsonOrFallback(LOCAL_SPECIALS_KEY, DEFAULT_MENU_SPECIALS)
  );
  const [customerDisplayEnabled, setCustomerDisplayEnabled] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_DISPLAY_ENABLED_KEY);
      return raw === null ? true : raw === 'true';
    } catch {
      return true;
    }
  });
  const [selectedCustomerDisplaySlug, setSelectedCustomerDisplaySlug] = useState<string>(() => {
    try {
      return localStorage.getItem(LOCAL_DISPLAY_TARGET_KEY) || 'customer1';
    } catch {
      return 'customer1';
    }
  });
  const [customerDisplayStageMode, setCustomerDisplayStageMode] = useState<
    'auto' | 'idle' | 'paying' | 'thank_you'
  >('auto');
  const [syncedTipPercent, setSyncedTipPercent] = useState<number>(0);
  const displayVersionRef = React.useRef<number>(1);

  // Register Cart State (Persisted across refresh)
  const initialTillDraft = useMemo(() => {
    const fallback = {
      cart: [] as CartItem[],
      orderType: 'In-Store' as OrderType,
      tableOrCustomer: 'T1',
      discountPercent: 0,
      notes: '',
      orderQuickChoices: [] as string[],
      roomServiceDetails: {} as RoomServiceDetails,
      manualEtaMinutes: null as number | null,
    };
    const saved = readJsonOrFallback(LOCAL_TILL_DRAFT_KEY, fallback);
    return {
      cart: Array.isArray(saved?.cart) ? saved.cart : [],
      orderType: saved?.orderType || ('In-Store' as OrderType),
      tableOrCustomer:
        typeof saved?.tableOrCustomer === 'string' && saved.tableOrCustomer.trim()
          ? saved.tableOrCustomer
          : 'T1',
      discountPercent:
        typeof saved?.discountPercent === 'number' && Number.isFinite(saved.discountPercent)
          ? saved.discountPercent
          : 0,
      notes: typeof saved?.notes === 'string' ? saved.notes : '',
      orderQuickChoices: Array.isArray(saved?.orderQuickChoices)
        ? saved.orderQuickChoices.map(String)
        : [],
      roomServiceDetails:
        saved?.roomServiceDetails && typeof saved.roomServiceDetails === 'object'
          ? (saved.roomServiceDetails as RoomServiceDetails)
          : {},
      manualEtaMinutes:
        typeof saved?.manualEtaMinutes === 'number' && Number.isFinite(saved.manualEtaMinutes)
          ? saved.manualEtaMinutes
          : null,
    };
  }, []);

  const [cart, setCart] = useState<CartItem[]>(initialTillDraft.cart);
  const [orderType, setOrderType] = useState<OrderType>(initialTillDraft.orderType);
  const [tableOrCustomer, setTableOrCustomer] = useState<string>(initialTillDraft.tableOrCustomer);
  const [discountPercent, setDiscountPercent] = useState<number>(initialTillDraft.discountPercent);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Card');
  const [notes, setNotes] = useState<string>(initialTillDraft.notes);
  const [orderQuickChoices, setOrderQuickChoices] = useState<string[]>(
    initialTillDraft.orderQuickChoices
  );
  const [roomServiceDetails, setRoomServiceDetails] = useState<RoomServiceDetails>(
    initialTillDraft.roomServiceDetails
  );
  const [manualEtaMinutes, setManualEtaMinutes] = useState<number | null>(
    initialTillDraft.manualEtaMinutes
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(
        LOCAL_TILL_DRAFT_KEY,
        JSON.stringify({
          cart,
          orderType,
          tableOrCustomer,
          discountPercent,
          notes,
          orderQuickChoices,
          roomServiceDetails,
          manualEtaMinutes,
        })
      );
    } catch {
      // ignore storage quota
    }
  }, [
    cart,
    orderType,
    tableOrCustomer,
    discountPercent,
    notes,
    orderQuickChoices,
    roomServiceDetails,
    manualEtaMinutes,
  ]);

  // Popovers & Modals
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<PosOrder | null>(null);
  const [receiptsModalOpen, setReceiptsModalOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [lastCompletedOrder, setLastCompletedOrder] = useState<PosOrder | null>(null);

  const cloudSyncActive = Boolean(user) && syncMode !== 'usb_offline';

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Ensure workspace exists & subscribe to Firestore when signed in & Cloud enabled
  useEffect(() => {
    if (!authReady || !user || syncMode === 'usb_offline') return;
    const uid = user.uid;

    let unsubWorkspace: (() => void) | undefined;
    let unsubOrders: (() => void) | undefined;
    let unsubMenu: (() => void) | undefined;
    let unsubStaff: (() => void) | undefined;
    let unsubSuppliers: (() => void) | undefined;
    let unsubIngredients: (() => void) | undefined;
    let unsubRecipes: (() => void) | undefined;
    let unsubGrvs: (() => void) | undefined;
    let unsubTables: (() => void) | undefined;
    let unsubBookings: (() => void) | undefined;
    let unsubRooms: (() => void) | undefined;
    let unsubCashUps: (() => void) | undefined;
    let unsubLockedDays: (() => void) | undefined;
    let unsubDevices: (() => void) | undefined;
    let unsubSessions: (() => void) | undefined;
    let unsubAuditLogs: (() => void) | undefined;
    let cancelled = false;

    async function initWorkspaceAndListeners() {
      const workspaceRef = doc(db, 'workspaces', uid);
      try {
        const snap = await getDoc(workspaceRef);
        if (!snap.exists()) {
          await setDoc(workspaceRef, {
            ownerId: uid,
            restaurantName,
            taxRate,
            categories,
            hiddenProductIds: [],
            hiddenStaffIds: [],
            hiddenSupplierIds: [],
            hiddenIngredientIds: [],
            hiddenRecipeIds: [],
            hiddenTableIds: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `workspaces/${uid}`);
      }

      if (cancelled) return;

      unsubWorkspace = onSnapshot(
        workspaceRef,
        (docSnap) => {
          if (!docSnap.exists()) return;
          const data = docSnap.data();
          if (typeof data.restaurantName === 'string') setRestaurantName(data.restaurantName);
          if (typeof data.taxRate === 'number') setTaxRate(data.taxRate);
          if (Array.isArray(data.categories) && data.categories.length > 0) {
            setCategories(data.categories.map(String));
          }
          if (Array.isArray(data.hiddenProductIds)) setHiddenDefaultIds(data.hiddenProductIds.map(String));
          if (Array.isArray(data.hiddenStaffIds)) setHiddenStaffIds(data.hiddenStaffIds.map(String));
          if (Array.isArray(data.hiddenSupplierIds)) setHiddenSupplierIds(data.hiddenSupplierIds.map(String));
          if (Array.isArray(data.hiddenIngredientIds)) setHiddenIngredientIds(data.hiddenIngredientIds.map(String));
          if (Array.isArray(data.hiddenRecipeIds)) setHiddenRecipeIds(data.hiddenRecipeIds.map(String));
          if (Array.isArray(data.hiddenTableIds)) setHiddenTableIds(data.hiddenTableIds.map(String));
          if (typeof data.adminAccessJson === 'string') {
            const parsedAccess = parseAdminAccessStoreJson(data.adminAccessJson);
            if (parsedAccess) {
              setAdminAccessStore(parsedAccess);
              saveAdminAccessStore(parsedAccess);
            }
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, `workspaces/${uid}`);
        }
      );

      const ordersPath = `workspaces/${uid}/orders`;
      unsubOrders = onSnapshot(
        query(collection(db, ordersPath), where('ownerId', '==', uid), orderBy('createdAt', 'desc'), limit(50)),
        (snapshot) => {
          if (snapshot.empty) return;
          const loaded: PosOrder[] = snapshot.docs.map((docSnap) => {
            const d = docSnap.data();
            const createdAtVal = d.createdAt as Timestamp | null;
            return {
              id: docSnap.id,
              orderNumber: String(d.orderNumber || '1001'),
              tableOrCustomer: String(d.tableOrCustomer || 'Walk-In'),
              orderType: d.orderType as OrderType,
              paymentMethod: d.paymentMethod as PaymentMethod,
              status: d.status as OrderStatus,
              items: Array.isArray(d.items) ? d.items : [],
              subtotal: Number(d.subtotal || 0),
              discount: Number(d.discount || 0),
              tax: Number(d.tax || 0),
              total: Number(d.total || 0),
              notes: String(d.notes || ''),
              createdAtIso: createdAtVal ? createdAtVal.toDate().toISOString() : new Date().toISOString(),
              synced: true,
              syncStatus: 'Synced',
            };
          });
          setOrders((prevLocal) => {
            const localById = new Map(prevLocal.map((o) => [o.id, o]));
            const remoteIds = new Set(loaded.map((o) => o.id));
            const merged = loaded.map((remote) => {
              const local = localById.get(remote.id);
              if (!local) return remote;
              // Preserve richer local fields (optionsLabel, splitEntries, tips, room info)
              return {
                ...local,
                status: remote.status,
                synced: true,
                syncStatus: 'Synced' as const,
              };
            });
            prevLocal.forEach((loc) => {
              if (!remoteIds.has(loc.id)) {
                merged.push(loc);
              }
            });
            return merged.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
          });
        },
        (error) => handleFirestoreError(error, OperationType.LIST, ordersPath)
      );

      const menuPath = `workspaces/${uid}/menuItems`;
      unsubMenu = onSnapshot(
        query(collection(db, menuPath), where('ownerId', '==', uid), limit(100)),
        (snapshot) => {
          const syncedIds = new Set<string>();
          const overrideMap = new Map<string, Product>();
          snapshot.docs.forEach((docSnap) => {
            syncedIds.add(docSnap.id);
            const d = docSnap.data();
            const baseMatch = DEFAULT_PRODUCTS.find((p) => p.id === docSnap.id);
            overrideMap.set(docSnap.id, {
              id: docSnap.id,
              name: String(d.name),
              description: String(d.description || ''),
              category: String(d.category),
              price: Number(d.price || 0),
              available: Boolean(d.available),
              barcode: typeof d.barcode === 'string' && d.barcode ? d.barcode : baseMatch?.barcode,
              comboItems: Array.isArray(d.comboItems) ? d.comboItems : baseMatch?.comboItems,
              imageKey: String(d.imageKey || 'svg_main'),
              imageUrl: typeof d.imageUrl === 'string' && d.imageUrl.length > 0 ? d.imageUrl : baseMatch?.imageUrl,
              prepMinutes: typeof d.prepMinutes === 'number' ? d.prepMinutes : (baseMatch?.prepMinutes ?? 12),
              portionSize: typeof d.portionSize === 'string' && d.portionSize.length > 0 ? d.portionSize : baseMatch?.portionSize,
              portionsYield: typeof d.portionsYield === 'number' ? d.portionsYield : baseMatch?.portionsYield,
              isCustom: !baseMatch,
            });
          });
          setFirestoreItemIds(syncedIds);
          if (overrideMap.size > 0) {
            setProducts((prevLocal) => {
              const localById = new Map(prevLocal.map((p) => [p.id, p]));
              const merged: Product[] = DEFAULT_PRODUCTS.map((base) => {
                const remote = overrideMap.get(base.id);
                const local = localById.get(base.id);
                if (!remote) return local ?? base;
                return {
                  ...remote,
                  barcode: remote.barcode ?? local?.barcode,
                  comboItems: remote.comboItems ?? local?.comboItems,
                };
              });
              overrideMap.forEach((item, id) => {
                if (!DEFAULT_PRODUCTS.some((b) => b.id === id)) {
                  const local = localById.get(id);
                  merged.push({
                    ...item,
                    barcode: item.barcode ?? local?.barcode,
                    comboItems: item.comboItems ?? local?.comboItems,
                  });
                }
              });
              prevLocal.forEach((loc) => {
                if (!DEFAULT_PRODUCTS.some((b) => b.id === loc.id) && !overrideMap.has(loc.id)) {
                  merged.push(loc);
                }
              });
              return merged;
            });
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, menuPath)
      );

      const staffPath = `workspaces/${uid}/staff`;
      unsubStaff = onSnapshot(
        query(collection(db, staffPath), where('ownerId', '==', uid), limit(50)),
        (snapshot) => {
          const syncedIds = new Set<string>();
          const overrideMap = new Map<string, StaffMember>();
          snapshot.docs.forEach((docSnap) => {
            syncedIds.add(docSnap.id);
            const d = docSnap.data();
            const docName = String(d.name || 'Staff Member');
            if (isLegacyCombinedHrBuyer({ name: docName })) return;
            const matchedDefault = DEFAULT_STAFF.find((b) => b.id === docSnap.id);
            const cloudRole = (d.role as StaffRole) || 'Cashier';
            const resolvedRole: StaffRole =
              matchedDefault && cloudRole === 'Cashier'
                ? matchedDefault.role
                : cloudRole;
            overrideMap.set(docSnap.id, normalizeStaffMember({
              id: docSnap.id,
              name: docName,
              title: matchedDefault?.title,
              role: resolvedRole,
              permissions: matchedDefault?.permissions,
              pinHash: String(d.pinHash || ''),
              active: Boolean(d.active),
            }));
          });
          setFirestoreStaffIds(syncedIds);
          if (overrideMap.size > 0) {
            setStaffList((prev) => {
              const prevById = new Map(prev.map((m) => [m.id, m]));
              const merged: StaffMember[] = DEFAULT_STAFF.map((base) => {
                const cloud = overrideMap.get(base.id);
                const local = prevById.get(base.id);
                if (!cloud) return local ?? base;
                return {
                  ...base,
                  ...cloud,
                  role: local?.role ?? cloud.role,
                  department: local?.department ?? cloud.department,
                  permissions: local?.permissions ?? cloud.permissions ?? base.permissions,
                  clockedIn: local?.clockedIn ?? base.clockedIn,
                  lastClockInIso: local?.lastClockInIso ?? base.lastClockInIso,
                };
              });
              overrideMap.forEach((member, id) => {
                if (!DEFAULT_STAFF.some((b) => b.id === id)) {
                  const local = prevById.get(id);
                  merged.push(
                    local
                      ? {
                          ...member,
                          role: local.role,
                          department: local.department,
                          permissions: local.permissions,
                        }
                      : member
                  );
                }
              });
              prev.forEach((localMember) => {
                if (
                  !DEFAULT_STAFF.some((b) => b.id === localMember.id) &&
                  !overrideMap.has(localMember.id)
                ) {
                  merged.push(localMember);
                }
              });
              return merged;
            });
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, staffPath)
      );

      const suppliersPath = `workspaces/${uid}/suppliers`;
      unsubSuppliers = onSnapshot(
        query(collection(db, suppliersPath), where('ownerId', '==', uid), limit(50)),
        (snapshot) => {
          const syncedIds = new Set<string>();
          const loaded: Supplier[] = snapshot.docs.map((docSnap) => {
            syncedIds.add(docSnap.id);
            const d = docSnap.data();
            return {
              id: docSnap.id,
              name: String(d.name || ''),
              contactName: String(d.contactName || ''),
              phone: String(d.phone || ''),
              email: String(d.email || ''),
              address: String(d.address || ''),
            };
          });
          setFirestoreSupplierIds(syncedIds);
          if (loaded.length > 0) setSuppliers(loaded);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, suppliersPath)
      );

      const ingredientsPath = `workspaces/${uid}/ingredients`;
      unsubIngredients = onSnapshot(
        query(collection(db, ingredientsPath), where('ownerId', '==', uid), limit(100)),
        (snapshot) => {
          const syncedIds = new Set<string>();
          const loaded: Ingredient[] = snapshot.docs.map((docSnap) => {
            syncedIds.add(docSnap.id);
            const d = docSnap.data();
            return {
              id: docSnap.id,
              name: String(d.name || ''),
              description: String(d.description || ''),
              category: String(d.category || ''),
              baseUnit: (d.baseUnit as IngredientBaseUnit) || 'kg',
              stockQty: Number(d.stockQty || 0),
              lowStockThreshold: Number(d.lowStockThreshold || 0),
              costPerUnit: Number(d.costPerUnit || 0),
              supplierId: String(d.supplierId || ''),
            };
          });
          setFirestoreIngredientIds(syncedIds);
          const hasPendingIngredientWrites = readOfflineQueue().some(
            (q) => q.collection === 'ingredients' || q.collection === 'orders'
          );
          if (loaded.length > 0 && !hasPendingIngredientWrites) {
            setIngredients(loaded);
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, ingredientsPath)
      );

      const recipesPath = `workspaces/${uid}/recipes`;
      unsubRecipes = onSnapshot(
        query(collection(db, recipesPath), where('ownerId', '==', uid), limit(100)),
        (snapshot) => {
          const syncedIds = new Set<string>();
          const overrideMap = new Map<string, Recipe>();
          snapshot.docs.forEach((docSnap) => {
            syncedIds.add(docSnap.id);
            const d = docSnap.data();
            overrideMap.set(docSnap.id, {
              id: docSnap.id,
              productId: String(d.productId || docSnap.id),
              productName: String(d.productName || ''),
              items: Array.isArray(d.items) ? d.items : [],
            });
          });
          setFirestoreRecipeIds(syncedIds);
          if (overrideMap.size > 0) {
            const merged = DEFAULT_RECIPES.map((b) => overrideMap.get(b.id) ?? b);
            overrideMap.forEach((r, id) => {
              if (!DEFAULT_RECIPES.some((b) => b.id === id)) merged.push(r);
            });
            setRecipes(merged);
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, recipesPath)
      );

      const grvsPath = `workspaces/${uid}/grvs`;
      unsubGrvs = onSnapshot(
        query(collection(db, grvsPath), where('ownerId', '==', uid), orderBy('createdAt', 'desc'), limit(50)),
        (snapshot) => {
          if (snapshot.empty) return;
          const loaded: GrvRecord[] = snapshot.docs.map((docSnap) => {
            const d = docSnap.data();
            const createdAtVal = d.createdAt as Timestamp | null;
            return {
              id: docSnap.id,
              grvNumber: String(d.grvNumber || 'GRV-0000'),
              supplierId: String(d.supplierId || ''),
              supplierName: String(d.supplierName || ''),
              invoiceNumber: String(d.invoiceNumber || ''),
              receivedDate: String(d.receivedDate || ''),
              notes: String(d.notes || ''),
              items: Array.isArray(d.items) ? d.items : [],
              totalCost: Number(d.totalCost || 0),
              createdAtIso: createdAtVal ? createdAtVal.toDate().toISOString() : new Date().toISOString(),
              synced: true,
            };
          });
          setGrvs(loaded);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, grvsPath)
      );

      const tablesPath = `workspaces/${uid}/tables`;
      unsubTables = onSnapshot(
        query(collection(db, tablesPath), where('ownerId', '==', uid), limit(60)),
        (snapshot) => {
          const syncedIds = new Set<string>();
          const overrideMap = new Map<string, RestaurantTable>();
          snapshot.docs.forEach((docSnap) => {
            syncedIds.add(docSnap.id);
            const d = docSnap.data();
            overrideMap.set(docSnap.id, {
              id: docSnap.id,
              tableNumber: String(d.tableNumber || 'T1'),
              area: (() => {
                const rawArea = String(d.area || 'Patio');
                if (rawArea === 'Inside Main Hall') return 'Conference Room';
                if (rawArea === 'Near Window' || rawArea === 'Near Counter / Takeaway') return 'Coffee Bar';
                if (rawArea === 'Outside / Patio') return 'Patio';
                if (rawArea === 'VIP Corner') return 'VIP Booths (2 booths)';
                return rawArea;
              })(),
              seats: Number(d.seats || 4),
              status: normalizeTableStatus(String(d.status || 'Available')),
              locationNote: String(d.locationNote || ''),
              waiterName: d.waiterName ? String(d.waiterName) : undefined,
              x: Number(d.x ?? 50),
              y: Number(d.y ?? 50),
              occupiedSinceIso: d.occupiedSinceIso ? String(d.occupiedSinceIso) : undefined,
              activeOrderId: d.activeOrderId ? String(d.activeOrderId) : undefined,
              activeOrderTotal: Number(d.activeOrderTotal || 0),
            });
          });
          setFirestoreTableIds(syncedIds);
          if (overrideMap.size > 0) {
            setTables((prevLocal) => {
              const localMap = new Map(prevLocal.map((lt) => [lt.id, lt]));
              const merged = DEFAULT_TABLES.map((b) => {
                const remote = overrideMap.get(b.id);
                const local = localMap.get(b.id);
                if (!remote) return local ?? b;
                return {
                  ...remote,
                  photoUrl: local?.photoUrl,
                  waiterName: remote.waiterName ?? local?.waiterName,
                };
              });
              overrideMap.forEach((t, id) => {
                if (!DEFAULT_TABLES.some((b) => b.id === id)) {
                  const local = localMap.get(id);
                  merged.push({
                    ...t,
                    photoUrl: local?.photoUrl,
                    waiterName: t.waiterName ?? local?.waiterName,
                  });
                }
              });
              return merged;
            });
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, tablesPath)
      );

      const bookingsPath = `workspaces/${uid}/bookings`;
      unsubBookings = onSnapshot(
        query(collection(db, bookingsPath), where('ownerId', '==', uid), orderBy('createdAt', 'desc'), limit(60)),
        (snapshot) => {
          const syncedIds = new Set<string>();
          const loaded: TableBooking[] = snapshot.docs.map((docSnap) => {
            syncedIds.add(docSnap.id);
            const d = docSnap.data();
            const createdAtVal = d.createdAt as Timestamp | null;
            let meta: Record<string, unknown> = {};
            if (typeof d.metaJson === 'string' && d.metaJson) {
              try {
                meta = JSON.parse(d.metaJson) as Record<string, unknown>;
              } catch {
                meta = {};
              }
            }
            return {
              id: docSnap.id,
              referenceCode: d.referenceCode ? String(d.referenceCode) : undefined,
              channel: (d.channel as TableBooking['channel']) || undefined,
              tableId: String(d.tableId || ''),
              tableNumber: String(d.tableNumber || 'T1'),
              area: (() => {
                const rawArea = String(d.area || 'Patio');
                if (rawArea === 'Inside Main Hall') return 'Conference Room';
                if (rawArea === 'Near Window' || rawArea === 'Near Counter / Takeaway') return 'Coffee Bar';
                if (rawArea === 'Outside / Patio') return 'Patio';
                if (rawArea === 'VIP Corner') return 'VIP Booths (2 booths)';
                return rawArea;
              })(),
              customerName: String(d.customerName || 'Guest'),
              phone: String(d.phone || ''),
              email: d.email ? String(d.email) : undefined,
              date: String(d.date || ''),
              time: String(d.time || ''),
              durationMinutes:
                typeof meta.durationMinutes === 'number' ? meta.durationMinutes : undefined,
              bufferMinutes:
                typeof meta.bufferMinutes === 'number' ? meta.bufferMinutes : undefined,
              partySize: Number(d.partySize || 2),
              bookedBy: d.bookedBy ? String(d.bookedBy) : undefined,
              notes: d.notes ? String(d.notes) : undefined,
              internalNotes:
                typeof meta.internalNotes === 'string' ? meta.internalNotes : undefined,
              cancelReason: d.cancelReason ? String(d.cancelReason) : undefined,
              cancelledBy:
                typeof meta.cancelledBy === 'string' ? meta.cancelledBy : undefined,
              cancelledAtIso:
                typeof meta.cancelledAtIso === 'string' ? meta.cancelledAtIso : undefined,
              moveReason: d.moveReason ? String(d.moveReason) : undefined,
              movedFromTableNumber: d.movedFromTableNumber
                ? String(d.movedFromTableNumber)
                : undefined,
              depositAmount: d.depositAmount !== undefined ? Number(d.depositAmount) : 0,
              depositRequired:
                d.depositRequired !== undefined
                  ? Number(d.depositRequired)
                  : d.depositAmount !== undefined
                    ? Number(d.depositAmount)
                    : 0,
              depositPaid: d.depositPaid !== undefined ? Number(d.depositPaid) : 0,
              depositApplied: Boolean(d.depositApplied),
              depositPolicySnapshot:
                meta.depositPolicySnapshot as TableBooking['depositPolicySnapshot'],
              paymentStatus:
                (d.paymentStatus as TableBooking['paymentStatus']) || undefined,
              paymentReference: d.paymentReference
                ? String(d.paymentReference)
                : undefined,
              paymentProvider:
                meta.paymentProvider as TableBooking['paymentProvider'],
              holdExpiresAtIso: d.holdExpiresAtIso
                ? String(d.holdExpiresAtIso)
                : undefined,
              graceExtendedMinutes:
                typeof meta.graceExtendedMinutes === 'number'
                  ? meta.graceExtendedMinutes
                  : 0,
              actualArrivedAtIso:
                typeof meta.actualArrivedAtIso === 'string'
                  ? meta.actualArrivedAtIso
                  : undefined,
              paymentTransactions: Array.isArray(meta.paymentTransactions)
                ? (meta.paymentTransactions as TableBooking['paymentTransactions'])
                : undefined,
              refundAudit: Array.isArray(meta.refundAudit)
                ? (meta.refundAudit as TableBooking['refundAudit'])
                : undefined,
              modificationHistory: Array.isArray(meta.modificationHistory)
                ? (meta.modificationHistory as TableBooking['modificationHistory'])
                : undefined,
              notificationLog: Array.isArray(meta.notificationLog)
                ? (meta.notificationLog as TableBooking['notificationLog'])
                : undefined,
              status: (d.status as BookingStatus) || 'Reserved',
              createdAtIso: createdAtVal ? createdAtVal.toDate().toISOString() : new Date().toISOString(),
            };
          });
          setFirestoreBookingIds(syncedIds);
          if (loaded.length > 0) setBookings(loaded);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, bookingsPath)
      );

      const roomsPath = `workspaces/${uid}/rooms`;
      unsubRooms = onSnapshot(
        query(collection(db, roomsPath), where('ownerId', '==', uid), limit(80)),
        (snapshot) => {
          const syncedIds = new Set<string>();
          const remoteRooms: BnbRoom[] = [];
          snapshot.docs.forEach((docSnap) => {
            syncedIds.add(docSnap.id);
            const raw = String(docSnap.data().roomJson || '');
            if (!raw) return;
            try {
              const parsed = JSON.parse(raw) as BnbRoom;
              if (parsed && parsed.id) remoteRooms.push(parsed);
            } catch {
              // ignore malformed room json
            }
          });
          firestoreRoomIdsRef.current = syncedIds;
          if (remoteRooms.length > 0) {
            setBnbRooms((prevLocal) => {
              const localMap = new Map(prevLocal.map((r) => [r.id, r]));
              const remoteMap = new Map(remoteRooms.map((r) => [r.id, r]));
              const merged: BnbRoom[] = remoteRooms.map((r) => {
                const loc = localMap.get(r.id);
                return {
                  ...r,
                  photoUrl: r.photoUrl || loc?.photoUrl,
                };
              });
              prevLocal.forEach((loc) => {
                if (!remoteMap.has(loc.id)) merged.push(loc);
              });
              return merged;
            });
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, roomsPath)
      );

      const cashUpsPath = `workspaces/${uid}/cashUps`;
      unsubCashUps = onSnapshot(
        query(
          collection(db, cashUpsPath),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(100)
        ),
        (snapshot) => {
          const syncedIds = new Set<string>();
          const remoteCashUps: CashUpSubmission[] = [];
          snapshot.docs.forEach((docSnap) => {
            syncedIds.add(docSnap.id);
            const raw = String(docSnap.data().payloadJson || '');
            try {
              const parsed = JSON.parse(raw) as CashUpSubmission;
              if (parsed && parsed.id) remoteCashUps.push(parsed);
            } catch {
              // ignore malformed json
            }
          });
          firestoreCashUpIdsRef.current = syncedIds;
          if (remoteCashUps.length > 0) {
            setCashUpRecords((prevLocal) => {
              const remoteMap = new Map(remoteCashUps.map((c) => [c.id, c]));
              const merged = [...remoteCashUps];
              prevLocal.forEach((loc) => {
                if (!remoteMap.has(loc.id)) merged.push(loc);
              });
              return merged.sort((a, b) =>
                (b.submittedAtIso || '').localeCompare(a.submittedAtIso || '')
              );
            });
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, cashUpsPath)
      );

      const lockedDaysPath = `workspaces/${uid}/lockedDays`;
      unsubLockedDays = onSnapshot(
        query(
          collection(db, lockedDaysPath),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(60)
        ),
        (snapshot) => {
          const loaded: EndDayLockRecord[] = [];
          snapshot.docs.forEach((docSnap) => {
            const raw = String(docSnap.data().payloadJson || '');
            try {
              const parsed = JSON.parse(raw) as EndDayLockRecord;
              if (parsed && parsed.businessDate) loaded.push(parsed);
            } catch {
              // ignore malformed json
            }
          });
          if (loaded.length > 0) {
            setLockedDays((prevLocal) => {
              const map = new Map(prevLocal.map((d) => [d.businessDate, d]));
              loaded.forEach((d) => map.set(d.businessDate, d));
              return Array.from(map.values()).sort((a, b) =>
                b.businessDate.localeCompare(a.businessDate)
              );
            });
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, lockedDaysPath)
      );

      const devicesPath = `workspaces/${uid}/devices`;
      unsubDevices = onSnapshot(
        query(collection(db, devicesPath), where('ownerId', '==', uid), limit(50)),
        (snapshot) => {
          const syncedIds = new Set<string>();
          const loaded: DeviceConfigRecord[] = snapshot.docs.map((docSnap) => {
            syncedIds.add(docSnap.id);
            const d = docSnap.data();
            const updatedAt = d.updatedAt as Timestamp | null;
            return {
              deviceId: docSnap.id,
              deviceName: String(d.deviceName || docSnap.id),
              mode: (d.mode as DeviceMode) || 'unrestricted',
              lockedBy: String(d.lockedBy || 'Admin'),
              lastStaffName: d.lastStaffName ? String(d.lastStaffName) : undefined,
              updatedAtIso: updatedAt
                ? updatedAt.toDate().toISOString()
                : new Date().toISOString(),
            };
          });
          firestoreDeviceIdsRef.current = syncedIds;
          setConnectedDevices(loaded);
          const myRemote = loaded.find(
            (dev) => dev.deviceId === deviceConfigRef.current.deviceId
          );
          if (myRemote) {
            setDeviceConfig(myRemote);
            saveLocalDeviceConfig(myRemote);
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, devicesPath)
      );

      const sessionsPath = `workspaces/${uid}/sessions`;
      unsubSessions = onSnapshot(
        query(collection(db, sessionsPath), where('ownerId', '==', uid), limit(50)),
        (snapshot) => {
          const syncedIds = new Set<string>();
          const loaded: ActiveSessionRecord[] = snapshot.docs.map((docSnap) => {
            syncedIds.add(docSnap.id);
            const d = docSnap.data();
            return {
              staffId: String(d.staffId || docSnap.id),
              staffName: String(d.staffName || 'Staff'),
              staffRole: (d.staffRole as StaffRole) || 'Cashier',
              sessionId: String(d.sessionId || ''),
              deviceId: String(d.deviceId || ''),
              deviceName: String(d.deviceName || 'Terminal'),
              loginAtIso: String(d.loginAtIso || new Date().toISOString()),
            };
          });
          firestoreSessionIdsRef.current = syncedIds;
          setActiveSessions(loaded);

          // Single active session enforcement across devices
          const activeUser = currentStaffRef.current;
          const mySessId = localSessionIdRef.current;
          if (activeUser && mySessId) {
            const safeStaffId = sanitizeFirestoreId(activeUser.id);
            const remoteForMe = loaded.find(
              (s) => sanitizeFirestoreId(s.staffId) === safeStaffId
            );
            if (remoteForMe && remoteForMe.sessionId && remoteForMe.sessionId !== mySessId) {
              localSessionIdRef.current = null;
              setCurrentStaff(null);
              setMobileCartOpen(false);
              setUserMenuOpen(false);
              setSessionNotice(
                `Your session ended because "${activeUser.name}" logged in on ${remoteForMe.deviceName}.`
              );
            } else if (!remoteForMe && syncedIds.size > 0 && firestoreSessionIdsRef.current.has(safeStaffId) === false) {
              // If Admin explicitly force-signed-out a previously synced session
            }
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, sessionsPath)
      );

      const auditPath = `workspaces/${uid}/auditLogs`;
      unsubAuditLogs = onSnapshot(
        query(
          collection(db, auditPath),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(150)
        ),
        (snapshot) => {
          const loaded: AuditLogEntry[] = snapshot.docs.map((docSnap) => {
            const d = docSnap.data();
            const createdAt = d.createdAt as Timestamp | null;
            return {
              id: docSnap.id,
              actionType: (d.actionType as AuditActionType) || 'login',
              actorName: String(d.actorName || 'Staff'),
              actorRole: String(d.actorRole || 'Cashier'),
              approvedBy: d.approvedBy ? String(d.approvedBy) : undefined,
              deviceId: String(d.deviceId || ''),
              deviceName: String(d.deviceName || 'Terminal'),
              deviceMode: (d.deviceMode as DeviceMode) || 'unrestricted',
              summary: String(d.summary || ''),
              amount: typeof d.amount === 'number' ? d.amount : undefined,
              createdAtIso: createdAt
                ? createdAt.toDate().toISOString()
                : new Date().toISOString(),
            };
          });
          if (loaded.length > 0) {
            setAuditLogs((prevLocal) => {
              const remoteIds = new Set(loaded.map((l) => l.id));
              const merged = [...loaded];
              prevLocal.forEach((loc) => {
                if (!remoteIds.has(loc.id)) merged.push(loc);
              });
              return merged
                .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
                .slice(0, 300);
            });
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, auditPath)
      );
    }

    void initWorkspaceAndListeners();

    return () => {
      cancelled = true;
      unsubWorkspace?.();
      unsubOrders?.();
      unsubMenu?.();
      unsubStaff?.();
      unsubSuppliers?.();
      unsubIngredients?.();
      unsubRecipes?.();
      unsubGrvs?.();
      unsubTables?.();
      unsubBookings?.();
      unsubRooms?.();
      unsubCashUps?.();
      unsubLockedDays?.();
      unsubDevices?.();
      unsubSessions?.();
      unsubAuditLogs?.();
    };
  }, [authReady, user, syncMode]);

  // Hydrate full POS state from IndexedDB on boot & support full backup restore
  const reloadAllFromStorage = useCallback(async () => {
    const idbData = await idbGetAll();
    const resolveKey = <T,>(key: string, fallback: T): T => {
      if (idbData[key] !== undefined) {
        return idbData[key] as T;
      }
      return readJsonOrFallback<T>(key, fallback);
    };

    const nextOrders = resolveKey<PosOrder[]>(LOCAL_ORDERS_KEY, DEFAULT_STARTER_ORDERS).map((o) =>
      o.cashierName === 'Johan' ? { ...o, cashierName: 'Admin' } : o
    );
    setOrders(nextOrders);
    setProducts(resolveKey<Product[]>(LOCAL_MENU_KEY, DEFAULT_PRODUCTS));
    setCategories(resolveKey<MenuCategory[]>(LOCAL_CATEGORIES_KEY, DEFAULT_CATEGORIES));
    setStaffList(
      resolveKey<StaffMember[]>(LOCAL_STAFF_KEY, DEFAULT_STAFF)
        .filter((s) => !isLegacyCombinedHrBuyer(s))
        .map(normalizeStaffMember)
    );
    setClockEntries(resolveKey<StaffClockEntry[]>(LOCAL_CLOCK_KEY, []));
    setRosterShifts(resolveKey<StaffRosterShift[]>(LOCAL_ROSTER_KEY, []));
    setContracts(resolveKey<StaffContract[]>(LOCAL_CONTRACTS_KEY, []));
    setLeaveRequests(resolveKey<StaffLeaveRequest[]>(LOCAL_LEAVE_KEY, []));
    setGrievances(resolveKey<StaffGrievance[]>(LOCAL_GRIEVANCES_KEY, []));
    setWarnings(resolveKey<StaffWarning[]>(LOCAL_WARNINGS_KEY, []));
    setPayrollRecords(resolveKey<PayrollRecord[]>(LOCAL_PAYROLL_KEY, []));
    setPinResetRequests(resolveKey<PinResetRequest[]>(LOCAL_PIN_RESETS_KEY, []));
    setCashUpRecords(resolveKey<CashUpSubmission[]>(LOCAL_CASHUPS_KEY, []));
    setLockedDays(resolveKey<EndDayLockRecord[]>(LOCAL_LOCKED_DAYS_KEY, []));
    setSuppliers(resolveKey<Supplier[]>(LOCAL_SUPPLIERS_KEY, DEFAULT_SUPPLIERS));
    setIngredients(resolveKey<Ingredient[]>(LOCAL_INGREDIENTS_KEY, DEFAULT_INGREDIENTS));
    setRecipes(resolveKey<Recipe[]>(LOCAL_RECIPES_KEY, DEFAULT_RECIPES));
    setGrvs(resolveKey<GrvRecord[]>(LOCAL_GRVS_KEY, DEFAULT_GRVS));
    setGoodsReturns(resolveKey<GoodsReturnRecord[]>(LOCAL_RETURNS_KEY, []));
    setStockRequests(resolveKey<StockRequest[]>(LOCAL_STOCK_REQUESTS_KEY, DEFAULT_STOCK_REQUESTS));
    setWastageEntries(resolveKey<WastageEntry[]>(LOCAL_WASTAGE_KEY, DEFAULT_WASTAGE_ENTRIES));
    setTables(
      resolveKey<RestaurantTable[]>(LOCAL_TABLES_KEY, DEFAULT_TABLES).map((t) => ({
        ...t,
        status: normalizeTableStatus(t.status),
      }))
    );
    setAreas(resolveKey<FloorAreaConfig[]>(LOCAL_AREAS_KEY, DEFAULT_AREAS));
    setBookings(resolveKey<TableBooking[]>(LOCAL_BOOKINGS_KEY, DEFAULT_BOOKINGS));
    setBnbRooms(resolveKey<BnbRoom[]>(LOCAL_ROOMS_KEY, DEFAULT_BNB_ROOMS));
    setQrSettings(resolveKey<QrMenuSettings>(LOCAL_QR_SETTINGS_KEY, DEFAULT_QR_SETTINGS));
    setRememberedQrOrders(resolveKey<RememberedCustomerOrder[]>(LOCAL_REMEMBERED_QR_KEY, []));
    setLocalPhotos(resolveKey<Record<string, string>>(LOCAL_PHOTOS_KEY, {}));
    setFeedbackEntries(resolveKey<CustomerFeedback[]>(LOCAL_FEEDBACK_KEY, DEFAULT_STARTER_FEEDBACK));
    setDisplays(resolveKey<UniversalDisplayConfig[]>(LOCAL_DISPLAYS_KEY, DEFAULT_UNIVERSAL_DISPLAYS));
    setSpecials(resolveKey<MenuSpecial[]>(LOCAL_SPECIALS_KEY, DEFAULT_MENU_SPECIALS));

    const hidden = resolveKey<{
      products?: string[];
      staff?: string[];
      suppliers?: string[];
      ingredients?: string[];
      recipes?: string[];
      tables?: string[];
    }>(LOCAL_HIDDEN_IDS_KEY, {});
    setHiddenDefaultIds(hidden.products ?? []);
    setHiddenStaffIds(hidden.staff ?? []);
    setHiddenSupplierIds(hidden.suppliers ?? []);
    setHiddenIngredientIds(hidden.ingredients ?? []);
    setHiddenRecipeIds(hidden.recipes ?? []);
    setHiddenTableIds(hidden.tables ?? []);

    const taxVal = idbData[LOCAL_TAX_KEY];
    if (typeof taxVal === 'number' && Number.isFinite(taxVal)) setTaxRate(taxVal);
    else setTaxRate(readLocalTax());

    const storeNameVal = idbData[LOCAL_STORE_NAME_KEY];
    if (typeof storeNameVal === 'string' && storeNameVal.trim()) setRestaurantName(storeNameVal);
    else setRestaurantName(readLocalStoreName());

    setAdminAccessStore(readAdminAccessStore());
    setDeviceConfig(readLocalDeviceConfig());
    setLicense(readLicenseState());
    setLicenseRegistry(readLicenseRegistry());
    setSupportDetails(readSupportDetails());
    setAutoLockSettings(readAutoLockSettings());
    setReservationPolicy(readReservationPolicy());
    setDeviceRole(readLocalDeviceRole()?.role ?? null);
    setAuditLogs(
      resolveKey<AuditLogEntry[]>(LOCAL_AUDIT_LOGS_STORAGE_KEY, [])
    );

    // Ensure every key stored in localStorage / IndexedDB stays mirrored
    const seedEntries: Array<[string, unknown]> = [];
    for (const k of ALL_POS_STORAGE_KEYS) {
      if (idbData[k] === undefined) {
        try {
          const raw = localStorage.getItem(k);
          if (raw !== null) {
            try {
              seedEntries.push([k, JSON.parse(raw)]);
            } catch {
              seedEntries.push([k, raw]);
            }
          }
        } catch {
          // ignore
        }
      } else {
        const val = idbData[k];
        safeLocalStorageSet(k, typeof val === 'string' ? val : JSON.stringify(val));
      }
    }
    if (seedEntries.length > 0) {
      void idbSetMany(seedEntries);
    }
    offlineHydratedRef.current = true;
  }, []);

  useEffect(() => {
    void reloadAllFromStorage();
  }, [reloadAllFromStorage]);

  // Persist to BOTH localStorage and IndexedDB automatically
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_ORDERS_KEY, orders);
  }, [orders]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_MENU_KEY, products);
  }, [products]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_CATEGORIES_KEY, categories);
  }, [categories]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_STAFF_KEY, staffList);
  }, [staffList]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_CLOCK_KEY, clockEntries);
  }, [clockEntries]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_ROSTER_KEY, rosterShifts);
  }, [rosterShifts]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_CONTRACTS_KEY, contracts);
  }, [contracts]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_LEAVE_KEY, leaveRequests);
  }, [leaveRequests]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_GRIEVANCES_KEY, grievances);
  }, [grievances]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_WARNINGS_KEY, warnings);
  }, [warnings]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_PAYROLL_KEY, payrollRecords);
  }, [payrollRecords]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_PIN_RESETS_KEY, pinResetRequests);
  }, [pinResetRequests]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_CASHUPS_KEY, cashUpRecords);
  }, [cashUpRecords]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_LOCKED_DAYS_KEY, lockedDays);
  }, [lockedDays]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_SUPPLIERS_KEY, suppliers);
  }, [suppliers]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_INGREDIENTS_KEY, ingredients);
  }, [ingredients]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_RECIPES_KEY, recipes);
  }, [recipes]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_GRVS_KEY, grvs);
  }, [grvs]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_RETURNS_KEY, goodsReturns);
  }, [goodsReturns]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_STOCK_REQUESTS_KEY, stockRequests);
  }, [stockRequests]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_WASTAGE_KEY, wastageEntries);
  }, [wastageEntries]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_TABLES_KEY, tables);
  }, [tables]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_AREAS_KEY, areas);
  }, [areas]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_BOOKINGS_KEY, bookings);
  }, [bookings]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_HIDDEN_IDS_KEY, {
      products: hiddenDefaultIds,
      staff: hiddenStaffIds,
      suppliers: hiddenSupplierIds,
      ingredients: hiddenIngredientIds,
      recipes: hiddenRecipeIds,
      tables: hiddenTableIds,
    });
  }, [
    hiddenDefaultIds,
    hiddenStaffIds,
    hiddenSupplierIds,
    hiddenIngredientIds,
    hiddenRecipeIds,
    hiddenTableIds,
  ]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    void idbSet('nps_majinda_admin_access_v2', adminAccessStore);
  }, [adminAccessStore]);
  // Instant cross-tab sync across Admin / Cashier / Waiter views on same browser
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_TABLES_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as RestaurantTable[];
          if (Array.isArray(parsed)) setTables(parsed);
        } catch {
          // ignore malformed storage sync
        }
      }
      if (e.key === LOCAL_AREAS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as FloorAreaConfig[];
          if (Array.isArray(parsed)) setAreas(parsed);
        } catch {
          // ignore malformed storage sync
        }
      }
      if (e.key === LOCAL_BOOKINGS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as TableBooking[];
          if (Array.isArray(parsed)) setBookings(parsed);
        } catch {
          // ignore malformed storage sync
        }
      }
      if (e.key === LOCAL_ROOMS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as BnbRoom[];
          if (Array.isArray(parsed)) setBnbRooms(parsed);
        } catch {
          // ignore malformed storage sync
        }
      }
      if (e.key === LOCAL_QR_SETTINGS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as QrMenuSettings;
          if (parsed && typeof parsed === 'object') setQrSettings(parsed);
        } catch {
          // ignore malformed storage sync
        }
      }
      if (e.key === LOCAL_ORDERS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as PosOrder[];
          if (Array.isArray(parsed)) setOrders(parsed);
        } catch {
          // ignore malformed storage sync
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_ROOMS_KEY, bnbRooms);
  }, [bnbRooms]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_QR_SETTINGS_KEY, qrSettings);
  }, [qrSettings]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_REMEMBERED_QR_KEY, rememberedQrOrders);
  }, [rememberedQrOrders]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_PHOTOS_KEY, localPhotos);
  }, [localPhotos]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_TAX_KEY, taxRate);
  }, [taxRate]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_STORE_NAME_KEY, restaurantName);
  }, [restaurantName]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_SYNC_MODE_KEY, syncMode);
  }, [syncMode]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_FEEDBACK_KEY, feedbackEntries);
  }, [feedbackEntries]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_TIP_MAX_KEY, maxTipPercent);
  }, [maxTipPercent]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_DISPLAYS_KEY, displays);
  }, [displays]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_SPECIALS_KEY, specials);
  }, [specials]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_DISPLAY_ENABLED_KEY, customerDisplayEnabled);
  }, [customerDisplayEnabled]);
  useEffect(() => {
    if (!offlineHydratedRef.current) return;
    persistKeyEverywhere(LOCAL_DISPLAY_TARGET_KEY, selectedCustomerDisplaySlug);
  }, [selectedCustomerDisplaySlug]);

  const visibleStaffList = useMemo(
    () => staffList.filter((s) => !hiddenStaffIds.includes(s.id)),
    [staffList, hiddenStaffIds]
  );
  const visibleSuppliers = useMemo(
    () => suppliers.filter((s) => !hiddenSupplierIds.includes(s.id)),
    [suppliers, hiddenSupplierIds]
  );
  const visibleIngredients = useMemo(
    () => ingredients.filter((i) => !hiddenIngredientIds.includes(i.id)),
    [ingredients, hiddenIngredientIds]
  );
  const visibleRecipes = useMemo(
    () => recipes.filter((r) => !hiddenRecipeIds.includes(r.id)),
    [recipes, hiddenRecipeIds]
  );
  const visibleTables = useMemo(
    () => tables.filter((t) => !hiddenTableIds.includes(t.id)),
    [tables, hiddenTableIds]
  );

  const confirmedBookings = useMemo(
    () => bookings.filter((b) => isBookingReserved(b.status)),
    [bookings]
  );
  const lowStockIngredients = useMemo(
    () => visibleIngredients.filter((i) => i.stockQty <= i.lowStockThreshold),
    [visibleIngredients]
  );
  const pendingDeliveriesCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          ['Own Delivery', 'Uber Eats', 'Bolt Food', 'Mr D'].includes(o.orderType) &&
          o.deliveryStatus !== 'Delivered' &&
          o.deliveryStatus !== 'Rejected'
      ).length,
    [orders]
  );
  const preparingCount = useMemo(
    () => orders.filter((o) => o.status === 'Preparing').length,
    [orders]
  );
  const pendingPinResetCount = useMemo(
    () => pinResetRequests.filter((r) => r.status === 'Pending').length,
    [pinResetRequests]
  );
  const totalNotificationsCount =
    lowStockIngredients.length +
    confirmedBookings.length +
    pendingDeliveriesCount +
    pendingPinResetCount;

  const portionsByProductId = useMemo(() => {
    const ingMap = new Map(visibleIngredients.map((i) => [i.id, i]));
    const map = new Map<string, number>();
    visibleRecipes.forEach((rec) => {
      const summary = calculateRecipePortions(rec, ingMap);
      map.set(rec.productId, summary.portionsAvailable);
    });
    return map;
  }, [visibleIngredients, visibleRecipes]);

  useEffect(() => {
    if (!currentStaff) return;
    const latest = visibleStaffList.find((s) => s.id === currentStaff.id);
    if (!latest || !latest.active) {
      setCurrentStaff(null);
    } else if (
      latest.name !== currentStaff.name ||
      latest.role !== currentStaff.role ||
      latest.pinHash !== currentStaff.pinHash
    ) {
      setCurrentStaff(latest);
    }
  }, [visibleStaffList, currentStaff]);

  const displayProducts = useMemo(() => {
    return products
      .filter((p) => !hiddenDefaultIds.includes(p.id))
      .map((p) => ({
        ...p,
        imageUrl: localPhotos[p.id] ?? p.imageUrl,
      }));
  }, [products, hiddenDefaultIds, localPhotos]);

  useEffect(() => {
    if (selectedCategory !== 'All' && !categories.includes(selectedCategory)) {
      setSelectedCategory('All');
    }
  }, [categories, selectedCategory]);

  const isBarTill = Boolean(
    currentStaff &&
      hasPermission(currentStaff, 'bar_till') &&
      !hasPermission(currentStaff, 'menu_till')
  );

  const tillCategories = useMemo(
    () => (isBarTill ? categories.filter(isDrinkCategory) : categories),
    [categories, isBarTill]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return displayProducts.filter((p) => {
      if (isBarTill && !isDrinkProduct(p)) return false;
      const catOk = selectedCategory === 'All' || p.category === selectedCategory;
      const stockOk = stockFilterInOnly ? p.available : !p.available;
      const searchOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.barcode ? p.barcode.toLowerCase().includes(q) : false);
      return catOk && stockOk && searchOk;
    });
  }, [displayProducts, isBarTill, selectedCategory, searchQuery, stockFilterInOnly]);

  const openBarTabs = useMemo(
    () =>
      orders.filter(
        (o) => o.paymentMethod === 'Tab' && !o.tabSettled && o.status !== 'Voided'
      ),
    [orders]
  );

  const openTabs = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'Voided' &&
          !o.tabSettled &&
          (o.isOpenTab || o.paymentMethod === 'Tab' || (o.balanceDue ?? 0) > 0.01)
      ),
    [orders]
  );

  const activeOpenTab = useMemo(() => {
    const cleanTarget = tableOrCustomer.trim().toLowerCase();
    if (!cleanTarget) return null;
    const roomMatch = cleanTarget.match(/^room\s+([a-z0-9-]+)/i);
    return (
      openTabs.find((t) => {
        const lbl = t.tableOrCustomer.trim().toLowerCase();
        if (lbl === cleanTarget) return true;
        if (roomMatch && t.roomNumber && t.roomNumber.trim().toLowerCase() === roomMatch[1].toLowerCase()) {
          return true;
        }
        if (lbl.startsWith(`${cleanTarget} ·`) || cleanTarget.startsWith(`${lbl} ·`)) {
          return true;
        }
        return false;
      }) ?? null
    );
  }, [openTabs, tableOrCustomer]);

  const waiters = useMemo(
    () =>
      visibleStaffList.filter(
        (s) =>
          s.active &&
          (s.role === 'Waiter' || s.role === 'Barman' || s.role === 'Cashier')
      ),
    [visibleStaffList]
  );

  const activeBookingForTable = useMemo(() => {
    const cleanTarget = tableOrCustomer.trim().toLowerCase();
    if (
      activeBookingContext &&
      activeBookingContext.tableNumber.toLowerCase() === cleanTarget
    ) {
      return activeBookingContext;
    }
    return (
      bookings.find(
        (b) =>
          (b.status === 'Reserved' ||
            b.status === 'Arrived' ||
            b.status === 'Confirmed' ||
            b.status === 'Seated') &&
          b.tableNumber.toLowerCase() === cleanTarget
      ) ?? null
    );
  }, [activeBookingContext, bookings, tableOrCustomer]);

  useEffect(() => {
    if (!isBarTill) return;
    if (orderType !== 'In-Store' && orderType !== 'Takeaway') {
      setOrderType('In-Store');
    }
    if (selectedCategory !== 'All' && !isDrinkCategory(selectedCategory)) {
      setSelectedCategory('All');
    }
    if (!['Cash', 'Card', 'Tab'].includes(paymentMethod)) {
      setPaymentMethod('Card');
    }
  }, [isBarTill, orderType, paymentMethod, selectedCategory]);

  const cartQuantityMap = useMemo(() => {
    const map = new Map<string, number>();
    cart.forEach((item) => {
      const baseId = item.baseProductId || item.productId.split('::')[0];
      map.set(baseId, (map.get(baseId) ?? 0) + item.quantity);
    });
    return map;
  }, [cart]);

  const computedQueueEta = useMemo(
    () =>
      calculateQueueEstimatedMinutes({
        items: cart,
        products: displayProducts,
        activeOrders: orders,
        orderType,
      }),
    [cart, displayProducts, orders, orderType]
  );

  const effectiveTillEtaMinutes = manualEtaMinutes ?? computedQueueEta;

  const cartItemCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const subtotal = useMemo(
    () =>
      Number(
        cart.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2)
      ),
    [cart]
  );
  const discountAmount = useMemo(
    () => Number(((subtotal * discountPercent) / 100).toFixed(2)),
    [subtotal, discountPercent]
  );
  // VAT 15% is INCLUDED in South African menu prices
  const taxableAmount = Math.max(0, subtotal - discountAmount);
  const taxAmount = useMemo(
    () => computeInclusiveVat(taxableAmount, taxRate),
    [taxableAmount, taxRate]
  );
  const total = Number(taxableAmount.toFixed(2));

  // Build & Sync Universal Display Bundle across TVs, Tablets, Second Screens & QR
  const resolvedDisplayStage = useMemo(() => {
    if (!customerDisplayEnabled || customerDisplayStageMode === 'idle') return 'idle' as const;
    if (customerDisplayStageMode === 'paying') return 'paying' as const;
    if (customerDisplayStageMode === 'thank_you' && lastCompletedOrder) {
      return 'thank_you' as const;
    }
    if (cart.length > 0) return 'ordering' as const;
    if (lastCompletedOrder) return 'thank_you' as const;
    return 'idle' as const;
  }, [
    customerDisplayEnabled,
    customerDisplayStageMode,
    cart.length,
    lastCompletedOrder,
  ]);

  const universalSyncBundle: UniversalDisplaySyncBundle = useMemo(() => {
    const nowIso = new Date().toISOString();
    displayVersionRef.current += 1;
    return {
      version: displayVersionRef.current,
      updatedAtIso: nowIso,
      restaurantName,
      taxRate,
      products: displayProducts,
      categories,
      recipes: visibleRecipes,
      ingredients: visibleIngredients,
      specials,
      displays,
      maxTipPercent,
      liveTill: {
        activeTargetSlug: selectedCustomerDisplaySlug || 'customer1',
        customerDisplayEnabled,
        stage: resolvedDisplayStage,
        stationLabel: isBarTill ? 'Bar Till' : 'Main Till',
        staffName: currentStaff?.name || 'Cashier',
        orderType,
        tableOrCustomer,
        cart,
        subtotal,
        discountPercent,
        discountAmount,
        taxRate,
        taxAmount,
        total,
        selectedTipPercent: syncedTipPercent,
        selectedPaymentChoice: paymentMethod === 'Cash' ? 'Cash' : 'Card',
        estimatedMinutes: effectiveTillEtaMinutes,
        notes: notes.trim() || undefined,
        orderQuickChoices: orderQuickChoices.length > 0 ? orderQuickChoices : undefined,
        roomServiceDetails:
          orderType === 'Room Service' || Object.keys(roomServiceDetails).length > 0
            ? roomServiceDetails
            : undefined,
        lastCompletedOrder,
        updatedAtIso: nowIso,
      },
    };
  }, [
    restaurantName,
    taxRate,
    displayProducts,
    categories,
    visibleRecipes,
    visibleIngredients,
    specials,
    displays,
    maxTipPercent,
    selectedCustomerDisplaySlug,
    customerDisplayEnabled,
    resolvedDisplayStage,
    isBarTill,
    currentStaff?.name,
    orderType,
    tableOrCustomer,
    cart,
    subtotal,
    discountPercent,
    discountAmount,
    taxAmount,
    total,
    syncedTipPercent,
    paymentMethod,
    effectiveTillEtaMinutes,
    notes,
    orderQuickChoices,
    roomServiceDetails,
    lastCompletedOrder,
  ]);

  // Second-Screen Legacy Mirror + Universal Display Hub Push (Local + Express Server)
  const [mirroredDisplay, setMirroredDisplay] = useState<{
    restaurantName: string;
    cart: CartItem[];
    orderType: OrderType;
    tableOrCustomer: string;
    subtotal: number;
    discountPercent: number;
    discountAmount: number;
    taxRate: number;
    taxAmount: number;
    total: number;
    lastCompletedOrder: PosOrder | null;
  } | null>(() => readJsonOrFallback(LIVE_DISPLAY_KEY, null));

  useEffect(() => {
    if (routeDisplaySlug) return;
    pushDisplayBundleLocal(universalSyncBundle);
    void pushDisplayBundleServer(universalSyncBundle);
  }, [routeDisplaySlug, universalSyncBundle]);

  useEffect(() => {
    if (activeTab === 'customer') return;
    const payload = {
      restaurantName,
      cart,
      orderType,
      tableOrCustomer,
      subtotal,
      discountPercent,
      discountAmount,
      taxRate,
      taxAmount,
      total,
      lastCompletedOrder,
    };
    try {
      localStorage.setItem(LIVE_DISPLAY_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota
    }
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(DISPLAY_CHANNEL_NAME);
      channel.postMessage(payload);
      channel.close();
    }
  }, [
    activeTab,
    restaurantName,
    cart,
    orderType,
    tableOrCustomer,
    subtotal,
    discountPercent,
    discountAmount,
    taxRate,
    taxAmount,
    total,
    lastCompletedOrder,
  ]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === LIVE_DISPLAY_KEY && e.newValue) {
        try {
          setMirroredDisplay(JSON.parse(e.newValue));
        } catch {
          // ignore
        }
      }
      if (e.key === UNIVERSAL_DISPLAY_INTERACTION_KEY && e.newValue) {
        try {
          const ev = JSON.parse(e.newValue) as CustomerDisplayInteractionEvent;
          handleCustomerDisplayInteraction(ev);
        } catch {
          // ignore
        }
      }
    };

    const handleCustomerDisplayInteraction = (ev: CustomerDisplayInteractionEvent) => {
      if (!ev) return;
      if (ev.type === 'tip_payment') {
        if (typeof ev.tipPercent === 'number') setSyncedTipPercent(ev.tipPercent);
        if (ev.paymentChoice === 'Card' || ev.paymentChoice === 'Cash') {
          setPaymentMethod(ev.paymentChoice);
        }
      } else if (ev.type === 'feedback' && ev.feedback) {
        const fbData = ev.feedback;
        setFeedbackEntries((prev) => {
          if (prev.some((f) => f.orderId === fbData.orderId)) return prev;
          const entry: CustomerFeedback = {
            id: `fb_${Date.now()}`,
            orderId: fbData.orderId,
            orderNumber: fbData.orderNumber,
            tableOrCustomer: fbData.tableOrCustomer,
            staffId: fbData.staffId,
            staffName: fbData.staffName,
            staffRole: fbData.staffRole,
            serviceRating: fbData.serviceRating,
            foodRating: fbData.foodRating,
            comment: fbData.comment,
            createdAtIso: new Date().toISOString(),
          };
          return [entry, ...prev];
        });
      }
    };

    window.addEventListener('storage', handleStorage);
    let channel: BroadcastChannel | undefined;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(DISPLAY_CHANNEL_NAME);
      channel.onmessage = (event) => {
        if (event.data) setMirroredDisplay(event.data);
      };
    }

    let uniChannel: BroadcastChannel | undefined;
    if (typeof BroadcastChannel !== 'undefined') {
      uniChannel = new BroadcastChannel(UNIVERSAL_DISPLAY_CHANNEL);
      uniChannel.onmessage = (event) => {
        if (event.data?.kind === 'interaction' && event.data.interaction) {
          handleCustomerDisplayInteraction(
            event.data.interaction as CustomerDisplayInteractionEvent
          );
        }
      };
    }

    let es: EventSource | undefined;
    if (!routeDisplaySlug && typeof EventSource !== 'undefined') {
      es = new EventSource('/api/displays/stream');
      es.addEventListener('customer_interaction', (msg) => {
        try {
          handleCustomerDisplayInteraction(
            JSON.parse((msg as MessageEvent).data) as CustomerDisplayInteractionEvent
          );
        } catch {
          // ignore
        }
      });
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      channel?.close();
      uniChannel?.close();
      es?.close();
    };
  }, [routeDisplaySlug]);

  // Display & Specials CRUD Handlers
  const handleCreateDisplay = (
    payload: Omit<UniversalDisplayConfig, 'id' | 'updatedAtIso'>
  ) => {
    const created: UniversalDisplayConfig = {
      ...payload,
      id: `disp_${Date.now()}`,
      updatedAtIso: new Date().toISOString(),
    };
    setDisplays((prev) => [...prev, created]);
  };

  const handleUpdateDisplay = (
    displayId: string,
    updates: Partial<UniversalDisplayConfig>
  ) => {
    setDisplays((prev) =>
      prev.map((d) =>
        d.id === displayId
          ? { ...d, ...updates, updatedAtIso: new Date().toISOString() }
          : d
      )
    );
  };

  const handleDeleteDisplay = (displayId: string) => {
    setDisplays((prev) => prev.filter((d) => d.id !== displayId));
  };

  const handleAddSpecial = (
    special: Omit<MenuSpecial, 'id' | 'createdAtIso'>
  ) => {
    const created: MenuSpecial = {
      ...special,
      id: `spc_${Date.now()}`,
      createdAtIso: new Date().toISOString(),
    };
    setSpecials((prev) => [created, ...prev]);
  };

  const handleToggleSpecial = (specialId: string) => {
    setSpecials((prev) =>
      prev.map((s) => (s.id === specialId ? { ...s, active: !s.active } : s))
    );
  };

  const handleDeleteSpecial = (specialId: string) => {
    setSpecials((prev) => prev.filter((s) => s.id !== specialId));
  };

  // Auth Handlers
  const handleSignIn = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCloudEmailSignIn = async (email: string, password: string) => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const queueOrWrite = useCallback(
    async (
      collectionName: OfflineQueueItem['collection'],
      rawDocId: string,
      op: 'set' | 'update' | 'delete',
      payload: Record<string, unknown> = {}
    ): Promise<'synced' | 'queued' | 'skipped'> => {
      const docId = sanitizeFirestoreId(rawDocId);
      if (!cloudSyncActive || !user) return 'skipped';
      const shouldQueue = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (shouldQueue) {
        const next = enqueueOfflineWrite({
          collection: collectionName,
          docId,
          op,
          dataJson: JSON.stringify(payload),
        });
        setPendingQueueCount(next.length);
        return 'queued';
      }
      const docRef = doc(db, 'workspaces', user.uid, collectionName, docId);
      try {
        if (op === 'delete') {
          await deleteDoc(docRef);
        } else if (op === 'set') {
          await setDoc(docRef, {
            ...payload,
            ownerId: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(docRef, {
            ...payload,
            ownerId: user.uid,
            updatedAt: serverTimestamp(),
          });
        }
        return 'synced';
      } catch {
        const next = enqueueOfflineWrite({
          collection: collectionName,
          docId,
          op,
          dataJson: JSON.stringify(payload),
        });
        setPendingQueueCount(next.length);
        return 'queued';
      }
    },
    [cloudSyncActive, user]
  );

  const handleFlushOfflineQueue = useCallback(async () => {
    if (isFlushingQueue) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    setIsFlushingQueue(true);
    try {
      if (cloudSyncActive && user && readOfflineQueue().length > 0) {
        const result = await flushOfflineQueue(db, user.uid);
        setPendingQueueCount(result.remainingCount);
      } else if (readOfflineQueue().length === 0) {
        setPendingQueueCount(0);
      }
      if (getCentralBearerToken()) {
        const centralRes = await flushCentralSyncQueue();
        setCentralQueueCount(centralRes.remaining);
      } else {
        const q = await readCentralSyncQueue();
        setCentralQueueCount(q.length);
      }
    } finally {
      setIsFlushingQueue(false);
    }
  }, [cloudSyncActive, isFlushingQueue, user]);

  // Poll Central Local Server health + connect Socket.IO real-time hub
  useEffect(() => {
    let active = true;
    const refreshHealth = async () => {
      const h = await checkCentralServerHealth();
      if (active) setServerHealth(h);
      const q = await readCentralSyncQueue();
      if (active) setCentralQueueCount(q.length);
    };
    void refreshHealth();
    const healthTimer = window.setInterval(() => void refreshHealth(), 30000);

    const showLiveToast = (message: string) => {
      if (!active) return;
      setLiveEventToast(message);
      window.setTimeout(() => {
        if (active) setLiveEventToast((prev) => (prev === message ? '' : prev));
      }, 6500);
    };

    const onBootstrapRefresh = () => {
      if (!getCentralBearerToken()) return;
      void fetchCentralBootstrap().then((boot) => {
        if (!boot || !active) return;
        if (Array.isArray(boot.products)) setProducts(boot.products as Product[]);
        if (Array.isArray(boot.ingredients)) setIngredients(boot.ingredients as Ingredient[]);
        if (Array.isArray(boot.tables)) setTables(boot.tables as RestaurantTable[]);
        if (Array.isArray(boot.bnbRooms)) setBnbRooms(boot.bnbRooms as BnbRoom[]);
        if (Array.isArray(boot.bookings)) setBookings(boot.bookings as TableBooking[]);
      });
    };

    const sock = connectPosSocket({
      token: getCentralBearerToken() || undefined,
      onConnect: () => {
        if (active) setSocketConnected(true);
        if (getCentralBearerToken()) {
          void flushCentralSyncQueue()
            .then((r) => {
              if (active) setCentralQueueCount(r.remaining);
            })
            .finally(() => {
              onBootstrapRefresh();
            });
        }
      },
      onDisconnect: () => {
        if (active) setSocketConnected(false);
      },
    });

    const onOrderCreated = (incoming: PosOrder) => {
      if (!incoming?.id) return;
      setOrders((prev) =>
        prev.some((o) => o.id === incoming.id) ? prev : [incoming, ...prev]
      );
    };
    const onOrderUpdated = (incoming: PosOrder) => {
      if (!incoming?.id) return;
      setOrders((prev) =>
        prev.some((o) => o.id === incoming.id)
          ? prev.map((o) => (o.id === incoming.id ? { ...o, ...incoming, synced: true, syncStatus: 'Synced' } : o))
          : [incoming, ...prev]
      );
    };
    const onOrderModified = (incoming: PosOrder) => {
      onOrderUpdated(incoming);
      if (incoming?.orderNumber) {
        showLiveToast(
          `Order #${incoming.orderNumber} (${incoming.tableOrCustomer || 'Table'}) updated — Round ${incoming.currentRound || 1}`
        );
      }
    };
    const onBillRequested = (payload: {
      orderId?: string;
      orderNumber?: string;
      tableOrCustomer?: string;
      balanceDue?: number;
      requestedBy?: string;
      source?: string;
    }) => {
      if (payload?.tableOrCustomer || payload?.orderId) {
        setTables((prev) =>
          prev.map((t) =>
            (payload.orderId && t.activeOrderId === payload.orderId) ||
            (payload.tableOrCustomer &&
              t.tableNumber.toLowerCase() === payload.tableOrCustomer.toLowerCase())
              ? { ...t, status: 'Pending Payment' }
              : t
          )
        );
      }
      const who = payload?.source === 'qr_customer' ? 'QR Guest' : payload?.requestedBy || 'Waiter';
      showLiveToast(
        `Bill requested by ${who}: ${payload?.tableOrCustomer || 'Table'} (#${payload?.orderNumber || ''})`
      );
    };
    const onPaymentCompleted = (payload: {
      orderNumber?: string;
      tableOrCustomer?: string;
      amount?: number;
      method?: string;
    }) => {
      const amt = typeof payload?.amount === 'number' ? `R${payload.amount.toFixed(2)}` : '';
      showLiveToast(
        `Payment received ${amt} (${payload?.method || 'Paid'}) — ${payload?.tableOrCustomer || ''} #${payload?.orderNumber || ''}`.trim()
      );
    };
    const onTableUpdated = (incoming: Partial<RestaurantTable> & { id?: string; deleted?: boolean; areaName?: string }) => {
      if (!incoming?.id) return;
      if (incoming.deleted) {
        setTables((prev) => prev.filter((t) => t.id !== incoming.id));
        return;
      }
      setTables((prev) =>
        prev.map((t) =>
          t.id === incoming.id
            ? {
                ...t,
                ...(incoming.status !== undefined ? { status: incoming.status } : {}),
                ...(incoming.areaName !== undefined ? { area: incoming.areaName } : {}),
                ...(incoming.area !== undefined ? { area: incoming.area } : {}),
                ...(incoming.waiterName !== undefined ? { waiterName: incoming.waiterName || undefined } : {}),
                ...(incoming.activeOrderId !== undefined ? { activeOrderId: incoming.activeOrderId || undefined } : {}),
                ...(incoming.activeOrderTotal !== undefined ? { activeOrderTotal: incoming.activeOrderTotal ?? undefined } : {}),
                ...(incoming.x !== undefined ? { x: incoming.x } : {}),
                ...(incoming.y !== undefined ? { y: incoming.y } : {}),
              }
            : t
        )
      );
    };
    const onPermissionsUpdated = (nextStore: AdminAccessStore) => {
      if (nextStore && nextStore.users) {
        setAdminAccessStore(nextStore);
        saveAdminAccessStore(nextStore);
      }
    };

    sock.on('order:created', onOrderCreated);
    sock.on('order:updated', onOrderUpdated);
    sock.on('order:modified', onOrderModified);
    sock.on('order:settled', onOrderUpdated);
    sock.on('order:bill_requested', onBillRequested);
    sock.on('payment:completed', onPaymentCompleted);
    sock.on('kitchen:ticket', onOrderUpdated);
    sock.on('bar:ticket', onOrderUpdated);
    sock.on('table:updated', onTableUpdated);
    sock.on('permissions:updated', onPermissionsUpdated);
    sock.on('menu:updated', onBootstrapRefresh);
    sock.on('inventory:updated', onBootstrapRefresh);
    sock.on('bnb:updated', onBootstrapRefresh);
    sock.on('reservation:updated', onBootstrapRefresh);

    return () => {
      active = false;
      window.clearInterval(healthTimer);
      sock.off('order:created', onOrderCreated);
      sock.off('order:updated', onOrderUpdated);
      sock.off('order:modified', onOrderModified);
      sock.off('order:settled', onOrderUpdated);
      sock.off('order:bill_requested', onBillRequested);
      sock.off('payment:completed', onPaymentCompleted);
      sock.off('kitchen:ticket', onOrderUpdated);
      sock.off('bar:ticket', onOrderUpdated);
      sock.off('table:updated', onTableUpdated);
      sock.off('permissions:updated', onPermissionsUpdated);
      sock.off('menu:updated', onBootstrapRefresh);
      sock.off('inventory:updated', onBootstrapRefresh);
      sock.off('bnb:updated', onBootstrapRefresh);
      sock.off('reservation:updated', onBootstrapRefresh);
      disconnectPosSocket();
    };
  }, []);

  // Load live public QR menu from the central local server when a guest scans a QR code over LAN Wi-Fi
  useEffect(() => {
    if (!customerQrMenuOpen || !serverHealth?.databaseReady) return;
    let cancelled = false;
    let tok = '';
    try {
      tok = new URLSearchParams(window.location.search).get('tok') || '';
    } catch {
      tok = '';
    }
    void fetchPublicQrMenu({
      tableId: scannedTableCode || undefined,
      token: tok || undefined,
    }).then((data) => {
      if (cancelled || !data.ok) return;
      if (typeof data.restaurantName === 'string' && data.restaurantName.trim()) {
        setRestaurantName(data.restaurantName);
      }
      if (typeof data.taxRate === 'number' && Number.isFinite(data.taxRate)) {
        setTaxRate(data.taxRate);
      }
      if (Array.isArray(data.categories) && data.categories.length > 0) {
        setCategories(data.categories as MenuCategory[]);
      }
      if (Array.isArray(data.products) && data.products.length > 0) {
        setProducts(
          data.products.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description || '',
            category: p.category as MenuCategory,
            price: p.price,
            available: p.available,
            imageUrl: p.imageUrl || undefined,
            imageKey: p.imageKey || 'svg_main',
            prepMinutes: p.prepMinutes,
            portionSize: p.portionSize || undefined,
          }))
        );
      }
      if (data.table) {
        setTables((prev) => {
          const exists = prev.some((t) => t.id === data.table!.id);
          if (exists) {
            return prev.map((t) =>
              t.id === data.table!.id
                ? { ...t, tableNumber: data.table!.tableNumber, area: data.table!.area as FloorArea, seats: data.table!.seats }
                : t
            );
          }
          return [
            ...prev,
            {
              id: data.table!.id,
              tableNumber: data.table!.tableNumber,
              area: data.table!.area as FloorArea,
              seats: data.table!.seats,
              status: 'Available',
              locationNote: data.table!.area,
              x: 50,
              y: 50,
            },
          ];
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [customerQrMenuOpen, scannedTableCode, serverHealth?.databaseReady]);

  // Monitor browser online/offline status & auto-flush queued writes on reconnect
  useEffect(() => {
    const onOnline = () => {
      setIsBrowserOnline(true);
      void checkCentralServerHealth().then(setServerHealth);
      void handleFlushOfflineQueue();
    };
    const onOffline = () => setIsBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleFlushOfflineQueue]);

  useEffect(() => {
    if (isBrowserOnline && ((cloudSyncActive && user && pendingQueueCount > 0) || centralQueueCount > 0)) {
      void handleFlushOfflineQueue();
    }
  }, [centralQueueCount, cloudSyncActive, handleFlushOfflineQueue, isBrowserOnline, pendingQueueCount, user]);

  // Same-browser cross-tab single-session enforcement via localStorage event
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== ACTIVE_SESSIONS_STORAGE_KEY || !e.newValue) return;
      try {
        const mapObj = JSON.parse(e.newValue) as Record<string, ActiveSessionRecord>;
        setActiveSessions(Object.values(mapObj));
        const activeUser = currentStaffRef.current;
        const mySessId = localSessionIdRef.current;
        if (activeUser && mySessId) {
          const safeId = sanitizeFirestoreId(activeUser.id);
          const latest = mapObj[safeId];
          if (latest && latest.sessionId !== mySessId) {
            localSessionIdRef.current = null;
            setCurrentStaff(null);
            setMobileCartOpen(false);
            setUserMenuOpen(false);
            setSessionNotice(
              `Your session ended because "${activeUser.name}" logged in on ${latest.deviceName}.`
            );
          } else if (!latest) {
            localSessionIdRef.current = null;
            setCurrentStaff(null);
            setMobileCartOpen(false);
            setUserMenuOpen(false);
            setSessionNotice(`Your session was signed out by Admin.`);
          }
        }
      } catch {
        // ignore invalid storage payload
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const recordAuditLog = useCallback(
    (entry: {
      actionType: AuditActionType;
      summary: string;
      actor?: StaffMember | null;
      actorNameOverride?: string;
      actorRoleOverride?: string;
      approvedBy?: string;
      amount?: number;
    }) => {
      const actor = entry.actor ?? currentStaffRef.current;
      const dev = deviceConfigRef.current;
      const logId = sanitizeFirestoreId(
        `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
      );
      const nowIso = new Date().toISOString();
      const logRecord: AuditLogEntry = {
        id: logId,
        actionType: entry.actionType,
        actorName: (entry.actorNameOverride || actor?.name || 'System').slice(0, 80),
        actorRole: (entry.actorRoleOverride || actor?.role || 'System').slice(0, 40),
        approvedBy: entry.approvedBy ? entry.approvedBy.slice(0, 80) : undefined,
        deviceId: dev.deviceId,
        deviceName: dev.deviceName.slice(0, 80),
        deviceMode: dev.mode,
        summary: entry.summary.slice(0, 320),
        amount:
          typeof entry.amount === 'number' && Number.isFinite(entry.amount)
            ? Number(entry.amount.toFixed(2))
            : undefined,
        createdAtIso: nowIso,
      };
      setAuditLogs((prev) => [logRecord, ...prev].slice(0, 300));

      const firestorePayload: Record<string, unknown> = {
        actionType: logRecord.actionType,
        actorName: logRecord.actorName,
        actorRole: logRecord.actorRole,
        deviceId: logRecord.deviceId,
        deviceName: logRecord.deviceName,
        deviceMode: logRecord.deviceMode,
        summary: logRecord.summary,
      };
      if (logRecord.approvedBy) firestorePayload.approvedBy = logRecord.approvedBy;
      if (logRecord.amount !== undefined) firestorePayload.amount = logRecord.amount;

      void queueOrWrite('auditLogs', logId, 'set', firestorePayload);
    },
    [queueOrWrite]
  );

  const syncRoomToCloud = useCallback(
    (room: BnbRoom) => {
      let safeRoom: BnbRoom = room;
      let serialized = JSON.stringify(safeRoom);
      if (serialized.length > 31500) {
        safeRoom = { ...room, photoUrl: undefined };
        serialized = JSON.stringify(safeRoom);
      }
      if (serialized.length > 32700) return;
      const docId = sanitizeFirestoreId(room.id);
      const isExisting = firestoreRoomIdsRef.current.has(docId);
      firestoreRoomIdsRef.current.add(docId);
      void queueOrWrite(
        'rooms',
        docId,
        isExisting ? 'update' : 'set',
        isExisting ? { roomJson: serialized } : { roomJson: serialized }
      );
    },
    [queueOrWrite]
  );

  const handleSaveDeviceConfig = useCallback(
    (next: { deviceName: string; mode: DeviceMode; approvedBy: string }) => {
      const updated: DeviceConfigRecord = {
        deviceId: deviceConfigRef.current.deviceId,
        deviceName: next.deviceName.trim().slice(0, 80) || deviceConfigRef.current.deviceName,
        mode: next.mode,
        lockedBy: next.approvedBy.slice(0, 80) || 'Admin',
        lastStaffName: currentStaffRef.current?.name,
        updatedAtIso: new Date().toISOString(),
      };
      setDeviceConfig(updated);
      saveLocalDeviceConfig(updated);
      const docId = sanitizeFirestoreId(updated.deviceId);
      const isExisting = firestoreDeviceIdsRef.current.has(docId);
      firestoreDeviceIdsRef.current.add(docId);
      void queueOrWrite('devices', docId, isExisting ? 'update' : 'set', {
        deviceName: updated.deviceName,
        mode: updated.mode,
        lockedBy: updated.lockedBy,
        lastStaffName: updated.lastStaffName || '',
      });
      recordAuditLog({
        actionType: 'device',
        summary: `Device "${updated.deviceName}" locked to ${getDeviceModeMeta(updated.mode).label}`,
        approvedBy: next.approvedBy,
      });
      if (next.approvedBy !== currentStaffRef.current?.name) {
        recordAuditLog({
          actionType: 'override',
          summary: `Admin PIN override used to set device mode to ${getDeviceModeMeta(updated.mode).shortLabel}`,
          approvedBy: next.approvedBy,
        });
      }
    },
    [queueOrWrite, recordAuditLog]
  );

  const handleForceSignOutSession = useCallback(
    (staffId: string, staffName: string) => {
      const safeId = sanitizeFirestoreId(staffId);
      try {
        const raw = localStorage.getItem(ACTIVE_SESSIONS_STORAGE_KEY);
        const mapObj: Record<string, ActiveSessionRecord> = raw ? JSON.parse(raw) : {};
        delete mapObj[safeId];
        localStorage.setItem(ACTIVE_SESSIONS_STORAGE_KEY, JSON.stringify(mapObj));
        setActiveSessions(Object.values(mapObj));
      } catch {
        setActiveSessions((prev) =>
          prev.filter((s) => sanitizeFirestoreId(s.staffId) !== safeId)
        );
      }
      firestoreSessionIdsRef.current.delete(safeId);
      void queueOrWrite('sessions', safeId, 'delete');
      recordAuditLog({
        actionType: 'logout',
        summary: `Admin force-signed out active session for ${staffName}`,
        approvedBy: currentStaffRef.current?.name,
      });
    },
    [queueOrWrite, recordAuditLog]
  );

  const handleDeleteDevice = useCallback(
    (deviceId: string) => {
      const safeId = sanitizeFirestoreId(deviceId);
      firestoreDeviceIdsRef.current.delete(safeId);
      setConnectedDevices((prev) => prev.filter((d) => d.deviceId !== deviceId));
      void queueOrWrite('devices', safeId, 'delete');
      recordAuditLog({
        actionType: 'device',
        summary: `Removed device record ${deviceId}`,
      });
    },
    [queueOrWrite, recordAuditLog]
  );

  const handleStaffLogin = (staff: StaffMember) => {
    const normalized = normalizeStaffMember(staff);
    const safeStaffId = sanitizeFirestoreId(normalized.id);
    const newSessionId = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const loginAtIso = new Date().toISOString();
    const dev = deviceConfigRef.current;

    let replacedDeviceName: string | null = null;
    try {
      const raw = localStorage.getItem(ACTIVE_SESSIONS_STORAGE_KEY);
      const mapObj: Record<string, ActiveSessionRecord> = raw ? JSON.parse(raw) : {};
      const existing = mapObj[safeStaffId];
      if (existing && existing.sessionId && existing.sessionId !== newSessionId) {
        replacedDeviceName = existing.deviceName;
      }
      const nextSession: ActiveSessionRecord = {
        staffId: normalized.id,
        staffName: normalized.name.slice(0, 80),
        staffRole: normalized.role,
        sessionId: newSessionId,
        deviceId: dev.deviceId,
        deviceName: dev.deviceName,
        loginAtIso,
      };
      mapObj[safeStaffId] = nextSession;
      localStorage.setItem(ACTIVE_SESSIONS_STORAGE_KEY, JSON.stringify(mapObj));
      setActiveSessions(Object.values(mapObj));
    } catch {
      // ignore local storage error
    }

    const remotePrev = activeSessions.find(
      (s) => sanitizeFirestoreId(s.staffId) === safeStaffId
    );
    if (!replacedDeviceName && remotePrev && remotePrev.deviceId !== dev.deviceId) {
      replacedDeviceName = remotePrev.deviceName;
    }

    localSessionIdRef.current = newSessionId;
    setSessionNotice('');
    setIsScreenLocked(false);
    setCurrentStaff(normalized);
    setMobileCartOpen(false);
    setActiveTab(getDefaultTabForDeviceAndStaff(dev.mode, normalized));
    triggerSplash('login');

    const isExistingSess = firestoreSessionIdsRef.current.has(safeStaffId);
    firestoreSessionIdsRef.current.add(safeStaffId);
    void queueOrWrite('sessions', safeStaffId, isExistingSess ? 'update' : 'set', {
      staffId: normalized.id.slice(0, 128),
      staffName: normalized.name.slice(0, 80),
      staffRole: normalized.role,
      sessionId: newSessionId,
      deviceId: dev.deviceId,
      deviceName: dev.deviceName,
      loginAtIso,
    });

    const devDocId = sanitizeFirestoreId(dev.deviceId);
    const devExists = firestoreDeviceIdsRef.current.has(devDocId);
    firestoreDeviceIdsRef.current.add(devDocId);
    void queueOrWrite('devices', devDocId, devExists ? 'update' : 'set', {
      deviceName: dev.deviceName,
      mode: dev.mode,
      lockedBy: dev.lockedBy,
      lastStaffName: normalized.name.slice(0, 80),
    });

    recordAuditLog({
      actionType: 'login',
      actor: normalized,
      summary: `${normalized.name} (${normalized.role}) logged in on ${dev.deviceName} [${getDeviceModeMeta(dev.mode).shortLabel}]`,
    });
    if (replacedDeviceName) {
      recordAuditLog({
        actionType: 'session_replaced',
        actor: normalized,
        summary: `Previous session for ${normalized.name} on ${replacedDeviceName} was ended by new login on ${dev.deviceName}`,
      });
    }
  };

  const handleCentralAuthenticated = useCallback(
    (payload: { staff: StaffMember; adminAccessStore?: AdminAccessStore }) => {
      if (payload.adminAccessStore) {
        setAdminAccessStore(payload.adminAccessStore);
        saveAdminAccessStore(payload.adminAccessStore);
      }
      refreshSocketSubscriptions(['tills', 'waiters', 'kitchen', 'bar', 'displays', 'inventory', 'reservations', 'admin']);
      void flushCentralSyncQueue().then((res) => setCentralQueueCount(res.remaining));
      void fetchCentralBootstrap().then((boot) => {
        if (!boot) return;
        if (Array.isArray(boot.staffList) && boot.staffList.length > 0) {
          setStaffList((boot.staffList as StaffMember[]).map(normalizeStaffMember));
        }
        if (Array.isArray(boot.categories) && boot.categories.length > 0) {
          setCategories(boot.categories as MenuCategory[]);
        }
        if (Array.isArray(boot.products) && boot.products.length > 0) {
          setProducts(boot.products as Product[]);
        }
        if (Array.isArray(boot.suppliers) && boot.suppliers.length > 0) {
          setSuppliers(boot.suppliers as Supplier[]);
        }
        if (Array.isArray(boot.ingredients) && boot.ingredients.length > 0) {
          setIngredients(boot.ingredients as Ingredient[]);
        }
        if (Array.isArray(boot.recipes) && boot.recipes.length > 0) {
          setRecipes(boot.recipes as Recipe[]);
        }
        if (Array.isArray(boot.areas) && boot.areas.length > 0) {
          setAreas(boot.areas as FloorAreaConfig[]);
        }
        if (Array.isArray(boot.tables) && boot.tables.length > 0) {
          setTables(boot.tables as RestaurantTable[]);
        }
        if (Array.isArray(boot.orders) && boot.orders.length > 0) {
          setOrders((prev) => {
            const pendingLocal = prev.filter(
              (o) => (o.syncStatus ?? (o.synced ? 'Synced' : 'Pending')) === 'Pending'
            );
            const serverOrders = boot.orders as PosOrder[];
            const serverIds = new Set(serverOrders.map((o) => o.id));
            return [
              ...pendingLocal.filter((o) => !serverIds.has(o.id)),
              ...serverOrders,
            ];
          });
        }
        if (Array.isArray(boot.bookings)) {
          setBookings(boot.bookings as TableBooking[]);
        }
        if (Array.isArray(boot.bnbRooms) && boot.bnbRooms.length > 0) {
          setBnbRooms(boot.bnbRooms as BnbRoom[]);
        }
        if (Array.isArray(boot.cashUpRecords)) {
          setCashUpRecords(boot.cashUpRecords as CashUpSubmission[]);
        }
      });
    },
    []
  );

  const handleLockTerminal = () => {
    const leaving = currentStaffRef.current;
    if (leaving) {
      const safeId = sanitizeFirestoreId(leaving.id);
      recordAuditLog({
        actionType: 'logout',
        actor: leaving,
        summary: `${leaving.name} signed out / locked terminal ${deviceConfigRef.current.deviceName}`,
      });
      try {
        const raw = localStorage.getItem(ACTIVE_SESSIONS_STORAGE_KEY);
        const mapObj: Record<string, ActiveSessionRecord> = raw ? JSON.parse(raw) : {};
        if (mapObj[safeId]?.sessionId === localSessionIdRef.current) {
          delete mapObj[safeId];
          localStorage.setItem(ACTIVE_SESSIONS_STORAGE_KEY, JSON.stringify(mapObj));
          setActiveSessions(Object.values(mapObj));
        }
      } catch {
        // ignore storage error
      }
      firestoreSessionIdsRef.current.delete(safeId);
      void queueOrWrite('sessions', safeId, 'delete');
    }
    void centralServerLogout().finally(() => refreshSocketSubscriptions(['displays']));
    localSessionIdRef.current = null;
    setCurrentStaff(null);
    setMobileCartOpen(false);
    setUserMenuOpen(false);
    setActiveTab('register');
  };

  const handleSubmitPinResetRequest = (username: string, note?: string) => {
    const req: PinResetRequest = {
      id: `pinreq_${Date.now()}`,
      username,
      note,
      status: 'Pending',
      createdAtIso: new Date().toISOString(),
    };
    setPinResetRequests((prev) => [req, ...prev]);
  };

  const handleResolvePinReset = (
    requestId: string,
    staffId: string,
    newPinHash: string
  ) => {
    const target = visibleStaffList.find((s) => s.id === staffId);
    if (target) {
      void handleUpdateStaff(staffId, {
        name: target.name,
        title: target.title,
        role: target.role,
        permissions: target.permissions ?? [...ROLE_DEFAULT_PERMISSIONS[target.role]],
        pinHash: newPinHash,
        active: target.active,
      });
    }
    setPinResetRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: 'Resolved' } : r))
    );
  };

  const handleDismissPinReset = (requestId: string) => {
    setPinResetRequests((prev) => prev.filter((r) => r.id !== requestId));
  };

  // Staff CRUD & Clock In/Out
  const handleClockToggle = (staff: StaffMember) => {
    const nowIso = new Date().toISOString();
    const nextClockedIn = !staff.clockedIn;
    setStaffList((prev) =>
      prev.map((s) =>
        s.id === staff.id
          ? {
              ...s,
              clockedIn: nextClockedIn,
              lastClockInIso: nextClockedIn ? nowIso : s.lastClockInIso,
            }
          : s
      )
    );

    if (nextClockedIn) {
      setClockEntries((prev) => [
        {
          id: `clk_${Date.now()}`,
          staffId: staff.id,
          staffName: staff.name,
          role: staff.role,
          clockInIso: nowIso,
        },
        ...prev,
      ]);
    } else {
      setClockEntries((prev) => {
        let updated = false;
        return prev.map((entry) => {
          if (!updated && entry.staffId === staff.id && !entry.clockOutIso) {
            updated = true;
            return { ...entry, clockOutIso: nowIso };
          }
          return entry;
        });
      });
    }
  };

  const devAddStaff = async (member: Omit<StaffMember, 'id'>) => {
    const id = `staff_${Date.now()}`;
    const nextMember = normalizeStaffMember({ ...member, id });
    setStaffList((prev) => [...prev, nextMember]);
    if (cloudSyncActive && user) {
      const staffPath = `workspaces/${user.uid}/staff/${id}`;
      try {
        await setDoc(doc(db, staffPath), {
          ownerId: user.uid,
          name: nextMember.name.slice(0, 60),
          role: mapFirestoreStaffRole(nextMember.role),
          pinHash: nextMember.pinHash,
          active: nextMember.active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, staffPath);
      }
    }
  };

  const devUpdateStaff = async (
    staffId: string,
    updates: {
      name: string;
      title?: string;
      role: StaffRole;
      permissions: DepartmentPermission[];
      pinHash: string;
      active: boolean;
    }
  ) => {
    setStaffList((prev) =>
      prev.map((s) => (s.id === staffId ? normalizeStaffMember({ ...s, ...updates }) : s))
    );
    setCurrentStaff((prev) =>
      prev && prev.id === staffId ? normalizeStaffMember({ ...prev, ...updates }) : prev
    );
    if (cloudSyncActive && user) {
      const staffPath = `workspaces/${user.uid}/staff/${staffId}`;
      try {
        if (firestoreStaffIds.has(staffId)) {
          await updateDoc(doc(db, staffPath), {
            name: updates.name.slice(0, 60),
            role: mapFirestoreStaffRole(updates.role),
            pinHash: updates.pinHash,
            active: updates.active,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, staffPath), {
            ownerId: user.uid,
            name: updates.name.slice(0, 60),
            role: mapFirestoreStaffRole(updates.role),
            pinHash: updates.pinHash,
            active: updates.active,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, staffPath);
      }
    }
  };

  const handleAddStaff = async (member: Omit<StaffMember, 'id'>) => {
    if (!canCurrentAdminOperate('settings', 'Add Staff')) return;
    if (member.role === 'Admin') {
      flashAdminBlock('Only Developer can create Admin accounts.');
      return;
    }
    await devAddStaff(member);
  };

  const handleUpdateStaff = async (
    staffId: string,
    updates: {
      name: string;
      title?: string;
      role: StaffRole;
      permissions: DepartmentPermission[];
      pinHash: string;
      active: boolean;
    }
  ) => {
    if (!canCurrentAdminOperate('settings', 'Update Staff')) return;
    const existing = staffList.find((s) => s.id === staffId);
    if (
      existing?.role === 'Admin' ||
      updates.role === 'Admin' ||
      staffId === currentStaffRef.current?.id
    ) {
      flashAdminBlock('Only Developer can edit Admin accounts or change permissions.');
      return;
    }
    await devUpdateStaff(staffId, {
      ...updates,
      permissions: existing?.permissions ?? updates.permissions,
    });
  };

  const handleDeleteStaff = async (staffId: string) => {
    if (!canCurrentAdminOperate('settings', 'Delete Staff')) return;
    const existing = staffList.find((s) => s.id === staffId);
    if (existing?.role === 'Admin') {
      flashAdminBlock('Only Developer can delete Admin accounts.');
      return;
    }
    setStaffList((prev) => prev.filter((s) => s.id !== staffId));
    const isDefault = DEFAULT_STAFF.some((d) => d.id === staffId);
    if (cloudSyncActive && user) {
      if (firestoreStaffIds.has(staffId)) {
        try {
          await deleteDoc(doc(db, `workspaces/${user.uid}/staff/${staffId}`));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `workspaces/${user.uid}/staff/${staffId}`);
        }
      }
      if (isDefault && !hiddenStaffIds.includes(staffId)) {
        const nextHidden = [...hiddenStaffIds, staffId].slice(0, 20);
        try {
          await updateDoc(doc(db, `workspaces/${user.uid}`), {
            hiddenStaffIds: nextHidden,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}`);
        }
      }
    }
  };

  const handleResetDemoUsers = () => {
    setHiddenStaffIds([]);
    setStaffList(DEFAULT_STAFF.map(normalizeStaffMember));
    setCurrentStaff((prev) => {
      if (!prev) return null;
      const match = DEFAULT_STAFF.find((d) => d.id === prev.id || d.name === prev.name);
      return match ? normalizeStaffMember(match) : prev;
    });
  };

  // HR Handlers (Contracts, Roster, Overtime, Leave, Grievances, Warnings, Payroll)
  const handleSaveContract = (contract: StaffContract) => {
    setContracts((prev) => [contract, ...prev]);
  };
  const handleDeleteContract = (id: string) => {
    setContracts((prev) => prev.filter((c) => c.id !== id));
  };
  const handleRecordClockOvertime = (clockEntryId: string, overtimeHours: number) => {
    setClockEntries((prev) =>
      prev.map((c) => (c.id === clockEntryId ? { ...c, overtimeHours } : c))
    );
  };
  const handleAddRosterShift = (shift: Omit<StaffRosterShift, 'id'>) => {
    setRosterShifts((prev) => [{ ...shift, id: `rst_${Date.now()}` }, ...prev]);
  };
  const handleDeleteRosterShift = (id: string) => {
    setRosterShifts((prev) => prev.filter((r) => r.id !== id));
  };
  const handleAddLeaveRequest = (req: Omit<StaffLeaveRequest, 'id' | 'createdAtIso'>) => {
    setLeaveRequests((prev) => [
      { ...req, id: `lv_${Date.now()}`, createdAtIso: new Date().toISOString() },
      ...prev,
    ]);
  };
  const handleUpdateLeaveStatus = (id: string, status: StaffLeaveRequest['status']) => {
    setLeaveRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
  };
  const handleAddGrievance = (g: Omit<StaffGrievance, 'id' | 'status' | 'createdAtIso'>) => {
    setGrievances((prev) => [
      { ...g, id: `grv_hr_${Date.now()}`, status: 'Open', createdAtIso: new Date().toISOString() },
      ...prev,
    ]);
  };
  const handleUpdateGrievance = (
    id: string,
    status: StaffGrievance['status'],
    resolutionNotes?: string
  ) => {
    setGrievances((prev) =>
      prev.map((g) =>
        g.id === id
          ? {
              ...g,
              status,
              resolutionNotes: resolutionNotes ?? g.resolutionNotes,
            }
          : g
      )
    );
  };
  const handleAddWarning = (w: Omit<StaffWarning, 'id' | 'status' | 'createdAtIso'>) => {
    setWarnings((prev) => [
      { ...w, id: `wrn_${Date.now()}`, status: 'Active', createdAtIso: new Date().toISOString() },
      ...prev,
    ]);
  };
  const handleUpdateWarningStatus = (id: string, status: StaffWarning['status']) => {
    setWarnings((prev) => prev.map((w) => (w.id === id ? { ...w, status } : w)));
  };
  const handleSavePayroll = (record: PayrollRecord) => {
    setPayrollRecords((prev) => [record, ...prev]);
  };
  const handleMarkPayrollPaid = (id: string) => {
    setPayrollRecords((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, status: 'Paid', paidAtIso: new Date().toISOString() } : r
      )
    );
  };

  // Inventory, Suppliers, GRVs, Buyer Requests & Wastage
  const upsertIngredientStockInFirestore = async (
    uid: string,
    ing: Ingredient,
    nextStockQty: number,
    nextCostPerUnit?: number,
    nextSupplierId?: string
  ) => {
    void uid;
    const isExisting = firestoreIngredientIds.has(ing.id);
    if (isExisting) {
      const updatePayload: Record<string, unknown> = {
        stockQty: nextStockQty,
      };
      if (nextCostPerUnit !== undefined) updatePayload.costPerUnit = nextCostPerUnit;
      if (nextSupplierId !== undefined) updatePayload.supplierId = nextSupplierId;
      await queueOrWrite('ingredients', ing.id, 'update', updatePayload);
    } else {
      firestoreIngredientIds.add(ing.id);
      await queueOrWrite('ingredients', ing.id, 'set', {
        name: ing.name.slice(0, 80),
        description: ing.description.slice(0, 200),
        category: ing.category.slice(0, 50),
        baseUnit: ing.baseUnit,
        stockQty: nextStockQty,
        lowStockThreshold: ing.lowStockThreshold,
        costPerUnit: nextCostPerUnit ?? ing.costPerUnit,
        supplierId: nextSupplierId ?? ing.supplierId,
      });
    }
  };

  const handleAddSupplier = async (sup: Omit<Supplier, 'id'>) => {
    if (!canCurrentAdminOperate('stock', 'Add Supplier')) return;
    const id = `sup_${Date.now()}`;
    setSuppliers((prev) => [...prev, { ...sup, id }]);
    if (cloudSyncActive && user) {
      const supPath = `workspaces/${user.uid}/suppliers/${id}`;
      try {
        await setDoc(doc(db, supPath), {
          ownerId: user.uid,
          ...sup,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, supPath);
      }
    }
  };

  const handleUpdateSupplier = async (supplierId: string, updates: Omit<Supplier, 'id'>) => {
    if (!canCurrentAdminOperate('stock', 'Update Supplier')) return;
    setSuppliers((prev) => prev.map((s) => (s.id === supplierId ? { ...s, ...updates } : s)));
    if (cloudSyncActive && user) {
      const supPath = `workspaces/${user.uid}/suppliers/${supplierId}`;
      try {
        if (firestoreSupplierIds.has(supplierId)) {
          await updateDoc(doc(db, supPath), { ...updates, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, supPath), {
            ownerId: user.uid,
            ...updates,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, supPath);
      }
    }
  };

  const handleDeleteSupplier = async (supplierId: string) => {
    if (!canCurrentAdminOperate('stock', 'Delete Supplier')) return;
    setSuppliers((prev) => prev.filter((s) => s.id !== supplierId));
    if (cloudSyncActive && user && firestoreSupplierIds.has(supplierId)) {
      try {
        await deleteDoc(doc(db, `workspaces/${user.uid}/suppliers/${supplierId}`));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `workspaces/${user.uid}/suppliers/${supplierId}`);
      }
    }
  };

  const handleAddIngredient = async (ing: Omit<Ingredient, 'id'>) => {
    if (!canCurrentAdminOperate('stock', 'Add Ingredient')) return;
    const id = `ing_${Date.now()}`;
    setIngredients((prev) => [...prev, { ...ing, id }]);
    if (cloudSyncActive && user) {
      const ingPath = `workspaces/${user.uid}/ingredients/${id}`;
      try {
        await setDoc(doc(db, ingPath), {
          ownerId: user.uid,
          ...ing,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, ingPath);
      }
    }
  };

  const handleUpdateIngredient = async (ingredientId: string, updates: Omit<Ingredient, 'id'>) => {
    if (!canCurrentAdminOperate('stock', 'Update Ingredient')) return;
    setIngredients((prev) =>
      prev.map((i) => (i.id === ingredientId ? { ...i, ...updates } : i))
    );
    if (cloudSyncActive && user) {
      const ingPath = `workspaces/${user.uid}/ingredients/${ingredientId}`;
      try {
        if (firestoreIngredientIds.has(ingredientId)) {
          await updateDoc(doc(db, ingPath), { ...updates, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, ingPath), {
            ownerId: user.uid,
            ...updates,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, ingPath);
      }
    }
  };

  const handleDeleteIngredient = async (ingredientId: string) => {
    if (!canCurrentAdminOperate('stock', 'Delete Ingredient')) return;
    setIngredients((prev) => prev.filter((i) => i.id !== ingredientId));
    if (cloudSyncActive && user && firestoreIngredientIds.has(ingredientId)) {
      try {
        await deleteDoc(doc(db, `workspaces/${user.uid}/ingredients/${ingredientId}`));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `workspaces/${user.uid}/ingredients/${ingredientId}`);
      }
    }
  };

  const handleSaveRecipe = async (
    productId: string,
    productName: string,
    items: RecipeIngredientLine[]
  ) => {
    if (!canCurrentAdminOperate('stock', 'Save Recipe')) return;
    const existing = recipes.find((r) => r.productId === productId);
    const recipeId = existing?.id ?? `rec_${productId}`;
    const boundedItems = items.slice(0, 25);

    setRecipes((prev) => {
      if (prev.some((r) => r.productId === productId)) {
        return prev.map((r) =>
          r.productId === productId ? { ...r, productName, items: boundedItems } : r
        );
      }
      return [...prev, { id: recipeId, productId, productName, items: boundedItems }];
    });

    if (cloudSyncActive && user) {
      const recPath = `workspaces/${user.uid}/recipes/${recipeId}`;
      try {
        if (firestoreRecipeIds.has(recipeId)) {
          await updateDoc(doc(db, recPath), {
            productId,
            productName: productName.slice(0, 80),
            items: boundedItems,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, recPath), {
            ownerId: user.uid,
            productId,
            productName: productName.slice(0, 80),
            items: boundedItems,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, recPath);
      }
    }
  };

  const handleDeleteRecipe = async (recipeId: string) => {
    if (!canCurrentAdminOperate('stock', 'Delete Recipe')) return;
    setRecipes((prev) => prev.filter((r) => r.id !== recipeId));
    if (cloudSyncActive && user && firestoreRecipeIds.has(recipeId)) {
      try {
        await deleteDoc(doc(db, `workspaces/${user.uid}/recipes/${recipeId}`));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `workspaces/${user.uid}/recipes/${recipeId}`);
      }
    }
  };

  const handleRecordGrv = async (payload: {
    supplierId: string;
    invoiceNumber: string;
    receivedDate: string;
    notes: string;
    items: GrvLineItem[];
  }) => {
    if (!canCurrentAdminOperate('stock', 'Record GRV')) return;
    const supplier = visibleSuppliers.find((s) => s.id === payload.supplierId);
    const supplierName = (supplier?.name || 'Supplier').slice(0, 80);
    const boundedItems = payload.items.slice(0, 30);
    const totalCost = Number(
      boundedItems.reduce((sum, item) => sum + item.cost, 0).toFixed(2)
    );
    const grvId = generateUniqueId('grv');
    const grvNumber = `GRV-${1001 + grvs.length}`;

    const localGrv: GrvRecord = {
      id: grvId,
      grvNumber,
      supplierId: payload.supplierId,
      supplierName,
      invoiceNumber: payload.invoiceNumber,
      receivedDate: payload.receivedDate,
      notes: payload.notes,
      items: boundedItems,
      totalCost,
      createdAtIso: new Date().toISOString(),
      synced: false,
      syncStatus: 'Pending',
    };
    setGrvs((prev) => [localGrv, ...prev]);

    setIngredients((prev) =>
      prev.map((ing) => {
        const matching = boundedItems.filter((item) => item.ingredientId === ing.id);
        if (matching.length === 0) return ing;
        let addedBase = 0;
        let addedCost = 0;
        matching.forEach((m) => {
          addedBase += convertToBaseUnit(m.quantity, m.unit, ing.baseUnit);
          addedCost += m.cost;
        });
        return {
          ...ing,
          stockQty: roundStock(ing.stockQty + addedBase),
          costPerUnit:
            addedCost > 0 && addedBase > 0
              ? Number((addedCost / addedBase).toFixed(2))
              : ing.costPerUnit,
          supplierId: payload.supplierId,
        };
      })
    );

    if (cloudSyncActive && user) {
      const writeStatus = await queueOrWrite('grvs', grvId, 'set', {
        grvNumber,
        supplierId: payload.supplierId.slice(0, 128),
        supplierName,
        invoiceNumber: payload.invoiceNumber.slice(0, 60),
        receivedDate: payload.receivedDate.slice(0, 20),
        notes: payload.notes.slice(0, 240),
        items: boundedItems,
        totalCost,
      });
      if (writeStatus === 'synced') {
        setGrvs((prev) =>
          prev.map((g) =>
            g.id === grvId ? { ...g, synced: true, syncStatus: 'Synced' } : g
          )
        );
      }
    }
    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      void centralMutateOrQueue({
        idempotencyKey: `grv_${grvId}`,
        method: 'POST',
        path: '/inventory/grvs',
        body: localGrv,
      }).then((res) => {
        if (res.synced) {
          setGrvs((prev) =>
            prev.map((g) =>
              g.id === grvId ? { ...g, synced: true, syncStatus: 'Synced' } : g
            )
          );
        } else if (res.queued) {
          setCentralQueueCount((c) => c + 1);
        }
      });
    }
    recordAuditLog({
      actionType: 'stock',
      summary: `GRV ${grvNumber} received from ${supplierName} (${boundedItems.length} item(s))`,
      amount: totalCost,
    });
  };

  // Buyer Role Stock Requests Handlers
  const handleAddStockRequest = (
    req: Omit<StockRequest, 'id' | 'status' | 'createdAtIso'>
  ) => {
    if (!canCurrentAdminOperate('stock', 'Add Stock Request')) return;
    setStockRequests((prev) => [
      {
        ...req,
        id: `req_${Date.now()}`,
        status: 'Pending',
        createdAtIso: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const handleUpdateStockRequestStatus = (
    reqId: string,
    nextStatus: StockRequestStatus
  ) => {
    if (!canCurrentAdminOperate('stock', 'Update Stock Request')) return;
    const target = stockRequests.find((r) => r.id === reqId);
    if (!target) return;
    setStockRequests((prev) =>
      prev.map((r) => (r.id === reqId ? { ...r, status: nextStatus } : r))
    );
    if (nextStatus === 'Received' && target.status !== 'Received') {
      setIngredients((prev) =>
        prev.map((ing) => {
          if (ing.id !== target.ingredientId) return ing;
          const addedBase = convertToBaseUnit(
            target.quantity,
            target.unit,
            ing.baseUnit
          );
          return {
            ...ing,
            stockQty: roundStock(ing.stockQty + addedBase),
          };
        })
      );
    }
  };

  // Chef Wastage Handler (deducts stock + records Rand loss)
  const handleRecordWastage = (
    entry: Omit<WastageEntry, 'id' | 'createdAtIso'>
  ) => {
    if (!canCurrentAdminOperate('stock', 'Record Wastage')) return;
    const newEntry: WastageEntry = {
      ...entry,
      id: `waste_${Date.now()}`,
      createdAtIso: new Date().toISOString(),
    };
    setWastageEntries((prev) => [newEntry, ...prev]);
    setIngredients((prev) =>
      prev.map((ing) => {
        if (ing.id !== entry.ingredientId) return ing;
        const usedBase = convertToBaseUnit(
          entry.quantity,
          entry.unit,
          ing.baseUnit
        );
        return {
          ...ing,
          stockQty: roundStock(Math.max(0, ing.stockQty - usedBase)),
        };
      })
    );
    recordAuditLog({
      actionType: 'stock',
      summary: `Wastage logged: ${entry.quantity} ${entry.unit} ${entry.ingredientName} (${entry.reason})`,
      amount: -Math.abs(entry.randLoss),
    });
  };

  const handleQuickAdjustIngredientStock = async (
    ingredientId: string,
    nextStockQty: number
  ) => {
    if (!canCurrentAdminOperate('stock', 'Adjust Stock')) return;
    const safeQty = roundStock(Math.max(0, nextStockQty));
    const target = visibleIngredients.find((i) => i.id === ingredientId);
    setIngredients((prev) =>
      prev.map((ing) => (ing.id === ingredientId ? { ...ing, stockQty: safeQty } : ing))
    );
    if (cloudSyncActive && user && target) {
      await upsertIngredientStockInFirestore(user.uid, target, safeQty);
    }
    if (target) {
      recordAuditLog({
        actionType: 'stock',
        summary: `Stock adjusted: ${target.name} ${target.stockQty} → ${safeQty} ${target.baseUnit}`,
      });
    }
  };

  const handleRecordGoodsReturn = (payload: {
    supplierId: string;
    grvNumber?: string;
    reason: string;
    items: GoodsReturnLineItem[];
  }) => {
    if (!canCurrentAdminOperate('stock', 'Record Goods Return')) return;
    const sup = visibleSuppliers.find((s) => s.id === payload.supplierId);
    const totalCredit = payload.items.reduce((s, i) => s + i.creditAmount, 0);
    const record: GoodsReturnRecord = {
      id: `rtv_${Date.now()}`,
      returnNumber: `RTV-${1000 + goodsReturns.length + 1}`,
      supplierId: payload.supplierId,
      supplierName: sup?.name || 'Supplier',
      grvNumber: payload.grvNumber,
      reason: payload.reason,
      returnedBy: currentStaff?.name || 'Receiving',
      items: payload.items,
      totalCredit: Math.round(totalCredit * 100) / 100,
      createdAtIso: new Date().toISOString(),
    };
    setGoodsReturns((prev) => [record, ...prev]);

    setIngredients((prev) =>
      prev.map((ing) => {
        const matched = payload.items.filter((i) => i.ingredientId === ing.id);
        if (matched.length === 0) return ing;
        const deductedBase = matched.reduce(
          (sum, item) => sum + convertToBaseUnit(item.quantity, item.unit, ing.baseUnit),
          0
        );
        return {
          ...ing,
          stockQty: roundStock(Math.max(0, ing.stockQty - deductedBase)),
        };
      })
    );
    recordAuditLog({
      actionType: 'stock',
      summary: `Goods return ${record.returnNumber} to ${record.supplierName} (${record.reason})`,
      amount: -Math.abs(record.totalCredit),
    });
  };

  // Tables & Booking Handlers
  const upsertTableInFirestore = async (uid: string, table: RestaurantTable) => {
    const tblPath = `workspaces/${uid}/tables/${table.id}`;
    const safeArea = mapFirestoreTableArea(table.area);
    const safeStatus = mapFirestoreTableStatus(table.status);
    try {
      if (firestoreTableIds.has(table.id)) {
        await updateDoc(doc(db, tblPath), {
          tableNumber: table.tableNumber.slice(0, 16),
          area: safeArea,
          seats: table.seats,
          status: safeStatus,
          locationNote: table.locationNote.slice(0, 120),
          waiterName: (table.waiterName || '').slice(0, 80),
          x: table.x,
          y: table.y,
          occupiedSinceIso: (table.occupiedSinceIso || '').slice(0, 40),
          activeOrderId: (table.activeOrderId || '').slice(0, 128),
          activeOrderTotal: Number(table.activeOrderTotal || 0),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, tblPath), {
          ownerId: uid,
          tableNumber: table.tableNumber.slice(0, 16),
          area: safeArea,
          seats: table.seats,
          status: safeStatus,
          locationNote: table.locationNote.slice(0, 120),
          waiterName: (table.waiterName || '').slice(0, 80),
          x: table.x,
          y: table.y,
          occupiedSinceIso: (table.occupiedSinceIso || '').slice(0, 40),
          activeOrderId: (table.activeOrderId || '').slice(0, 128),
          activeOrderTotal: Number(table.activeOrderTotal || 0),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, tblPath);
    }
  };

  const handleAddTable = async (newTable: Omit<RestaurantTable, 'id'>) => {
    if (!canCurrentAdminOperate('tables_areas', 'Add Table')) return;
    const created: RestaurantTable = { ...newTable, id: `table_${Date.now()}` };
    setTables((prev) => [...prev, created]);
    if (cloudSyncActive && user) await upsertTableInFirestore(user.uid, created);
    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      void centralMutateOrQueue({
        idempotencyKey: `tbl_add_${created.id}`,
        method: 'POST',
        path: '/tables',
        body: created,
      });
    }
  };

  const handleAddTablesBatch = async (batch: Array<Omit<RestaurantTable, 'id'>>) => {
    if (!canCurrentAdminOperate('tables_areas', 'Add Tables')) return;
    const base = Date.now();
    const createdList: RestaurantTable[] = batch.map((tbl, idx) => ({
      ...tbl,
      id: `table_${base}_${idx}`,
    }));
    setTables((prev) => [...prev, ...createdList]);
    if (cloudSyncActive && user) {
      for (const created of createdList) {
        await upsertTableInFirestore(user.uid, created);
      }
    }
    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      for (const created of createdList) {
        void centralMutateOrQueue({
          idempotencyKey: `tbl_add_${created.id}`,
          method: 'POST',
          path: '/tables',
          body: created,
        });
      }
    }
  };

  const handleUpdateTablePosition = async (
    tableId: string,
    x: number,
    y: number,
    area: FloorArea
  ) => {
    if (!canCurrentAdminOperate('tables_areas', 'Move Table')) return;
    const target = visibleTables.find((t) => t.id === tableId);
    if (!target) return;
    const updated: RestaurantTable = { ...target, x, y, area };
    setTables((prev) => prev.map((t) => (t.id === tableId ? updated : t)));
    if (cloudSyncActive && user) await upsertTableInFirestore(user.uid, updated);
    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      void centralMutateOrQueue({
        idempotencyKey: `tbl_pos_${tableId}_${Date.now()}`,
        method: 'PATCH',
        path: `/tables/${encodeURIComponent(tableId)}`,
        body: { x, y, area },
      });
    }
  };

  const handleUpdateTableStatus = async (
    tableId: string,
    status: TableStatus,
    extra?: {
      activeOrderId?: string;
      activeOrderTotal?: number;
      occupiedSinceIso?: string;
      seats?: number;
      photoUrl?: string;
      waiterName?: string;
      locationNote?: string;
      tableNumber?: string;
      area?: FloorArea;
    }
  ) => {
    if (!canCurrentAdminOperate('tables_areas', 'Update Table')) return;
    const target = visibleTables.find((t) => t.id === tableId);
    if (!target) return;
    const clearedStatus =
      status === 'Available' || status === 'Cleaning' || status === 'Out of Service';
    const updated: RestaurantTable = {
      ...target,
      status,
      seats: extra?.seats !== undefined ? extra.seats : target.seats,
      photoUrl: extra?.photoUrl !== undefined ? extra.photoUrl : target.photoUrl,
      waiterName: extra?.waiterName !== undefined ? extra.waiterName : target.waiterName,
      locationNote: extra?.locationNote !== undefined ? extra.locationNote : target.locationNote,
      tableNumber: extra?.tableNumber !== undefined ? extra.tableNumber : target.tableNumber,
      area: extra?.area !== undefined ? extra.area : target.area,
      occupiedSinceIso:
        extra?.occupiedSinceIso !== undefined
          ? extra.occupiedSinceIso
          : status === 'Occupied' || status === 'Pending Payment'
            ? target.occupiedSinceIso || new Date().toISOString()
            : '',
      activeOrderId:
        extra?.activeOrderId !== undefined
          ? extra.activeOrderId
          : clearedStatus
            ? ''
            : target.activeOrderId,
      activeOrderTotal:
        extra?.activeOrderTotal !== undefined
          ? extra.activeOrderTotal
          : clearedStatus
            ? 0
            : target.activeOrderTotal,
    };
    setTables((prev) => prev.map((t) => (t.id === tableId ? updated : t)));
    if (cloudSyncActive && user) await upsertTableInFirestore(user.uid, updated);
    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      void centralMutateOrQueue({
        idempotencyKey: `tbl_upd_${tableId}_${Date.now()}`,
        method: 'PATCH',
        path: `/tables/${encodeURIComponent(tableId)}`,
        body: updated,
      });
    }
  };

  const handleDeleteTable = async (tableId: string) => {
    if (!canCurrentAdminOperate('tables_areas', 'Delete Table')) return;
    setTables((prev) => prev.filter((t) => t.id !== tableId));
    if (cloudSyncActive && user && firestoreTableIds.has(tableId)) {
      try {
        await deleteDoc(doc(db, `workspaces/${user.uid}/tables/${tableId}`));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `workspaces/${user.uid}/tables/${tableId}`);
      }
    }
    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      void centralMutateOrQueue({
        idempotencyKey: `tbl_del_${tableId}`,
        method: 'DELETE',
        path: `/tables/${encodeURIComponent(tableId)}`,
      });
    }
  };

  const handleAddArea = (name: string, subtitle?: string) => {
    if (!canCurrentAdminOperate('tables_areas', 'Add Area')) return;
    const clean = name.trim();
    if (!clean) return;
    setAreas((prev) => {
      if (prev.some((a) => a.name.toLowerCase() === clean.toLowerCase())) return prev;
      const customSlots = [
        { xMin: 34, xMax: 66, yMin: 26, yMax: 50 },
        { xMin: 2, xMax: 32, yMin: 26, yMax: 50 },
        { xMin: 68, xMax: 98, yMin: 26, yMax: 50 },
        { xMin: 34, xMax: 66, yMin: 4, yMax: 24 },
      ];
      const slot = customSlots[Math.max(0, prev.length - 5) % customSlots.length];
      const newArea: FloorAreaConfig = {
        id: `area_${Date.now()}`,
        name: clean,
        subtitle: subtitle?.trim() || 'Custom Dining Zone',
        iconKey: 'default',
        bounds: slot,
      };
      return [...prev, newArea];
    });
  };

  const handleRenameArea = (oldName: string, newName: string, newSubtitle?: string) => {
    if (!canCurrentAdminOperate('tables_areas', 'Rename Area')) return;
    const cleanNew = newName.trim();
    if (!cleanNew) return;
    setAreas((prev) =>
      prev.map((a) =>
        a.name === oldName
          ? {
              ...a,
              name: cleanNew,
              subtitle: newSubtitle !== undefined ? newSubtitle.trim() || a.subtitle : a.subtitle,
            }
          : a
      )
    );
    if (cleanNew !== oldName) {
      setTables((prev) =>
        prev.map((t) => (t.area === oldName ? { ...t, area: cleanNew } : t))
      );
      setBookings((prev) =>
        prev.map((b) => (b.area === oldName ? { ...b, area: cleanNew } : b))
      );
    }
  };

  const handleDeleteArea = (areaName: string, reassignToArea?: string) => {
    if (!canCurrentAdminOperate('tables_areas', 'Delete Area')) return;
    setAreas((prev) => prev.filter((a) => a.name !== areaName));
    if (reassignToArea) {
      setTables((prev) =>
        prev.map((t) => (t.area === areaName ? { ...t, area: reassignToArea } : t))
      );
      setBookings((prev) =>
        prev.map((b) => (b.area === areaName ? { ...b, area: reassignToArea } : b))
      );
    } else {
      setTables((prev) => prev.filter((t) => t.area !== areaName));
      setBookings((prev) => prev.filter((b) => b.area !== areaName));
    }
  };

  const handleMoveArea = async (
    areaName: string,
    nextBounds: FloorAreaConfig['bounds'],
    deltaX: number,
    deltaY: number
  ) => {
    if (!canCurrentAdminOperate('tables_areas', 'Move Area')) return;
    setAreas((prev) =>
      prev.map((a) => (a.name === areaName ? { ...a, bounds: nextBounds } : a))
    );
    const updatedTables: RestaurantTable[] = [];
    setTables((prev) =>
      prev.map((t) => {
        if (t.area !== areaName) return t;
        const padX = Math.min(4, (nextBounds.xMax - nextBounds.xMin) * 0.12);
        const padTop = Math.min(10, (nextBounds.yMax - nextBounds.yMin) * 0.24);
        const padBot = Math.min(5, (nextBounds.yMax - nextBounds.yMin) * 0.14);
        const rawX = t.x + deltaX;
        const rawY = t.y + deltaY;
        const clampedX = Number(
          Math.min(nextBounds.xMax - padX, Math.max(nextBounds.xMin + padX, rawX)).toFixed(1)
        );
        const clampedY = Number(
          Math.min(nextBounds.yMax - padBot, Math.max(nextBounds.yMin + padTop, rawY)).toFixed(1)
        );
        const nextTable = { ...t, x: clampedX, y: clampedY };
        updatedTables.push(nextTable);
        return nextTable;
      })
    );
    if (cloudSyncActive && user && updatedTables.length > 0) {
      for (const tbl of updatedTables) {
        await upsertTableInFirestore(user.uid, tbl);
      }
    }
  };

  const handleReorderArea = (areaName: string, direction: 'left' | 'right') => {
    setAreas((prev) => {
      const idx = prev.findIndex((a) => a.name === areaName);
      if (idx === -1) return prev;
      const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleSaveReservationPolicy = (next: ReservationPolicyConfig) => {
    if (!canCurrentAdminOperate('settings', 'Save Reservation Policy')) return;
    setReservationPolicy(next);
    saveReservationPolicy(next);
    if (cloudSyncActive && user) {
      void updateDoc(doc(db, `workspaces/${user.uid}`), {
        reservationPolicyJson: JSON.stringify(next).slice(0, 32000),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    recordAuditLog({
      actionType: 'override',
      summary: `Updated Reservation Deposit & Cancellation Policy`,
      actorNameOverride: currentStaff?.name || 'Admin',
      actorRoleOverride: currentStaff?.role || 'Admin',
    });
  };

  // Automatically expire stale Pending Payment holds and release table locks
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nowMs = Date.now();
      const expired = bookings.filter((b) => isHoldExpired(b, nowMs));
      if (expired.length === 0) return;
      const expiredIds = new Set(expired.map((b) => b.id));
      const nowIso = new Date(nowMs).toISOString();
      setBookings((prev) =>
        prev.map((b) =>
          expiredIds.has(b.id)
            ? {
                ...b,
                status: 'Cancelled',
                paymentStatus: 'expired',
                cancelReason: 'Payment hold expired automatically.',
                cancelledBy: 'System (Hold Expired)',
                cancelledAtIso: nowIso,
                updatedAtIso: nowIso,
              }
            : b
        )
      );
      if (cloudSyncActive && user) {
        expired.forEach((bk) => {
          const expiredBooking: TableBooking = {
            ...bk,
            status: 'Cancelled',
            paymentStatus: 'expired',
            cancelReason: 'Payment hold expired automatically.',
            cancelledBy: 'System (Hold Expired)',
            cancelledAtIso: nowIso,
            updatedAtIso: nowIso,
          };
          if (firestoreBookingIds.has(bk.id)) {
            void updateDoc(doc(db, `workspaces/${user.uid}/bookings/${bk.id}`), {
              status: 'Cancelled',
              paymentStatus: 'expired',
              cancelReason: 'Payment hold expired automatically.',
              holdExpiresAtIso: '',
              metaJson: serializeBookingMetaJson(expiredBooking, nowIso),
              updatedAt: serverTimestamp(),
            }).catch((err) => {
              handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}/bookings/${bk.id}`);
            });
          }
          void releaseTableHold({
            db,
            workspaceOwnerId: user.uid,
            tableId: bk.tableId,
            date: bk.date,
            time: bk.time,
            bookingId: bk.id,
            durationMinutes: bk.durationMinutes ?? reservationPolicy.bookingDurationMinutes,
            bufferMinutes: bk.bufferMinutes ?? reservationPolicy.cleaningBufferMinutes,
          });
        });
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [
    bookings,
    cloudSyncActive,
    user,
    firestoreBookingIds,
    reservationPolicy.bookingDurationMinutes,
    reservationPolicy.cleaningBufferMinutes,
  ]);

  const handleCreateUnifiedReservation = async (
    draftBooking: TableBooking
  ): Promise<{ ok: boolean; error?: string; booking?: TableBooking }> => {
    const targetTable = visibleTables.find((t) => t.id === draftBooking.tableId);
    if (!targetTable) {
      return { ok: false, error: 'Selected table no longer exists.' };
    }
    const conflict = checkTableDoubleBooking({
      table: targetTable,
      date: draftBooking.date,
      time: draftBooking.time,
      partySize: draftBooking.partySize,
      bookings,
      policy: reservationPolicy,
    });
    if (conflict.hasConflict) {
      return {
        ok: false,
        error: conflict.reason || `Table ${targetTable.tableNumber} is unavailable.`,
      };
    }

    if (cloudSyncActive && user) {
      const txRes = await commitBookingAtomically({
        db,
        workspaceOwnerId: user.uid,
        booking: draftBooking,
        firestoreArea: mapFirestoreTableArea(draftBooking.area),
        defaultDurationMinutes: reservationPolicy.bookingDurationMinutes,
        defaultBufferMinutes: reservationPolicy.cleaningBufferMinutes,
      });
      if (!txRes.ok) {
        return { ok: false, error: txRes.error };
      }
    }

    setBookings((prev) => [draftBooking, ...prev]);
    if (draftBooking.status === 'Confirmed' || draftBooking.status === 'Reserved') {
      await handleUpdateTableStatus(draftBooking.tableId, 'Reserved');
    }
    return { ok: true, booking: draftBooking };
  };

  const handleVerifyReservationPayment = async (params: {
    bookingId: string;
    reference: string;
    providerPaymentId?: string;
    amountGross?: number;
  }) => {
    const nowIso = new Date().toISOString();
    const target = bookings.find((b) => b.id === params.bookingId);
    if (!target) return;
    const paidAmount = Number(params.amountGross ?? target.depositRequired ?? 0);
    const updated: TableBooking = {
      ...target,
      status: 'Confirmed',
      paymentStatus: 'verified_paid',
      depositPaid: paidAmount,
      paymentReference: params.reference,
      paymentProvider: 'payfast',
      paymentTransactions: [
        ...(target.paymentTransactions || []),
        {
          id: `tx_ver_${Date.now()}`,
          provider: 'payfast',
          reference: params.reference,
          providerPaymentId: params.providerPaymentId,
          amount: paidAmount,
          currency: 'ZAR',
          status: 'verified_paid',
          verifiedServerSide: true,
          recordedAtIso: nowIso,
          note: 'Server-verified PayFast ITN payment',
        },
      ],
      updatedAtIso: nowIso,
    };
    setBookings((prev) => prev.map((b) => (b.id === params.bookingId ? updated : b)));
    if (cloudSyncActive && user) {
      if (firestoreBookingIds.has(params.bookingId)) {
        try {
          await updateDoc(doc(db, `workspaces/${user.uid}/bookings/${params.bookingId}`), {
            status: 'Confirmed',
            paymentStatus: 'verified_paid',
            depositPaid: paidAmount,
            paymentReference: params.reference.slice(0, 64),
            holdExpiresAtIso: '',
            metaJson: serializeBookingMetaJson(updated, nowIso),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}/bookings/${params.bookingId}`);
        }
      }
      await confirmTableHolds({
        db,
        workspaceOwnerId: user.uid,
        tableId: target.tableId,
        date: target.date,
        time: target.time,
        bookingId: target.id,
        durationMinutes: target.durationMinutes ?? reservationPolicy.bookingDurationMinutes,
        bufferMinutes: target.bufferMinutes ?? reservationPolicy.cleaningBufferMinutes,
      });
    }
    await handleUpdateTableStatus(target.tableId, 'Reserved');
    recordAuditLog({
      actionType: 'sale',
      summary: `Reservation deposit verified (${params.reference}) · ${target.customerName}`,
      amount: paidAmount,
    });
  };

  const handleExtendBookingGrace = (bookingId: string, minutes: number) => {
    const target = bookings.find((b) => b.id === bookingId);
    if (!target) return;
    const nowIso = new Date().toISOString();
    const nextExt = (target.graceExtendedMinutes ?? 0) + Math.max(5, minutes);
    const updated: TableBooking = {
      ...target,
      graceExtendedMinutes: nextExt,
      updatedAtIso: nowIso,
    };
    setBookings((prev) =>
      prev.map((b) => (b.id === bookingId ? updated : b))
    );
    if (cloudSyncActive && user && firestoreBookingIds.has(bookingId)) {
      void updateDoc(doc(db, `workspaces/${user.uid}/bookings/${bookingId}`), {
        metaJson: serializeBookingMetaJson(updated, nowIso),
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}/bookings/${bookingId}`);
      });
    }
    recordAuditLog({
      actionType: 'override',
      summary: `Extended grace period by +${minutes}m for ${target.referenceCode || target.tableNumber} (${target.customerName})`,
    });
  };

  const handleUpdateBookingInternalNote = (bookingId: string, note: string) => {
    const target = bookings.find((b) => b.id === bookingId);
    if (!target) return;
    const nowIso = new Date().toISOString();
    const updated: TableBooking = {
      ...target,
      internalNotes: note,
      updatedAtIso: nowIso,
    };
    setBookings((prev) =>
      prev.map((b) => (b.id === bookingId ? updated : b))
    );
    if (cloudSyncActive && user && firestoreBookingIds.has(bookingId)) {
      void updateDoc(doc(db, `workspaces/${user.uid}/bookings/${bookingId}`), {
        metaJson: serializeBookingMetaJson(updated, nowIso),
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}/bookings/${bookingId}`);
      });
    }
  };

  const handleRecordReservationRefund = (params: {
    bookingId: string;
    amount: number;
    decision: 'full_refund' | 'partial_refund' | 'forfeited' | 'waived' | 'credit_kept';
    reason: string;
  }) => {
    const target = bookings.find((b) => b.id === params.bookingId);
    if (!target || !currentStaff) return;
    const nowIso = new Date().toISOString();
    const record = {
      id: `rf_${Date.now()}`,
      amount: params.amount,
      reason: params.reason,
      decision: params.decision,
      authorizedBy: currentStaff.name,
      authorizedRole: currentStaff.role,
      reference: target.referenceCode,
      recordedAtIso: nowIso,
    };
    const nextPayStatus: TableBooking['paymentStatus'] =
      params.decision === 'full_refund'
        ? 'refunded'
        : params.decision === 'partial_refund'
          ? 'partially_refunded'
          : target.paymentStatus;
    const updated: TableBooking = {
      ...target,
      paymentStatus: nextPayStatus,
      refundAudit: [...(target.refundAudit || []), record],
      updatedAtIso: nowIso,
    };
    setBookings((prev) =>
      prev.map((b) => (b.id === params.bookingId ? updated : b))
    );
    if (cloudSyncActive && user && firestoreBookingIds.has(params.bookingId)) {
      void updateDoc(doc(db, `workspaces/${user.uid}/bookings/${params.bookingId}`), {
        paymentStatus: nextPayStatus,
        metaJson: serializeBookingMetaJson(updated, nowIso),
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}/bookings/${params.bookingId}`);
      });
    }
    recordAuditLog({
      actionType: 'void',
      summary: `Deposit ${params.decision} (${formatRandComma(params.amount)}) for ${target.referenceCode || target.tableNumber}: ${params.reason}`,
      amount: params.amount,
    });
  };

  const handleCustomerCancelLookup = async (params: {
    bookingId: string;
    referenceCode: string;
    reason: string;
  }): Promise<{ ok: boolean; message: string }> => {
    const target = bookings.find((b) => b.id === params.bookingId);
    if (!target) {
      return { ok: false, message: 'Reservation not found.' };
    }
    const elig = computeRefundEligibility(target);
    const nowIso = new Date().toISOString();
    const updated: TableBooking = {
      ...target,
      status: 'Cancelled',
      cancelReason: params.reason,
      cancelledBy: 'Customer Self-Service',
      cancelledAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    setBookings((prev) =>
      prev.map((b) => (b.id === params.bookingId ? updated : b))
    );
    if (cloudSyncActive && user) {
      if (firestoreBookingIds.has(params.bookingId)) {
        try {
          await updateDoc(doc(db, `workspaces/${user.uid}/bookings/${params.bookingId}`), {
            status: 'Cancelled',
            cancelReason: params.reason.slice(0, 240),
            holdExpiresAtIso: '',
            metaJson: serializeBookingMetaJson(updated, nowIso),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}/bookings/${params.bookingId}`);
        }
      }
      void releaseTableHold({
        db,
        workspaceOwnerId: user.uid,
        tableId: target.tableId,
        date: target.date,
        time: target.time,
        bookingId: target.id,
        durationMinutes: target.durationMinutes ?? reservationPolicy.bookingDurationMinutes,
        bufferMinutes: target.bufferMinutes ?? reservationPolicy.cleaningBufferMinutes,
      });
    }
    return {
      ok: true,
      message: `Reservation ${params.referenceCode} cancelled. ${elig.explanation}`,
    };
  };

  const handleCreateBooking = async (
    payload: Omit<TableBooking, 'id' | 'status' | 'createdAtIso'>
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!canCurrentAdminOperate('tables_areas', 'Create Table Booking')) {
      return {
        ok: false,
        error: 'Unable to create booking with current account access.',
      };
    }
    const targetTable = visibleTables.find((t) => t.id === payload.tableId);
    if (!targetTable) {
      return { ok: false, error: 'Selected table no longer exists.' };
    }

    const conflict = checkTableDoubleBooking({
      table: targetTable,
      date: payload.date,
      time: payload.time,
      bookings,
      policy: reservationPolicy,
    });
    if (conflict.hasConflict) {
      return {
        ok: false,
        error:
          conflict.reason ||
          `Table ${targetTable.tableNumber} cannot be booked twice.`,
      };
    }

    const bookingId = `bk_${Date.now()}`;
    const bookedByName =
      payload.bookedBy || currentStaff?.name || 'Customer Self-Booking';
    const booking: TableBooking = {
      ...payload,
      bookedBy: bookedByName,
      channel: payload.channel || 'staff',
      depositAmount: payload.depositAmount ?? reservationPolicy.defaultDepositAmount,
      depositRequired: payload.depositRequired ?? payload.depositAmount ?? reservationPolicy.defaultDepositAmount,
      depositApplied: false,
      durationMinutes: payload.durationMinutes ?? reservationPolicy.bookingDurationMinutes,
      bufferMinutes: payload.bufferMinutes ?? reservationPolicy.cleaningBufferMinutes,
      id: bookingId,
      status: 'Reserved',
      createdAtIso: new Date().toISOString(),
    };

    if (cloudSyncActive && user) {
      const txRes = await commitBookingAtomically({
        db,
        workspaceOwnerId: user.uid,
        booking,
        firestoreArea: mapFirestoreTableArea(payload.area),
        defaultDurationMinutes: reservationPolicy.bookingDurationMinutes,
        defaultBufferMinutes: reservationPolicy.cleaningBufferMinutes,
      });
      if (!txRes.ok) {
        return { ok: false, error: txRes.error };
      }
    }

    setBookings((prev) => [booking, ...prev]);
    await handleUpdateTableStatus(payload.tableId, 'Reserved');
    return { ok: true };
  };

  const handleUpdateBookingStatus = async (
    bookingId: string,
    status: BookingStatus,
    extra?: { cancelReason?: string }
  ) => {
    if (!canCurrentAdminOperate('tables_areas', 'Update Booking Status')) return;
    const targetBooking = bookings.find((b) => b.id === bookingId);
    if (!targetBooking) return;

    // Enforce: Only Admin can cancel existing booking with reason
    if (status === 'Cancelled' && !hasPermission(currentStaff, 'admin_security')) {
      return;
    }

    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId
          ? {
              ...b,
              status,
              cancelReason:
                extra?.cancelReason !== undefined
                  ? extra.cancelReason
                  : b.cancelReason,
            }
          : b
      )
    );
    if (cloudSyncActive && user && firestoreBookingIds.has(bookingId)) {
      try {
        await updateDoc(doc(db, `workspaces/${user.uid}/bookings/${bookingId}`), {
          status,
          ...(extra?.cancelReason !== undefined
            ? { cancelReason: extra.cancelReason.slice(0, 240) }
            : {}),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}/bookings/${bookingId}`);
      }
    }

    if (status === 'Arrived' || status === 'Seated') {
      await handleUpdateTableStatus(targetBooking.tableId, 'Occupied', {
        occupiedSinceIso: new Date().toISOString(),
      });
    } else if (status === 'Cancelled' || status === 'No-show' || status === 'Completed') {
      if (cloudSyncActive && user) {
        void releaseTableHold({
          db,
          workspaceOwnerId: user.uid,
          tableId: targetBooking.tableId,
          date: targetBooking.date,
          time: targetBooking.time,
          bookingId: targetBooking.id,
          durationMinutes: targetBooking.durationMinutes ?? reservationPolicy.bookingDurationMinutes,
          bufferMinutes: targetBooking.bufferMinutes ?? reservationPolicy.cleaningBufferMinutes,
        });
      }
      if (status === 'Cancelled' || status === 'No-show') {
        const otherReserved = bookings.some(
          (b) =>
            b.id !== bookingId &&
            b.tableId === targetBooking.tableId &&
            isBookingReserved(b.status)
        );
        const tbl = visibleTables.find((t) => t.id === targetBooking.tableId);
        if (!otherReserved && tbl?.status === 'Reserved') {
          await handleUpdateTableStatus(targetBooking.tableId, 'Available');
        }
      }
    }
  };

  const handleEditBooking = async (
    bookingId: string,
    updates: {
      time?: string;
      partySize?: number;
      notes?: string;
      tableId?: string;
      tableNumber?: string;
      area?: FloorArea;
      moveReason?: string;
    }
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!canCurrentAdminOperate('tables_areas', 'Edit Table Booking')) {
      return { ok: false, error: VIEW_ONLY_BLOCK_MESSAGE };
    }
    const existing = bookings.find((b) => b.id === bookingId);
    if (!existing) return { ok: false, error: 'Booking not found.' };

    const isMove =
      updates.tableId !== undefined && updates.tableId !== existing.tableId;

    if (isMove && !hasPermission(currentStaff, 'admin_security')) {
      return {
        ok: false,
        error: 'Only Admin can move an existing booking with a reason.',
      };
    }

    const destTableId = updates.tableId ?? existing.tableId;
    const destTable = visibleTables.find((t) => t.id === destTableId);
    if (!destTable) {
      return { ok: false, error: 'Target table does not exist.' };
    }

    const nextTime = updates.time ?? existing.time;
    const conflict = checkTableDoubleBooking({
      table: destTable,
      date: existing.date,
      time: nextTime,
      bookings,
      excludeBookingId: bookingId,
      policy: reservationPolicy,
    });
    if (conflict.hasConflict) {
      return {
        ok: false,
        error: conflict.reason || 'Double booking blocked on target table.',
      };
    }

    const nextBooking: TableBooking = {
      ...existing,
      time: nextTime,
      partySize: updates.partySize ?? existing.partySize,
      notes: updates.notes !== undefined ? updates.notes : existing.notes,
      tableId: destTable.id,
      tableNumber: updates.tableNumber ?? destTable.tableNumber,
      area: updates.area ?? destTable.area,
      moveReason:
        updates.moveReason !== undefined
          ? updates.moveReason
          : existing.moveReason,
      movedFromTableNumber: isMove
        ? existing.movedFromTableNumber || existing.tableNumber
        : existing.movedFromTableNumber,
    };

    setBookings((prev) =>
      prev.map((b) => (b.id === bookingId ? nextBooking : b))
    );

    if (cloudSyncActive && user && firestoreBookingIds.has(bookingId)) {
      try {
        await updateDoc(doc(db, `workspaces/${user.uid}/bookings/${bookingId}`), {
          time: nextBooking.time.slice(0, 20),
          partySize: nextBooking.partySize,
          notes: (nextBooking.notes || '').slice(0, 240),
          tableId: nextBooking.tableId.slice(0, 128),
          tableNumber: nextBooking.tableNumber.slice(0, 16),
          area: mapFirestoreTableArea(nextBooking.area),
          moveReason: (nextBooking.moveReason || '').slice(0, 240),
          movedFromTableNumber: (nextBooking.movedFromTableNumber || '').slice(0, 16),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}/bookings/${bookingId}`);
      }
    }

    if (isMove) {
      const oldTableHasOtherReserved = bookings.some(
        (b) =>
          b.id !== bookingId &&
          b.tableId === existing.tableId &&
          isBookingReserved(b.status)
      );
      const oldTbl = visibleTables.find((t) => t.id === existing.tableId);
      if (!oldTableHasOtherReserved && oldTbl?.status === 'Reserved') {
        await handleUpdateTableStatus(existing.tableId, 'Available');
      }
      if (isBookingReserved(nextBooking.status)) {
        await handleUpdateTableStatus(destTable.id, 'Reserved');
      }
    }

    return { ok: true };
  };

  const handleSeatBooking = async (booking: TableBooking) => {
    await handleUpdateBookingStatus(booking.id, 'Arrived');
    await handleUpdateTableStatus(booking.tableId, 'Occupied', {
      occupiedSinceIso: new Date().toISOString(),
    });
    setTableOrCustomer(booking.tableNumber);
    setOrderType('In-Store');
    setActiveTab('register');
  };

  const handleStartOrderForTable = (
    tableNumber: string,
    _orderType?: OrderType,
    initialMode?: SettlementMode
  ) => {
    if (!canCurrentAdminOperate('tables_areas', 'Start Table Order')) return;
    setTableOrCustomer(tableNumber);
    setOrderType('In-Store');
    setInitialTillSettlementMode(initialMode ?? 'pay_now');
    setActiveTab('register');
  };

  const handleStartOrderForBooking = async (
    booking: TableBooking,
    initialMode?: SettlementMode
  ) => {
    if (booking.status === 'Reserved' || booking.status === 'Confirmed') {
      await handleUpdateBookingStatus(booking.id, 'Arrived');
    }
    await handleUpdateTableStatus(booking.tableId, 'Occupied', {
      occupiedSinceIso: new Date().toISOString(),
    });
    setActiveBookingContext(booking);
    setTableOrCustomer(booking.tableNumber);
    setOrderType('In-Store');
    setInitialTillSettlementMode(initialMode ?? 'pay_now');
    setActiveTab('register');
  };

  // BNB Room Handlers (Book Room + Check-In + Open Tab/Order + Full Settlement Checkout)
  const handleBookRoom = (roomId: string, data: RoomBookingPayload) => {
    if (!canCurrentAdminOperate('bnb', 'Book Room')) return;
    setBnbRooms((prev) =>
      prev.map((rm) =>
        rm.id === roomId && rm.status === 'Vacant'
          ? {
              ...rm,
              status: 'Reserved',
              guestName: data.guestName,
              guestPhone: data.guestPhone,
              checkInDate: data.checkInDate,
              checkOutDate: data.checkOutDate,
              nights: data.nights,
              guestCount: data.guestCount,
              depositPaid: data.depositPaid,
              notes: data.notes,
              folioCharges: [],
              splitEntries: undefined,
              tipAmount: 0,
            }
          : rm
      )
    );
  };

  const handleCheckInRoom = (
    roomId: string,
    guestName: string,
    guestPhone: string,
    nights: number,
    extra?: Partial<RoomBookingPayload>
  ) => {
    if (!canCurrentAdminOperate('bnb', 'Check In Guest')) return;
    setBnbRooms((prev) =>
      prev.map((rm) =>
        rm.id === roomId
          ? {
              ...rm,
              status: 'Occupied',
              guestName,
              guestPhone,
              nights,
              checkInDate: extra?.checkInDate || rm.checkInDate || new Date().toISOString().slice(0, 10),
              checkOutDate: extra?.checkOutDate || rm.checkOutDate,
              guestCount: extra?.guestCount ?? rm.guestCount ?? 2,
              depositPaid: extra?.depositPaid ?? rm.depositPaid ?? 0,
              notes: extra?.notes !== undefined ? extra.notes : rm.notes,
              folioCharges: rm.status === 'Reserved' ? rm.folioCharges : [],
            }
          : rm
      )
    );
  };

  const handleCancelRoomBooking = (roomId: string) => {
    if (!canCurrentAdminOperate('bnb', 'Cancel Room Booking')) return;
    setBnbRooms((prev) =>
      prev.map((rm) =>
        rm.id === roomId && rm.status === 'Reserved'
          ? {
              ...rm,
              status: 'Vacant',
              guestName: undefined,
              guestPhone: undefined,
              checkInDate: undefined,
              checkOutDate: undefined,
              guestCount: undefined,
              depositPaid: undefined,
              notes: undefined,
              nights: 1,
              folioCharges: [],
            }
          : rm
      )
    );
  };

  const handleUpdateRoomBill = (roomId: string, updates: Partial<BnbRoom>) => {
    if (!canCurrentAdminOperate('bnb', 'Update Room Bill')) return;
    setBnbRooms((prev) =>
      prev.map((rm) => (rm.id === roomId ? { ...rm, ...updates } : rm))
    );
  };

  const handleAddRoomCharge = (
    roomId: string,
    description: string,
    amount: number
  ) => {
    if (!canCurrentAdminOperate('bnb', 'Post Room Charge')) return;
    setBnbRooms((prev) =>
      prev.map((rm) =>
        rm.id === roomId
          ? {
              ...rm,
              folioCharges: [
                ...rm.folioCharges,
                {
                  id: `fc_${Date.now()}`,
                  description,
                  amount,
                  createdAtIso: new Date().toISOString(),
                },
              ],
            }
          : rm
      )
    );
  };

  const handleCheckOutRoom = (roomId: string, settlement?: RoomCheckoutSettlement) => {
    if (!canCurrentAdminOperate('bnb', 'Check Out / Settle Room')) return;
    const room = bnbRooms.find((r) => r.id === roomId);
    if (room && settlement) {
      const orderNumber = String(1042 + orders.length);
      const roomLineItems = [
        {
          productId: `room_stay_${room.id}`,
          name: `Room ${room.roomNumber} (${room.nights} night${room.nights === 1 ? '' : 's'})`,
          price: room.ratePerNight,
          quantity: room.nights,
        },
        ...room.folioCharges.map((fc) => ({
          productId: fc.id,
          name: fc.description,
          price: fc.amount,
          quantity: 1,
        })),
      ];
      const settledOrder: PosOrder = {
        id: generateUniqueId('rm_ord'),
        orderNumber,
        tableOrCustomer: `Room ${room.roomNumber} · ${room.guestName || 'Guest'}`,
        orderType: 'Room Service',
        paymentMethod: settlement.paymentMethod,
        settlementMode: settlement.settlementMode,
        status: 'Completed',
        isOpenTab: false,
        tabSettled: true,
        items: roomLineItems,
        subtotal: settlement.totalBill - settlement.tipAmount,
        discount: 0,
        tax: computeInclusiveVat(settlement.totalBill - settlement.tipAmount, taxRate),
        tipAmount: settlement.tipAmount > 0 ? settlement.tipAmount : undefined,
        tipType: settlement.tipAmount > 0 ? settlement.tipType || 'room' : undefined,
        tipRecipient:
          settlement.tipAmount > 0
            ? settlement.tipRecipient || currentStaff?.name || 'Reception'
            : undefined,
        depositPaid: room.depositPaid,
        balanceDue: 0,
        splitCashAmount: settlement.splitCashAmount,
        splitCardAmount: settlement.splitCardAmount,
        splitEntries: settlement.splitEntries,
        total: settlement.totalBill,
        notes: `BNB Room ${room.roomNumber} Check-Out Settlement`,
        cashierName: currentStaff?.name || 'Admin',
        waiterName: settlement.tipRecipient || currentStaff?.name || 'Reception',
        customerName: room.guestName,
        customerPhone: room.guestPhone,
        roomId: room.id,
        roomNumber: room.roomNumber,
        createdAtIso: new Date().toISOString(),
        synced: false,
        syncStatus: 'Pending',
      };
      setOrders((prev) =>
        [
          settledOrder,
          ...prev.map((o) =>
            o.roomId === roomId && o.isOpenTab
              ? { ...o, isOpenTab: false, tabSettled: true, balanceDue: 0 }
              : o
          ),
        ]
      );
      setActiveReceipt(settledOrder);
    }

    setBnbRooms((prev) =>
      prev.map((rm) =>
        rm.id === roomId
          ? {
              ...rm,
              status: 'Cleaning',
              guestName: undefined,
              guestPhone: undefined,
              checkInDate: undefined,
              checkOutDate: undefined,
              guestCount: undefined,
              depositPaid: undefined,
              notes: undefined,
              tipAmount: undefined,
              tipType: undefined,
              tipRecipient: undefined,
              splitEntries: undefined,
              nights: 1,
              folioCharges: [],
            }
          : rm
      )
    );
  };

  const handleMarkRoomClean = (roomId: string) => {
    if (!canCurrentAdminOperate('bnb', 'Mark Room Clean')) return;
    setBnbRooms((prev) =>
      prev.map((rm) => (rm.id === roomId ? { ...rm, status: 'Vacant' } : rm))
    );
  };

  const handleUpdateHousekeeping = (roomId: string, updates: Partial<BnbRoom>) => {
    if (!canCurrentAdminOperate('bnb', 'Update Housekeeping')) return;
    setBnbRooms((prev) =>
      prev.map((rm) => (rm.id === roomId ? { ...rm, ...updates } : rm))
    );
  };

  const handleStartRoomServiceOrder = (
    room: BnbRoom,
    mode: 'order' | 'open_tab' = 'order'
  ) => {
    if (!canCurrentAdminOperate('bnb', 'Start Room Service Order')) return;
    setOrderType('Room Service');
    setTableOrCustomer(`Room ${room.roomNumber}${room.guestName ? ` · ${room.guestName}` : ''}`);
    setInitialTillSettlementMode(mode === 'open_tab' ? 'open_tab' : 'charge_to_room');
    setActiveTab('register');
  };

  const handleAddRoom = (newRoom: Omit<BnbRoom, 'id' | 'folioCharges'>) => {
    if (!canCurrentAdminOperate('bnb', 'Add Room')) return;
    const created: BnbRoom = {
      ...newRoom,
      id: `room_${Date.now()}`,
      folioCharges: [],
    };
    setBnbRooms((prev) => [...prev, created]);
    syncRoomToCloud(created);
  };

  const handleEditRoom = (roomId: string, updates: Partial<BnbRoom>) => {
    if (!canCurrentAdminOperate('bnb', 'Edit Room')) return;
    setBnbRooms((prev) => {
      const next = prev.map((rm) => (rm.id === roomId ? { ...rm, ...updates } : rm));
      const updated = next.find((rm) => rm.id === roomId);
      if (updated) syncRoomToCloud(updated);
      return next;
    });
  };

  const handleDeleteRoom = (roomId: string) => {
    if (!canCurrentAdminOperate('bnb', 'Delete Room')) return;
    setBnbRooms((prev) => prev.filter((rm) => rm.id !== roomId));
    const safeId = sanitizeFirestoreId(roomId);
    firestoreRoomIdsRef.current.delete(safeId);
    void queueOrWrite('rooms', safeId, 'delete');
  };

  const handleReorderRoom = (roomId: string, direction: 'left' | 'right') => {
    setBnbRooms((prev) => {
      const idx = prev.findIndex((r) => r.id === roomId);
      if (idx === -1) return prev;
      const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  // Delivery Dispatch Handlers
  const handleUpdateDeliveryStage = (orderId: string, stage: DeliveryStage) => {
    if (!canCurrentAdminOperate('delivery', 'Update Delivery Stage')) return;
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              deliveryStatus: stage,
              status:
                stage === 'Delivered'
                  ? 'Completed'
                  : stage === 'Rejected'
                    ? 'Voided'
                    : o.status,
            }
          : o
      )
    );
  };

  const handleAssignDriver = (orderId: string, driver: DriverInfo) => {
    if (!canCurrentAdminOperate('delivery', 'Assign Driver')) return;
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, driver } : o))
    );
  };

  const handleCreateDeliveryOrder = (
    payload: Omit<PosOrder, 'id' | 'orderNumber' | 'createdAtIso'>
  ) => {
    if (!canCurrentAdminOperate('delivery', 'Create Delivery Order')) return;
    const orderNumber = String(1042 + orders.length);
    const estMins =
      payload.estimatedMinutes ??
      payload.etaMinutes ??
      calculateQueueEstimatedMinutes({
        items: payload.items,
        products: displayProducts,
        activeOrders: orders,
        orderType: payload.orderType,
      });
    const now = Date.now();
    const hasFood = payload.items.some((i) => {
      const baseId = i.baseProductId || i.productId.split('::')[0];
      const p = displayProducts.find((dp) => dp.id === baseId || dp.name === i.name);
      return !isDrinkProduct({ category: p?.category || '', name: i.name });
    });
    const hasDrinks = payload.items.some((i) => {
      const baseId = i.baseProductId || i.productId.split('::')[0];
      const p = displayProducts.find((dp) => dp.id === baseId || dp.name === i.name);
      return isDrinkProduct({ category: p?.category || '', name: i.name });
    });
    const created: PosOrder = {
      ...payload,
      id: generateUniqueId('del'),
      orderNumber,
      etaMinutes: estMins,
      estimatedMinutes: estMins,
      estimatedReadyAtIso: new Date(now + estMins * 60000).toISOString(),
      sentToKitchen: payload.sentToKitchen ?? hasFood,
      sentToBar: payload.sentToBar ?? hasDrinks,
      sentAtIso: new Date(now).toISOString(),
      createdAtIso: new Date(now).toISOString(),
      synced: false,
      syncStatus: 'Pending',
    };
    setOrders((prev) => [created, ...prev]);
    void deductRecipeStock(
      created.items.map((i) => ({
        productId: i.productId,
        baseProductId: i.baseProductId,
        quantity: i.quantity,
      }))
    );
  };

  // QR Menu Order Submission
  const handleSubmitQrOrder = (
    payload: Omit<PosOrder, 'id' | 'orderNumber' | 'createdAtIso'>,
    rememberPayload?: RememberedCustomerOrder
  ): PosOrder => {
    const orderNumber = String(1042 + orders.length);
    const estMins =
      payload.estimatedMinutes ??
      payload.etaMinutes ??
      calculateQueueEstimatedMinutes({
        items: payload.items,
        products: displayProducts,
        activeOrders: orders,
        orderType: payload.orderType,
      });
    const now = Date.now();
    const hasFood = payload.items.some((i) => {
      const baseId = i.baseProductId || i.productId.split('::')[0];
      const p = displayProducts.find((dp) => dp.id === baseId || dp.name === i.name);
      return !isDrinkProduct({ category: p?.category || '', name: i.name });
    });
    const hasDrinks = payload.items.some((i) => {
      const baseId = i.baseProductId || i.productId.split('::')[0];
      const p = displayProducts.find((dp) => dp.id === baseId || dp.name === i.name);
      return isDrinkProduct({ category: p?.category || '', name: i.name });
    });
    const created: PosOrder = {
      ...payload,
      id: generateUniqueId('qr'),
      orderNumber,
      estimatedMinutes: estMins,
      etaMinutes: payload.etaMinutes ?? estMins,
      estimatedReadyAtIso: new Date(now + estMins * 60000).toISOString(),
      sentToKitchen: payload.sentToKitchen ?? hasFood,
      sentToBar: payload.sentToBar ?? hasDrinks,
      sentToRoomService: payload.sentToRoomService ?? payload.orderType === 'Room Service',
      sentAtIso: new Date(now).toISOString(),
      createdAtIso: new Date(now).toISOString(),
      synced: false,
      syncStatus: 'Pending',
    };
    setOrders((prev) => [created, ...prev]);
    if (serverHealth?.databaseReady) {
      let qrToken = '';
      try {
        qrToken = new URLSearchParams(window.location.search).get('tok') || '';
      } catch {
        qrToken = '';
      }
      void centralSubmitPublicQrOrder({
        tableNumber: created.tableOrCustomer,
        qrToken: qrToken || undefined,
        customerName: created.customerName,
        notes: created.notes,
        tipPercent: created.tipPercent,
        qrOrderMode: created.qrOrderMode,
        clientMutationId: created.id,
        items: created.items.map((it) => ({
          productId: it.baseProductId || it.productId,
          quantity: it.quantity,
          optionsLabel: it.optionsLabel,
          itemNote: it.itemNote,
        })),
      }).then((res) => {
        if (res.ok && res.order) {
          setOrders((prev) =>
            prev.map((o) =>
              o.id === created.id
                ? { ...res.order!, synced: true, syncStatus: 'Synced' }
                : o
            )
          );
        }
      });
    }
    void deductRecipeStock(
      created.items.map((i) => ({
        productId: i.productId,
        baseProductId: i.baseProductId,
        quantity: i.quantity,
      }))
    );

    // If QR order is for a BNB Room, add to room folio charges when not paid online
    if (
      (created.orderType === 'Room Service' || created.roomId) &&
      created.paymentMethod !== 'Already Paid Online'
    ) {
      const matchedRoom = bnbRooms.find(
        (r) =>
          r.id === created.roomId ||
          r.roomNumber.toLowerCase() === (created.roomNumber || '').toLowerCase() ||
          created.tableOrCustomer.toLowerCase().includes(`room ${r.roomNumber.toLowerCase()}`)
      );
      if (matchedRoom) {
        const itemsSummary = created.items
          .map((it) => `${it.quantity}x ${it.name}`)
          .join(', ');
        handleAddRoomCharge(
          matchedRoom.id,
          `QR Room Service #${orderNumber} · ${itemsSummary}`,
          created.total
        );
      }
    }

    if (rememberPayload) {
      setRememberedQrOrders((prev) => {
        const cleanCell = rememberPayload.cell.replace(/\D/g, '');
        const filtered = prev.filter(
          (r) =>
            (cleanCell && r.cell.replace(/\D/g, '') === cleanCell) === false &&
            r.tableNumber.toLowerCase() !== rememberPayload.tableNumber.toLowerCase()
        );
        return [rememberPayload, ...filtered].slice(0, 30);
      });
    }
    return created;
  };

  // Customer Feedback Handler -> Stores for Admin Reports & HR Progress
  const handleSubmitFeedback = (
    fb: Omit<CustomerFeedback, 'id' | 'createdAtIso'>
  ) => {
    const entry: CustomerFeedback = {
      ...fb,
      id: `fb_${Date.now()}`,
      createdAtIso: new Date().toISOString(),
    };
    setFeedbackEntries((prev) => [entry, ...prev]);
    setOrders((prev) =>
      prev.map((o) =>
        o.id === fb.orderId
          ? { ...o, feedbackSubmitted: true, feedbackId: entry.id }
          : o
      )
    );
    setActiveReceipt((prev) =>
      prev && prev.id === fb.orderId
        ? { ...prev, feedbackSubmitted: true, feedbackId: entry.id }
        : prev
    );
  };

  // Cart & Recipe Auto-Deduction (recipes, combos, and weighed meat grams)
  const deductRecipeStock = async (
    lineItems: Array<{ productId: string; baseProductId?: string; quantity: number }>
  ) => {
    const ingMap = new Map(visibleIngredients.map((i) => [i.id, i]));
    const deductionsByIng = computeStockDeductionsForItems(
      lineItems,
      displayProducts,
      visibleRecipes,
      visibleIngredients
    );

    if (deductionsByIng.size > 0) {
      setIngredients((prev) =>
        prev.map((ing) => {
          const usedBase = deductionsByIng.get(ing.id);
          if (!usedBase) return ing;
          return { ...ing, stockQty: roundStock(Math.max(0, ing.stockQty - usedBase)) };
        })
      );
      if (cloudSyncActive && user) {
        for (const [ingId, usedBase] of deductionsByIng.entries()) {
          const ing = ingMap.get(ingId);
          if (!ing) continue;
          const nextQty = roundStock(Math.max(0, ing.stockQty - usedBase));
          await upsertIngredientStockInFirestore(user.uid, ing, nextQty);
        }
      }
    }
  };

  const makeUniqueCartLineId = (baseId: string) =>
    `${baseId}::row_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const handleAddToCart = (product: Product) => {
    if (!product.available) return;
    if (!canCurrentAdminOperate('till', 'Add Item to Sale')) return;
    const rowId = makeUniqueCartLineId(product.id);
    setCart((prev) => {
      if (prev.length >= 150) return prev;
      return [
        ...prev,
        {
          productId: rowId,
          baseProductId: product.id,
          name: product.name,
          price: product.price,
          quantity: 1,
          category: product.category,
          imageUrl: product.imageUrl,
          imageKey: product.imageKey,
        },
      ];
    });
  };

  const handleAddToCartWithOptions = (
    product: Product,
    prefs: { quickChoices?: string[]; itemNote?: string }
  ) => {
    if (!product.available) return;
    if (!canCurrentAdminOperate('till', 'Add Item to Sale')) return;
    const cleanedChoices = (prefs.quickChoices || []).map((c) => c.trim()).filter(Boolean);
    const cleanedNote = (prefs.itemNote || '').trim();
    const label = formatOptionsLabel(cleanedChoices, cleanedNote);
    const rowId = makeUniqueCartLineId(product.id);
    setCart((prev) => {
      if (prev.length >= 150) return prev;
      return [
        ...prev,
        {
          productId: rowId,
          baseProductId: product.id,
          name: product.name,
          price: product.price,
          quantity: 1,
          category: product.category,
          optionsLabel: label,
          quickChoices: cleanedChoices.length > 0 ? cleanedChoices : undefined,
          itemNote: cleanedNote || undefined,
          imageUrl: product.imageUrl,
          imageKey: product.imageKey,
        },
      ];
    });
  };

  const handleUpdateCartItemNote = (
    productId: string,
    prefs: { quickChoices?: string[]; itemNote?: string; splitOne?: boolean }
  ) => {
    const cleanedChoices = (prefs.quickChoices || []).map((c) => c.trim()).filter(Boolean);
    const cleanedNote = (prefs.itemNote || '').trim();
    const nextLabel = formatOptionsLabel(cleanedChoices, cleanedNote);

    setCart((prev) => {
      const target = prev.find((i) => i.productId === productId);
      if (!target) return prev;

      if (prefs.splitOne && target.quantity > 1) {
        const baseId = target.baseProductId || target.productId.split('::')[0];
        const newKey = makeUniqueCartLineId(baseId);
        const updatedList = prev.map((i) =>
          i.productId === productId ? { ...i, quantity: i.quantity - 1 } : i
        );
        return [
          ...updatedList,
          {
            ...target,
            productId: newKey,
            baseProductId: baseId,
            quantity: 1,
            optionsLabel: nextLabel,
            quickChoices: cleanedChoices.length > 0 ? cleanedChoices : undefined,
            itemNote: cleanedNote || undefined,
          },
        ];
      }

      return prev.map((i) =>
        i.productId === productId
          ? {
              ...i,
              optionsLabel: nextLabel,
              quickChoices: cleanedChoices.length > 0 ? cleanedChoices : undefined,
              itemNote: cleanedNote || undefined,
            }
          : i
      );
    });
  };

  const handleIncrement = (productId: string) => {
    setCart((prev) => {
      if (prev.length >= 150) return prev;
      const source = prev.find(
        (i) =>
          i.productId === productId ||
          (i.baseProductId || i.productId.split('::')[0]) === productId
      );
      if (!source) return prev;
      const baseId = source.baseProductId || source.productId.split('::')[0];
      return [
        ...prev,
        {
          productId: makeUniqueCartLineId(baseId),
          baseProductId: baseId,
          name: source.name,
          price: source.price,
          quantity: 1,
          category: source.category,
          imageUrl: source.imageUrl,
          imageKey: source.imageKey,
        },
      ];
    });
  };

  const handleDecrement = (productId: string) => {
    setCart((prev) => {
      const exactIdx = prev.findIndex((i) => i.productId === productId);
      let targetIdx = exactIdx;
      if (targetIdx === -1) {
        // Prefer removing the last un-noted matching row before touching noted rows
        for (let idx = prev.length - 1; idx >= 0; idx -= 1) {
          const item = prev[idx];
          const baseId = item.baseProductId || item.productId.split('::')[0];
          if (baseId === productId && !item.optionsLabel) {
            targetIdx = idx;
            break;
          }
        }
        if (targetIdx === -1) {
          for (let idx = prev.length - 1; idx >= 0; idx -= 1) {
            const item = prev[idx];
            const baseId = item.baseProductId || item.productId.split('::')[0];
            if (baseId === productId) {
              targetIdx = idx;
              break;
            }
          }
        }
      }
      if (targetIdx === -1) return prev;
      return prev
        .map((i, idx) => (idx === targetIdx ? { ...i, quantity: i.quantity - 1 } : i))
        .filter((i) => i.quantity > 0);
    });
  };

  const handleRemoveItem = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  };

  const handleClearCart = () => {
    setCart([]);
    setDiscountPercent(0);
    setNotes('');
    setOrderQuickChoices([]);
    setRoomServiceDetails({});
    setManualEtaMinutes(null);
  };

  const handleUpdateOrderEta = (orderId: string, nextMinutes: number, updatedBy?: string) => {
    const clamped = Math.max(5, Math.min(120, Math.round(nextMinutes)));
    const nowIso = new Date().toISOString();
    const readyAtIso = new Date(Date.now() + clamped * 60000).toISOString();
    const actor = updatedBy || currentStaff?.name || 'Staff';

    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              estimatedMinutes: clamped,
              etaMinutes: clamped,
              estimatedReadyAtIso: readyAtIso,
              etaUpdatedAtIso: nowIso,
              etaUpdatedBy: actor,
            }
          : o
      )
    );
    setActiveReceipt((prev) =>
      prev && prev.id === orderId
        ? {
            ...prev,
            estimatedMinutes: clamped,
            etaMinutes: clamped,
            estimatedReadyAtIso: readyAtIso,
            etaUpdatedAtIso: nowIso,
            etaUpdatedBy: actor,
          }
        : prev
    );
    setLastCompletedOrder((prev) =>
      prev && prev.id === orderId
        ? {
            ...prev,
            estimatedMinutes: clamped,
            etaMinutes: clamped,
            estimatedReadyAtIso: readyAtIso,
            etaUpdatedAtIso: nowIso,
            etaUpdatedBy: actor,
          }
        : prev
    );
  };

  const handleCheckout = async (payload: CheckoutPayload) => {
    if (!canCurrentAdminOperate('till', 'Complete Sale / Payment')) return;
    if (cart.length === 0 || isSubmitting) return;
    setIsSubmitting(true);

    const nextSeq = 1042 + orders.length;
    const orderNumber = String(nextSeq);
    const orderId = generateUniqueId('ord');
    const isDelivery = ['Own Delivery', 'Uber Eats', 'Bolt Food', 'Mr D'].includes(orderType);

    const safeTable =
      payload.roomNumber
        ? `Room ${payload.roomNumber}`
        : isDelivery && payload.customerName
          ? `${orderType} · ${payload.customerName}`
          : tableOrCustomer.trim().slice(0, 60) ||
            (orderType === 'Takeaway' ? 'Takeaway Guest' : 'Walk-In');

    const safeNotes = notes.trim().slice(0, 240);
    const nowIso = new Date().toISOString();
    const lineItems: OrderLineItem[] = cart.slice(0, 40).map((item) => ({
      productId: item.productId,
      baseProductId: item.baseProductId || item.productId.split('::')[0],
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      optionsLabel: item.optionsLabel,
      quickChoices: item.quickChoices,
      itemNote: item.itemNote,
      sentAtIso: nowIso,
      itemStatus: 'Preparing' as KitchenTicketStage,
      round: 1,
      roundLabel: 'Round 1',
    }));

    const deliveryFee = payload.deliveryFee ?? 0;
    const depositDeducted = payload.depositDeducted ?? 0;
    const tipAmount = payload.tipAmount ?? 0;
    const finalTotal = Math.max(
      0,
      Number((total + deliveryFee - depositDeducted + tipAmount).toFixed(2))
    );
    const finalTax = computeInclusiveVat(Math.max(0, finalTotal - tipAmount), taxRate);

    const effectivePaymentMethod: PaymentMethod =
      payload.postToRoomFolio
        ? 'Room Folio'
        : payload.settlementMode === 'open_tab' || payload.settlementMode === 'deposit_balance'
          ? 'Tab'
          : payload.paymentMethod || paymentMethod;

    const isOpenTabOrder =
      Boolean(payload.isOpenTab) || effectivePaymentMethod === 'Tab';

    const balanceForOrder =
      payload.balanceDue !== undefined
        ? payload.balanceDue
        : isOpenTabOrder
          ? finalTotal
          : 0;

    const hasFood = cart.some((c) => !isDrinkProduct({ category: c.category, name: c.name }));
    const hasDrinks = cart.some((c) => isDrinkProduct({ category: c.category, name: c.name }));
    const sentToKitchenFlag = payload.sentToKitchen ?? hasFood;
    const sentToBarFlag = payload.sentToBar ?? hasDrinks;
    const sentToRoomFlag =
      payload.sentToRoomService ?? (orderType === 'Room Service' || Boolean(payload.roomId));
    const finalEstMinutes = payload.estimatedMinutes ?? effectiveTillEtaMinutes;
    const hasRsDetails = Object.values(roomServiceDetails || {}).some((v) => Boolean(v));

    const localOrder: PosOrder = {
      id: orderId,
      orderNumber,
      tableOrCustomer: safeTable,
      orderType,
      paymentMethod: effectivePaymentMethod,
      settlementMode: payload.settlementMode,
      isOpenTab: isOpenTabOrder,
      tabSettled: isOpenTabOrder ? false : true,
      currentRound: 1,
      customerApproved: Boolean(payload.customerApproved),
      approvedAtIso: payload.customerApproved ? nowIso : undefined,
      bookingId: payload.bookingId,
      waiterName: payload.waiterName || currentStaff?.name || 'Admin',
      kitchenStage: 'New',
      status: 'Preparing',
      items: lineItems,
      subtotal,
      discount: discountAmount,
      tax: finalTax,
      total: finalTotal,
      notes: safeNotes,
      orderQuickChoices: orderQuickChoices.length > 0 ? orderQuickChoices : undefined,
      roomServiceDetails:
        orderType === 'Room Service' || hasRsDetails ? roomServiceDetails : undefined,
      cashTendered: payload.cashTendered,
      splitCashAmount: payload.splitCashAmount,
      splitCardAmount: payload.splitCardAmount,
      depositDeducted: depositDeducted > 0 ? depositDeducted : undefined,
      depositPaid: payload.depositPaid,
      balanceDue: balanceForOrder,
      tipAmount: tipAmount > 0 ? tipAmount : undefined,
      tipPercent: payload.tipPercent,
      tipType: payload.tipType,
      tipRecipient: payload.tipRecipient,
      splitEntries: payload.splitEntries,
      cashierName: currentStaff?.name || 'Admin',
      customerName: payload.customerName,
      customerPhone: payload.customerPhone,
      deliveryAddress: payload.deliveryAddress,
      deliveryArea: payload.deliveryArea,
      deliveryFee: deliveryFee > 0 ? deliveryFee : undefined,
      appFee: payload.appFee,
      deliveryStatus: isDelivery ? 'New' : undefined,
      etaMinutes: finalEstMinutes,
      estimatedMinutes: finalEstMinutes,
      estimatedReadyAtIso: new Date(Date.now() + finalEstMinutes * 60000).toISOString(),
      sentToKitchen: sentToKitchenFlag,
      sentToBar: sentToBarFlag,
      sentToRoomService: sentToRoomFlag,
      sentAtIso: sentToKitchenFlag || sentToBarFlag || sentToRoomFlag ? nowIso : undefined,
      roomId: payload.roomId,
      roomNumber: payload.roomNumber,
      createdAtIso: nowIso,
      synced: false,
      syncStatus: 'Pending',
    };

    try {
      setOrders((prev) => [localOrder, ...prev]);

      if (cloudSyncActive && user) {
        const orderPayload: Record<string, unknown> = {
          orderNumber,
          tableOrCustomer: safeTable,
          orderType: mapFirestoreOrderType(orderType),
          paymentMethod: mapFirestorePayment(effectivePaymentMethod),
          status: 'Preparing',
          items: lineItems.slice(0, 40).map((i) => ({
            productId: i.productId,
            name: i.name,
            price: i.price,
            quantity: i.quantity,
          })),
          subtotal,
          discount: discountAmount,
          tax: finalTax,
          total: finalTotal,
          notes: safeNotes,
        };
        const writeStatus = await queueOrWrite('orders', orderId, 'set', orderPayload);
        if (writeStatus === 'synced') {
          localOrder.synced = true;
          localOrder.syncStatus = 'Synced';
          setOrders((prev) =>
            prev.map((o) =>
              o.id === orderId ? { ...o, synced: true, syncStatus: 'Synced' } : o
            )
          );
        }
      }

      if (serverHealth?.databaseReady || getCentralBearerToken()) {
        const serverSync = await centralSyncOrderCreate(localOrder);
        if (serverSync.synced) {
          localOrder.synced = true;
          localOrder.syncStatus = 'Synced';
          setOrders((prev) =>
            prev.map((o) =>
              o.id === orderId ? { ...o, synced: true, syncStatus: 'Synced' } : o
            )
          );
        } else if (serverSync.queued) {
          setCentralQueueCount((c) => c + 1);
        }
      }

      recordAuditLog({
        actionType: 'sale',
        summary: `Order #${orderNumber} (${orderType}) · ${safeTable} · ${effectivePaymentMethod}${discountAmount > 0 ? ` · Discount R${discountAmount.toFixed(2)}` : ''}`,
        amount: finalTotal,
      });

      // 1. Deduct Chef Recipe gram/ml/unit stock
      await deductRecipeStock(lineItems);

      // 2. Mark booking deposit applied if credited
      if (depositDeducted > 0) {
        setBookings((prev) =>
          prev.map((bk) =>
            (bk.id === payload.bookingId ||
              bk.tableNumber.toLowerCase() === safeTable.toLowerCase()) &&
            !bk.depositApplied &&
            (bk.status === 'Reserved' ||
              bk.status === 'Arrived' ||
              bk.status === 'Confirmed' ||
              bk.status === 'Seated')
              ? { ...bk, depositApplied: true, status: 'Arrived' }
              : bk
          )
        );
      }

      // 3. Post to BNB Guest Room Folio if Room Service / Charge to Room selected
      if (payload.postToRoomFolio && payload.roomId) {
        handleAddRoomCharge(
          payload.roomId,
          `Room Order #${orderNumber} · ${lineItems.map((i) => `${i.quantity}x ${i.name}`).join(', ')}`,
          finalTotal
        );
      }

      // 4. Mark Floor Plan table Occupied with live Rand order total & server
      const matchedTable = matchTableByLabel(visibleTables, safeTable);
      if (matchedTable) {
        await handleUpdateTableStatus(matchedTable.id, 'Occupied', {
          activeOrderId: orderId,
          activeOrderTotal: finalTotal,
          occupiedSinceIso: matchedTable.occupiedSinceIso || new Date().toISOString(),
          waiterName: payload.waiterName || currentStaff?.name || matchedTable.waiterName,
        });
      }

      if (!isOpenTabOrder) {
        setActiveReceipt(localOrder);
      }
      setLastCompletedOrder(localOrder);
      setActiveBookingContext(null);
      setCart([]);
      setDiscountPercent(0);
      setNotes('');
      setOrderQuickChoices([]);
      setRoomServiceDetails({});
      setManualEtaMinutes(null);
      setMobileCartOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAppendToOpenTab = async (
    orderId: string,
    newItems: CartItem[],
    extraNote: string,
    customerApproved?: boolean,
    stationMeta?: {
      sentToKitchen?: boolean;
      sentToBar?: boolean;
      sentToRoomService?: boolean;
      estimatedMinutes?: number;
    }
  ) => {
    const existing = orders.find((o) => o.id === orderId);
    if (!existing || newItems.length === 0) return;

    const nextRound = Math.max(1, (existing.currentRound || 1) + 1);
    const roundLabel = `Round ${nextRound}`;
    const nowIso = new Date().toISOString();
    const roundItems: OrderLineItem[] = newItems.map((ni) => ({
      productId: ni.productId,
      baseProductId: ni.baseProductId || ni.productId.split('::')[0],
      name: ni.name,
      price: ni.price,
      quantity: ni.quantity,
      optionsLabel: ni.optionsLabel,
      quickChoices: ni.quickChoices,
      itemNote: ni.itemNote,
      sentAtIso: nowIso,
      itemStatus: 'Preparing' as KitchenTicketStage,
      round: nextRound,
      roundLabel,
    }));

    const nextItems = [...existing.items, ...roundItems];
    const addedSubtotal = Number(
      newItems.reduce((s, i) => s + i.price * i.quantity, 0).toFixed(2)
    );
    const nextSubtotal = Number((existing.subtotal + addedSubtotal).toFixed(2));
    const nextTotal = Number(
      Math.max(
        0,
        nextSubtotal -
          existing.discount +
          (existing.deliveryFee || 0) -
          (existing.depositDeducted || 0) +
          (existing.tipAmount || 0)
      ).toFixed(2)
    );
    const nextTax = computeInclusiveVat(
      Math.max(0, nextTotal - (existing.tipAmount || 0)),
      taxRate
    );
    const nextNotes = [existing.notes, extraNote.trim()].filter(Boolean).join(' · ').slice(0, 240);
    const nextBalance = Number(
      Math.max(0, (existing.balanceDue ?? existing.total) + addedSubtotal).toFixed(2)
    );
    const mergedQuickChoices = Array.from(
      new Set([...(existing.orderQuickChoices || []), ...orderQuickChoices])
    );
    const hasRsDetails = Object.values(roomServiceDetails || {}).some((v) => Boolean(v));
    const mergedRoomDetails = hasRsDetails
      ? { ...(existing.roomServiceDetails || {}), ...roomServiceDetails }
      : existing.roomServiceDetails;
    const hasFood = newItems.some((c) => !isDrinkProduct({ category: c.category, name: c.name }));
    const hasDrinks = newItems.some((c) => isDrinkProduct({ category: c.category, name: c.name }));
    const nextEstMins = stationMeta?.estimatedMinutes ?? effectiveTillEtaMinutes;

    const updatedOrder: PosOrder = {
      ...existing,
      items: nextItems,
      currentRound: nextRound,
      customerApproved: Boolean(customerApproved ?? existing.customerApproved),
      subtotal: nextSubtotal,
      tax: nextTax,
      total: nextTotal,
      balanceDue: nextBalance,
      notes: nextNotes,
      orderQuickChoices: mergedQuickChoices.length > 0 ? mergedQuickChoices : undefined,
      roomServiceDetails: mergedRoomDetails,
      estimatedMinutes: nextEstMins,
      etaMinutes: nextEstMins,
      estimatedReadyAtIso: new Date(Date.now() + nextEstMins * 60000).toISOString(),
      sentToKitchen: Boolean(existing.sentToKitchen || stationMeta?.sentToKitchen || hasFood),
      sentToBar: Boolean(existing.sentToBar || stationMeta?.sentToBar || hasDrinks),
      sentToRoomService: Boolean(
        existing.sentToRoomService ||
          stationMeta?.sentToRoomService ||
          existing.orderType === 'Room Service'
      ),
      sentAtIso: nowIso,
      kitchenStage: 'New',
      status: 'Preparing',
      synced: false,
      syncStatus: 'Pending',
    };

    setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
    await deductRecipeStock(
      newItems.map((i) => ({
        productId: i.productId,
        baseProductId: i.baseProductId,
        quantity: i.quantity,
      }))
    );

    if (existing.roomId && (existing.paymentMethod === 'Room Folio' || existing.settlementMode === 'charge_to_room')) {
      handleAddRoomCharge(
        existing.roomId,
        `Tab #${existing.orderNumber} Add-On · ${newItems.map((i) => `${i.quantity}x ${i.name}`).join(', ')}`,
        addedSubtotal
      );
    }

    const matchedTable = matchTableByLabel(visibleTables, existing.tableOrCustomer);
    if (matchedTable) {
      await handleUpdateTableStatus(matchedTable.id, 'Occupied', {
        activeOrderId: orderId,
        activeOrderTotal: nextTotal,
      });
    }

    if (cloudSyncActive && user) {
      const syncRes = await queueOrWrite('orders', orderId, 'update', {
        items: nextItems.map((i) => ({
          productId: i.productId,
          name: i.name,
          price: i.price,
          quantity: i.quantity,
        })),
        subtotal: nextSubtotal,
        tax: nextTax,
        total: nextTotal,
        notes: nextNotes,
        status: 'Preparing',
      });
      if (syncRes === 'synced') {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId ? { ...o, synced: true, syncStatus: 'Synced' } : o
          )
        );
      }
    }

    setCart([]);
    setDiscountPercent(0);
    setNotes('');
    setOrderQuickChoices([]);
    setRoomServiceDetails({});
    setManualEtaMinutes(null);
    setMobileCartOpen(false);
  };

  const handleUpdateOpenTab = async (
    orderId: string,
    updates: Partial<PosOrder> & {
      appendItems?: CartItem[];
      appendNote?: string;
    }
  ) => {
    const existing = orders.find((o) => o.id === orderId);
    if (!existing) return;

    const { appendItems, appendNote, ...orderUpdates } = updates;
    const extraItems = appendItems && appendItems.length > 0 ? appendItems : [];

    let nextItems = existing.items;
    let nextRound = existing.currentRound || 1;
    let addedSubtotal = 0;

    if (extraItems.length > 0) {
      nextRound = Math.max(1, (existing.currentRound || 1) + 1);
      const roundLabel = `Round ${nextRound}`;
      const roundLineItems: OrderLineItem[] = extraItems.map((ni) => ({
        productId: ni.productId,
        baseProductId: ni.baseProductId || ni.productId.split('::')[0],
        name: ni.name,
        price: ni.price,
        quantity: ni.quantity,
        optionsLabel: ni.optionsLabel,
        quickChoices: ni.quickChoices,
        itemNote: ni.itemNote,
        sentAtIso: new Date().toISOString(),
        itemStatus: 'Preparing' as KitchenTicketStage,
        round: nextRound,
        roundLabel,
      }));
      nextItems = [...existing.items, ...roundLineItems];
      addedSubtotal = Number(
        extraItems.reduce((s, i) => s + i.price * i.quantity, 0).toFixed(2)
      );
    }

    const nextSubtotal = Number((existing.subtotal + addedSubtotal).toFixed(2));
    const effectiveTip = orderUpdates.tipAmount ?? existing.tipAmount ?? 0;
    const nextTotal = Number(
      Math.max(
        0,
        nextSubtotal -
          existing.discount +
          (existing.deliveryFee || 0) -
          (existing.depositDeducted || 0) +
          effectiveTip
      ).toFixed(2)
    );
    const nextTax = computeInclusiveVat(Math.max(0, nextTotal - effectiveTip), taxRate);
    const nextNotes = appendNote?.trim()
      ? [existing.notes, appendNote.trim()].filter(Boolean).join(' · ').slice(0, 240)
      : existing.notes;

    const merged: PosOrder = {
      ...existing,
      ...orderUpdates,
      items: nextItems,
      currentRound: nextRound,
      subtotal: nextSubtotal,
      tax: nextTax,
      total: nextTotal,
      notes: nextNotes,
      synced: false,
      syncStatus: 'Pending',
    };

    setOrders((prev) => prev.map((o) => (o.id === orderId ? merged : o)));

    if (extraItems.length > 0) {
      await deductRecipeStock(
        extraItems.map((i) => ({
          productId: i.productId,
          baseProductId: i.baseProductId,
          quantity: i.quantity,
        }))
      );
      setCart([]);
      setDiscountPercent(0);
      setNotes('');
      setOrderQuickChoices([]);
      setRoomServiceDetails({});
      setManualEtaMinutes(null);
    }

    if (
      merged.roomId &&
      orderUpdates.settlementMode === 'charge_to_room' &&
      existing.settlementMode !== 'charge_to_room'
    ) {
      handleAddRoomCharge(
        merged.roomId,
        `Table Tab #${existing.orderNumber} Transferred`,
        nextTotal
      );
    } else if (
      extraItems.length > 0 &&
      existing.roomId &&
      (existing.paymentMethod === 'Room Folio' || existing.settlementMode === 'charge_to_room')
    ) {
      handleAddRoomCharge(
        existing.roomId,
        `Tab #${existing.orderNumber} Add-On · ${extraItems.map((i) => `${i.quantity}x ${i.name}`).join(', ')}`,
        addedSubtotal
      );
    }

    if (orderUpdates.tabSettled) {
      const matchedTable = matchTableByLabel(visibleTables, existing.tableOrCustomer);
      if (matchedTable) {
        await handleUpdateTableStatus(matchedTable.id, 'Available');
      }
      setActiveReceipt(merged);
      setLastCompletedOrder(merged);
    }

    if (cloudSyncActive && user) {
      const syncRes = await queueOrWrite('orders', orderId, 'update', {
        items: nextItems.map((i) => ({
          productId: i.productId,
          name: i.name,
          price: i.price,
          quantity: i.quantity,
        })),
        subtotal: nextSubtotal,
        tax: nextTax,
        paymentMethod: mapFirestorePayment(merged.paymentMethod),
        status: merged.status,
        total: nextTotal,
        notes: nextNotes || '',
      });
      if (syncRes === 'synced') {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId ? { ...o, synced: true, syncStatus: 'Synced' } : o
          )
        );
      }
    }
  };

  const handleHandoverTabs = async (
    orderIds: string[],
    toStaffName: string,
    note?: string
  ) => {
    const cleanTarget = toStaffName.trim();
    if (!cleanTarget || orderIds.length === 0) return;
    const targetSet = new Set(orderIds);
    const affectedTables = new Set<string>();
    const atIso = new Date().toISOString();

    setOrders((prev) =>
      prev.map((ord) => {
        if (!targetSet.has(ord.id)) return ord;
        const fromStaff = ord.waiterName || ord.cashierName || currentStaff?.name || 'Staff';
        affectedTables.add(ord.tableOrCustomer);
        return {
          ...ord,
          waiterName: cleanTarget,
          tipRecipient:
            !ord.tipRecipient || ord.tipRecipient === fromStaff ? cleanTarget : ord.tipRecipient,
          handoverHistory: [
            ...(ord.handoverHistory || []),
            { fromStaff, toStaff: cleanTarget, atIso, note },
          ],
        };
      })
    );

    for (const lbl of affectedTables) {
      const matchedTable = matchTableByLabel(visibleTables, lbl);
      if (matchedTable) {
        await handleUpdateTableStatus(matchedTable.id, matchedTable.status, {
          waiterName: cleanTarget,
        });
      }
    }
  };

  const handleUpdateOrderStatus = async (
    orderId: string,
    status: OrderStatus,
    approvedBy?: string,
    reason?: string
  ) => {
    const reqKey: AdminFunctionKey = status === 'Voided' ? 'reports' : 'bar';
    if (
      isControlledManagementRole(currentStaffRef.current) &&
      !adminLevelAtLeast(getAdminFunctionLevel(adminAccessStore, currentStaffRef.current, reqKey), 'manage') &&
      !adminLevelAtLeast(getAdminFunctionLevel(adminAccessStore, currentStaffRef.current, 'till'), 'manage')
    ) {
      flashAdminBlock(VIEW_ONLY_BLOCK_MESSAGE);
      return;
    }
    const target = orders.find((o) => o.id === orderId);
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status,
              kitchenStage: status === 'Completed' ? 'Ready' : o.kitchenStage,
              synced: false,
              syncStatus: 'Pending',
            }
          : o
      )
    );
    if (cloudSyncActive && user) {
      const syncRes = await queueOrWrite('orders', orderId, 'update', { status });
      if (syncRes === 'synced') {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId ? { ...o, synced: true, syncStatus: 'Synced' } : o
          )
        );
      }
    }
    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      void centralSyncOrderPatch(orderId, {
        status,
        ...(status === 'Completed' ? { kitchenStage: 'Ready' } : {}),
      }).then((res) => {
        if (res.synced) {
          setOrders((prev) =>
            prev.map((o) =>
              o.id === orderId ? { ...o, synced: true, syncStatus: 'Synced' } : o
            )
          );
        } else if (res.queued) {
          setCentralQueueCount((c) => c + 1);
        }
      });
    }
    if (status === 'Voided') {
      recordAuditLog({
        actionType: 'void',
        summary: `Voided order #${target?.orderNumber || orderId}${target?.tableOrCustomer ? ` (${target.tableOrCustomer})` : ''}${reason ? ` — Reason: ${reason}` : ''}`,
        approvedBy: approvedBy || currentStaff?.name,
        amount: target ? -Math.abs(target.total) : undefined,
      });
      if (approvedBy && approvedBy !== currentStaff?.name) {
        recordAuditLog({
          actionType: 'override',
          summary: `PIN override approved void of order #${target?.orderNumber || orderId}`,
          approvedBy,
          amount: target?.total,
        });
      }
    }
  };

  const handleUpdateKitchenStage = (orderId: string, stage: KitchenTicketStage) => {
    if (!canCurrentAdminOperate('bar', 'Update Kitchen Stage')) return;
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              kitchenStage: stage,
              status: stage === 'Ready' ? 'Completed' : o.status,
            }
          : o
      )
    );
    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      void centralSyncOrderPatch(orderId, {
        kitchenStage: stage,
        ...(stage === 'Ready' ? { status: 'Completed' } : {}),
      });
    }
  };

  const handleSettleBarTab = async (orderId: string, method: 'Cash' | 'Card') => {
    if (!canCurrentAdminOperate('bar', 'Settle Bar Tab')) return;
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              tabSettled: true,
              paymentMethod: method,
              synced: false,
              syncStatus: 'Pending',
            }
          : o
      )
    );
    if (cloudSyncActive && user) {
      const syncRes = await queueOrWrite('orders', orderId, 'update', {
        paymentMethod: mapFirestorePayment(method),
      });
      if (syncRes === 'synced') {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId ? { ...o, synced: true, syncStatus: 'Synced' } : o
          )
        );
      }
    }
    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      void centralSyncOrderPatch(orderId, {
        tabSettled: true,
        paymentMethod: method,
      });
    }
  };

  // Menu Management & Admin Settings Handlers
  const handleToggleAvailability = async (productId: string) => {
    const target = displayProducts.find((p) => p.id === productId);
    if (!target) return;
    const nextAvailable = !target.available;
    if (!nextAvailable) {
      setCart((prev) =>
        prev.filter((item) => (item.baseProductId || item.productId.split('::')[0]) !== productId)
      );
    }
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, available: nextAvailable } : p))
    );
    if (cloudSyncActive && user) {
      const itemPath = `workspaces/${user.uid}/menuItems/${productId}`;
      try {
        if (firestoreItemIds.has(productId)) {
          await updateDoc(doc(db, itemPath), {
            available: nextAvailable,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, itemPath), {
            ownerId: user.uid,
            name: target.name.slice(0, 80),
            description: target.description.slice(0, 200),
            category: target.category.slice(0, 40),
            price: target.price,
            available: nextAvailable,
            imageKey: target.imageKey.slice(0, 80),
            imageUrl:
              target.imageUrl && !target.imageUrl.startsWith('data:')
                ? target.imageUrl.slice(0, 1024)
                : '',
            prepMinutes: target.prepMinutes,
            ...(target.portionSize ? { portionSize: target.portionSize.slice(0, 60) } : {}),
            ...(target.portionsYield ? { portionsYield: target.portionsYield } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, itemPath);
      }
    }
  };

  const handleAddProduct = async (
    newProd: Omit<Product, 'id' | 'imageKey'>,
    localPhotoDataUrl?: string
  ) => {
    const id = generateUniqueId('item');
    const imageKey = 'svg_main';
    if (localPhotoDataUrl) {
      setLocalPhotos((prev) => ({ ...prev, [id]: localPhotoDataUrl }));
    }
    setProducts((prev) => [...prev, { ...newProd, id, imageKey }]);
    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      void centralMutateOrQueue({
        idempotencyKey: `prod_add_${id}`,
        method: 'POST',
        path: '/menu/products',
        body: { ...newProd, id, imageKey },
      });
    }
    if (cloudSyncActive && user) {
      const itemPath = `workspaces/${user.uid}/menuItems/${id}`;
      try {
        await setDoc(doc(db, itemPath), {
          ownerId: user.uid,
          name: newProd.name.slice(0, 80),
          description: newProd.description.slice(0, 200),
          category: newProd.category.slice(0, 40),
          price: newProd.price,
          available: true,
          imageKey,
          imageUrl: newProd.imageUrl ? newProd.imageUrl.slice(0, 1024) : '',
          prepMinutes: newProd.prepMinutes,
          ...(newProd.barcode ? { barcode: newProd.barcode.slice(0, 64) } : {}),
          ...(newProd.comboItems && newProd.comboItems.length > 0
            ? { comboItems: newProd.comboItems }
            : {}),
          ...(newProd.portionSize ? { portionSize: newProd.portionSize.slice(0, 60) } : {}),
          ...(newProd.portionsYield ? { portionsYield: newProd.portionsYield } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, itemPath);
      }
    }
  };

  const handleUpdateProduct = async (
    productId: string,
    updates: {
      name: string;
      price: number;
      category: MenuCategory;
      description: string;
      barcode?: string;
      comboItems?: ProductComboItem[];
      imageUrl?: string;
      prepMinutes: number;
      portionSize?: string;
      portionsYield?: number;
    },
    localPhotoDataUrl?: string | null
  ) => {
    const existing = displayProducts.find((p) => p.id === productId);
    if (!existing) return;

    if (localPhotoDataUrl === null) {
      setLocalPhotos((prev) => {
        const next = { ...prev };
        delete next[productId];
        return next;
      });
    } else if (typeof localPhotoDataUrl === 'string') {
      setLocalPhotos((prev) => ({ ...prev, [productId]: localPhotoDataUrl }));
    }

    setCart((prev) =>
      prev.map((c) =>
        (c.baseProductId || c.productId.split('::')[0]) === productId
          ? { ...c, name: updates.name, price: updates.price, category: updates.category }
          : c
      )
    );

    const safeImageUrl =
      updates.imageUrl !== undefined
        ? updates.imageUrl.slice(0, 1024)
        : localPhotoDataUrl === null
          ? ''
          : existing.imageUrl && !existing.imageUrl.startsWith('data:')
            ? existing.imageUrl.slice(0, 1024)
            : '';

    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId
          ? {
              ...p,
              name: updates.name,
              price: updates.price,
              category: updates.category,
              description: updates.description,
              barcode: updates.barcode !== undefined ? updates.barcode : p.barcode,
              comboItems:
                updates.comboItems !== undefined
                  ? updates.comboItems.length > 0
                    ? updates.comboItems
                    : undefined
                  : p.comboItems,
              imageUrl: safeImageUrl || p.imageUrl,
              prepMinutes: updates.prepMinutes,
              portionSize: updates.portionSize,
              portionsYield: updates.portionsYield,
            }
          : p
      )
    );

    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      void centralMutateOrQueue({
        idempotencyKey: `prod_upd_${productId}_${Date.now()}`,
        method: 'PATCH',
        path: `/menu/products/${encodeURIComponent(productId)}`,
        body: updates,
      });
    }

    if (cloudSyncActive && user) {
      const itemPath = `workspaces/${user.uid}/menuItems/${productId}`;
      try {
        if (firestoreItemIds.has(productId)) {
          await updateDoc(doc(db, itemPath), {
            name: updates.name.slice(0, 80),
            price: updates.price,
            category: updates.category.slice(0, 40),
            description: updates.description.slice(0, 200),
            imageUrl: safeImageUrl,
            prepMinutes: updates.prepMinutes,
            ...(updates.barcode !== undefined ? { barcode: updates.barcode || '' } : {}),
            ...(updates.comboItems !== undefined ? { comboItems: updates.comboItems } : {}),
            ...(updates.portionSize !== undefined
              ? { portionSize: updates.portionSize.slice(0, 60) }
              : {}),
            ...(updates.portionsYield !== undefined
              ? { portionsYield: updates.portionsYield }
              : {}),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, itemPath);
      }
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    setCart((prev) =>
      prev.filter((c) => (c.baseProductId || c.productId.split('::')[0]) !== productId)
    );
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    if (serverHealth?.databaseReady || getCentralBearerToken()) {
      void centralMutateOrQueue({
        idempotencyKey: `prod_del_${productId}`,
        method: 'DELETE',
        path: `/menu/products/${encodeURIComponent(productId)}`,
      });
    }
    if (cloudSyncActive && user && firestoreItemIds.has(productId)) {
      try {
        await deleteDoc(doc(db, `workspaces/${user.uid}/menuItems/${productId}`));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `workspaces/${user.uid}/menuItems/${productId}`);
      }
    }
  };

  const handleAddCategory = async (categoryName: string) => {
    if (categories.length >= 25) return;
    const nextCategories = [...categories, categoryName];
    setCategories(nextCategories);
    if (cloudSyncActive && user) {
      try {
        await updateDoc(doc(db, `workspaces/${user.uid}`), {
          categories: nextCategories,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}`);
      }
    }
  };

  const handleDeleteCategory = async (categoryName: string) => {
    const hasProducts = displayProducts.some((p) => p.category === categoryName);
    if (hasProducts || categories.length <= 1) return;
    const nextCategories = categories.filter((c) => c !== categoryName);
    setCategories(nextCategories);
    if (cloudSyncActive && user) {
      try {
        await updateDoc(doc(db, `workspaces/${user.uid}`), {
          categories: nextCategories,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}`);
      }
    }
  };

  const handleRestoreExampleMenu = () => {
    setCategories(DEFAULT_CATEGORIES);
    setHiddenDefaultIds([]);
    setProducts(DEFAULT_PRODUCTS);
  };

  const handleUpdateTaxRate = async (nextRate: number) => {
    setTaxRate(nextRate);
    if (cloudSyncActive && user) {
      try {
        await updateDoc(doc(db, `workspaces/${user.uid}`), {
          taxRate: nextRate,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}`);
      }
    }
  };

  const handleUpdateRestaurantName = async (nextName: string) => {
    setRestaurantName(nextName);
    if (cloudSyncActive && user) {
      try {
        await updateDoc(doc(db, `workspaces/${user.uid}`), {
          restaurantName: nextName,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}`);
      }
    }
  };

  const handleExportUsbBackup = () => {
    const snapshot = {
      exportedAtIso: new Date().toISOString(),
      restaurantName,
      syncMode,
      orders,
      products,
      ingredients,
      recipes,
      suppliers,
      grvs,
      tables,
      bookings,
      bnbRooms,
      stockRequests,
      wastageEntries,
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nps-summerbreeze-usb-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Reset custom paying override when cart resets or new checkout finishes
  useEffect(() => {
    if (cart.length === 0 && customerDisplayStageMode === 'paying') {
      setCustomerDisplayStageMode('auto');
    }
  }, [cart.length, customerDisplayStageMode]);

  // 1. Standalone Universal Display URL Route (/display/customer1, /display/bar-tv, ?display=...) -> Fullscreen, NO Login
  if (routeDisplaySlug) {
    return (
      <UniversalDisplayView
        displaySlug={routeDisplaySlug}
        initialBundle={universalSyncBundle}
        isStaffPreview={Boolean(currentStaff)}
        onExitPreview={() => {
          setRouteDisplaySlug(null);
          window.history.replaceState({}, '', '/');
          setActiveTab('register');
        }}
        onCustomerTipPaymentChoice={(tipPct, choice) => {
          setSyncedTipPercent(tipPct);
          setPaymentMethod(choice);
        }}
        onSubmitCustomerFeedback={handleSubmitFeedback}
      />
    );
  }

  // 2. Staff In-App Preview of any Universal Display or Customer Display
  if (currentStaff && (previewDisplaySlug || activeTab === 'customer')) {
    return (
      <UniversalDisplayView
        displaySlug={previewDisplaySlug || selectedCustomerDisplaySlug || 'customer1'}
        initialBundle={universalSyncBundle}
        isStaffPreview={true}
        onExitPreview={() => {
          setPreviewDisplaySlug(null);
          if (activeTab === 'customer') setActiveTab('register');
        }}
        onCustomerTipPaymentChoice={(tipPct, choice) => {
          setSyncedTipPercent(tipPct);
          setPaymentMethod(choice);
        }}
        onSubmitCustomerFeedback={handleSubmitFeedback}
      />
    );
  }

  // Keep reference to mirroredDisplay for type cleanliness when not in route mode
  void mirroredDisplay;

  if (!currentStaff) {
    if (customerGuestMapOpen) {
      return (
        <TableMapView
          restaurantName={restaurantName}
          tables={visibleTables}
          bookings={bookings}
          orders={orders}
          isStaffMode={false}
          scannedTableCode={scannedTableCode}
          onExitCustomerMode={() => {
            setCustomerGuestMapOpen(false);
            setScannedTableCode(null);
            window.history.replaceState({}, '', window.location.pathname);
          }}
          onOpenStaffLogin={() => {
            setCustomerGuestMapOpen(false);
            setScannedTableCode(null);
            window.history.replaceState({}, '', window.location.pathname);
          }}
          onClearScannedTable={() => {
            setScannedTableCode(null);
            window.history.replaceState({}, '', window.location.pathname);
          }}
          onAddTable={handleAddTable}
          onUpdateTablePosition={handleUpdateTablePosition}
          onUpdateTableStatus={handleUpdateTableStatus}
          onDeleteTable={handleDeleteTable}
          onCreateBooking={handleCreateBooking}
          onUpdateBookingStatus={handleUpdateBookingStatus}
          areas={areas}
          qrSettings={qrSettings}
          onUpdateQrSettings={setQrSettings}
          onAddArea={handleAddArea}
          onRenameArea={handleRenameArea}
          onDeleteArea={handleDeleteArea}
          onMoveArea={handleMoveArea}
          onReorderArea={handleReorderArea}
          reservationPolicy={reservationPolicy}
          supportPhone={supportDetails.phone}
          onCreateUnifiedReservation={handleCreateUnifiedReservation}
          onLookupCancelReservation={handleCustomerCancelLookup}
          onVerifyReservationPayment={handleVerifyReservationPayment}
        />
      );
    }

    if (customerQrMenuOpen) {
      return (
        <div className="min-h-screen bg-[#0B3D2E] text-[#F5EEDD] flex flex-col">
          <QrMenuView
            products={displayProducts}
            tables={visibleTables}
            areas={areas}
            rooms={bnbRooms}
            orders={orders}
            taxRate={taxRate}
            settings={qrSettings}
            rememberedOrders={rememberedQrOrders}
            recipes={visibleRecipes}
            ingredients={visibleIngredients}
            specials={specials}
            maxTipPercent={maxTipPercent}
            initialTableCode={scannedTableCode}
            initialRoomCode={scannedRoomCode}
            isCustomerStandalone={true}
            canAdminQr={false}
            bookings={bookings}
            reservationPolicy={reservationPolicy}
            supportPhone={supportDetails.phone}
            restaurantName={restaurantName}
            onCreateUnifiedReservation={handleCreateUnifiedReservation}
            onLookupCancelReservation={handleCustomerCancelLookup}
            onVerifyReservationPayment={handleVerifyReservationPayment}
            onUpdateSettings={setQrSettings}
            onSubmitQrOrder={handleSubmitQrOrder}
            onSubmitFeedback={handleSubmitFeedback}
            onRequestBill={async (orderId, _orderNumber, tableLabel) => {
              const matchedTbl = tableLabel.split('·')[0].trim();
              setTables((prev) =>
                prev.map((t) =>
                  t.activeOrderId === orderId ||
                  t.tableNumber.toLowerCase() === matchedTbl.toLowerCase()
                    ? { ...t, status: 'Pending Payment' }
                    : t
                )
              );
              if (serverHealth?.databaseReady) {
                return centralRequestQrBill(orderId);
              }
              return { ok: true };
            }}
            onExitStandalone={() => {
              setCustomerQrMenuOpen(false);
              setScannedTableCode(null);
              setScannedRoomCode(null);
              window.history.replaceState({}, '', window.location.pathname);
            }}
          />
          <footer className="py-3 text-center text-xs text-[#C9A227] border-t border-[#C9A227]/25 bg-[#072A1F]">
            NPS SUMMERBREEZE - 7, 11th Avenue, Summerstrand, Gqeberha
          </footer>
        </div>
      );
    }

    if (splashContext === 'boot') {
      return (
        <SplashScreen
          key={splashRunId}
          durationSeconds={splashDurationSeconds}
          onFinish={handleFinishSplash}
        />
      );
    }

    return (
      <>
        <StaffLoginScreen
          restaurantName={restaurantName}
          staffList={visibleStaffList}
          cloudUser={user}
          authLoading={authLoading}
          onCloudSignIn={handleSignIn}
          onCloudEmailSignIn={handleCloudEmailSignIn}
          onCloudSignOut={handleSignOut}
          onLoginSuccess={handleStaffLogin}
          onSubmitPinResetRequest={handleSubmitPinResetRequest}
          onOpenCustomerTableMap={() => setCustomerGuestMapOpen(true)}
          onOpenCustomerQrMenu={() => setCustomerQrMenuOpen(true)}
          sessionNotice={sessionNotice || undefined}
          deviceLabel={`${deviceConfig.deviceName} · ${getDeviceModeMeta(deviceConfig.mode).shortLabel}`}
          isBrowserOnline={isBrowserOnline}
          deviceRole={deviceRole}
          onRestoreFullBackup={() => void reloadAllFromStorage()}
          serverHealth={serverHealth}
          onCentralAuthenticated={handleCentralAuthenticated}
          migrationSnapshot={{
            categories,
            products: displayProducts,
            orders,
          }}
          license={license}
          licenseRegistry={licenseRegistry}
          licenseBlockedReason={
            licenseEval.isBlocked
              ? licenseEval.status === 'Suspended'
                ? 'License is suspended.'
                : `License expired on ${license.expiryDate} (past 7-day grace period).`
              : undefined
          }
          onSaveLicense={handleSaveLicense}
          onAddRegistryKey={handleAddRegistryKey}
          supportDetails={supportDetails}
          onSaveSupportDetails={handleSaveSupportDetails}
          splashDurationSeconds={splashDurationSeconds}
          onChangeSplashDuration={handleSaveSplashDuration}
          auditLogs={auditLogs}
          onAuditDeveloperEvent={(actionType, summary) =>
            recordAuditLog({
              actionType,
              summary,
              actorNameOverride: 'Developer',
              actorRoleOverride: 'Developer',
            })
          }
          taxRate={taxRate}
          onUpdateRestaurantName={handleUpdateRestaurantName}
          onUpdateTaxRate={handleUpdateTaxRate}
          areas={areas}
          tables={visibleTables}
          rooms={bnbRooms}
          onAddArea={handleAddArea}
          onRenameArea={handleRenameArea}
          onDeleteArea={handleDeleteArea}
          onAddTable={handleAddTable}
          onUpdateTablePosition={(tableId, x, y, updates) => {
            const existing = visibleTables.find((t) => t.id === tableId);
            if (!existing) return;
            const nextArea = updates?.area ?? existing.area;
            void handleUpdateTablePosition(tableId, x, y, nextArea);
            if (
              updates?.seats !== undefined ||
              updates?.tableNumber !== undefined ||
              updates?.locationNote !== undefined
            ) {
              setTables((prev) =>
                prev.map((t) =>
                  t.id === tableId
                    ? {
                        ...t,
                        x,
                        y,
                        area: nextArea,
                        ...(updates.seats !== undefined ? { seats: updates.seats } : {}),
                        ...(updates.tableNumber !== undefined
                          ? { tableNumber: updates.tableNumber }
                          : {}),
                        ...(updates.locationNote !== undefined
                          ? { locationNote: updates.locationNote }
                          : {}),
                      }
                    : t
                )
              );
            }
          }}
          onDeleteTable={handleDeleteTable}
          deviceConfig={deviceConfig}
          connectedDevices={connectedDevices}
          onUpdateDeviceConfig={handleSaveDeviceConfig}
          adminAccessStore={adminAccessStore}
          onAddStaff={devAddStaff}
          onUpdateStaff={devUpdateStaff}
          onUpdateAdminAccessStore={(next, auditSummary) => {
            setAdminAccessStore(next);
            saveAdminAccessStore(next);
            if (serverHealth?.databaseReady || getCentralBearerToken()) {
              void centralSyncAdminMatrix(next);
            }
            if (cloudSyncActive && user) {
              void updateDoc(doc(db, `workspaces/${user.uid}`), {
                adminAccessJson: JSON.stringify(next).slice(0, 32000),
                updatedAt: serverTimestamp(),
              }).catch((err) => {
                handleFirestoreError(err, OperationType.UPDATE, `workspaces/${user.uid}`);
              });
            }
            recordAuditLog({
              actionType: 'override',
              summary: auditSummary,
              actorNameOverride: next.updatedBy || 'Developer',
              actorRoleOverride: 'Developer',
            });
          }}
        />
        {deviceRole === null && (
          <DeviceRoleModal
            onSelectRole={(selectedRole) => {
              saveLocalDeviceRole(selectedRole);
              setDeviceRole(selectedRole);
              recordAuditLog({
                actionType: 'device',
                summary: `First-install device role saved: ${selectedRole}`,
              });
            }}
          />
        )}
      </>
    );
  }

  const isAdminOrManager =
    currentStaff.role === 'Admin' || currentStaff.role === 'Manager';
  const hasLicenseModule = (tab: ActiveTab): boolean => {
    if (tab === 'license' || tab === 'admin' || tab === 'staff') return true;
    const mods = license.modulesAllowed;
    if (tab === 'orders') return mods.includes('Reports');
    if (tab === 'bnb') return mods.includes('Rooms');
    if (tab === 'inventory') return mods.includes('Stock');
    if (tab === 'register' || tab === 'kitchen' || tab === 'menu' || tab === 'tables' || tab === 'qrmenu' || tab === 'delivery') {
      return mods.includes('Restaurant') || mods.includes('Bar');
    }
    return true;
  };

  const isAdminRole = isControlledManagementRole(currentStaff);
  const currentAdminAccess = isAdminRole
    ? getEffectiveAdminAccess(adminAccessStore, currentStaff)
    : null;
  const adminFnLevel = (fnKey: AdminFunctionKey): AdminAccessLevel =>
    isAdminRole ? getActiveAdminLevel(fnKey) : 'approve';
  const canOperateTill = !isAdminRole || adminLevelAtLeast(adminFnLevel('till'), 'manage');
  const canOperateTables = !isAdminRole || adminLevelAtLeast(adminFnLevel('tables_areas'), 'manage');
  const canManageTablesLayout = !isAdminRole || adminLevelAtLeast(adminFnLevel('tables_areas'), 'manage');
  const canApproveTables = !isAdminRole || adminLevelAtLeast(adminFnLevel('tables_areas'), 'manage');
  const canOperateBar = !isAdminRole || adminLevelAtLeast(adminFnLevel('bar'), 'manage');
  const canOperateBnb = !isAdminRole || adminLevelAtLeast(adminFnLevel('bnb'), 'manage');
  const canOperateDelivery = !isAdminRole || adminLevelAtLeast(adminFnLevel('delivery'), 'manage');
  const canOperateCashUp = !isAdminRole || adminLevelAtLeast(adminFnLevel('cash_up'), 'manage');
  const canManageStock = !isAdminRole || adminLevelAtLeast(adminFnLevel('stock'), 'manage') || adminLevelAtLeast(adminFnLevel('buyer'), 'manage');
  const canManageStaff = !isAdminRole || adminLevelAtLeast(adminFnLevel('settings'), 'manage');
  const canManageSettings = !isAdminRole || adminLevelAtLeast(adminFnLevel('settings'), 'manage');
  const canManagePricing = !isAdminRole || adminLevelAtLeast(adminFnLevel('settings'), 'manage') || adminLevelAtLeast(adminFnLevel('pricing'), 'manage');
  const canViewCashUpFlag = isAdminRole
    ? adminFnLevel('cash_up') !== 'none'
    : hasAnyPermission(currentStaff, ['till_payment', 'admin_security']);

  const canTab = (tab: ActiveTab) => {
    // License / Subscription screens are strictly Developer-only (hidden from Admin & Manager)
    if (tab === 'license') return false;
    if (licenseEval.isBlocked) {
      return isAdminOrManager && tab === 'orders';
    }
    if (!hasLicenseModule(tab)) return false;
    if (isAdminRole) {
      if (currentAdminAccess && !currentAdminAccess.enabled) return false;
      return isAdminTabVisible(adminAccessStore, currentStaff, tab) && isTabAllowedForDevice(deviceConfig.mode, tab);
    }
    return isTabAllowedForDevice(deviceConfig.mode, tab) && canAccessTab(currentStaff, tab);
  };

  const adminFallbackTab: ActiveTab =
    (['orders', 'inventory', 'staff', 'admin', 'register', 'tables', 'bnb', 'delivery', 'kitchen', 'qrmenu'] as ActiveTab[]).find(
      (t) => canTab(t)
    ) ?? 'admin';

  const effectiveTab: ActiveTab = canTab(activeTab)
    ? activeTab
    : licenseEval.isBlocked && isAdminOrManager
      ? 'orders'
      : isAdminRole
        ? adminFallbackTab
        : getDefaultTabForDeviceAndStaff(deviceConfig.mode, currentStaff);
  const canRegister = canTab('register');
  const canMenuTab = canTab('menu');
  const canTables = canTab('tables');
  const canBnb = canTab('bnb');
  const canDelivery = canTab('delivery');
  const canKitchen = canTab('kitchen');
  const canInventory = canTab('inventory');
  const canQrMenu = canTab('qrmenu');
  const canReports = canTab('orders');
  const canStaff = canTab('staff');
  const canAdmin =
    !licenseEval.isBlocked &&
    (!isAdminRole || isAdminTabVisible(adminAccessStore, currentStaff, 'admin')) &&
    (deviceConfig.mode === 'unrestricted' ||
      deviceConfig.mode === 'back_office' ||
      currentStaff.role === 'Admin') &&
    canAccessTab(currentStaff, 'admin');

  const pendingOrdersCount = orders.filter(
    (o) => (o.syncStatus ?? (o.synced ? 'Synced' : 'Pending')) === 'Pending'
  ).length;
  const syncStatus: 'online' | 'syncing' | 'offline' =
    !isBrowserOnline
      ? 'offline'
      : isFlushingQueue
        ? 'syncing'
        : cloudSyncActive
          ? 'online'
          : 'online';

  const canDrinksMenu = hasPermission(currentStaff, 'drinks_menu');
  const canFoodMenu = hasPermission(currentStaff, 'food_menu');

  const isHousekeepingOnly =
    hasPermission(currentStaff, 'housekeeping') && !hasPermission(currentStaff, 'bnb_rooms');
  const isBarOnly =
    hasPermission(currentStaff, 'bar_bumper') && !hasPermission(currentStaff, 'kitchen_bumper');
  const inventoryRoleMode: InventoryRoleMode = hasPermission(currentStaff, 'admin_security')
    ? 'admin'
    : hasPermission(currentStaff, 'buyer_ordering')
      ? 'buyer'
      : hasPermission(currentStaff, 'receiving_goods')
        ? 'receiving'
        : hasAnyPermission(currentStaff, ['bar_stock', 'bar_bumper'])
          ? 'barman'
          : hasAnyPermission(currentStaff, ['kitchen_stock', 'kitchen_bumper'])
            ? 'chef'
            : 'admin';

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    mobileLabel: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
    visible: boolean;
  }> = [
    {
      id: 'register',
      label: isBarTill ? 'Bar Till' : 'Menu & Till',
      mobileLabel: isBarTill ? 'Bar Till' : 'Till',
      icon: Store,
      visible: canRegister,
    },
    {
      id: 'menu',
      label: canDrinksMenu && !canFoodMenu ? 'Drinks Menu' : 'Food Menu',
      mobileLabel: 'Menu',
      icon: UtensilsCrossed,
      visible: canMenuTab && !canAdmin,
    },
    {
      id: 'tables',
      label: 'Table Map',
      mobileLabel: 'Tables',
      icon: MapPin,
      badge: confirmedBookings.length || undefined,
      visible: canTables,
    },
    {
      id: 'bnb',
      label: isHousekeepingOnly ? 'Housekeeping' : 'BNB Rooms',
      mobileLabel: isHousekeepingOnly ? 'Clean' : 'BNB',
      icon: BedDouble,
      visible: canBnb,
    },
    {
      id: 'delivery',
      label:
        hasPermission(currentStaff, 'delivery_assigned') &&
        !hasPermission(currentStaff, 'delivery_all')
          ? 'My Deliveries'
          : 'Delivery',
      mobileLabel: 'Delivery',
      icon: Truck,
      badge: pendingDeliveriesCount || undefined,
      visible: canDelivery,
    },
    {
      id: 'kitchen',
      label: isBarOnly ? 'Bar Bumper' : 'Kitchen',
      mobileLabel: isBarOnly ? 'Bar' : 'Kitchen',
      icon: ChefHat,
      badge: preparingCount || undefined,
      visible: canKitchen,
    },
    {
      id: 'inventory',
      label:
        inventoryRoleMode === 'receiving'
          ? 'Receiving'
          : inventoryRoleMode === 'buyer'
            ? 'Buyer Stock'
            : inventoryRoleMode === 'barman'
              ? 'Bar Stock'
              : inventoryRoleMode === 'chef'
                ? 'Kitchen Stock'
                : 'GRV Stock',
      mobileLabel: 'Stock',
      icon: Package,
      badge: lowStockIngredients.length || undefined,
      visible: canInventory,
    },
    { id: 'qrmenu', label: 'QR Menu', mobileLabel: 'QR Menu', icon: QrCode, visible: canQrMenu },
    {
      id: 'staff',
      label: hasPermission(currentStaff, 'admin_security') ? 'Staff & Clock' : 'HR Management',
      mobileLabel: hasPermission(currentStaff, 'admin_security') ? 'Staff' : 'HR',
      icon: Users,
      visible: canStaff,
    },
    { id: 'admin', label: 'Settings', mobileLabel: 'Settings', icon: Settings, visible: canAdmin },
  ];

  const userDisplayLabel =
    currentStaff.role === 'Admin' && currentStaff.name.trim().toLowerCase() === 'admin'
      ? 'Admin'
      : currentStaff.title
        ? `${currentStaff.name} - ${currentStaff.title}`
        : `${currentStaff.name} - ${currentStaff.role}`;

  return (
    <div className="min-h-screen bg-[#0B3D2E] text-[#F5EEDD] flex flex-col">
      {/* Top Green Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#072A1F] text-[#F5EEDD] border-b border-[#C9A227]/35 shadow-sm">
        <div className="max-w-[1480px] mx-auto px-3 sm:px-5 h-16 flex items-center justify-between gap-2">
          {/* Top-Left Brand: Gold Serif NPS + Small SUMMERBREEZE */}
          <button
            type="button"
            onClick={() => setActiveTab(getDefaultTabForStaff(currentStaff))}
            className="flex flex-col items-start leading-none text-left shrink-0 pr-2"
          >
            <span className="font-serif-brand text-2xl font-bold tracking-wider text-[#C9A227]">
              NPS
            </span>
            <span className="text-[9px] font-semibold tracking-[0.22em] text-[#F5EEDD] uppercase mt-0.5">
              SUMMERBREEZE
            </span>
          </button>

          {/* 9 Desktop Navigation Tabs */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-0.5 xl:gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0"
          >
            {navItems
              .filter((item) => item.visible)
              .map((item) => {
                const active = effectiveTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`min-h-[38px] px-2 xl:px-2.5 py-1.5 rounded-lg text-[11px] xl:text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#C9A227] text-[#0B3D2E] font-bold shadow-xs'
                        : 'text-[#F5EEDD]/85 hover:bg-[#0B3D2E] hover:text-[#C9A227]'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] font-bold tabular-nums ${
                          active
                            ? 'bg-[#0B3D2E] text-[#C9A227]'
                            : 'bg-[#C9A227]/20 text-[#C9A227]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
          </nav>

          {/* Right Utilities: PWA Install + Sync Status + Reports + Notification Bell + User Pill */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
            <PWAInstallButton compact />
            {/* Compact ONLINE / OFFLINE Status Pill */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setSyncPopoverOpen((v) => !v);
                  setNotificationsOpen(false);
                  setUserMenuOpen(false);
                }}
                title="Connection & Sync Status"
                className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-[10px] font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  !isBrowserOnline
                    ? 'bg-amber-950/85 border-amber-400/80 text-amber-200 hover:bg-amber-900/80'
                    : syncStatus === 'syncing'
                      ? 'bg-[#0B3D2E] border-[#C9A227] text-[#C9A227]'
                      : 'bg-[#0B3D2E] border-emerald-400/60 text-emerald-200 hover:bg-[#114D3A]'
                }`}
              >
                {syncStatus === 'syncing' ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : isBrowserOnline ? (
                  <Cloud className="w-3 h-3 text-emerald-300" />
                ) : (
                  <CloudOff className="w-3 h-3 text-amber-300" />
                )}
                <span>
                  {!isBrowserOnline
                    ? `OFFLINE${pendingOrdersCount + centralQueueCount > 0 ? ` (${pendingOrdersCount + centralQueueCount})` : ''}`
                    : syncStatus === 'syncing'
                      ? `SYNCING (${pendingQueueCount + centralQueueCount})`
                      : `ONLINE${pendingOrdersCount + centralQueueCount > 0 ? ` · ${pendingOrdersCount + centralQueueCount} Pending` : ''}`}
                </span>
              </button>

              {syncPopoverOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-2xl shadow-2xl overflow-hidden z-50 p-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">Connection &amp; Local Server</span>
                    <button
                      type="button"
                      onClick={() => setSyncPopoverOpen(false)}
                      className="text-[#4A5D54] hover:text-[#0B3D2E]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white border border-[#D4C8AA] space-y-1 text-[11px]">
                    <p>
                      <strong>Network:</strong>{' '}
                      {!isBrowserOnline
                        ? 'OFFLINE — Selling & saving locally (IndexedDB)'
                        : serverHealth?.databaseReady
                          ? 'ONLINE (Local PostgreSQL + IndexedDB)'
                          : cloudSyncActive
                            ? 'ONLINE (Cloud + Local IndexedDB)'
                            : 'ONLINE (Local Server + IndexedDB)'}
                    </p>
                    {serverHealth?.environmentLabel && (
                      <p>
                        <strong>Environment:</strong> {serverHealth.environmentLabel}
                      </p>
                    )}
                    <p>
                      <strong>Real-Time Socket.IO:</strong>{' '}
                      {socketConnected ? 'Connected' : 'Reconnecting / Polling'}
                    </p>
                    <p>
                      <strong>Device Role:</strong> {deviceRole || 'Not configured'}
                    </p>
                    <p>
                      <strong>Device:</strong> {deviceConfig.deviceName} (
                      {getDeviceModeMeta(deviceConfig.mode).shortLabel})
                    </p>
                    <p>
                      <strong>Pending Orders:</strong> {pendingOrdersCount} · Queue:{' '}
                      {pendingQueueCount + centralQueueCount}
                    </p>
                    {serverHealth?.lanUrls && serverHealth.lanUrls.length > 0 && (
                      <p className="font-mono text-[10px] text-[#0B3D2E] break-all">
                        LAN: {serverHealth.lanUrls[0]}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!isBrowserOnline || isFlushingQueue}
                    onClick={() => void handleFlushOfflineQueue()}
                    className="w-full min-h-[36px] rounded-xl bg-[#0B3D2E] disabled:opacity-50 text-[#C9A227] font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isFlushingQueue ? 'animate-spin' : ''}`}
                    />
                    Sync Now
                  </button>
                </div>
              )}
            </div>

            {/* Reports Quick Link for Manager / Admin */}
            {canReports && (
              <button
                type="button"
                onClick={() => setActiveTab('orders')}
                title="Sales, Delivery & GRV Reports"
                className={`hidden sm:inline-flex min-h-[36px] px-2.5 py-1.5 rounded-xl border text-[11px] font-bold items-center gap-1 transition-colors whitespace-nowrap ${
                  effectiveTab === 'orders'
                    ? 'bg-[#C9A227] border-[#C9A227] text-[#0B3D2E]'
                    : 'bg-[#0B3D2E] border-[#C9A227]/45 text-[#C9A227] hover:bg-[#114D3A]'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Reports</span>
              </button>
            )}

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => {
                  setNotificationsOpen((v) => !v);
                  setUserMenuOpen(false);
                }}
                className="relative min-h-[38px] min-w-[38px] rounded-xl border border-[#C9A227]/45 bg-[#0B3D2E] hover:bg-[#114D3A] text-[#C9A227] flex items-center justify-center transition-colors"
              >
                <Bell className="w-4 h-4" />
                {totalNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white font-mono text-[10px] font-extrabold flex items-center justify-center">
                    {totalNotificationsCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-2xl shadow-2xl overflow-hidden z-50">
                  <div className="px-4 py-3 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
                    <span className="text-xs font-bold text-[#C9A227]">
                      Live Store Alerts ({totalNotificationsCount})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      className="text-[#F5EEDD]/80 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="p-3 space-y-2 max-h-80 overflow-y-auto text-xs">
                    {pendingPinResetCount > 0 && canStaff && (
                      <button
                        type="button"
                        onClick={() => {
                          setNotificationsOpen(false);
                          setActiveTab('staff');
                        }}
                        className="w-full text-left p-2.5 rounded-xl bg-white border border-[#C9A227] hover:bg-[#FAF4E6]"
                      >
                        <p className="font-bold text-[#0B3D2E]">
                          {pendingPinResetCount} Staff PIN Reset Request(s)
                        </p>
                        <p className="text-[11px] text-[#4A5D54]">
                          Open Staff &amp; Clock to reset team PINs
                        </p>
                      </button>
                    )}
                    {confirmedBookings.length > 0 && canTables && (
                      <button
                        type="button"
                        onClick={() => {
                          setNotificationsOpen(false);
                          setActiveTab('tables');
                        }}
                        className="w-full text-left p-2.5 rounded-xl bg-white border border-[#D4C8AA] hover:border-[#C9A227]"
                      >
                        <p className="font-bold text-[#EA580C]">
                          {confirmedBookings.length} Confirmed Table Booking(s)
                        </p>
                        <p className="text-[11px] text-[#4A5D54]">
                          {confirmedBookings[0].tableNumber} · {confirmedBookings[0].customerName} at{' '}
                          {confirmedBookings[0].time}
                        </p>
                      </button>
                    )}
                    {pendingDeliveriesCount > 0 && canDelivery && (
                      <button
                        type="button"
                        onClick={() => {
                          setNotificationsOpen(false);
                          setActiveTab('delivery');
                        }}
                        className="w-full text-left p-2.5 rounded-xl bg-white border border-[#D4C8AA] hover:border-[#C9A227]"
                      >
                        <p className="font-bold text-[#2563EB]">
                          {pendingDeliveriesCount} Active Delivery Orders
                        </p>
                        <p className="text-[11px] text-[#4A5D54]">
                          Tap to manage delivery dispatches &amp; drivers
                        </p>
                      </button>
                    )}
                    {lowStockIngredients.length > 0 && canInventory && (
                      <button
                        type="button"
                        onClick={() => {
                          setNotificationsOpen(false);
                          setActiveTab('inventory');
                        }}
                        className="w-full text-left p-2.5 rounded-xl bg-white border border-[#D4C8AA] hover:border-[#C9A227]"
                      >
                        <p className="font-bold text-[#B42318]">
                          {lowStockIngredients.length} Low Stock Ingredient(s)
                        </p>
                        <p className="text-[11px] text-[#4A5D54]">
                          {lowStockIngredients.map((i) => i.name).join(', ')}
                        </p>
                      </button>
                    )}
                    {totalNotificationsCount === 0 && (
                      <p className="text-center py-4 text-[#4A5D54]">All systems clear.</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Staff & Quick Menu Pill */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((v) => !v);
                  setNotificationsOpen(false);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#C9A227] bg-[#0B3D2E] hover:bg-[#114D3A] text-[#F5EEDD] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span className="w-2 h-2 rounded-full bg-[#16A34A] shrink-0" />
                <span className="max-w-[155px] truncate text-[#C9A227]">
                  {userDisplayLabel}
                </span>
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-2xl shadow-2xl overflow-hidden z-50">
                  <div className="px-4 py-3 bg-[#0B3D2E] text-[#F5EEDD]">
                    <p className="text-xs font-bold text-[#C9A227]">{userDisplayLabel}</p>
                    <p className="text-[11px] text-[#F5EEDD]/80 flex items-center gap-1 mt-0.5">
                      <HardDrive className="w-3 h-3" />
                      {syncMode === 'usb_offline'
                        ? 'USB Offline Only'
                        : syncMode === 'cloud_hybrid'
                          ? 'Cloud + Offline Mode'
                          : 'Cloud Only Mode'}
                    </p>
                  </div>
                  <div className="p-2 space-y-1 text-xs font-semibold">
                    {canQrMenu && (
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setActiveTab('customer');
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-white text-left flex items-center gap-2"
                      >
                        <Monitor className="w-4 h-4 text-[#0B3D2E]" />
                        Customer Display Screen
                      </button>
                    )}
                    {canReports && (
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setActiveTab('orders');
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-white text-left flex items-center gap-2"
                      >
                        <BarChart3 className="w-4 h-4 text-[#0B3D2E]" />
                        Sales &amp; Delivery Reports
                      </button>
                    )}
                    {user ? (
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          void handleSignOut();
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-white text-left flex items-center gap-2"
                      >
                        <LogOut className="w-4 h-4 text-[#0B3D2E]" />
                        Sign Out Cloud ({user.displayName?.split(' ')[0] || 'Synced'})
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={authLoading}
                        onClick={() => {
                          setUserMenuOpen(false);
                          void handleSignIn();
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-white text-left flex items-center gap-2"
                      >
                        <Cloud className="w-4 h-4 text-[#0B3D2E]" />
                        {authLoading ? 'Connecting...' : 'Sign In to Sync Cloud'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleLockTerminal}
                      className="w-full px-3 py-2 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-left flex items-center gap-2 font-bold"
                    >
                      <Lock className="w-4 h-4" />
                      Lock Terminal / Switch PIN
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {liveEventToast && (
        <div
          role="status"
          className="bg-[#0B3D2E] border-b border-[#C9A227] text-[#F5EEDD] px-4 py-2 text-xs font-bold flex items-center justify-between max-w-[1480px] mx-auto w-full"
        >
          <span className="text-[#C9A227]">{liveEventToast}</span>
          <button
            type="button"
            onClick={() => setLiveEventToast('')}
            aria-label="Dismiss notification"
            className="p-1 text-[#F5EEDD]/80 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {authError && (
        <div className="bg-[#C9A227] text-[#0B3D2E] px-4 py-2 text-xs font-bold flex items-center justify-between max-w-[1480px] mx-auto w-full">
          <span>{authError}</span>
          <button
            type="button"
            onClick={() => setAuthError('')}
            aria-label="Dismiss error"
            className="p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* License Expiry / Grace / Lock Warnings (Admin & Manager ONLY) */}
      {isAdminOrManager &&
        licenseEval.isWarning &&
        (licenseEval.isBlocked || !licenseWarningDismissed) && (
          <div
            role="alert"
            className={`px-4 py-2.5 text-xs font-bold flex flex-wrap items-center justify-between gap-2 border-b ${
              licenseEval.isBlocked
                ? 'bg-red-700 text-white border-red-900'
                : licenseEval.isGrace
                  ? 'bg-amber-500 text-[#0B3D2E] border-amber-700'
                  : licenseEval.daysRemaining <= 1
                    ? 'bg-red-600 text-white border-red-800'
                    : licenseEval.daysRemaining <= 7
                      ? 'bg-orange-500 text-white border-orange-700'
                      : 'bg-[#C9A227] text-[#0B3D2E] border-[#9F7C17]'
            }`}
          >
            <span>
              {licenseEval.status === 'Suspended'
                ? 'License Suspended: New shifts are blocked. Back Office Reports remain available to view & export. All data is safe.'
                : licenseEval.status === 'Expired'
                  ? `License Expired (${Math.abs(licenseEval.daysRemaining)} days past expiry): New shifts blocked. Back Office Reports view/export only. All data is safe.`
                  : licenseEval.status === 'Grace'
                    ? `Grace Period (${licenseEval.graceDaysLeft} day(s) left before shift lock): License expired on ${license.expiryDate}. Full system working while you renew.`
                    : `License Expiring in ${licenseEval.daysRemaining} day${licenseEval.daysRemaining === 1 ? '' : 's'} (${license.expiryDate}) — please renew soon to keep all shifts active.`}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="min-h-[28px] px-2.5 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[11px] font-extrabold whitespace-nowrap inline-flex items-center">
                Contact {supportDetails.companyName}: {supportDetails.phone || supportDetails.email}
              </span>
              {!licenseEval.isBlocked && (
                <button
                  type="button"
                  onClick={() => setLicenseWarningDismissed(true)}
                  aria-label="Dismiss license warning"
                  className="p-0.5 hover:opacity-75"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

      {/* Main Content */}
      <main className={`flex-1 ${effectiveTab === 'register' ? 'pb-36 lg:pb-8' : 'pb-24 lg:pb-8'}`}>
        {adminBlockNotice && (
          <div className="max-w-[1480px] mx-auto px-3 sm:px-5 pt-3">
            <div className="p-3 rounded-xl bg-amber-100 border-2 border-amber-400 text-amber-950 text-xs font-bold flex items-center justify-between gap-2">
              <span>{adminBlockNotice}</span>
              <button
                type="button"
                onClick={() => setAdminBlockNotice('')}
                className="p-1 rounded hover:bg-amber-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        {effectiveTab === 'register' && canRegister && (
          <div className="max-w-[1480px] mx-auto px-3 sm:px-5 pt-4 flex items-start gap-5">
            {/* Left Side: Search, Stock Yes/No, Category Pills, Menu Food Cards */}
            <div className="flex-1 min-w-0 space-y-4">
              {/* Confirmed Bookings Strip */}
              {confirmedBookings.length > 0 && canTables && (
                <div className="p-3 rounded-2xl bg-[#F5EEDD] border border-[#C9A227] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[#EA580C] text-white flex items-center justify-center shrink-0">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#9A3412]">
                        {confirmedBookings.length} Table Booking(s) on Till (R 100,00 Deposit Credit Ready)
                      </p>
                      <p className="text-xs text-[#0B3D2E] truncate tabular-nums">
                        {confirmedBookings[0].tableNumber} ({confirmedBookings[0].area}) ·{' '}
                        {confirmedBookings[0].customerName} · {confirmedBookings[0].time}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleSeatBooking(confirmedBookings[0])}
                      className="min-h-[34px] px-3 py-1 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
                    >
                      Seat {confirmedBookings[0].tableNumber}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('tables')}
                      className="min-h-[34px] px-3 py-1 rounded-xl border border-[#D4C8AA] bg-white text-[#0B3D2E] text-xs font-bold"
                    >
                      Table Map
                    </button>
                  </div>
                </div>
              )}

              {/* Search Bar + Stock Yes/No Button */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#0B3D2E]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const q = searchQuery.trim().toLowerCase();
                        if (!q) return;
                        const exactBarcodeMatch = displayProducts.find(
                          (p) => p.barcode && p.barcode.trim().toLowerCase() === q
                        );
                        if (exactBarcodeMatch && exactBarcodeMatch.available) {
                          e.preventDefault();
                          handleAddToCart(exactBarcodeMatch);
                          setSearchQuery('');
                        }
                      }
                    }}
                    placeholder={
                      isBarTill
                        ? 'Search or scan barcode (cocktails, beer, wine, drinks)...'
                        : 'Search dishes or scan barcode (burgers, braai, hake, drinks)...'
                    }
                    aria-label={
                      isBarTill
                        ? 'Search cocktails and drinks'
                        : 'Search burgers, braai, hake, drinks'
                    }
                    className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#F5EEDD] border border-[#C9A227]/60 text-sm font-medium text-[#0B3D2E] placeholder:text-[#6D6552] focus:outline-none focus:border-[#C9A227] focus:ring-2 focus:ring-[#C9A227]/35"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setStockFilterInOnly((v) => !v)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                    stockFilterInOnly
                      ? 'bg-[#C9A227] border-[#C9A227] text-[#0B3D2E]'
                      : 'bg-[#F5EEDD] border-[#D4C8AA] text-[#0B3D2E]'
                  }`}
                >
                  <span>Stock: {stockFilterInOnly ? 'Yes' : 'No (Out)'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCustomerDisplayEnabled((v) => !v)}
                  title="Turn Customer Display ON or OFF"
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    customerDisplayEnabled
                      ? 'bg-[#16A34A] border-[#14532D] text-white'
                      : 'bg-[#F5EEDD] border-[#D4C8AA] text-[#0B3D2E]'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Customer Display: {customerDisplayEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              {/* Category Pills: All & Selected in Gold (#C9A227) */}
              <div
                role="tablist"
                aria-label="Menu categories"
                className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
              >
                {['All', ...tillCategories].map((category) => {
                  const active = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedCategory(category)}
                      className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                        active || category === 'All'
                          ? active
                            ? 'bg-[#C9A227] text-[#0B3D2E] shadow-xs ring-2 ring-[#F5EEDD]/40'
                            : 'bg-[#C9A227]/75 text-[#0B3D2E] hover:bg-[#C9A227]'
                          : 'bg-[#F5EEDD] border border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>

              {/* Food / Drink Cards Grid */}
              {filteredProducts.length === 0 ? (
                <div className="bg-[#F5EEDD] border border-[#C9A227] rounded-2xl py-12 px-6 text-center text-[#0B3D2E]">
                  <p className="text-sm font-bold">
                    {stockFilterInOnly
                      ? isBarTill
                        ? 'No matching cocktails or drinks found'
                        : 'No matching dishes found'
                      : isBarTill
                        ? 'No out-of-stock drinks'
                        : 'No out-of-stock dishes'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('All');
                      setStockFilterInOnly(true);
                    }}
                    className="mt-3 min-h-[40px] px-4 py-2 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
                  >
                    Reset Menu Filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      quantityInCart={cartQuantityMap.get(product.id) ?? 0}
                      portionsAvailable={portionsByProductId.get(product.id)}
                      viewOnly={!canOperateTill}
                      onAdd={handleAddToCart}
                      onDecrement={handleDecrement}
                      onAddWithOptions={handleAddToCartWithOptions}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Right Side Cream Panel: Current Order / Bar Till */}
            <aside
              aria-label="Current Order Register"
              className="hidden lg:flex flex-col w-[400px] xl:w-[420px] shrink-0 sticky top-[72px] h-[calc(100vh-84px)] max-h-[860px] bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl overflow-hidden shadow-xl"
            >
              <CartPanel
                cashierName={currentStaff.name}
                cart={cart}
                orderType={orderType}
                onOrderTypeChange={setOrderType}
                tableOrCustomer={tableOrCustomer}
                onTableOrCustomerChange={setTableOrCustomer}
                discountPercent={discountPercent}
                onDiscountPercentChange={setDiscountPercent}
                paymentMethod={paymentMethod}
                onPaymentMethodChange={setPaymentMethod}
                notes={notes}
                onNotesChange={setNotes}
                orderQuickChoices={orderQuickChoices}
                onOrderQuickChoicesChange={setOrderQuickChoices}
                roomServiceDetails={roomServiceDetails}
                onRoomServiceDetailsChange={setRoomServiceDetails}
                estimatedMinutes={effectiveTillEtaMinutes}
                autoEstimatedMinutes={computedQueueEta}
                manualEtaMinutes={manualEtaMinutes}
                onManualEtaChange={setManualEtaMinutes}
                onUpdateCartItemNote={handleUpdateCartItemNote}
                onUpdateOrderEta={(orderId, mins) => handleUpdateOrderEta(orderId, mins, currentStaff.name)}
                taxRate={taxRate}
                subtotal={subtotal}
                discountAmount={discountAmount}
                taxAmount={taxAmount}
                total={total}
                onIncrement={handleIncrement}
                onDecrement={handleDecrement}
                onRemoveItem={handleRemoveItem}
                onClearCart={handleClearCart}
                onCheckout={handleCheckout}
                isSubmitting={isSubmitting}
                onOpenReceipts={() => setReceiptsModalOpen(true)}
                tables={visibleTables}
                bookings={bookings}
                rooms={bnbRooms}
                canTakePayment={canOperateTill && (hasPermission(currentStaff, 'till_payment') || isBarTill)}
                canDelivery={canOperateDelivery && hasPermission(currentStaff, 'delivery_all')}
                barTillMode={isBarTill}
                readOnly={!canOperateTill}
                canOperateCashUp={canOperateCashUp}
                onBlockedAction={() => flashAdminBlock(VIEW_ONLY_BLOCK_MESSAGE)}
                openBarTabs={openBarTabs}
                onSettleBarTab={(orderId, method) => void handleSettleBarTab(orderId, method)}
                onOpenTableMap={() => setActiveTab('tables')}
                onSeatBooking={(bk) => {
                  if (!canCurrentAdminOperate('tables_areas', 'Seat Table Booking')) return;
                  void handleSeatBooking(bk);
                }}
                activeOpenTab={activeOpenTab}
                openTabs={openTabs}
                onAppendToOpenTab={(orderId, items, note, approved, stationMeta) => {
                  if (!canCurrentAdminOperate('till', 'Append to Tab')) return;
                  void handleAppendToOpenTab(orderId, items, note, approved, stationMeta);
                }}
                onUpdateOpenTab={(orderId, updates) => {
                  if (!canCurrentAdminOperate('till', 'Update Open Tab')) return;
                  void handleUpdateOpenTab(orderId, updates);
                }}
                onSelectOpenTabTarget={(ord) => {
                  setOrderType(ord.orderType);
                  setTableOrCustomer(ord.tableOrCustomer);
                  setActiveTab('register');
                }}
                maxTipPercent={maxTipPercent}
                isAdmin={hasPermission(currentStaff, 'admin_security')}
                onUpdateMaxTipPercent={setMaxTipPercent}
                waiters={waiters}
                activeBookingForTable={activeBookingForTable}
                displays={displays}
                customerDisplayEnabled={customerDisplayEnabled}
                onToggleCustomerDisplay={setCustomerDisplayEnabled}
                selectedCustomerDisplaySlug={selectedCustomerDisplaySlug}
                onChangeCustomerDisplaySlug={setSelectedCustomerDisplaySlug}
                customerDisplayStageMode={customerDisplayStageMode}
                onChangeCustomerDisplayStageMode={setCustomerDisplayStageMode}
                onOpenCustomerDisplayPreview={() =>
                  setPreviewDisplaySlug(selectedCustomerDisplaySlug || 'customer1')
                }
                onSelectedTipChange={setSyncedTipPercent}
                staffList={visibleStaffList}
                allOrders={orders}
                canViewCashUp={canViewCashUpFlag}
                initialSettlementMode={initialTillSettlementMode}
                onConsumeInitialSettlementMode={() => setInitialTillSettlementMode(null)}
                onHandoverTabs={(ids, toName, note) =>
                  void handleHandoverTabs(ids, toName, note)
                }
                onAddStaff={(member) => void handleAddStaff(member)}
                products={displayProducts}
                categories={tillCategories}
                selectedCategory={selectedCategory}
                onSelectCategory={(cat) => setSelectedCategory(cat)}
                onBackToMenu={() => {
                  setActiveTab('register');
                  setMobileCartOpen(false);
                }}
                currentStaffRole={currentStaff.role}
                onDiscountApproved={(pct, approvedBy, reason) => {
                  recordAuditLog({
                    actionType: 'discount',
                    summary: `Applied ${pct}% discount to ${tableOrCustomer || 'Walk-in'}${reason ? ` — ${reason}` : ''}`,
                    approvedBy,
                    amount: Number(((subtotal * pct) / 100).toFixed(2)),
                  });
                  if (approvedBy !== currentStaff.name) {
                    recordAuditLog({
                      actionType: 'override',
                      summary: `PIN override approved ${pct}% discount for ${currentStaff.name}`,
                      approvedBy,
                    });
                  }
                }}
              />
            </aside>
          </div>
        )}

        {effectiveTab === 'tables' && canTables && (
          <div className="space-y-0">
            <div className={!canOperateTables && !canManageTablesLayout ? 'opacity-95' : ''}>
              <TableMapView
                restaurantName={restaurantName}
                tables={visibleTables}
                bookings={bookings}
                orders={orders}
                staffList={visibleStaffList}
                currentStaffName={currentStaff.name}
                isStaffMode={true}
                canEditLayout={canManageTablesLayout && hasPermission(currentStaff, 'admin_security')}
                canEditTimeGuests={
                  (canOperateTables || canManageTablesLayout) &&
                  (hasPermission(currentStaff, 'admin_security') ||
                    currentStaff.role === 'Cashier' ||
                    currentStaff.role === 'Manager')
                }
                canCancelOrMoveBooking={canApproveTables && hasPermission(currentStaff, 'admin_security')}
                canAuthorizeRefunds={canApproveTables && (currentStaff.role === 'Admin' || currentStaff.role === 'Manager')}
                reservationPolicy={reservationPolicy}
                supportPhone={supportDetails.phone}
                onCreateUnifiedReservation={handleCreateUnifiedReservation}
                onLookupCancelReservation={handleCustomerCancelLookup}
                onVerifyReservationPayment={handleVerifyReservationPayment}
                onExtendBookingGrace={handleExtendBookingGrace}
                onUpdateBookingInternalNote={handleUpdateBookingInternalNote}
                onRecordReservationRefund={handleRecordReservationRefund}
                scannedTableCode={scannedTableCode}
                onClearScannedTable={() => {
                  setScannedTableCode(null);
                  window.history.replaceState({}, '', window.location.pathname);
                }}
                onAddTable={handleAddTable}
                onAddTables={handleAddTablesBatch}
                onUpdateTablePosition={handleUpdateTablePosition}
                onUpdateTableStatus={handleUpdateTableStatus}
                onDeleteTable={handleDeleteTable}
                onCreateBooking={handleCreateBooking}
                onUpdateBookingStatus={handleUpdateBookingStatus}
                onEditBooking={handleEditBooking}
                onStartOrderForTable={handleStartOrderForTable}
                onStartOrderForBooking={(bk, mode) => void handleStartOrderForBooking(bk, mode)}
                areas={areas}
                qrSettings={qrSettings}
                onUpdateQrSettings={(next) => {
                  if (!canCurrentAdminOperate('settings', 'Update QR Settings')) return;
                  setQrSettings(next);
                }}
                onAddArea={handleAddArea}
                onRenameArea={handleRenameArea}
                onDeleteArea={handleDeleteArea}
                onMoveArea={handleMoveArea}
                onReorderArea={handleReorderArea}
              />
            </div>
          </div>
        )}

        {effectiveTab === 'bnb' && canBnb && (
          <div className="bg-[#F5EEDD] min-h-[calc(100vh-110px)]">
            <div className={!canOperateBnb ? 'opacity-95' : ''}>
              <BnbRoomsView
                rooms={bnbRooms}
                orders={orders}
                canManageGuests={canOperateBnb && hasPermission(currentStaff, 'bnb_rooms')}
                canHousekeeping={canOperateBnb && hasPermission(currentStaff, 'housekeeping')}
                canAdminQr={canManageSettings && hasPermission(currentStaff, 'admin_security')}
                staffName={currentStaff.name}
                maxTipPercent={maxTipPercent}
                qrSettings={qrSettings}
                onUpdateQrSettings={(next) => {
                  if (!canCurrentAdminOperate('settings', 'Update QR Settings')) return;
                  setQrSettings(next);
                }}
                onAddRoom={handleAddRoom}
                onEditRoom={handleEditRoom}
                onDeleteRoom={handleDeleteRoom}
                onReorderRoom={handleReorderRoom}
                onBookRoom={handleBookRoom}
                onCheckInRoom={handleCheckInRoom}
                onCancelRoomBooking={handleCancelRoomBooking}
                onAddRoomCharge={handleAddRoomCharge}
                onUpdateRoomBill={handleUpdateRoomBill}
                onCheckOutRoom={handleCheckOutRoom}
                onMarkRoomClean={handleMarkRoomClean}
                onStartRoomServiceOrder={handleStartRoomServiceOrder}
                onUpdateHousekeeping={handleUpdateHousekeeping}
                onUpdateOrderEta={(orderId, mins) => handleUpdateOrderEta(orderId, mins, currentStaff.name)}
              />
            </div>
          </div>
        )}

        {effectiveTab === 'delivery' && canDelivery && (
          <div className="bg-[#F5EEDD] min-h-[calc(100vh-110px)]">
            <div className={!canOperateDelivery ? 'opacity-95' : ''}>
              <DeliveryView
                orders={orders}
                products={displayProducts}
                drivers={DEFAULT_DRIVERS}
                assignedDriverOnly={
                  hasPermission(currentStaff, 'delivery_assigned') &&
                  !hasPermission(currentStaff, 'delivery_all')
                }
                loggedInDriverName={currentStaff.name}
                onUpdateDeliveryStage={handleUpdateDeliveryStage}
                onAssignDriver={handleAssignDriver}
                onCreateDeliveryOrder={handleCreateDeliveryOrder}
                onUpdateOrderEta={(orderId, mins) => handleUpdateOrderEta(orderId, mins, currentStaff.name)}
              />
            </div>
          </div>
        )}

        {effectiveTab === 'kitchen' && canKitchen && (
          <div className="bg-[#F5EEDD] min-h-[calc(100vh-110px)]">
            <div className={!canOperateBar ? 'opacity-95' : ''}>
              <KitchenDisplayView
                orders={orders}
                products={displayProducts}
                canKitchen={canOperateBar && hasPermission(currentStaff, 'kitchen_bumper')}
                canBar={canOperateBar && hasPermission(currentStaff, 'bar_bumper')}
                canOpenTill={canRegister}
                staffName={currentStaff.name}
                onOrderReady={(orderId) => void handleUpdateOrderStatus(orderId, 'Completed')}
                onUpdateKitchenStage={handleUpdateKitchenStage}
                onUpdateOrderEta={(orderId, mins) => handleUpdateOrderEta(orderId, mins, currentStaff.name)}
                onSwitchToCashier={() => setActiveTab('register')}
              />
            </div>
          </div>
        )}

        {effectiveTab === 'menu' && canMenuTab && (
          <div className="bg-[#F5EEDD] min-h-[calc(100vh-110px)]">
            <MenuManagerView
              menuScope={canDrinksMenu && !canFoodMenu ? 'drinks' : 'food'}
              products={displayProducts}
              categories={categories}
              restaurantName={restaurantName}
              taxRate={taxRate}
              onOpenRecipesTab={canInventory ? () => setActiveTab('inventory') : undefined}
              onUpdateRestaurantName={handleUpdateRestaurantName}
              onUpdateTaxRate={handleUpdateTaxRate}
              onToggleAvailability={handleToggleAvailability}
              onAddProduct={handleAddProduct}
              onUpdateProduct={handleUpdateProduct}
              onDeleteProduct={handleDeleteProduct}
              onAddCategory={handleAddCategory}
              onDeleteCategory={handleDeleteCategory}
              onRestoreExampleMenu={handleRestoreExampleMenu}
            />
          </div>
        )}

        {effectiveTab === 'inventory' && canInventory && (
          <div className="bg-[#F5EEDD] min-h-[calc(100vh-110px)]">
            <div className={!canManageStock ? 'opacity-95' : ''}>
              <InventoryView
                products={displayProducts}
                suppliers={visibleSuppliers}
                ingredients={visibleIngredients}
                recipes={visibleRecipes}
                grvs={grvs}
                goodsReturns={goodsReturns}
                stockRequests={stockRequests}
                wastageEntries={wastageEntries}
                inventoryRoleMode={inventoryRoleMode}
                staffName={currentStaff.name}
                onAddSupplier={handleAddSupplier}
                onUpdateSupplier={handleUpdateSupplier}
                onDeleteSupplier={handleDeleteSupplier}
                onAddIngredient={handleAddIngredient}
                onUpdateIngredient={handleUpdateIngredient}
                onDeleteIngredient={handleDeleteIngredient}
                onSaveRecipe={handleSaveRecipe}
                onDeleteRecipe={handleDeleteRecipe}
                onRecordGrv={handleRecordGrv}
                onRecordGoodsReturn={handleRecordGoodsReturn}
                onAddStockRequest={handleAddStockRequest}
                onUpdateStockRequestStatus={handleUpdateStockRequestStatus}
                onRecordWastage={handleRecordWastage}
                onQuickAdjustStock={handleQuickAdjustIngredientStock}
              />
            </div>
          </div>
        )}

        {effectiveTab === 'qrmenu' && canQrMenu && (
          <div className="bg-[#F5EEDD] min-h-[calc(100vh-110px)]">
            <QrMenuView
              products={displayProducts}
              tables={visibleTables}
              areas={areas}
              rooms={bnbRooms}
              orders={orders}
              taxRate={taxRate}
              settings={qrSettings}
              rememberedOrders={rememberedQrOrders}
              recipes={visibleRecipes}
              ingredients={visibleIngredients}
              specials={specials}
              maxTipPercent={maxTipPercent}
              initialTableCode={scannedTableCode}
              initialRoomCode={scannedRoomCode}
              isCustomerStandalone={false}
              canAdminQr={canManageSettings && canManagePricing && hasPermission(currentStaff, 'admin_security')}
              bookings={bookings}
              reservationPolicy={reservationPolicy}
              supportPhone={supportDetails.phone}
              restaurantName={restaurantName}
              onCreateUnifiedReservation={handleCreateUnifiedReservation}
              onLookupCancelReservation={handleCustomerCancelLookup}
              onVerifyReservationPayment={handleVerifyReservationPayment}
              onUpdateSettings={setQrSettings}
              onSubmitQrOrder={handleSubmitQrOrder}
              onSubmitFeedback={handleSubmitFeedback}
              onRequestBill={async (orderId, _orderNumber, tableLabel) => {
                const matchedTbl = tableLabel.split('·')[0].trim();
                setTables((prev) =>
                  prev.map((t) =>
                    t.activeOrderId === orderId ||
                    t.tableNumber.toLowerCase() === matchedTbl.toLowerCase()
                      ? { ...t, status: 'Pending Payment' }
                      : t
                  )
                );
                if (serverHealth?.databaseReady) {
                  return centralRequestQrBill(orderId);
                }
                return { ok: true };
              }}
            />
          </div>
        )}

        {effectiveTab === 'orders' && canReports && (
          <div className="bg-[#F5EEDD] min-h-[calc(100vh-110px)]">
            <OrdersView
              orders={orders}
              products={displayProducts}
              ingredients={visibleIngredients}
              suppliers={visibleSuppliers}
              grvs={grvs}
              wastageEntries={wastageEntries}
              feedbackEntries={feedbackEntries}
              staffList={visibleStaffList}
              rooms={bnbRooms}
              currentStaffName={currentStaff.name}
              currentStaffRole={currentStaff.role}
              isAdmin={hasAnyPermission(currentStaff, ['admin_security', 'hr_management']) || currentStaff.role === 'Manager'}
              onHandoverTabs={(ids, toName, note) =>
                void handleHandoverTabs(ids, toName, note)
              }
              onAddStaff={(member) => void handleAddStaff(member)}
              cashUpRecords={cashUpRecords}
              lockedDays={lockedDays}
              canViewCashUp={canViewCashUpFlag}
              canOperateCashUp={canOperateCashUp}
              onBlockedCashUp={() => flashAdminBlock(VIEW_ONLY_BLOCK_MESSAGE)}
              onSaveCashUpRecord={(rec) => {
                if (!canCurrentAdminOperate('cash_up', 'Save Cash-Up')) return;
                const withSyncMeta: CashUpSubmission = {
                  ...rec,
                  id: rec.id || generateUniqueId('cashup'),
                  syncStatus:
                    cloudSyncActive && user && isBrowserOnline ? 'Synced' : 'Pending',
                };
                setCashUpRecords((prev) => [
                  withSyncMeta,
                  ...prev.filter((r) => r.id !== withSyncMeta.id),
                ]);
                if (serverHealth?.databaseReady || getCentralBearerToken()) {
                  void centralMutateOrQueue({
                    idempotencyKey: `cashup_${withSyncMeta.id}`,
                    method: 'POST',
                    path: '/cashups',
                    body: withSyncMeta,
                  });
                }
                const docId = sanitizeFirestoreId(withSyncMeta.id);
                const exists = firestoreCashUpIdsRef.current.has(docId);
                firestoreCashUpIdsRef.current.add(docId);
                const payloadJson = JSON.stringify(withSyncMeta).slice(0, 16000);
                void queueOrWrite(
                  'cashUps',
                  docId,
                  exists ? 'update' : 'set',
                  exists
                    ? { status: withSyncMeta.status, payloadJson }
                    : {
                        businessDate: withSyncMeta.businessDate.slice(0, 16),
                        department: withSyncMeta.department,
                        staffName: withSyncMeta.staffName.slice(0, 80),
                        status: withSyncMeta.status,
                        payloadJson,
                      }
                );
                recordAuditLog({
                  actionType: 'cash_up',
                  summary: `${rec.status === 'Cleared' ? 'Cleared' : 'Submitted'} ${rec.department} cash-up for ${rec.staffName} (${rec.shiftLabel})`,
                  approvedBy: rec.clearedBy,
                  amount: rec.counted.cash + rec.counted.card + rec.counted.eft + rec.counted.room,
                });
              }}
              onLockDay={(lock) => {
                if (!canCurrentAdminOperate('cash_up', 'End Day Lock')) return;
                setLockedDays((prev) => [
                  lock,
                  ...prev.filter((d) => d.businessDate !== lock.businessDate),
                ]);
                const dateDocId = sanitizeFirestoreId(`day_${lock.businessDate}`);
                void queueOrWrite('lockedDays', dateDocId, 'set', {
                  businessDate: lock.businessDate.slice(0, 16),
                  lockedBy: lock.lockedBy.slice(0, 80),
                  payloadJson: JSON.stringify(lock).slice(0, 4000),
                });
                recordAuditLog({
                  actionType: 'cash_up',
                  summary: `End Day locked for ${lock.businessDate} by ${lock.lockedBy}`,
                  approvedBy: lock.lockedBy,
                  amount: lock.grandTotal.revenue,
                });
              }}
              onUpdateStatus={handleUpdateOrderStatus}
              onSelectReceipt={(order) => setActiveReceipt(order)}
            />
          </div>
        )}

        {effectiveTab === 'staff' && canStaff && (
          <div className="bg-[#F5EEDD] min-h-[calc(100vh-110px)]">
            <div className={!canManageStaff ? 'opacity-95' : ''}>
              <StaffManagerView
                staffList={visibleStaffList}
                currentStaffId={currentStaff.id}
                currentStaffName={currentStaff.name}
                canManageUsers={canManageStaff && hasPermission(currentStaff, 'admin_security')}
                canEmployStaff={canManageStaff && hasAnyPermission(currentStaff, ['hr_management', 'admin_security'])}
                clockEntries={clockEntries}
                rosterShifts={rosterShifts}
                contracts={contracts}
                leaveRequests={leaveRequests}
                grievances={grievances}
                warnings={warnings}
                payrollRecords={payrollRecords}
                orders={orders}
                feedbackEntries={feedbackEntries}
                pinResetRequests={pinResetRequests}
                onResolvePinReset={handleResolvePinReset}
                onDismissPinReset={handleDismissPinReset}
                onClockToggle={handleClockToggle}
                onRecordClockOvertime={handleRecordClockOvertime}
                onAddRosterShift={handleAddRosterShift}
                onDeleteRosterShift={handleDeleteRosterShift}
                onAddStaff={handleAddStaff}
                onUpdateStaff={handleUpdateStaff}
                onDeleteStaff={handleDeleteStaff}
                onResetDemoUsers={handleResetDemoUsers}
                onSaveContract={handleSaveContract}
                onDeleteContract={handleDeleteContract}
                onAddLeaveRequest={handleAddLeaveRequest}
                onUpdateLeaveStatus={handleUpdateLeaveStatus}
                onAddGrievance={handleAddGrievance}
                onUpdateGrievance={handleUpdateGrievance}
                onAddWarning={handleAddWarning}
                onUpdateWarningStatus={handleUpdateWarningStatus}
                onSavePayroll={handleSavePayroll}
                onMarkPayrollPaid={handleMarkPayrollPaid}
              />
            </div>
          </div>
        )}

        {effectiveTab === 'admin' && canAdmin && (
          <div className="bg-[#F5EEDD] min-h-[calc(100vh-110px)]">
            <div className="bg-[#0B3D2E] border-b border-[#C9A227]/35 px-4 sm:px-6 py-2 flex items-center gap-1.5 overflow-x-auto">
              {(
                [
                  { id: 'staff', label: 'Staff / Roles' },
                  { id: 'reservations', label: 'Reservations Policy' },
                  { id: 'devices', label: 'Device Setup' },
                  { id: 'backup', label: 'Backup / Export' },
                  { id: 'support', label: 'Support Details' },
                  { id: 'autolock', label: 'Auto-Lock' },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setAdminSubTab(sub.id)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                    adminSubTab === sub.id
                      ? 'bg-[#C9A227] text-[#0B3D2E]'
                      : 'text-[#F5EEDD]/85 hover:bg-[#114D3A]'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {adminSubTab === 'staff' && (
              <StaffManagerView
                staffList={visibleStaffList}
                currentStaffId={currentStaff.id}
                currentStaffName={currentStaff.name}
                canManageUsers={hasPermission(currentStaff, 'admin_security')}
                canEmployStaff={hasAnyPermission(currentStaff, ['hr_management', 'admin_security'])}
                clockEntries={clockEntries}
                rosterShifts={rosterShifts}
                contracts={contracts}
                leaveRequests={leaveRequests}
                grievances={grievances}
                warnings={warnings}
                payrollRecords={payrollRecords}
                orders={orders}
                feedbackEntries={feedbackEntries}
                pinResetRequests={pinResetRequests}
                onResolvePinReset={handleResolvePinReset}
                onDismissPinReset={handleDismissPinReset}
                onClockToggle={handleClockToggle}
                onRecordClockOvertime={handleRecordClockOvertime}
                onAddRosterShift={handleAddRosterShift}
                onDeleteRosterShift={handleDeleteRosterShift}
                onAddStaff={handleAddStaff}
                onUpdateStaff={handleUpdateStaff}
                onDeleteStaff={handleDeleteStaff}
                onResetDemoUsers={handleResetDemoUsers}
                onSaveContract={handleSaveContract}
                onDeleteContract={handleDeleteContract}
                onAddLeaveRequest={handleAddLeaveRequest}
                onUpdateLeaveStatus={handleUpdateLeaveStatus}
                onAddGrievance={handleAddGrievance}
                onUpdateGrievance={handleUpdateGrievance}
                onAddWarning={handleAddWarning}
                onUpdateWarningStatus={handleUpdateWarningStatus}
                onSavePayroll={handleSavePayroll}
                onMarkPayrollPaid={handleMarkPayrollPaid}
              />
            )}

            {adminSubTab === 'devices' && (
              <AdminAccessPanel
                section="devices"
                currentStaff={currentStaff}
                staffList={visibleStaffList}
                deviceConfig={deviceConfig}
                connectedDevices={connectedDevices}
                activeSessions={activeSessions}
                auditLogs={auditLogs}
                cloudConnected={Boolean(cloudSyncActive && user)}
                cloudUserEmail={user?.email}
                syncStatus={syncStatus}
                pendingQueueCount={pendingQueueCount}
                onSyncNow={() => void handleFlushOfflineQueue()}
                onUpdateDeviceConfig={(next) => {
                  if (!canCurrentAdminOperate('settings', 'Save Device Setup')) return;
                  handleSaveDeviceConfig(next);
                }}
                onForceSignOutSession={(staffId, staffName) => {
                  if (!canCurrentAdminOperate('settings', 'Force Sign Out')) return;
                  handleForceSignOutSession(staffId, staffName);
                }}
                onDeleteDevice={(deviceId) => {
                  if (!canCurrentAdminOperate('settings', 'Delete Device')) return;
                  handleDeleteDevice(deviceId);
                }}
              />
            )}

            {adminSubTab === 'backup' && (
              <SettingsBackupPanel
                orderCount={orders.length}
                productCount={displayProducts.length}
                roomCount={bnbRooms.length}
                onExportBackup={handleExportUsbBackup}
                onOpenReports={() => setActiveTab('orders')}
              />
            )}

            {adminSubTab === 'support' && (
              <SettingsSupportPanel supportDetails={supportDetails} readOnly />
            )}

            {adminSubTab === 'reservations' && (
              <ReservationPolicyPanel
                policy={reservationPolicy}
                canEdit={canManageSettings && canManagePricing && (currentStaff.role === 'Admin' || currentStaff.role === 'Manager')}
                actorName={currentStaff.name}
                onSavePolicy={handleSaveReservationPolicy}
              />
            )}

            {adminSubTab === 'autolock' && (
              <SettingsAutoLockPanel
                autoLockSettings={autoLockSettings}
                currentDeviceKey={currentAutoLockDeviceKey}
                onSave={handleSaveAutoLockSettings}
              />
            )}
          </div>
        )}
      </main>

      {/* Required Footer */}
      <footer className="hidden lg:block py-3 px-6 bg-[#072A1F] border-t border-[#C9A227]/30 text-center text-xs font-medium text-[#C9A227]">
        NPS SUMMERBREEZE - 7, 11th Avenue, Summerstrand, Gqeberha
      </footer>

      {/* Mobile Sticky Quick Order Bar on Menu & Till Screen */}
      {effectiveTab === 'register' && canRegister && (
        <div className="lg:hidden fixed bottom-16 left-0 right-0 z-20 bg-[#FAF4E6] border-t-2 border-[#C9A227] px-3 py-2 shadow-xl flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="flex-1 min-w-0 text-left flex items-center gap-2"
          >
            <div className="w-8 h-8 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center font-extrabold text-xs shrink-0 font-mono">
              {cartItemCount > 0
                ? cartItemCount
                : activeOpenTab
                  ? activeOpenTab.items.reduce((s, i) => s + i.quantity, 0)
                  : 0}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0B3D2E] truncate">
                {tableOrCustomer || (isBarTill ? 'Bar Counter' : 'No Table Selected')}
                {activeOpenTab ? ` · Tab #${activeOpenTab.orderNumber}` : ''}
              </p>
              <p className="text-xs font-mono font-extrabold text-[#0B3D2E] tabular-nums">
                {cartItemCount > 0
                  ? formatRandComma(total)
                  : activeOpenTab
                    ? formatRandComma(activeOpenTab.balanceDue ?? activeOpenTab.total)
                    : 'R 0,00'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold whitespace-nowrap"
            >
              {cartItemCount > 0 ? 'Send Order' : 'View Tab'}
            </button>
            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#C9A227] text-[#0B3D2E] text-xs font-extrabold whitespace-nowrap shadow-xs"
            >
              Pay Bill
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation + Floating Cart Button */}
      <nav
        aria-label="Mobile navigation and cart"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-[#072A1F] border-t border-[#C9A227]/35 px-2 flex items-center justify-between gap-1.5"
      >
        <div className="flex items-center gap-0.5 flex-1 overflow-x-auto no-scrollbar">
          {navItems
            .filter((i) => i.visible)
            .map((item) => {
              const Icon = item.icon;
              const active = effectiveTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`min-w-[54px] shrink-0 min-h-[44px] flex flex-col items-center justify-center rounded-xl transition-colors ${
                    active ? 'text-[#C9A227] font-bold' : 'text-[#F5EEDD]/75'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] leading-none mt-1">{item.mobileLabel}</span>
                </button>
              );
            })}
        </div>

        {canRegister && (
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className={`min-h-[44px] px-3.5 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              cartItemCount > 0
                ? 'bg-[#C9A227] text-[#0B3D2E] shadow-sm'
                : 'bg-[#0B3D2E] border border-[#C9A227]/60 text-[#C9A227]'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="font-mono tabular-nums">
              {cartItemCount > 0 ? `${cartItemCount} · ${formatRandComma(total)}` : 'Order'}
            </span>
          </button>
        )}
      </nav>

      {/* Mobile Bottom Sheet Cart Drawer */}
      {mobileCartOpen && canRegister && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-[#072A1F]/70 backdrop-blur-xs flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile order cart"
        >
          <div className="flex-1" onClick={() => setMobileCartOpen(false)} />
          <div className="bg-[#F5EEDD] rounded-t-3xl h-[88vh] max-h-[88vh] overflow-hidden flex flex-col shadow-2xl">
            <div className="pt-2.5 pb-1 flex justify-center shrink-0 bg-[#0B3D2E]">
              <div className="w-10 h-1.5 rounded-full bg-[#C9A227]/70" />
            </div>
            <div className="flex-1 overflow-hidden">
              <CartPanel
                cashierName={currentStaff.name}
                cart={cart}
                orderType={orderType}
                onOrderTypeChange={setOrderType}
                tableOrCustomer={tableOrCustomer}
                onTableOrCustomerChange={setTableOrCustomer}
                discountPercent={discountPercent}
                onDiscountPercentChange={setDiscountPercent}
                paymentMethod={paymentMethod}
                onPaymentMethodChange={setPaymentMethod}
                notes={notes}
                onNotesChange={setNotes}
                orderQuickChoices={orderQuickChoices}
                onOrderQuickChoicesChange={setOrderQuickChoices}
                roomServiceDetails={roomServiceDetails}
                onRoomServiceDetailsChange={setRoomServiceDetails}
                estimatedMinutes={effectiveTillEtaMinutes}
                autoEstimatedMinutes={computedQueueEta}
                manualEtaMinutes={manualEtaMinutes}
                onManualEtaChange={setManualEtaMinutes}
                onUpdateCartItemNote={handleUpdateCartItemNote}
                onUpdateOrderEta={(orderId, mins) => handleUpdateOrderEta(orderId, mins, currentStaff.name)}
                taxRate={taxRate}
                subtotal={subtotal}
                discountAmount={discountAmount}
                taxAmount={taxAmount}
                total={total}
                onIncrement={handleIncrement}
                onDecrement={handleDecrement}
                onRemoveItem={handleRemoveItem}
                onClearCart={handleClearCart}
                onCheckout={handleCheckout}
                isSubmitting={isSubmitting}
                onOpenReceipts={() => {
                  setMobileCartOpen(false);
                  setReceiptsModalOpen(true);
                }}
                onCloseMobileDrawer={() => setMobileCartOpen(false)}
                tables={visibleTables}
                bookings={bookings}
                rooms={bnbRooms}
                canTakePayment={canOperateTill && (hasPermission(currentStaff, 'till_payment') || isBarTill)}
                canDelivery={canOperateDelivery && hasPermission(currentStaff, 'delivery_all')}
                barTillMode={isBarTill}
                readOnly={!canOperateTill}
                canOperateCashUp={canOperateCashUp}
                onBlockedAction={() => flashAdminBlock(VIEW_ONLY_BLOCK_MESSAGE)}
                openBarTabs={openBarTabs}
                onSettleBarTab={(orderId, method) => void handleSettleBarTab(orderId, method)}
                onOpenTableMap={() => {
                  setMobileCartOpen(false);
                  setActiveTab('tables');
                }}
                onSeatBooking={(bk) => {
                  if (!canCurrentAdminOperate('tables_areas', 'Seat Table Booking')) return;
                  setMobileCartOpen(false);
                  void handleSeatBooking(bk);
                }}
                activeOpenTab={activeOpenTab}
                openTabs={openTabs}
                onAppendToOpenTab={(orderId, items, note, approved, stationMeta) => {
                  if (!canCurrentAdminOperate('till', 'Append to Tab')) return;
                  void handleAppendToOpenTab(orderId, items, note, approved, stationMeta);
                }}
                onUpdateOpenTab={(orderId, updates) => {
                  if (!canCurrentAdminOperate('till', 'Update Open Tab')) return;
                  void handleUpdateOpenTab(orderId, updates);
                }}
                onSelectOpenTabTarget={(ord) => {
                  setOrderType(ord.orderType);
                  setTableOrCustomer(ord.tableOrCustomer);
                  setActiveTab('register');
                  setMobileCartOpen(true);
                }}
                maxTipPercent={maxTipPercent}
                isAdmin={hasPermission(currentStaff, 'admin_security')}
                onUpdateMaxTipPercent={setMaxTipPercent}
                waiters={waiters}
                activeBookingForTable={activeBookingForTable}
                displays={displays}
                customerDisplayEnabled={customerDisplayEnabled}
                onToggleCustomerDisplay={setCustomerDisplayEnabled}
                selectedCustomerDisplaySlug={selectedCustomerDisplaySlug}
                onChangeCustomerDisplaySlug={setSelectedCustomerDisplaySlug}
                customerDisplayStageMode={customerDisplayStageMode}
                onChangeCustomerDisplayStageMode={setCustomerDisplayStageMode}
                onOpenCustomerDisplayPreview={() => {
                  setMobileCartOpen(false);
                  setPreviewDisplaySlug(selectedCustomerDisplaySlug || 'customer1');
                }}
                onSelectedTipChange={setSyncedTipPercent}
                staffList={visibleStaffList}
                allOrders={orders}
                canViewCashUp={canViewCashUpFlag}
                initialSettlementMode={initialTillSettlementMode}
                onConsumeInitialSettlementMode={() => setInitialTillSettlementMode(null)}
                onHandoverTabs={(ids, toName, note) =>
                  void handleHandoverTabs(ids, toName, note)
                }
                onAddStaff={(member) => void handleAddStaff(member)}
                products={displayProducts}
                categories={tillCategories}
                selectedCategory={selectedCategory}
                onSelectCategory={(cat) => {
                  setSelectedCategory(cat);
                  setMobileCartOpen(false);
                }}
                onBackToMenu={() => {
                  setActiveTab('register');
                  setMobileCartOpen(false);
                }}
                currentStaffRole={currentStaff.role}
                onDiscountApproved={(pct, approvedBy, reason) => {
                  recordAuditLog({
                    actionType: 'discount',
                    summary: `Applied ${pct}% discount to ${tableOrCustomer || 'Walk-in'}${reason ? ` — ${reason}` : ''}`,
                    approvedBy,
                    amount: Number(((subtotal * pct) / 100).toFixed(2)),
                  });
                  if (approvedBy !== currentStaff.name) {
                    recordAuditLog({
                      actionType: 'override',
                      summary: `PIN override approved ${pct}% discount for ${currentStaff.name}`,
                      approvedBy,
                    });
                  }
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Receipts History Quick Modal (from Current Order -> Receipts) */}
      {receiptsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Recent Receipts"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-lg w-full max-h-[85vh] overflow-hidden flex flex-col shadow-2xl">
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-[#C9A227]" />
                <h2 className="text-base font-bold text-[#F5EEDD]">
                  Recent Receipts ({orders.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReceiptsModalOpen(false)}
                className="p-1.5 rounded-lg text-[#F5EEDD]/80 hover:bg-[#072A1F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto divide-y divide-[#DFD4BC] bg-white">
              {orders.slice(0, 20).map((ord) => (
                <div
                  key={ord.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0B3D2E] truncate">
                      #{ord.orderNumber} · {ord.tableOrCustomer}
                    </p>
                    <p className="text-xs text-[#4A5D54] truncate">
                      {ord.orderType} · {ord.paymentMethod} ·{' '}
                      {new Date(ord.createdAtIso).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                    <div className="flex items-center gap-1.5 mt-0.5 text-[10px]">
                      <span className="font-mono text-[#6B6352]">{ord.id}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold border ${
                          (ord.syncStatus ?? (ord.synced ? 'Synced' : 'Pending')) === 'Synced'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                            : 'bg-amber-50 border-amber-300 text-amber-800'
                        }`}
                      >
                        {ord.syncStatus ?? (ord.synced ? 'Synced' : 'Pending')}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-sm font-bold text-[#9F7C17] tabular-nums">
                      {formatRandComma(ord.total)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptsModalOpen(false);
                        setActiveReceipt(ord);
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
                    >
                      Reprint
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {canReports && (
              <div className="px-4 py-3 bg-[#FAF4E6] border-t border-[#D4C8AA] flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setReceiptsModalOpen(false);
                    setActiveTab('orders');
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#C9A227] text-[#0B3D2E] text-xs font-bold"
                >
                  View Full Sales Reports
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Receipt Modal */}
      <ReceiptModal
        order={activeReceipt}
        restaurantName={restaurantName}
        staffList={visibleStaffList}
        onSubmitFeedback={handleSubmitFeedback}
        onClose={() => setActiveReceipt(null)}
      />

      {/* Non-destructive Per-Device Auto-Lock Overlay */}
      {isScreenLocked && (
        <PinLockOverlay
          currentStaff={currentStaff}
          staffList={visibleStaffList}
          deviceLabel={
            AUTO_LOCK_DEVICES.find((d) => d.key === currentAutoLockDeviceKey)?.label ||
            deviceConfig.deviceName
          }
          lockSeconds={activeAutoLockSeconds}
          onUnlock={() => {
            setIsScreenLocked(false);
            triggerSplash('unlock');
          }}
          onSwitchUser={() => {
            setIsScreenLocked(false);
            handleLockTerminal();
          }}
        />
      )}

      {/* First-Installation Device Role Setup (asked once per device) */}
      {deviceRole === null && splashContext !== 'boot' && (
        <DeviceRoleModal
          onSelectRole={(selectedRole) => {
            saveLocalDeviceRole(selectedRole);
            setDeviceRole(selectedRole);
            recordAuditLog({
              actionType: 'device',
              summary: `First-install device role saved: ${selectedRole}`,
            });
          }}
        />
      )}

      {/* Full-screen Non-Skippable Splash after Login, Unlock, or Preview */}
      {splashContext !== null && (
        <SplashScreen
          key={splashRunId}
          durationSeconds={splashDurationSeconds}
          contextLabel={
            splashContext === 'login'
              ? `Signing in ${currentStaff.name} (${currentStaff.role})...`
              : splashContext === 'unlock'
                ? `Unlocking workspace for ${currentStaff.name}...`
                : undefined
          }
          onFinish={handleFinishSplash}
        />
      )}
    </div>
  );
}
