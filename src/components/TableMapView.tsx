import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Ban,
  Briefcase,
  Calendar,
  CalendarCheck,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Crosshair,
  Edit3,
  Eye,
  Flame,
  Lock,
  MapPin,
  Move,
  Pencil,
  Phone,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Store,
  Trash2,
  User,
  Users,
  Wine,
  X,
  ZoomOut,
} from 'lucide-react';
import {
  BookingStatus,
  FloorArea,
  FloorAreaConfig,
  OrderType,
  PosOrder,
  QrMenuSettings,
  ReservationPolicyConfig,
  RestaurantTable,
  SettlementMode,
  StaffMember,
  TableBooking,
  TableStatus,
} from '../types/pos';
import {
  DEFAULT_AREAS,
  findOpenSpotInArea,
  findSeparateAreaSlot,
  FLOOR_AREAS,
  resolveAreaFromCoordinates,
} from '../data/defaultTables';
import {
  checkTableDoubleBooking,
  getTodayDateString,
  isBookingBlocking,
  isBookingReserved,
  normalizeBookingStatus,
} from '../utils/bookingUtils';
import { isBookingLateForArrival } from '../utils/reservationPolicy';
import { formatRandComma } from '../utils/rand';
import { CustomerReservationFlow } from './CustomerReservationFlow';

interface TableMapViewProps {
  restaurantName: string;
  tables: RestaurantTable[];
  bookings: TableBooking[];
  orders: PosOrder[];
  staffList?: StaffMember[];
  currentStaffName?: string;
  isStaffMode: boolean;
  canEditLayout?: boolean;
  canEditTimeGuests?: boolean;
  canCancelOrMoveBooking?: boolean;
  scannedTableCode?: string | null;
  onExitCustomerMode?: () => void;
  onOpenStaffLogin?: () => void;
  onClearScannedTable?: () => void;
  onAddTable: (table: Omit<RestaurantTable, 'id'>) => void;
  onAddTables?: (newTables: Array<Omit<RestaurantTable, 'id'>>) => void;
  onUpdateTablePosition: (tableId: string, x: number, y: number, area: FloorArea) => void;
  onUpdateTableStatus: (
    tableId: string,
    status: TableStatus,
    extra?: {
      activeOrderTotal?: number;
      occupiedSinceIso?: string;
      seats?: number;
      photoUrl?: string;
      waiterName?: string;
      locationNote?: string;
      tableNumber?: string;
      area?: FloorArea;
    }
  ) => void;
  onDeleteTable: (tableId: string) => void;
  onCreateBooking: (
    booking: Omit<TableBooking, 'id' | 'status' | 'createdAtIso'>
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void;
  onUpdateBookingStatus: (
    bookingId: string,
    status: BookingStatus,
    extra?: { cancelReason?: string }
  ) => void;
  onEditBooking?: (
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
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void;
  onStartOrderForTable?: (
    tableNumber: string,
    orderType: OrderType,
    initialMode?: SettlementMode
  ) => void;
  onStartOrderForBooking?: (
    booking: TableBooking,
    initialMode?: SettlementMode
  ) => void;
  areas?: FloorAreaConfig[];
  qrSettings?: QrMenuSettings;
  onUpdateQrSettings?: (next: QrMenuSettings) => void;
  onAddArea?: (name: string, subtitle?: string) => void;
  onRenameArea?: (oldName: string, newName: string, newSubtitle?: string) => void;
  onDeleteArea?: (areaName: string, reassignToArea?: string) => void;
  onMoveArea?: (
    areaName: string,
    nextBounds: FloorAreaConfig['bounds'],
    deltaX: number,
    deltaY: number
  ) => void;
  onReorderArea?: (areaName: string, direction: 'left' | 'right') => void;
  onSaveDesignLayout?: (
    nextAreas: FloorAreaConfig[],
    nextTables: RestaurantTable[]
  ) => Promise<void> | void;
  reservationPolicy?: ReservationPolicyConfig;
  supportPhone?: string;
  canAuthorizeRefunds?: boolean;
  onCreateUnifiedReservation?: (
    booking: TableBooking
  ) => Promise<{ ok: boolean; error?: string; booking?: TableBooking }>;
  onLookupCancelReservation?: (params: {
    bookingId: string;
    referenceCode: string;
    reason: string;
  }) => Promise<{ ok: boolean; message: string }>;
  onVerifyReservationPayment?: (params: {
    bookingId: string;
    reference: string;
    providerPaymentId?: string;
    amountGross?: number;
  }) => Promise<void> | void;
  onExtendBookingGrace?: (bookingId: string, minutes: number) => void;
  onUpdateBookingInternalNote?: (bookingId: string, note: string) => void;
  onRecordReservationRefund?: (params: {
    bookingId: string;
    amount: number;
    decision: 'full_refund' | 'partial_refund' | 'forfeited' | 'waived' | 'credit_kept';
    reason: string;
  }) => void;
}

const ALL_STATUSES: TableStatus[] = [
  'Available',
  'Reserved',
  'Occupied',
  'Pending Payment',
  'Cleaning',
  'Out of Service',
];

const STATUS_META: Record<
  TableStatus,
  {
    label: string;
    bg: string;
    border: string;
    text: string;
    chair: string;
    dot: string;
  }
> = {
  Available: {
    label: 'Available',
    bg: 'bg-[#16A34A]',
    border: 'border-[#14532D]',
    text: 'text-white',
    chair: 'bg-[#22C55E]',
    dot: 'bg-[#16A34A]',
  },
  Reserved: {
    label: 'Reserved',
    bg: 'bg-[#EA580C]',
    border: 'border-[#9A3412]',
    text: 'text-white',
    chair: 'bg-[#F97316]',
    dot: 'bg-[#EA580C]',
  },
  Occupied: {
    label: 'Occupied',
    bg: 'bg-[#DC2626]',
    border: 'border-[#7F1D1D]',
    text: 'text-white',
    chair: 'bg-[#EF4444]',
    dot: 'bg-[#DC2626]',
  },
  'Pending Payment': {
    label: 'Pending Payment',
    bg: 'bg-[#EAB308]',
    border: 'border-[#A16207]',
    text: 'text-[#111A16]',
    chair: 'bg-[#FACC15]',
    dot: 'bg-[#EAB308]',
  },
  Cleaning: {
    label: 'Cleaning',
    bg: 'bg-[#2563EB]',
    border: 'border-[#1E3A8A]',
    text: 'text-white',
    chair: 'bg-[#60A5FA]',
    dot: 'bg-[#2563EB]',
  },
  'Out of Service': {
    label: 'Out of Service',
    bg: 'bg-[#111827]',
    border: 'border-[#000000]',
    text: 'text-white',
    chair: 'bg-[#4B5563]',
    dot: 'bg-[#111827]',
  },
};

function areaToOrderType(area: FloorArea): OrderType {
  const lower = area.toLowerCase();
  if (lower.includes('patio')) return 'Patio';
  if (lower.includes('takeaway') || lower.includes('counter')) return 'Takeaway';
  return 'In-Store';
}

function formatElapsedMinutes(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.max(1, Math.round(ms / 60000));
}

function buildTableQrUrl(tableNumber: string): string {
  if (typeof window === 'undefined') {
    return `?view=qrmenu&table=${encodeURIComponent(tableNumber)}`;
  }
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('view', 'qrmenu');
  url.searchParams.set('table', tableNumber);
  return url.toString();
}

function buildGeneralQrUrl(): string {
  if (typeof window === 'undefined') return '?view=qrmenu';
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('view', 'qrmenu');
  return url.toString();
}

async function compressTablePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 560;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('File read failed'));
    reader.readAsDataURL(file);
  });
}

export const TableMapView: React.FC<TableMapViewProps> = ({
  restaurantName,
  tables: tablesProp,
  bookings,
  orders,
  staffList = [],
  currentStaffName = 'Staff',
  isStaffMode,
  canEditLayout = false,
  canEditTimeGuests = false,
  canCancelOrMoveBooking = false,
  scannedTableCode,
  onExitCustomerMode,
  onOpenStaffLogin,
  onClearScannedTable,
  onAddTable,
  onAddTables,
  onUpdateTablePosition,
  onUpdateTableStatus,
  onDeleteTable,
  onCreateBooking,
  onUpdateBookingStatus,
  onEditBooking,
  onStartOrderForTable,
  onStartOrderForBooking,
  areas,
  qrSettings,
  onUpdateQrSettings,
  onAddArea,
  onRenameArea,
  onDeleteArea,
  onMoveArea,
  onReorderArea,
  onSaveDesignLayout,
  reservationPolicy,
  supportPhone,
  canAuthorizeRefunds = false,
  onCreateUnifiedReservation,
  onLookupCancelReservation,
  onVerifyReservationPayment,
  onExtendBookingGrace,
  onUpdateBookingInternalNote,
  onRecordReservationRefund,
}) => {
  const savedAreas = useMemo(
    () => (areas && areas.length > 0 ? areas : DEFAULT_AREAS),
    [areas]
  );
  const qrEnabled = qrSettings?.qrEnabled !== false;
  const globalQrMode = qrSettings?.distributionMode ?? 'per_table';

  const [customerPreview, setCustomerPreview] = useState(false);
  const effectiveCustomerMode = !isStaffMode || customerPreview;
  const canDesignLayout = isStaffMode && canEditLayout && !effectiveCustomerMode;
  const [designModeActive, setDesignModeActive] = useState(false);
  const adminDesignerActive = canDesignLayout && designModeActive;

  // Draft state for Area / Table / Seat Design Mode (Save persists; Cancel discards)
  const [draftAreas, setDraftAreas] = useState<FloorAreaConfig[]>(savedAreas);
  const [draftTables, setDraftTables] = useState<RestaurantTable[]>(tablesProp);
  const [savedDesignBanner, setSavedDesignBanner] = useState('');
  const [doneConfirmPrompt, setDoneConfirmPrompt] = useState(false);

  const activeAreas = designModeActive ? draftAreas : savedAreas;
  const tables = designModeActive ? draftTables : tablesProp;

  const designHasUnsavedChanges = useMemo(() => {
    if (!designModeActive) return false;
    return (
      JSON.stringify(draftAreas) !== JSON.stringify(savedAreas) ||
      JSON.stringify(draftTables) !== JSON.stringify(tablesProp)
    );
  }, [designModeActive, draftAreas, savedAreas, draftTables, tablesProp]);

  const maxAreaYMax = useMemo(
    () => Math.max(96, ...activeAreas.map((a) => a.bounds.yMax)),
    [activeAreas]
  );
  const canvasVirtualHeight = maxAreaYMax > 98 ? maxAreaYMax + 6 : 100;
  const canvasVirtualHeightRef = useRef(canvasVirtualHeight);
  canvasVirtualHeightRef.current = canvasVirtualHeight;

  const [mobileZoomFit, setMobileZoomFit] = useState(false);
  const [areaFocus, setAreaFocus] = useState<'All' | FloorArea>('All');

  // Admin layout drag & resize state (Staff mode tables are NOT movable)
  const [moveMode, setMoveMode] = useState(false);
  const [dragPositions, setDragPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const dragPositionsRef = useRef<Record<string, { x: number; y: number }>>({});
  const [areaDragDelta, setAreaDragDelta] = useState<{
    areaName: string;
    dx: number;
    dy: number;
  } | null>(null);
  const areaDragDeltaRef = useRef<{
    areaName: string;
    dx: number;
    dy: number;
  } | null>(null);
  const [areaResizeDelta, setAreaResizeDelta] = useState<{
    areaName: string;
    width: number;
    height: number;
  } | null>(null);
  const areaResizeDeltaRef = useRef<{
    areaName: string;
    width: number;
    height: number;
  } | null>(null);

  const mapCanvasRef = useRef<HTMLDivElement | null>(null);
  const mapScrollRef = useRef<HTMLDivElement | null>(null);
  const locateTimersRef = useRef<number[]>([]);
  const pendingSelectTableRef = useRef<string | null>(null);
  const suppressNextTableClickRef = useRef<string | null>(null);
  const dragRef = useRef<{
    tableId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const areaDragRef = useRef<{
    areaName: string;
    startClientX: number;
    startClientY: number;
    origBounds: FloorAreaConfig['bounds'];
    moved: boolean;
  } | null>(null);
  const areaResizeRef = useRef<{
    areaName: string;
    startClientX: number;
    startClientY: number;
    origBounds: FloorAreaConfig['bounds'];
    moved: boolean;
  } | null>(null);

  const [selectedTableId, setSelectedTableId] = useState<string | null>(() => {
    if (scannedTableCode) {
      const match = tablesProp.find(
        (t) => t.tableNumber.toLowerCase() === scannedTableCode.toLowerCase()
      );
      return match?.id ?? null;
    }
    return null;
  });

  // Find My Table search & Locate Pinpoint / Zoom animation
  const [findQuery, setFindQuery] = useState('');
  const [flashedTableIds, setFlashedTableIds] = useState<string[]>([]);
  const [locatePhase, setLocatePhase] = useState<'idle' | 'zoom_out' | 'zoom_in'>('idle');
  const [locatedTableId, setLocatedTableId] = useState<string | null>(null);

  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      locateTimersRef.current.forEach((id) => window.clearTimeout(id));
      locateTimersRef.current = [];
    };
  }, []);

  // Modals: Booking Form, Bookings Directory, Admin Cancel/Move, Edit Time/Guests, Add Table, QR
  const [bookingTableId, setBookingTableId] = useState<string | null>(null);
  const [bookingName, setBookingName] = useState('');
  const [bookingPhone, setBookingPhone] = useState('');
  const [bookingDate, setBookingDate] = useState(getTodayDateString);
  const [bookingTime, setBookingTime] = useState('18:30');
  const [bookingPartySize, setBookingPartySize] = useState('4');
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingErrorBanner, setBookingErrorBanner] = useState('');
  const [bookingSuccessBanner, setBookingSuccessBanner] = useState('');
  const [recentSavedBooking, setRecentSavedBooking] = useState<TableBooking | null>(null);

  // Bookings List Modal
  const [bookingsModalOpen, setBookingsModalOpen] = useState(false);
  const [onlineReservationOpen, setOnlineReservationOpen] = useState(false);
  const [bookingsPeriodFilter, setBookingsPeriodFilter] = useState<'today' | 'upcoming' | 'all'>('today');
  const [bookingsStatusFilter, setBookingsStatusFilter] = useState<
    | 'All'
    | 'Pending Payment'
    | 'Confirmed'
    | 'Arrived'
    | 'Seated'
    | 'Completed'
    | 'Cancelled'
    | 'No-show'
  >('All');
  const [bookingsSearch, setBookingsSearch] = useState('');
  const [internalNoteDrafts, setInternalNoteDrafts] = useState<Record<string, string>>({});
  const [refundTargetBooking, setRefundTargetBooking] = useState<TableBooking | null>(null);
  const [refundAmountInput, setRefundAmountInput] = useState('');
  const [refundDecisionInput, setRefundDecisionInput] = useState<
    'full_refund' | 'partial_refund' | 'forfeited' | 'waived' | 'credit_kept'
  >('partial_refund');
  const [refundReasonInput, setRefundReasonInput] = useState('');
  const [paymentCheckMsg, setPaymentCheckMsg] = useState<Record<string, string>>({});

  // Admin Cancel / Move / Edit booking action modals
  const [cancelTargetBooking, setCancelTargetBooking] = useState<TableBooking | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [moveTargetBooking, setMoveTargetBooking] = useState<TableBooking | null>(null);
  const [moveDestTableId, setMoveDestTableId] = useState('');
  const [moveReasonInput, setMoveReasonInput] = useState('');
  const [moveErrorText, setMoveErrorText] = useState('');

  const [editTargetBooking, setEditTargetBooking] = useState<TableBooking | null>(null);
  const [editTimeInput, setEditTimeInput] = useState('');
  const [editGuestsInput, setEditGuestsInput] = useState('');
  const [editNotesInput, setEditNotesInput] = useState('');
  const [editErrorText, setEditErrorText] = useState('');

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newTableNumber, setNewTableNumber] = useState('');
  const [newTableArea, setNewTableArea] = useState<FloorArea>(() => (areas && areas[0]?.name) || 'Patio');
  const [newTableSeats, setNewTableSeats] = useState('6');
  const [newTableCount, setNewTableCount] = useState('1');
  const [newTableNote, setNewTableNote] = useState('');
  const [newTablePhotoUrl, setNewTablePhotoUrl] = useState('');
  const [newTableStatus, setNewTableStatus] = useState<TableStatus>('Available');

  // Dynamic Floor Area editing states (Tap to rename, Redesign/Move/Reorder, Add Area, Remove Area)
  const [renamingArea, setRenamingArea] = useState<FloorAreaConfig | null>(null);
  const [newAreaNameInput, setNewAreaNameInput] = useState('');
  const [newAreaSubtitleInput, setNewAreaSubtitleInput] = useState('');
  const [areaEditBounds, setAreaEditBounds] = useState<{
    xMin: number;
    yMin: number;
    width: number;
    height: number;
  }>({ xMin: 2, yMin: 4, width: 32, height: 44 });
  const [removeReassignArea, setRemoveReassignArea] = useState<string>('');
  const [addAreaModalOpen, setAddAreaModalOpen] = useState(false);
  const [createAreaName, setCreateAreaName] = useState('');
  const [createAreaSubtitle, setCreateAreaSubtitle] = useState('');
  const [createAreaPlacement, setCreateAreaPlacement] = useState<'separate' | 'inside'>('separate');
  const [createAreaHostName, setCreateAreaHostName] = useState<string>('');

  // Table number edit input
  const [tableNumberEditInput, setTableNumberEditInput] = useState('');

  // QR Modal View Options (Table QR vs General QR for all tables)
  const [qrModalTable, setQrModalTable] = useState<RestaurantTable | null>(null);
  const [qrModalViewMode, setQrModalViewMode] = useState<'table' | 'general'>('table');
  const [allQrModalOpen, setAllQrModalOpen] = useState(false);
  const [allQrViewMode, setAllQrViewMode] = useState<'all_tables' | 'general_poster'>('all_tables');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const addPhotoInputRef = useRef<HTMLInputElement>(null);
  const addCameraInputRef = useRef<HTMLInputElement>(null);
  const editPhotoInputRef = useRef<HTMLInputElement>(null);
  const editCameraInputRef = useRef<HTMLInputElement>(null);

  const [previewScannedCode, setPreviewScannedCode] = useState<string | null>(null);
  const effectiveScannedCode = previewScannedCode ?? scannedTableCode ?? null;

  const scannedTable = useMemo(() => {
    if (!effectiveScannedCode) return null;
    return (
      tables.find(
        (t) =>
          t.tableNumber.toLowerCase() ===
          effectiveScannedCode.trim().toLowerCase()
      ) ?? null
    );
  }, [effectiveScannedCode, tables]);

  useEffect(() => {
    if (scannedTable) {
      setSelectedTableId(scannedTable.id);
      setFlashedTableIds([scannedTable.id]);
      const t = window.setTimeout(() => setFlashedTableIds([]), 7000);
      return () => window.clearTimeout(t);
    }
  }, [scannedTable]);

  const liveOrderByTable = useMemo(() => {
    const map = new Map<string, PosOrder>();
    orders.forEach((order) => {
      if (order.status === 'Voided') return;
      const key = order.tableOrCustomer.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, order);
      }
    });
    return map;
  }, [orders]);

  const openTabByTable = useMemo(() => {
    const map = new Map<string, PosOrder>();
    orders.forEach((order) => {
      if (order.status === 'Voided') return;
      const hasOpenBalance =
        order.isOpenTab ||
        order.paymentMethod === 'Tab' ||
        order.tabSettled === false ||
        (order.balanceDue ?? 0) > 0.01;
      if (!hasOpenBalance || order.tabSettled === true) return;
      const key = order.tableOrCustomer.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, order);
      }
    });
    return map;
  }, [orders]);

  const activeBookingsByTable = useMemo(() => {
    const map = new Map<string, TableBooking[]>();
    bookings
      .filter((b) => isBookingBlocking(b.status))
      .forEach((b) => {
        const list = map.get(b.tableId) ?? [];
        list.push(b);
        map.set(b.tableId, list);
      });
    return map;
  }, [bookings]);

  const activeReservationCount = useMemo(
    () => bookings.filter((b) => isBookingReserved(b.status)).length,
    [bookings]
  );

  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return [];
    return bookings.filter(
      (b) =>
        isBookingBlocking(b.status) &&
        (b.customerName.toLowerCase().includes(q) ||
          b.phone.toLowerCase().includes(q) ||
          b.tableNumber.toLowerCase() === q)
    );
  }, [bookings, findQuery]);

  useEffect(() => {
    if (!findQuery.trim()) {
      if (!scannedTable && locatePhase === 'idle') setFlashedTableIds([]);
      return;
    }
    const ids = Array.from(new Set(findMatches.map((m) => m.tableId)));
    setFlashedTableIds(ids);
    if (ids.length > 0) {
      setSelectedTableId(ids[0]);
      const foundTable = tables.find((t) => t.id === ids[0]);
      if (foundTable && mapScrollRef.current) {
        const scroller = mapScrollRef.current;
        const targetX =
          (foundTable.x / 100) * scroller.scrollWidth - scroller.clientWidth / 2;
        scroller.scrollTo({ left: Math.max(0, targetX), behavior: 'smooth' });
      }
    }
  }, [findQuery, findMatches, tables, scannedTable, locatePhase]);

  const statusCounts = useMemo(() => {
    const counts: Record<TableStatus, number> = {
      Available: 0,
      Reserved: 0,
      Occupied: 0,
      'Pending Payment': 0,
      Cleaning: 0,
      'Out of Service': 0,
    };
    tables.forEach((t) => {
      if (counts[t.status] !== undefined) {
        counts[t.status] += 1;
      } else {
        counts.Available += 1;
      }
    });
    return counts;
  }, [tables]);

  const selectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) ?? null,
    [tables, selectedTableId]
  );

  useEffect(() => {
    setTableNumberEditInput(selectedTable?.tableNumber ?? '');
  }, [selectedTable?.id, selectedTable?.tableNumber]);

  useEffect(() => {
    const targetNum = pendingSelectTableRef.current;
    if (!targetNum) return;
    const match = tables.find(
      (t) => t.tableNumber.toLowerCase() === targetNum.toLowerCase()
    );
    if (match) {
      setSelectedTableId(match.id);
      setFlashedTableIds([match.id]);
      pendingSelectTableRef.current = null;
      const timer = window.setTimeout(() => setFlashedTableIds([]), 2600);
      return () => window.clearTimeout(timer);
    }
  }, [tables]);

  const locatedTable = useMemo(
    () => tables.find((t) => t.id === locatedTableId) ?? null,
    [tables, locatedTableId]
  );

  const bookingTargetTable = useMemo(
    () => tables.find((t) => t.id === bookingTableId) ?? null,
    [tables, bookingTableId]
  );

  const bookingConflictCheck = useMemo(() => {
    if (!bookingTargetTable) return { hasConflict: false };
    return checkTableDoubleBooking({
      table: bookingTargetTable,
      date: bookingDate || getTodayDateString(),
      time: bookingTime || '18:30',
      bookings,
    });
  }, [bookingTargetTable, bookingDate, bookingTime, bookings]);

  const assignableStaff = useMemo(
    () =>
      staffList.filter(
        (s) =>
          s.active &&
          (s.role === 'Waiter' ||
            s.role === 'Barman' ||
            s.role === 'Cashier' ||
            s.role === 'Manager' ||
            s.role === 'Admin')
      ),
    [staffList]
  );

  const clearLocateTimers = () => {
    locateTimersRef.current.forEach((id) => window.clearTimeout(id));
    locateTimersRef.current = [];
  };

  const handleResetLocateZoom = () => {
    clearLocateTimers();
    setLocatePhase('idle');
    setLocatedTableId(null);
    setFlashedTableIds([]);
  };

  const handleSelectAreaFocus = (area: 'All' | FloorArea) => {
    clearLocateTimers();
    setLocatePhase('idle');
    setLocatedTableId(null);
    setAreaFocus(area);
    if (area === 'All' || !mapScrollRef.current) return;
    const areaMeta = activeAreas.find((a) => a.name === area || a.id === area);
    if (!areaMeta) return;
    const scroller = mapScrollRef.current;
    const centerPctX = (areaMeta.bounds.xMin + areaMeta.bounds.xMax) / 2 / 100;
    const targetLeft = centerPctX * scroller.scrollWidth - scroller.clientWidth / 2;
    scroller.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  };

  const handleLocatePinpoint = (table: RestaurantTable) => {
    clearLocateTimers();
    setBookingsModalOpen(false);
    setMobileZoomFit(false);
    setSelectedTableId(table.id);
    setLocatedTableId(table.id);

    // Step 1: Switch to full map and zoom out briefly to show entire restaurant
    setAreaFocus('All');
    setLocatePhase('zoom_out');
    setFlashedTableIds([]);
    if (mapScrollRef.current) {
      mapScrollRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }

    // Step 2: Switch to exact area map, zoom & pan directly to exact table position, flash 3s
    const zoomInTimer = window.setTimeout(() => {
      setAreaFocus(table.area);
      setLocatePhase('zoom_in');
      setFlashedTableIds([table.id]);
      if (mapScrollRef.current) {
        const scroller = mapScrollRef.current;
        const targetX = (table.x / 100) * scroller.scrollWidth - scroller.clientWidth / 2;
        scroller.scrollTo({ left: Math.max(0, targetX), behavior: 'smooth' });
      }

      // Flash table outline for 3 seconds
      const stopFlashTimer = window.setTimeout(() => {
        setFlashedTableIds((curr) => curr.filter((id) => id !== table.id));
      }, 3000);
      locateTimersRef.current.push(stopFlashTimer);
    }, 620);

    locateTimersRef.current.push(zoomInTimer);
  };

  const clearAllDragRefs = () => {
    dragRef.current = null;
    areaDragRef.current = null;
    areaResizeRef.current = null;
    dragPositionsRef.current = {};
    areaDragDeltaRef.current = null;
    areaResizeDeltaRef.current = null;
    setDragPositions({});
    setAreaDragDelta(null);
    setAreaResizeDelta(null);
  };

  // Auto-hide saved confirmation banner after 6s
  useEffect(() => {
    if (!savedDesignBanner) return;
    const t = window.setTimeout(() => setSavedDesignBanner(''), 6000);
    return () => window.clearTimeout(t);
  }, [savedDesignBanner]);

  const enterDesignMode = () => {
    clearAllDragRefs();
    setDraftAreas(savedAreas.map((a) => ({ ...a, bounds: { ...a.bounds } })));
    setDraftTables(tablesProp.map((t) => ({ ...t })));
    setAreaFocus('All');
    setDoneConfirmPrompt(false);
    setSavedDesignBanner('');
    setConfirmDeleteId(null);
    setDesignModeActive(true);
  };

  const handleSaveDesign = async () => {
    clearAllDragRefs();
    if (onSaveDesignLayout) {
      await onSaveDesignLayout(draftAreas, draftTables);
    }
    setDesignModeActive(false);
    setMoveMode(false);
    setDoneConfirmPrompt(false);
    setAreaFocus('All');
    setConfirmDeleteId(null);
    setRenamingArea(null);
    setAddAreaModalOpen(false);
    setAddModalOpen(false);
    setSavedDesignBanner('Saved ✓ Area, table, and seat layout saved.');
  };

  const handleCancelDesign = () => {
    clearAllDragRefs();
    setDraftAreas(savedAreas.map((a) => ({ ...a, bounds: { ...a.bounds } })));
    setDraftTables(tablesProp.map((t) => ({ ...t })));
    setDesignModeActive(false);
    setMoveMode(false);
    setDoneConfirmPrompt(false);
    setAreaFocus('All');
    setConfirmDeleteId(null);
    setRenamingArea(null);
    setAddAreaModalOpen(false);
    setAddModalOpen(false);
    setSelectedTableId((curr) =>
      curr && tablesProp.some((t) => t.id === curr) ? curr : null
    );
  };

  const handleDoneBackToNormal = () => {
    if (designHasUnsavedChanges) {
      setDoneConfirmPrompt(true);
      return;
    }
    handleCancelDesign();
  };

  const applyAreaMoveToDraft = (
    areaName: string,
    nextBounds: FloorAreaConfig['bounds'],
    deltaX: number,
    deltaY: number
  ) => {
    setDraftAreas((prev) =>
      prev.map((a) => (a.name === areaName ? { ...a, bounds: nextBounds } : a))
    );
    const padX = Math.min(4, (nextBounds.xMax - nextBounds.xMin) * 0.12);
    const padTop = Math.min(10, (nextBounds.yMax - nextBounds.yMin) * 0.24);
    const padBot = Math.min(5, (nextBounds.yMax - nextBounds.yMin) * 0.14);
    setDraftTables((prev) =>
      prev.map((t) => {
        if (t.area !== areaName) return t;
        const nextX = Number(
          Math.min(nextBounds.xMax - padX, Math.max(nextBounds.xMin + padX, t.x + deltaX)).toFixed(1)
        );
        const nextY = Number(
          Math.min(nextBounds.yMax - padBot, Math.max(nextBounds.yMin + padTop, t.y + deltaY)).toFixed(1)
        );
        return { ...t, x: nextX, y: nextY };
      })
    );
  };

  const applyAreaResizeToDraft = (
    areaName: string,
    nextBounds: FloorAreaConfig['bounds']
  ) => {
    setDraftAreas((prev) =>
      prev.map((a) => (a.name === areaName ? { ...a, bounds: nextBounds } : a))
    );
    const padX = Math.min(4, (nextBounds.xMax - nextBounds.xMin) * 0.12);
    const padTop = Math.min(10, (nextBounds.yMax - nextBounds.yMin) * 0.24);
    const padBot = Math.min(5, (nextBounds.yMax - nextBounds.yMin) * 0.14);
    setDraftTables((prev) =>
      prev.map((t) => {
        if (t.area !== areaName) return t;
        const clampedX = Number(
          Math.min(nextBounds.xMax - padX, Math.max(nextBounds.xMin + padX, t.x)).toFixed(1)
        );
        const clampedY = Number(
          Math.min(nextBounds.yMax - padBot, Math.max(nextBounds.yMin + padTop, t.y)).toFixed(1)
        );
        return { ...t, x: clampedX, y: clampedY };
      })
    );
  };

  const activeAreasRef = useRef(activeAreas);
  activeAreasRef.current = activeAreas;
  const draftTablesRef = useRef(draftTables);
  draftTablesRef.current = draftTables;

  // Global window drag & resize listeners so releasing outside an element NEVER freezes anything
  useEffect(() => {
    if (!adminDesignerActive) {
      clearAllDragRefs();
      return;
    }

    const handleWindowPointerMove = (e: PointerEvent) => {
      const canvas = mapCanvasRef.current;
      if (!canvas) return;
      const vHeight = canvasVirtualHeightRef.current;

      const tblDrag = dragRef.current;
      if (tblDrag) {
        const dx = e.clientX - tblDrag.startClientX;
        const dy = e.clientY - tblDrag.startClientY;
        if (!tblDrag.moved && Math.hypot(dx, dy) < 5) return;
        tblDrag.moved = true;

        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const nextX = Math.min(96, Math.max(4, tblDrag.origX + (dx / rect.width) * 100));
        const nextY = Math.min(
          vHeight - 4,
          Math.max(4, tblDrag.origY + (dy / rect.height) * vHeight)
        );
        const pos = { x: Number(nextX.toFixed(1)), y: Number(nextY.toFixed(1)) };
        dragPositionsRef.current = { ...dragPositionsRef.current, [tblDrag.tableId]: pos };
        setDragPositions((prev) => ({ ...prev, [tblDrag.tableId]: pos }));
        return;
      }

      const aResize = areaResizeRef.current;
      if (aResize) {
        const dx = e.clientX - aResize.startClientX;
        const dy = e.clientY - aResize.startClientY;
        if (!aResize.moved && Math.hypot(dx, dy) < 4) return;
        aResize.moved = true;

        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const origWidth = aResize.origBounds.xMax - aResize.origBounds.xMin;
        const origHeight = aResize.origBounds.yMax - aResize.origBounds.yMin;
        const dWidth = (dx / rect.width) * 100;
        const dHeight = (dy / rect.height) * vHeight;
        const maxWidth = 99 - aResize.origBounds.xMin;
        const maxHeight = Math.max(98, vHeight + 60) - aResize.origBounds.yMin;

        const nextWidth = Number(Math.min(maxWidth, Math.max(16, origWidth + dWidth)).toFixed(1));
        const nextHeight = Number(Math.min(maxHeight, Math.max(18, origHeight + dHeight)).toFixed(1));

        const nextResize = { areaName: aResize.areaName, width: nextWidth, height: nextHeight };
        areaResizeDeltaRef.current = nextResize;
        setAreaResizeDelta(nextResize);
        return;
      }

      const aDrag = areaDragRef.current;
      if (aDrag) {
        const dx = e.clientX - aDrag.startClientX;
        const dy = e.clientY - aDrag.startClientY;
        if (!aDrag.moved && Math.hypot(dx, dy) < 5) return;
        aDrag.moved = true;

        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const rawDxPct = (dx / rect.width) * 100;
        const rawDyPct = (dy / rect.height) * vHeight;

        const minDx = 1 - aDrag.origBounds.xMin;
        const maxDx = 99 - aDrag.origBounds.xMax;
        const minDy = 2 - aDrag.origBounds.yMin;
        const maxDy = Math.max(98, vHeight + 60) - aDrag.origBounds.yMax;

        const clampedDx = Number(Math.min(maxDx, Math.max(minDx, rawDxPct)).toFixed(1));
        const clampedDy = Number(Math.min(maxDy, Math.max(minDy, rawDyPct)).toFixed(1));

        const delta = { areaName: aDrag.areaName, dx: clampedDx, dy: clampedDy };
        areaDragDeltaRef.current = delta;
        setAreaDragDelta(delta);
      }
    };

    const finishActiveDrag = () => {
      const tblDrag = dragRef.current;
      if (tblDrag) {
        const pos = dragPositionsRef.current[tblDrag.tableId];
        const wasMoved = tblDrag.moved;
        dragRef.current = null;
        const nextDragPos = { ...dragPositionsRef.current };
        delete nextDragPos[tblDrag.tableId];
        dragPositionsRef.current = nextDragPos;
        setDragPositions(nextDragPos);

        if (wasMoved && pos) {
          suppressNextTableClickRef.current = tblDrag.tableId;
          window.setTimeout(() => {
            if (suppressNextTableClickRef.current === tblDrag.tableId) {
              suppressNextTableClickRef.current = null;
            }
          }, 80);

          const currentAreas = activeAreasRef.current;
          const targetTable = draftTablesRef.current.find((t) => t.id === tblDrag.tableId);
          const currentAreaObj = targetTable
            ? currentAreas.find((a) => a.name === targetTable.area)
            : undefined;
          const stillInsideCurrent =
            currentAreaObj &&
            pos.x >= currentAreaObj.bounds.xMin &&
            pos.x <= currentAreaObj.bounds.xMax &&
            pos.y >= currentAreaObj.bounds.yMin &&
            pos.y <= currentAreaObj.bounds.yMax;
          const nextArea =
            stillInsideCurrent && targetTable
              ? targetTable.area
              : resolveAreaFromCoordinates(pos.x, pos.y, currentAreas);

          setDraftTables((prev) =>
            prev.map((t) =>
              t.id === tblDrag.tableId ? { ...t, x: pos.x, y: pos.y, area: nextArea } : t
            )
          );
          setSelectedTableId(tblDrag.tableId);
        } else {
          setSelectedTableId(tblDrag.tableId);
          setConfirmDeleteId(null);
        }
      }

      const aResize = areaResizeRef.current;
      if (aResize) {
        const resize =
          areaResizeDeltaRef.current && areaResizeDeltaRef.current.areaName === aResize.areaName
            ? areaResizeDeltaRef.current
            : null;
        const wasMoved = aResize.moved;
        areaResizeRef.current = null;
        areaResizeDeltaRef.current = null;
        setAreaResizeDelta(null);

        if (wasMoved && resize) {
          const nextBounds: FloorAreaConfig['bounds'] = {
            xMin: aResize.origBounds.xMin,
            xMax: Number((aResize.origBounds.xMin + resize.width).toFixed(1)),
            yMin: aResize.origBounds.yMin,
            yMax: Number((aResize.origBounds.yMin + resize.height).toFixed(1)),
          };
          applyAreaResizeToDraft(aResize.areaName, nextBounds);
        }
      }

      const aDrag = areaDragRef.current;
      if (aDrag) {
        const delta =
          areaDragDeltaRef.current && areaDragDeltaRef.current.areaName === aDrag.areaName
            ? areaDragDeltaRef.current
            : null;
        const wasMoved = aDrag.moved;
        areaDragRef.current = null;
        areaDragDeltaRef.current = null;
        setAreaDragDelta(null);

        if (wasMoved && delta) {
          const nextBounds: FloorAreaConfig['bounds'] = {
            xMin: Number((aDrag.origBounds.xMin + delta.dx).toFixed(1)),
            xMax: Number((aDrag.origBounds.xMax + delta.dx).toFixed(1)),
            yMin: Number((aDrag.origBounds.yMin + delta.dy).toFixed(1)),
            yMax: Number((aDrag.origBounds.yMax + delta.dy).toFixed(1)),
          };
          applyAreaMoveToDraft(aDrag.areaName, nextBounds, delta.dx, delta.dy);
        }
      }
    };

    const cancelActiveDrag = () => {
      clearAllDragRefs();
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', finishActiveDrag);
    window.addEventListener('pointercancel', cancelActiveDrag);
    window.addEventListener('blur', cancelActiveDrag);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', finishActiveDrag);
      window.removeEventListener('pointercancel', cancelActiveDrag);
      window.removeEventListener('blur', cancelActiveDrag);
    };
  }, [adminDesignerActive]);

  const handlePointerDownTable = (
    e: React.PointerEvent<HTMLButtonElement>,
    table: RestaurantTable
  ) => {
    if (!adminDesignerActive) return;
    if (e.pointerType === 'touch' && !moveMode) return;
    dragRef.current = {
      tableId: table.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: table.x,
      origY: table.y,
      moved: false,
    };
  };

  const openEditAreaModal = (area: FloorAreaConfig) => {
    setRenamingArea(area);
    setNewAreaNameInput(area.name);
    setNewAreaSubtitleInput(area.subtitle || '');
    setAreaEditBounds({
      xMin: Math.round(area.bounds.xMin),
      yMin: Math.round(area.bounds.yMin),
      width: Math.max(16, Math.round(area.bounds.xMax - area.bounds.xMin)),
      height: Math.max(18, Math.round(area.bounds.yMax - area.bounds.yMin)),
    });
    const fallback = activeAreas.find((a) => a.name !== area.name)?.name || '';
    setRemoveReassignArea(fallback);
  };

  // Drag handlers for moving an Area (keeps all tables inside it)
  const handlePointerDownArea = (
    e: React.PointerEvent<HTMLDivElement>,
    area: FloorAreaConfig
  ) => {
    if (!adminDesignerActive) return;
    if ((e.target as HTMLElement).closest('button, input, select, textarea, a, [data-no-area-drag]')) {
      return;
    }
    if (e.pointerType === 'touch' && !moveMode) return;
    areaDragRef.current = {
      areaName: area.name,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origBounds: { ...area.bounds },
      moved: false,
    };
  };

  const handlePointerDownResizeArea = (
    e: React.PointerEvent<HTMLButtonElement>,
    area: FloorAreaConfig
  ) => {
    if (!adminDesignerActive) return;
    e.stopPropagation();
    e.preventDefault();
    areaResizeRef.current = {
      areaName: area.name,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origBounds: { ...area.bounds },
      moved: false,
    };
  };

  const openBookingModalForTable = (table: RestaurantTable) => {
    setBookingTableId(table.id);
    setBookingPartySize(String(Math.min(4, table.seats)));
    setBookingDate(getTodayDateString());
    setBookingNotes('');
    setBookingErrorBanner('');
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetTable = tables.find((t) => t.id === bookingTableId);
    if (!targetTable) return;
    if (!bookingName.trim() || !bookingPhone.trim()) return;

    const conflict = checkTableDoubleBooking({
      table: targetTable,
      date: bookingDate || getTodayDateString(),
      time: bookingTime || '18:30',
      bookings,
    });
    if (conflict.hasConflict) {
      setBookingErrorBanner(
        conflict.reason ||
          `Table ${targetTable.tableNumber} cannot be booked at this date/time.`
      );
      return;
    }

    const draftBooking: Omit<TableBooking, 'id' | 'status' | 'createdAtIso'> = {
      tableId: targetTable.id,
      tableNumber: targetTable.tableNumber,
      area: targetTable.area,
      customerName: bookingName.trim().slice(0, 80),
      phone: bookingPhone.trim().slice(0, 32),
      date: bookingDate || getTodayDateString(),
      time: bookingTime || '18:30',
      partySize: Math.max(1, Math.min(24, Number(bookingPartySize) || 2)),
      bookedBy: effectiveCustomerMode ? 'Customer Self-Booking' : currentStaffName,
      notes: bookingNotes.trim().slice(0, 240) || undefined,
      depositAmount: 100,
      depositApplied: false,
    };

    const res = await onCreateBooking(draftBooking);

    if (res && res.ok === false) {
      setBookingErrorBanner(res.error || 'Double booking blocked.');
      return;
    }

    const savedSnapshot: TableBooking = {
      ...draftBooking,
      id: `bk_${Date.now()}`,
      status: 'Reserved',
      createdAtIso: new Date().toISOString(),
    };
    setRecentSavedBooking(savedSnapshot);

    setBookingSuccessBanner(
      `Reserved ${targetTable.tableNumber} (${targetTable.area}) for ${bookingName.trim()} on ${bookingDate} at ${bookingTime}. R 100,00 deposit recorded.`
    );
    setBookingName('');
    setBookingPhone('');
    setBookingNotes('');
    setBookingErrorBanner('');
    setBookingTableId(null);
    setSelectedTableId(targetTable.id);
    setFlashedTableIds([targetTable.id]);
    window.setTimeout(() => setFlashedTableIds([]), 3000);
  };

  const openCancelBookingDialog = (booking: TableBooking) => {
    setCancelTargetBooking(booking);
    setCancelReasonInput('');
  };

  const handleConfirmCancelBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTargetBooking || !canCancelOrMoveBooking) return;
    if (!cancelReasonInput.trim()) return;
    onUpdateBookingStatus(cancelTargetBooking.id, 'Cancelled', {
      cancelReason: cancelReasonInput.trim().slice(0, 240),
    });
    setBookingSuccessBanner(
      `Booking for ${cancelTargetBooking.customerName} (${cancelTargetBooking.tableNumber}) cancelled by Admin.`
    );
    setCancelTargetBooking(null);
    setCancelReasonInput('');
  };

  const openMoveBookingDialog = (booking: TableBooking) => {
    setMoveTargetBooking(booking);
    const firstAvailable = tables.find(
      (t) =>
        t.id !== booking.tableId &&
        !checkTableDoubleBooking({
          table: t,
          date: booking.date,
          time: booking.time,
          bookings,
          excludeBookingId: booking.id,
        }).hasConflict
    );
    setMoveDestTableId(firstAvailable?.id ?? '');
    setMoveReasonInput('');
    setMoveErrorText('');
  };

  const handleConfirmMoveBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTargetBooking || !canCancelOrMoveBooking || !onEditBooking) return;
    const destTable = tables.find((t) => t.id === moveDestTableId);
    if (!destTable) {
      setMoveErrorText('Select a destination table.');
      return;
    }
    if (!moveReasonInput.trim()) {
      setMoveErrorText('Admin reason is required to move an existing booking.');
      return;
    }

    const conflict = checkTableDoubleBooking({
      table: destTable,
      date: moveTargetBooking.date,
      time: moveTargetBooking.time,
      bookings,
      excludeBookingId: moveTargetBooking.id,
    });
    if (conflict.hasConflict) {
      setMoveErrorText(conflict.reason || 'Target table already reserved/occupied.');
      return;
    }

    const res = await onEditBooking(moveTargetBooking.id, {
      tableId: destTable.id,
      tableNumber: destTable.tableNumber,
      area: destTable.area,
      moveReason: moveReasonInput.trim().slice(0, 240),
    });
    if (res && res.ok === false) {
      setMoveErrorText(res.error || 'Could not move booking.');
      return;
    }

    setBookingSuccessBanner(
      `Moved ${moveTargetBooking.customerName} from ${moveTargetBooking.tableNumber} to ${destTable.tableNumber} (${destTable.area}).`
    );
    setMoveTargetBooking(null);
    setMoveReasonInput('');
    setMoveErrorText('');
    handleLocatePinpoint(destTable);
  };

  const openEditBookingDialog = (booking: TableBooking) => {
    setEditTargetBooking(booking);
    setEditTimeInput(booking.time);
    setEditGuestsInput(String(booking.partySize));
    setEditNotesInput(booking.notes || '');
    setEditErrorText('');
  };

  const handleConfirmEditBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTargetBooking || !canEditTimeGuests || !onEditBooking) return;
    const targetTable = tables.find((t) => t.id === editTargetBooking.tableId);
    if (!targetTable) return;

    const nextTime = editTimeInput.trim() || editTargetBooking.time;
    const conflict = checkTableDoubleBooking({
      table: targetTable,
      date: editTargetBooking.date,
      time: nextTime,
      bookings,
      excludeBookingId: editTargetBooking.id,
    });
    if (conflict.hasConflict) {
      setEditErrorText(conflict.reason || 'Overlapping booking detected.');
      return;
    }

    const res = await onEditBooking(editTargetBooking.id, {
      time: nextTime,
      partySize: Math.max(1, Math.min(24, Number(editGuestsInput) || editTargetBooking.partySize)),
      notes: editNotesInput.trim().slice(0, 240),
    });
    if (res && res.ok === false) {
      setEditErrorText(res.error || 'Could not update booking.');
      return;
    }
    setBookingSuccessBanner(
      `Updated reservation for ${editTargetBooking.customerName} (${editTargetBooking.tableNumber}) to ${nextTime}.`
    );
    setEditTargetBooking(null);
    setEditErrorText('');
  };

  const openAddTableModal = (presetArea?: FloorArea) => {
    const resolvedArea =
      presetArea ||
      (areaFocus !== 'All' ? areaFocus : undefined) ||
      selectedTable?.area ||
      activeAreas[0]?.name ||
      'Patio';
    const nums = tables
      .map((t) => parseInt(t.tableNumber.replace(/[^0-9]/g, ''), 10))
      .filter((n) => !Number.isNaN(n));
    const nextNum = nums.length > 0 ? Math.max(...nums) + 1 : tables.length + 1;
    setNewTableNumber(`T${nextNum}`);
    setNewTableArea(resolvedArea);
    setNewTableSeats('4');
    setNewTableCount('1');
    setNewTableNote('');
    setNewTablePhotoUrl('');
    setNewTableStatus('Available');
    setAddModalOpen(true);
  };

  const handleCreateTableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const baseLabel = newTableNumber.trim().toUpperCase().slice(0, 16);
    if (!baseLabel) return;
    const seats = Math.max(1, Math.min(24, parseInt(newTableSeats, 10) || 4));
    const count = Math.max(1, Math.min(12, parseInt(newTableCount, 10) || 1));

    const matchPrefix = baseLabel.match(/^([A-Z]*)(\d+)$/);
    const prefix = matchPrefix ? matchPrefix[1] || 'T' : baseLabel;
    const startNum = matchPrefix ? parseInt(matchPrefix[2], 10) : 1;

    const workingTables: RestaurantTable[] = [...tables];
    const createdBatch: Array<Omit<RestaurantTable, 'id'>> = [];

    for (let i = 0; i < count; i += 1) {
      const tableNum =
        count === 1
          ? baseLabel
          : matchPrefix
            ? `${prefix}${startNum + i}`
            : `${baseLabel}${i + 1}`;
      const spot = findOpenSpotInArea(newTableArea, workingTables, activeAreas);
      const item: Omit<RestaurantTable, 'id'> = {
        tableNumber: tableNum,
        area: newTableArea,
        seats,
        status: newTableStatus,
        locationNote: newTableNote.trim().slice(0, 120) || newTableArea,
        photoUrl: newTablePhotoUrl || undefined,
        x: spot.x,
        y: spot.y,
        occupiedSinceIso:
          newTableStatus === 'Occupied' ? new Date().toISOString() : undefined,
        activeOrderTotal: 0,
      };
      createdBatch.push(item);
      workingTables.push({ ...item, id: `tmp_${i}` });
    }

    pendingSelectTableRef.current = createdBatch[0]?.tableNumber ?? null;

    if (designModeActive) {
      const baseId = Date.now();
      const addedDrafts: RestaurantTable[] = createdBatch.map((item, idx) => ({
        ...item,
        id: `table_${baseId}_${idx}`,
      }));
      setDraftTables((prev) => [...prev, ...addedDrafts]);
      if (addedDrafts[0]) {
        setSelectedTableId(addedDrafts[0].id);
      }
      setAreaFocus('All');
    } else {
      if (count > 1 && onAddTables) {
        onAddTables(createdBatch);
      } else {
        createdBatch.forEach((t) => onAddTable(t));
      }
      setAreaFocus(newTableArea);
    }
    setAddModalOpen(false);
  };

  const handleUploadNewPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressTablePhoto(file);
      setNewTablePhotoUrl(compressed);
    } catch {
      // ignore invalid image
    }
    e.target.value = '';
  };

  const handleUploadEditPhoto = async (
    e: React.ChangeEvent<HTMLInputElement>,
    table: RestaurantTable
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressTablePhoto(file);
      if (designModeActive) {
        setDraftTables((prev) =>
          prev.map((t) => (t.id === table.id ? { ...t, photoUrl: compressed } : t))
        );
      } else {
        onUpdateTableStatus(table.id, table.status, { photoUrl: compressed });
      }
    } catch {
      // ignore invalid image
    }
    e.target.value = '';
  };

  const getTableOrderSummary = (table: RestaurantTable) => {
    const keyNum = table.tableNumber.toLowerCase();
    const keyAlias = `table ${table.tableNumber.replace(/^t/i, '').toLowerCase()}`;
    const matchedOrder =
      openTabByTable.get(keyNum) ||
      openTabByTable.get(keyAlias) ||
      liveOrderByTable.get(keyNum) ||
      liveOrderByTable.get(keyAlias);
    const activeTab = openTabByTable.get(keyNum) || openTabByTable.get(keyAlias);
    const orderTotal =
      activeTab?.total ??
      (table.activeOrderTotal && table.activeOrderTotal > 0
        ? table.activeOrderTotal
        : matchedOrder?.total ?? 0);
    const mins = formatElapsedMinutes(table.occupiedSinceIso);
    const waiter =
      activeTab?.waiterName ||
      table.waiterName ||
      matchedOrder?.waiterName ||
      matchedOrder?.cashierName ||
      'Unassigned';
    return { orderTotal, mins, waiter, activeTab };
  };

  const renderTableCardContent = (table: RestaurantTable) => {
    const isReserved = table.status === 'Reserved';
    const isOccupied = table.status === 'Occupied' || table.status === 'Pending Payment';
    const bookingsForTable = activeBookingsByTable.get(table.id) ?? [];
    const { orderTotal, mins, waiter, activeTab } = getTableOrderSummary(table);
    const meta = STATUS_META[table.status] || STATUS_META.Available;

    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full ${meta.dot}`}
                aria-hidden="true"
              />
              <span className="text-xs font-bold text-[#4A5D54]">
                {table.status}
              </span>
            </div>
            <h2 className="mt-1 text-lg font-extrabold text-[#0B3D2E]">
              {table.tableNumber} - {table.area}, {table.seats} seats
            </h2>
            {table.locationNote && (
              <p className="text-xs text-[#4A5D54]">{table.locationNote}</p>
            )}
          </div>

          <button
            type="button"
            aria-label="Close table details"
            onClick={() => setSelectedTableId(null)}
            className="min-h-[38px] min-w-[38px] rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Table Photo + Seats / Status / Waiter Card */}
        <div className="rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] overflow-hidden">
          {table.photoUrl ? (
            <div className="relative h-36 w-full bg-[#0B3D2E]">
              <img
                src={table.photoUrl}
                alt={`Table ${table.tableNumber}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div className="h-24 w-full bg-gradient-to-br from-[#0B3D2E] to-[#114D3A] flex items-center justify-between px-4 text-[#F5EEDD]">
              <div>
                <p className="font-mono text-xl font-extrabold text-[#C9A227]">
                  {table.tableNumber}
                </p>
                <p className="text-[11px] text-[#F5EEDD]/85">{table.area}</p>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#C9A227]">
                <Users className="w-4 h-4" />
                <span>{table.seats} seats</span>
              </div>
            </div>
          )}

          <div className="p-3 grid grid-cols-3 gap-2 text-xs">
            <div className="bg-white rounded-lg p-2 border border-[#E7DEC7]">
              <span className="text-[10px] text-[#4A5D54] block">Seats</span>
              <span className="font-bold text-[#0B3D2E] tabular-nums">
                {table.seats} seats
              </span>
            </div>
            <div className="bg-white rounded-lg p-2 border border-[#E7DEC7]">
              <span className="text-[10px] text-[#4A5D54] block">Status</span>
              <span className="font-bold text-[#0B3D2E] truncate block">
                {table.status}
              </span>
            </div>
            <div className="bg-white rounded-lg p-2 border border-[#E7DEC7]">
              <span className="text-[10px] text-[#4A5D54] block">Waiter</span>
              <span className="font-bold text-[#0B3D2E] truncate block">
                {waiter}
              </span>
            </div>
          </div>
        </div>

        {/* Locate Table Button (All Views) */}
        <button
          type="button"
          onClick={() => handleLocatePinpoint(table)}
          className="w-full min-h-[40px] px-3.5 py-2 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Crosshair className="w-4 h-4" />
          <span>Locate Table on Map</span>
        </button>

        {/* Occupied / Pending Payment / Open Tab Live Banner */}
        {(isOccupied || activeTab) && (
          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#7F1D1D] space-y-1.5">
            <div className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 shrink-0 text-[#DC2626]" />
              <p className="text-xs font-bold tabular-nums">
                {effectiveCustomerMode
                  ? `Table ${table.tableNumber} is currently ${table.status.toLowerCase()}`
                  : `${table.tableNumber} · ${
                      orderTotal > 0 ? `Order R ${orderTotal.toFixed(2)}` : 'Seated'
                    } · ${mins > 0 ? `${mins} min` : 'active'} · Waiter: ${waiter}`}
              </p>
            </div>
            {!effectiveCustomerMode && activeTab && (
              <div className="pt-1.5 border-t border-[#FECACA] text-[11px] space-y-1">
                <div className="flex items-center justify-between font-bold text-[#0B3D2E]">
                  <span>Open Tab #{activeTab.orderNumber} Balance Due:</span>
                  <span className="font-mono text-[#DC2626]">
                    R {(activeTab.balanceDue ?? activeTab.total).toFixed(2)}
                  </span>
                </div>
                {activeTab.splitEntries && activeTab.splitEntries.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {activeTab.splitEntries.map((sp) => (
                      <span
                        key={sp.id}
                        className={`px-1.5 py-0.5 rounded font-semibold ${
                          sp.paid
                            ? 'bg-[#DCFCE7] text-[#14532D]'
                            : 'bg-[#FFF7ED] text-[#9A3412] border border-[#FDBA74]'
                        }`}
                      >
                        {sp.label}: {sp.paid ? `Paid R${sp.amount.toFixed(0)} ✓` : `Owes R${sp.amount.toFixed(0)}`}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Reserved / Active Booking Info */}
        {(isReserved || bookingsForTable.length > 0) && bookingsForTable.length > 0 && (
          <div className="p-3.5 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] space-y-2">
            <p className="text-xs font-bold text-[#9A3412]">
              {effectiveCustomerMode
                ? `Reserved by ${bookingsForTable[0].customerName} at ${bookingsForTable[0].time} for ${bookingsForTable[0].partySize} guests`
                : 'Active Reservations'}
            </p>
            {!effectiveCustomerMode &&
              bookingsForTable.map((bk) => {
                const normStatus = normalizeBookingStatus(bk.status);
                return (
                  <div
                    key={bk.id}
                    className="pt-2 border-t border-[#FED7AA]/70 space-y-2 text-xs text-[#7C2D12]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold truncate">
                          {bk.customerName} · {bk.partySize} guests · {normStatus}
                        </p>
                        <p className="tabular-nums">
                          {bk.date} at {bk.time} · {bk.phone}
                        </p>
                        {bk.bookedBy && (
                          <p className="text-[11px] text-[#9A3412]/80">
                            Booked by: {bk.bookedBy}
                          </p>
                        )}
                        {bk.notes && (
                          <p className="text-[11px] italic text-[#9A3412]">
                            Note: {bk.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(onStartOrderForBooking || onStartOrderForTable) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (onStartOrderForBooking) {
                              onStartOrderForBooking(bk);
                            } else if (onStartOrderForTable) {
                              onStartOrderForTable(table.tableNumber, areaToOrderType(table.area));
                            }
                          }}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] font-bold"
                        >
                          {activeTab ? 'Add Items to Tab' : 'Start Order / Open Tab'}
                        </button>
                      )}
                      {isBookingReserved(bk.status) && (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateBookingStatus(bk.id, 'Arrived');
                            onUpdateTableStatus(table.id, 'Occupied', {
                              occupiedSinceIso: new Date().toISOString(),
                            });
                          }}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#DC2626] text-white font-semibold"
                        >
                          Arrived / Occupied
                        </button>
                      )}
                      {canEditTimeGuests && onEditBooking && (
                        <button
                          type="button"
                          onClick={() => openEditBookingDialog(bk)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#FDBA74] bg-white text-[#0B3D2E] font-semibold"
                        >
                          Edit
                        </button>
                      )}
                      {canCancelOrMoveBooking && onEditBooking && (
                        <button
                          type="button"
                          onClick={() => openMoveBookingDialog(bk)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#FDBA74] bg-white text-[#0B3D2E] font-semibold"
                        >
                          Move
                        </button>
                      )}
                      {canCancelOrMoveBooking && (
                        <button
                          type="button"
                          onClick={() => openCancelBookingDialog(bk)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg border border-red-200 bg-white text-red-700 font-semibold"
                        >
                          Cancel
                        </button>
                      )}
                      {!canCancelOrMoveBooking && (
                        <span className="text-[10px] text-[#9A3412] font-semibold">
                          Only Admin can cancel/move with reason
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        )}

        {/* Customer Actions */}
        {effectiveCustomerMode ? (
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => openBookingModalForTable(table)}
              className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
            >
              <Calendar className="w-4 h-4" />
              <span>BOOK THIS TABLE</span>
            </button>
            {qrEnabled && (
              <button
                type="button"
                onClick={() => {
                  setQrModalViewMode(globalQrMode === 'single_qr' ? 'general' : 'table');
                  setQrModalTable(table);
                }}
                className="min-h-[48px] px-4 py-3 rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] hover:bg-[#EFE8DA] text-[#0B3D2E] text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <QrCode className="w-4 h-4" />
                <span>Table QR</span>
              </button>
            )}
          </div>
        ) : (
          /* Staff & Admin Actions */
          <div className="space-y-3">
            <div>
              <p className="text-xs font-semibold text-[#4A5D54] mb-1.5">
                Table Status (6 Colours)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {ALL_STATUSES.map((st) => {
                  const active = table.status === st;
                  const sMeta = STATUS_META[st];
                  const blockedToFree =
                    st === 'Available' &&
                    table.status === 'Reserved' &&
                    bookingsForTable.some((b) => isBookingReserved(b.status)) &&
                    !canCancelOrMoveBooking;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={blockedToFree}
                      title={
                        blockedToFree
                          ? 'Active booking exists — only Admin can cancel or move booking'
                          : undefined
                      }
                      onClick={() => {
                        if (st === 'Reserved') {
                          openBookingModalForTable(table);
                        } else {
                          onUpdateTableStatus(table.id, st, {
                            occupiedSinceIso:
                              st === 'Occupied' || st === 'Pending Payment'
                                ? table.occupiedSinceIso || new Date().toISOString()
                                : '',
                            activeOrderTotal:
                              st === 'Available' ||
                              st === 'Cleaning' ||
                              st === 'Out of Service'
                                ? 0
                                : table.activeOrderTotal,
                          });
                        }
                      }}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-all border ${
                        active
                          ? `${sMeta.bg} ${sMeta.border} ${sMeta.text} ring-2 ring-[#C9A227]`
                          : blockedToFree
                            ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed'
                            : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                      }`}
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          active ? 'bg-white' : sMeta.dot
                        }`}
                      />
                      <span className="truncate">{st}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Waiter Assignment */}
            {assignableStaff.length > 0 && (
              <div>
                <label className="text-[11px] font-bold text-[#0B3D2E] block mb-1">
                  Assigned Waiter / Server
                </label>
                <select
                  value={table.waiterName || ''}
                  onChange={(e) =>
                    onUpdateTableStatus(table.id, table.status, {
                      waiterName: e.target.value,
                    })
                  }
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] bg-white text-xs font-semibold text-[#0B3D2E]"
                >
                  <option value="">Unassigned</option>
                  {assignableStaff.map((st) => (
                    <option key={st.id} value={st.name}>
                      {st.name} ({st.role})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              {onStartOrderForTable && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onStartOrderForTable(
                        table.tableNumber,
                        areaToOrderType(table.area),
                        'pay_now'
                      )
                    }
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Store className="w-4 h-4 shrink-0" />
                    <span>{activeTab ? 'Add Items' : 'Start Order'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onStartOrderForTable(
                        table.tableNumber,
                        areaToOrderType(table.area),
                        'open_tab'
                      )
                    }
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-[#072A1F] hover:bg-[#0B3D2E] text-white border border-[#C9A227]/70 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Wine className="w-4 h-4 text-[#C9A227] shrink-0" />
                    <span>{activeTab ? 'View / Pay Tab' : 'Open Tab'}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => openBookingModalForTable(table)}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Calendar className="w-4 h-4" />
                <span>Book Table</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setQrModalViewMode(globalQrMode === 'single_qr' ? 'general' : 'table');
                  setQrModalTable(table);
                }}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white hover:bg-[#FAF4E6] text-[#0B3D2E] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <QrCode className="w-4 h-4" />
                <span>Table QR</span>
              </button>
            </div>

            {/* Admin-Only Layout Designer Controls: Edit Name/Number, Seats, Move Area, Photo/Camera, Delete */}
            {adminDesignerActive && (
              <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#C9A227] space-y-2.5">
                <p className="text-[11px] font-extrabold text-[#0B3D2E] uppercase tracking-wide">
                  Table &amp; Seat Designer (Draft)
                </p>

                <div>
                  <label className="text-[10px] font-bold text-[#0B3D2E] uppercase tracking-wide block mb-1">
                    Table Name / Number
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={16}
                      value={tableNumberEditInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setTableNumberEditInput(raw);
                        const clean = raw.trim().slice(0, 16);
                        if (clean) {
                          setDraftTables((prev) =>
                            prev.map((t) =>
                              t.id === table.id ? { ...t, tableNumber: clean } : t
                            )
                          );
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const clean = tableNumberEditInput.trim().slice(0, 16);
                          if (clean) {
                            setDraftTables((prev) =>
                              prev.map((t) =>
                                t.id === table.id ? { ...t, tableNumber: clean } : t
                              )
                            );
                          }
                        }
                      }}
                      placeholder="e.g. P1, Booth 1"
                      className="flex-1 min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] bg-white text-xs font-mono font-bold text-[#0B3D2E]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = tableNumberEditInput.trim().slice(0, 16);
                        if (clean) {
                          setDraftTables((prev) =>
                            prev.map((t) =>
                              t.id === table.id ? { ...t, tableNumber: clean } : t
                            )
                          );
                        }
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-[#0B3D2E] uppercase tracking-wide block mb-1">
                      Seats (1–24)
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease seats"
                        onClick={() => {
                          const nextSeats = Math.max(1, table.seats - 1);
                          setDraftTables((prev) =>
                            prev.map((t) =>
                              t.id === table.id ? { ...t, seats: nextSeats } : t
                            )
                          );
                        }}
                        className="w-8 min-h-[34px] rounded-lg border border-[#D4C8AA] bg-white hover:bg-[#F5EEDD] text-[#0B3D2E] font-extrabold text-sm"
                      >
                        -
                      </button>
                      <select
                        value={table.seats}
                        onChange={(e) => {
                          const nextSeats = Math.max(1, Math.min(24, parseInt(e.target.value, 10) || table.seats));
                          setDraftTables((prev) =>
                            prev.map((t) =>
                              t.id === table.id ? { ...t, seats: nextSeats } : t
                            )
                          );
                        }}
                        className="flex-1 min-w-0 min-h-[34px] px-1.5 py-1 rounded-lg border border-[#D4C8AA] bg-white text-xs font-bold text-[#0B3D2E]"
                      >
                        {Array.from({ length: 24 }, (_, idx) => idx + 1).map((n) => (
                          <option key={n} value={n}>
                            {n} {n === 1 ? 'seat' : 'seats'}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label="Increase seats"
                        onClick={() => {
                          const nextSeats = Math.min(24, table.seats + 1);
                          setDraftTables((prev) =>
                            prev.map((t) =>
                              t.id === table.id ? { ...t, seats: nextSeats } : t
                            )
                          );
                        }}
                        className="w-8 min-h-[34px] rounded-lg border border-[#D4C8AA] bg-white hover:bg-[#F5EEDD] text-[#0B3D2E] font-extrabold text-sm"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#0B3D2E] uppercase tracking-wide block mb-1">
                      Move to Area
                    </label>
                    <select
                      value={table.area}
                      onChange={(e) => {
                        const nextArea = e.target.value as FloorArea;
                        const spot = findOpenSpotInArea(nextArea, tables, activeAreas);
                        setDraftTables((prev) =>
                          prev.map((t) =>
                            t.id === table.id
                              ? { ...t, area: nextArea, x: spot.x, y: spot.y }
                              : t
                          )
                        );
                        setAreaFocus('All');
                      }}
                      className="w-full min-h-[34px] px-2 py-1 rounded-lg border border-[#D4C8AA] bg-white text-xs font-semibold text-[#0B3D2E]"
                    >
                      {activeAreas.map((area) => (
                        <option key={area.id} value={area.name}>
                          {area.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={editPhotoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleUploadEditPhoto(e, table)}
                    className="hidden"
                  />
                  <input
                    ref={editCameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => void handleUploadEditPhoto(e, table)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => editPhotoInputRef.current?.click()}
                    className="flex-1 min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#D4C8AA] bg-white hover:bg-[#F5EEDD] text-[#0B3D2E] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{table.photoUrl ? 'Upload New' : 'Upload Photo'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => editCameraInputRef.current?.click()}
                    className="flex-1 min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#C9A227] bg-white hover:bg-[#F5EEDD] text-[#0B3D2E] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#9F7C17]" />
                    <span>Take Photo</span>
                  </button>
                  {table.photoUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraftTables((prev) =>
                          prev.map((t) => (t.id === table.id ? { ...t, photoUrl: '' } : t))
                        )
                      }
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#D4C8AA] bg-white text-xs font-semibold text-[#4A5D54]"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="pt-2 border-t border-[#D4C8AA] flex items-center justify-between gap-3">
                  <span className="text-[11px] text-[#4A5D54] tabular-nums">
                    Pos: {Math.round(table.x)}%, {Math.round(table.y)}%
                  </span>
                  {confirmDeleteId === table.id ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDraftTables((prev) => prev.filter((t) => t.id !== table.id));
                          setSelectedTableId(null);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-bold"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] bg-white text-xs font-semibold text-[#4A5D54]"
                      >
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(table.id)}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Table</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F5EEDD] text-[#0B3D2E] flex flex-col">
      {!isStaffMode && (
        <header className="bg-[#0B3D2E] text-white border-b border-[#C9A227]/35 px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex flex-col leading-none whitespace-nowrap">
            <span className="font-serif-brand text-xl font-bold tracking-wider text-[#C9A227]">
              NPS
            </span>
            <span className="text-[9px] font-semibold tracking-[0.2em] text-[#F5EEDD] uppercase">
              {restaurantName === 'NPS SUMMERBREEZE' ? 'SUMMERBREEZE' : restaurantName}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {reservationPolicy && onCreateUnifiedReservation && (
              <button
                type="button"
                onClick={() => setOnlineReservationOpen(true)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                <span>Reserve Online</span>
              </button>
            )}
            {onExitCustomerMode && (
              <button
                type="button"
                onClick={onExitCustomerMode}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-white/20 bg-[#072A1F] hover:bg-[#114D3A] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#C9A227]" />
                <span>Back</span>
              </button>
            )}
            {onOpenStaffLogin && (
              <button
                type="button"
                onClick={onOpenStaffLogin}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Staff Login</span>
              </button>
            )}
          </div>
        </header>
      )}

      {onlineReservationOpen && reservationPolicy && onCreateUnifiedReservation && (
        <CustomerReservationFlow
          channel={scannedTableCode ? 'qr' : 'online'}
          tables={tables}
          bookings={bookings}
          policy={reservationPolicy}
          initialTableCode={scannedTableCode}
          restaurantName={restaurantName}
          supportPhone={supportPhone}
          onCreateReservation={onCreateUnifiedReservation}
          onLookupCancelRequest={onLookupCancelReservation}
          onVerifyPaymentConfirmed={onVerifyReservationPayment}
          onClose={() => setOnlineReservationOpen(false)}
        />
      )}

      <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {scannedTable && (
          <div className="p-4 sm:p-5 rounded-2xl bg-[#0B3D2E] text-white border-2 border-[#C9A227] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-[#C9A227] text-[#0B3D2E] flex items-center justify-center shrink-0">
                <MapPin className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#C9A227]">Table QR Scanned</p>
                <h2 className="text-lg sm:text-2xl font-extrabold text-white">
                  You are at {scannedTable.tableNumber} - {scannedTable.area}
                </h2>
                <p className="text-xs sm:text-sm text-white/80">
                  {scannedTable.seats} seats · {scannedTable.locationNote}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleLocatePinpoint(scannedTable)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-bold whitespace-nowrap"
              >
                Show on Map
              </button>
              {(previewScannedCode || onClearScannedTable) && (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewScannedCode(null);
                    if (onClearScannedTable) onClearScannedTable();
                  }}
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-white/25 text-white/90 hover:bg-[#072A1F] text-xs font-semibold whitespace-nowrap"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        )}

        {bookingSuccessBanner && (
          <div className="p-3.5 rounded-xl bg-[#0B3D2E] text-white border-2 border-[#C9A227] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
              <Check className="w-4 h-4 text-[#C9A227] shrink-0" />
              <span>{bookingSuccessBanner}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!effectiveCustomerMode &&
                recentSavedBooking &&
                (onStartOrderForBooking || onStartOrderForTable) && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (onStartOrderForBooking) {
                          onStartOrderForBooking(recentSavedBooking, 'pay_now');
                        } else if (onStartOrderForTable) {
                          onStartOrderForTable(
                            recentSavedBooking.tableNumber,
                            areaToOrderType(recentSavedBooking.area),
                            'pay_now'
                          );
                        }
                        setRecentSavedBooking(null);
                        setBookingSuccessBanner('');
                      }}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-extrabold inline-flex items-center gap-1.5"
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>Start Order ({recentSavedBooking.tableNumber})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (onStartOrderForBooking) {
                          onStartOrderForBooking(recentSavedBooking, 'open_tab');
                        } else if (onStartOrderForTable) {
                          onStartOrderForTable(
                            recentSavedBooking.tableNumber,
                            areaToOrderType(recentSavedBooking.area),
                            'open_tab'
                          );
                        }
                        setRecentSavedBooking(null);
                        setBookingSuccessBanner('');
                      }}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#072A1F] hover:bg-[#0B3D2E] text-white border border-[#C9A227] text-xs font-extrabold inline-flex items-center gap-1.5"
                    >
                      <Wine className="w-3.5 h-3.5 text-[#C9A227]" />
                      <span>Open Tab</span>
                    </button>
                  </>
                )}
              <button
                type="button"
                onClick={() => {
                  setBookingSuccessBanner('');
                  setRecentSavedBooking(null);
                }}
                aria-label="Dismiss booking banner"
                className="p-1 text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {savedDesignBanner && (
          <div className="p-3.5 rounded-xl bg-[#16A34A] text-white border border-[#15803D] flex items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedDesignBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setSavedDesignBanner('')}
              aria-label="Dismiss saved confirmation"
              className="p-1 text-white/85 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Header & Admin / Staff Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0B3D2E]">
              {effectiveCustomerMode
                ? 'Restaurant Floor Map & Table Booking'
                : 'Table Layout & Booking Map'}
            </h1>
            <p className="text-xs sm:text-sm text-[#4A5D54] mt-0.5">
              {effectiveCustomerMode
                ? 'Tap any table on the floor plan to see its exact spot and reserve.'
                : adminDesignerActive
                  ? 'Design Mode Active: Edit areas, tables, and seats freely. Click Save to apply or Cancel to discard.'
                  : 'Staff Mode (layout locked): Click any table to inspect photo, seats, status, waiter, and pinpoint location.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isStaffMode && (
              <>
                {!effectiveCustomerMode && (
                  <button
                    type="button"
                    onClick={() => setBookingsModalOpen(true)}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] border border-[#C9A227]/60 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs"
                  >
                    <CalendarCheck className="w-4 h-4" />
                    <span>Bookings ({activeReservationCount})</span>
                  </button>
                )}

                {!designModeActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerPreview((p) => !p);
                      setMoveMode(false);
                    }}
                    className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      customerPreview
                        ? 'bg-[#C9A227] border-[#C9A227] text-[#0B3D2E]'
                        : 'bg-white border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                    }`}
                  >
                    <Eye className="w-4 h-4" />
                    <span>{customerPreview ? 'Back to Map' : 'Customer View'}</span>
                  </button>
                )}

                {canDesignLayout && !designModeActive && (
                  <button
                    type="button"
                    onClick={enterDesignMode}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs"
                  >
                    <Pencil className="w-4 h-4" />
                    <span>Design Area / Table / Seats</span>
                  </button>
                )}

                {!effectiveCustomerMode && !designModeActive && (
                  <button
                    type="button"
                    onClick={() => setAllQrModalOpen(true)}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D4C8AA] bg-white hover:border-[#C9A227] text-[#0B3D2E] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>Table QRs</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Sticky Design Mode Control Bar: Save, Cancel, Done / Back to Normal View Always Visible */}
        {adminDesignerActive && (
          <div className="sticky top-2 z-40 rounded-2xl bg-[#0B3D2E] text-white border-2 border-[#C9A227] p-3 sm:px-4 shadow-lg space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-[#C9A227] text-[#0B3D2E] text-[11px] font-extrabold uppercase tracking-wider">
                  Design Mode
                </span>
                <span className="text-xs font-semibold text-[#F5EEDD]">
                  {designHasUnsavedChanges ? 'Unsaved changes' : 'No unsaved changes yet'}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    setCreateAreaName('');
                    setCreateAreaSubtitle('');
                    setCreateAreaPlacement('separate');
                    setCreateAreaHostName(activeAreas[0]?.name || '');
                    setAddAreaModalOpen(true);
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#072A1F] hover:bg-[#114D3A] text-[#C9A227] border border-[#C9A227]/60 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Add Area</span>
                </button>

                <button
                  type="button"
                  onClick={() => openAddTableModal()}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#072A1F] hover:bg-[#114D3A] text-[#C9A227] border border-[#C9A227]/60 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Add Table</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMoveMode((m) => !m)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                    moveMode
                      ? 'bg-[#C9A227] border-[#C9A227] text-[#0B3D2E]'
                      : 'bg-[#072A1F] border-white/25 text-white hover:border-[#C9A227]'
                  }`}
                >
                  <Move className="w-3.5 h-3.5" />
                  <span>{moveMode ? 'Touch Drag: ON' : 'Touch Drag'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSaveDesign()}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  <span>Save</span>
                </button>

                <button
                  type="button"
                  onClick={handleCancelDesign}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF4E6] text-[#0B3D2E] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>

                <button
                  type="button"
                  onClick={handleDoneBackToNormal}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Done / Back to Normal View</span>
                </button>
              </div>
            </div>

            {doneConfirmPrompt && (
              <div className="pt-2 border-t border-white/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#FACC15]">
                  You have unsaved changes. Save before returning to Normal View?
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSaveDesign()}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white font-bold"
                  >
                    Save &amp; Return
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelDesign}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold"
                  >
                    Discard &amp; Return
                  </button>
                  <button
                    type="button"
                    onClick={() => setDoneConfirmPrompt(false)}
                    className="min-h-[34px] px-3 py-1 rounded-lg border border-white/30 text-white font-semibold"
                  >
                    Keep Editing
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Find My Table Bar + 6-Colour Status Legend */}
        <div className="bg-white border border-[#D4C8AA] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex-1 max-w-md space-y-1.5">
            <label
              htmlFor="find-my-table-input"
              className="text-xs font-bold text-[#0B3D2E] block"
            >
              Find / Locate Table
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#4A5D54] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="find-my-table-input"
                type="search"
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                placeholder="Type booking name, phone, or table (e.g. T5)..."
                className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-sm text-[#0B3D2E] placeholder:text-[#7A7467] focus:outline-none focus:border-[#0B3D2E] focus:ring-2 focus:ring-[#C9A227]/30"
              />
            </div>
            {findQuery.trim() && (
              <p className="text-xs font-semibold text-[#0B3D2E]">
                {findMatches.length > 0
                  ? `Found ${findMatches.length} booking: ${findMatches[0].customerName} at ${findMatches[0].tableNumber} (${findMatches[0].area})`
                  : 'No booking found matching that search.'}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
              {ALL_STATUSES.map((st) => (
                <span
                  key={st}
                  className="inline-flex items-center gap-1.5 text-[#0B3D2E] tabular-nums"
                >
                  <span
                    className={`w-3 h-3 rounded-full ${STATUS_META[st].dot}`}
                    aria-hidden="true"
                  />
                  {st} ({statusCounts[st]})
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setMobileZoomFit((z) => !z)}
              className="md:hidden min-h-[36px] px-3 py-1 rounded-lg border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] text-xs font-bold whitespace-nowrap"
            >
              {mobileZoomFit ? 'Zoom Map 100%' : 'Fit Screen'}
            </button>
          </div>
        </div>

        {/* Editable Floor Area Focus Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => handleSelectAreaFocus('All')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              areaFocus === 'All'
                ? 'bg-[#0B3D2E] text-[#C9A227]'
                : 'bg-white border border-[#D4C8AA] text-[#0B3D2E]'
            }`}
          >
            All Areas ({tables.length})
          </button>
          {activeAreas.map((area) => {
            const count = tables.filter((t) => t.area === area.name).length;
            const active = areaFocus === area.name;
            return (
              <div key={area.id} className="inline-flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => handleSelectAreaFocus(area.name)}
                  className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    adminDesignerActive ? 'rounded-l-xl border-r-0' : 'rounded-xl'
                  } ${
                    active
                      ? 'bg-[#C9A227] text-[#0B3D2E] font-bold'
                      : 'bg-white border border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                  }`}
                >
                  {area.name} ({count})
                </button>
                {adminDesignerActive && (
                  <button
                    type="button"
                    title={`Rename, redesign, or remove ${area.name}`}
                    aria-label={`Edit area ${area.name}`}
                    onClick={() => openEditAreaModal(area)}
                    className={`min-h-[38px] px-2 py-1.5 rounded-r-xl border text-xs transition-colors ${
                      active
                        ? 'bg-[#B38E1B] border-[#C9A227] text-[#0B3D2E]'
                        : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E] hover:bg-[#EFE8DA]'
                    }`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
          {adminDesignerActive && (
            <button
              type="button"
              onClick={() => {
                setCreateAreaName('');
                setCreateAreaSubtitle('');
                setCreateAreaPlacement('separate');
                setCreateAreaHostName(activeAreas[0]?.name || '');
                setAddAreaModalOpen(true);
              }}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] border border-[#C9A227]/60 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Area</span>
            </button>
          )}
          {adminDesignerActive && (
            <button
              type="button"
              onClick={() => openAddTableModal()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] border border-[#C9A227]/60 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Table</span>
            </button>
          )}
        </div>

        {/* Main Split Layout: Visual Architectural Floor Map + Inspector */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT: Real 2D Architectural Floor Map */}
          <div className="xl:col-span-8 bg-white border border-[#D4C8AA] rounded-2xl p-3 sm:p-4 space-y-2.5">
            {adminDesignerActive && (
              <div className="px-3.5 py-2 rounded-xl bg-[#FAF4E6] border border-[#C9A227] text-xs font-bold text-[#0B3D2E] flex items-center justify-between gap-2">
                <span>
                  Drag any area or table to move, drag bottom-right corner to resize an area, or tap any area/table to rename, edit seats, move, or delete. Click Save when done.
                </span>
              </div>
            )}

            {locatePhase !== 'idle' && locatedTable && (
              <div className="px-3.5 py-2 rounded-xl bg-[#0B3D2E] text-white border border-[#C9A227] flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-bold">
                  <MapPin className="w-4 h-4 text-[#C9A227] animate-bounce" />
                  <span>
                    {locatePhase === 'zoom_out'
                      ? 'Showing full restaurant floor map...'
                      : `Locating Table ${locatedTable.tableNumber} · ${locatedTable.area}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleResetLocateZoom}
                  className="px-2.5 py-1 rounded-lg bg-[#C9A227] text-[#0B3D2E] font-bold inline-flex items-center gap-1"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                  <span>Reset Zoom</span>
                </button>
              </div>
            )}

            <div
              ref={mapScrollRef}
              className="w-full overflow-x-auto overflow-y-hidden rounded-xl border border-[#D4C8AA] bg-[#F5EEDD] relative"
            >
              <div
                ref={mapCanvasRef}
                style={{
                  ...(canvasVirtualHeight > 100
                    ? { height: `${Math.round(600 * (canvasVirtualHeight / 100))}px` }
                    : {}),
                  transform:
                    locatePhase === 'zoom_out'
                      ? 'scale(0.86)'
                      : locatePhase === 'zoom_in' && locatedTable
                        ? 'scale(1.42)'
                        : 'scale(1)',
                  transformOrigin:
                    locatePhase === 'zoom_in' && locatedTable
                      ? `${locatedTable.x}% ${(locatedTable.y / canvasVirtualHeight) * 100}%`
                      : 'center center',
                  transition: 'transform 620ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className={`relative select-none ${
                  mobileZoomFit
                    ? 'w-full min-h-[380px] aspect-[16/10]'
                    : canvasVirtualHeight > 100
                      ? 'min-w-[820px] lg:min-w-0 w-full'
                      : 'min-w-[820px] lg:min-w-0 w-full h-[580px] sm:h-[620px]'
                }`}
              >
                {/* Dynamic Editable Floor Areas */}
                {activeAreas.map((area) => {
                  const isDimmed = !designModeActive && areaFocus !== 'All' && areaFocus !== area.name;
                  const isFocused = areaFocus === area.name;
                  const key = area.iconKey || (
                    area.name.toLowerCase().includes('patio')
                      ? 'patio'
                      : area.name.toLowerCase().includes('coffee')
                        ? 'coffee'
                        : area.name.toLowerCase().includes('bar')
                          ? 'bar'
                          : area.name.toLowerCase().includes('conference')
                            ? 'conference'
                            : area.name.toLowerCase().includes('vip') || area.name.toLowerCase().includes('booth')
                              ? 'vip'
                              : 'default'
                  );

                  const zoneCardClass =
                    key === 'vip'
                      ? 'border-2 border-[#C9A227] bg-[#FBF6E3]'
                      : key === 'patio'
                        ? 'border-2 border-dashed border-[#15803D]/50 bg-[#ECFDF5]/85'
                        : key === 'bar'
                          ? 'border border-[#C9A227]/60 bg-[#F7F1E1]'
                          : key === 'coffee'
                            ? 'border border-[#D4C8AA] bg-[#FAF7F0]'
                            : key === 'conference'
                              ? 'border border-[#0B3D2E]/35 bg-[#EEF4F0]'
                              : 'border border-[#D4C8AA] bg-white/95';

                  const headerBorderClass =
                    key === 'vip'
                      ? 'border-b border-[#C9A227]/30'
                      : key === 'patio'
                        ? 'border-b border-[#15803D]/20'
                        : key === 'bar'
                          ? 'border-b border-[#C9A227]/25'
                          : 'border-b border-[#EFE8DA]';

                  const activeAreaDelta =
                    areaDragDelta && areaDragDelta.areaName === area.name ? areaDragDelta : null;
                  const activeAreaResize =
                    areaResizeDelta && areaResizeDelta.areaName === area.name ? areaResizeDelta : null;
                  const liveXMin = area.bounds.xMin + (activeAreaDelta ? activeAreaDelta.dx : 0);
                  const liveYMin = area.bounds.yMin + (activeAreaDelta ? activeAreaDelta.dy : 0);
                  const widthPct = activeAreaResize
                    ? activeAreaResize.width
                    : Math.max(16, area.bounds.xMax - area.bounds.xMin);
                  const heightPct = activeAreaResize
                    ? activeAreaResize.height
                    : Math.max(18, area.bounds.yMax - area.bounds.yMin);

                  return (
                    <div
                      key={area.id}
                      onPointerDown={(e) => handlePointerDownArea(e, area)}
                      className={`absolute rounded-xl transition-opacity ${
                        isDimmed
                          ? 'opacity-40 z-0'
                          : isFocused || activeAreaDelta || activeAreaResize
                            ? 'opacity-100 z-10 ring-2 ring-[#C9A227]'
                            : 'opacity-100 z-0'
                      } ${adminDesignerActive ? 'cursor-grab active:cursor-grabbing' : ''} ${zoneCardClass}`}
                      style={{
                        left: `${liveXMin}%`,
                        top: `${(liveYMin / canvasVirtualHeight) * 100}%`,
                        width: `${widthPct}%`,
                        height: `${(heightPct / canvasVirtualHeight) * 100}%`,
                        touchAction: adminDesignerActive && moveMode ? 'none' : 'auto',
                      }}
                    >
                      <div className={`px-3 py-1.5 flex items-center justify-between gap-2 ${headerBorderClass}`}>
                        <div className="min-w-0 flex items-center gap-1.5">
                          {adminDesignerActive && (
                            <Move className="w-3 h-3 text-[#9F7C17] shrink-0" />
                          )}
                          {key === 'vip' && <Sparkles className="w-3.5 h-3.5 text-[#9A7412] shrink-0" />}
                          {key === 'patio' && <Flame className="w-3.5 h-3.5 text-[#14532D] shrink-0" />}
                          {key === 'bar' && <Wine className="w-3.5 h-3.5 text-[#9F7C17] shrink-0" />}
                          {key === 'coffee' && <Coffee className="w-3.5 h-3.5 text-[#0B3D2E] shrink-0" />}
                          {key === 'conference' && <Briefcase className="w-3.5 h-3.5 text-[#0B3D2E] shrink-0" />}

                          {adminDesignerActive ? (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() => openEditAreaModal(area)}
                              title="Tap to rename, edit description, resize, move, or delete area"
                              className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-extrabold text-[#0B3D2E] uppercase tracking-wide hover:underline truncate"
                            >
                              <span className="truncate">{area.name}</span>
                              <Pencil className="w-3 h-3 text-[#9F7C17] shrink-0" />
                            </button>
                          ) : (
                            <span
                              className={`text-[11px] sm:text-xs font-extrabold uppercase tracking-wide truncate ${
                                key === 'vip'
                                  ? 'text-[#9A7412]'
                                  : key === 'patio'
                                    ? 'text-[#14532D]'
                                    : 'text-[#0B3D2E]'
                              }`}
                            >
                              {area.name}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {area.subtitle && (
                            <span className="text-[10px] text-[#4A5D54] font-medium hidden sm:inline truncate max-w-[150px]">
                              {area.subtitle}
                            </span>
                          )}
                          {adminDesignerActive && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() => openAddTableModal(area.name)}
                              className="px-2 py-0.5 rounded bg-[#0B3D2E] text-[#C9A227] text-[10px] font-bold inline-flex items-center gap-0.5 hover:bg-[#072A1F]"
                              title={`Add table to ${area.name}`}
                            >
                              <Plus className="w-2.5 h-2.5" />
                              <span>+ Table</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {adminDesignerActive && (
                        <button
                          type="button"
                          data-no-area-drag
                          onPointerDown={(e) => handlePointerDownResizeArea(e, area)}
                          title={`Drag to resize ${area.name}`}
                          aria-label={`Resize ${area.name}`}
                          className="absolute right-0.5 bottom-0.5 w-6 h-6 rounded-md bg-[#0B3D2E] text-[#C9A227] border border-[#C9A227] flex items-center justify-center cursor-nwse-resize shadow-xs z-20 hover:scale-105 text-[11px] font-black leading-none"
                        >
                          ↘
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Main Entrance */}
                <div className="absolute bottom-0 left-[48%] -translate-x-1/2 px-2.5 py-0.5 bg-[#0B3D2E] text-[#C9A227] text-[10px] font-bold rounded-t-md z-10 pointer-events-none">
                  Main Entrance
                </div>

                {/* Tables Layer */}
                {tables.map((table) => {
                  const overridePos = dragPositions[table.id];
                  const areaShift =
                    areaDragDelta && areaDragDelta.areaName === table.area ? areaDragDelta : null;
                  const posX = (overridePos ? overridePos.x : table.x) + (areaShift ? areaShift.dx : 0);
                  const posY = (overridePos ? overridePos.y : table.y) + (areaShift ? areaShift.dy : 0);
                  const meta = STATUS_META[table.status] || STATUS_META.Available;
                  const isSelected = selectedTableId === table.id;
                  const isFlashed = flashedTableIds.includes(table.id);
                  const isLocatedTarget =
                    locatePhase === 'zoom_in' && locatedTableId === table.id;
                  const { orderTotal, mins, waiter, activeTab } = getTableOrderSummary(table);
                  const displayWaiter =
                    activeTab?.waiterName ||
                    (table.waiterName && table.waiterName !== 'Unassigned'
                      ? table.waiterName
                      : waiter !== 'Unassigned' &&
                          (table.status === 'Occupied' ||
                            table.status === 'Pending Payment' ||
                            table.status === 'Reserved')
                        ? waiter
                        : '');
                  const dimmedByArea =
                    !designModeActive && areaFocus !== 'All' && table.area !== areaFocus;

                  const chairCount = Math.min(8, Math.max(2, table.seats));
                  const topChairs = Math.ceil(chairCount / 2);
                  const bottomChairs = Math.floor(chairCount / 2);

                  return (
                    <button
                      key={table.id}
                      type="button"
                      onPointerDown={(e) => handlePointerDownTable(e, table)}
                      onClick={() => {
                        if (suppressNextTableClickRef.current === table.id) {
                          suppressNextTableClickRef.current = null;
                          return;
                        }
                        if (!dragRef.current?.moved) {
                          setSelectedTableId(table.id);
                          setConfirmDeleteId(null);
                        }
                      }}
                      title={`${table.tableNumber} - ${table.area}, ${table.seats} seats (${table.status})`}
                      style={{
                        left: `${posX}%`,
                        top: `${(posY / canvasVirtualHeight) * 100}%`,
                        transform: 'translate(-50%, -50%)',
                        touchAction:
                          adminDesignerActive && moveMode ? 'none' : 'auto',
                      }}
                      className={`absolute group focus:outline-none transition-opacity ${
                        isLocatedTarget || isFlashed ? 'z-30' : 'z-20'
                      } ${
                        dimmedByArea ? 'opacity-35' : 'opacity-100'
                      } ${
                        adminDesignerActive
                          ? 'cursor-grab active:cursor-grabbing'
                          : 'cursor-pointer'
                      }`}
                    >
                      {/* Pulsing Pinpoint + Table Label above Located Table */}
                      {isLocatedTarget && (
                        <div className="absolute -top-14 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none z-40">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#0B3D2E] text-[#C9A227] border border-[#C9A227] text-[10px] font-extrabold whitespace-nowrap shadow-md">
                            Table {table.tableNumber} · {table.area}
                          </span>
                          <div className="relative mt-0.5 flex items-center justify-center">
                            <span className="absolute w-7 h-7 rounded-full bg-[#C9A227]/60 animate-ping" />
                            <MapPin className="w-6 h-6 text-[#DC2626] fill-[#C9A227] drop-shadow animate-bounce relative z-10" />
                          </div>
                        </div>
                      )}

                      {isFlashed && (
                        <>
                          <span
                            className="absolute -inset-3 rounded-2xl border-4 border-[#C9A227] bg-[#C9A227]/30 animate-ping pointer-events-none"
                            aria-hidden="true"
                          />
                          <span
                            className="absolute -inset-1.5 rounded-2xl border-4 border-[#FACC15] animate-pulse pointer-events-none"
                            aria-hidden="true"
                          />
                        </>
                      )}

                      <div className="flex flex-col items-center">
                        <div className="flex items-center justify-center gap-1 mb-0.5">
                          {Array.from({ length: topChairs }).map((_, idx) => (
                            <span
                              key={`tc-${idx}`}
                              className={`w-2 h-1 rounded-t-sm ${meta.chair} opacity-90`}
                            />
                          ))}
                        </div>

                        <div
                          className={`min-w-[58px] sm:min-w-[66px] px-2 py-1 rounded-xl border-2 shadow-sm flex flex-col items-center justify-center transition-transform ${
                            meta.bg
                          } ${meta.border} ${meta.text} ${
                            isSelected || isFlashed || isLocatedTarget
                              ? 'ring-4 ring-[#C9A227] scale-105'
                              : 'group-hover:scale-105'
                          }`}
                        >
                          <span className="font-mono text-xs font-extrabold leading-tight tabular-nums">
                            {table.tableNumber}
                          </span>
                          <span className="text-[9px] font-semibold opacity-95 leading-tight whitespace-nowrap tabular-nums">
                            {table.seats} seats
                          </span>
                        </div>

                        <div className="flex items-center justify-center gap-1 mt-0.5">
                          {Array.from({ length: bottomChairs }).map((_, idx) => (
                            <span
                              key={`bc-${idx}`}
                              className={`w-2 h-1 rounded-b-sm ${meta.chair} opacity-90`}
                            />
                          ))}
                        </div>

                        {!effectiveCustomerMode && displayWaiter && (
                          <span className="mt-0.5 px-1.5 py-0.5 rounded bg-[#FAF4E6] border border-[#C9A227] text-[#0B3D2E] text-[9px] font-extrabold leading-tight whitespace-nowrap shadow-xs max-w-[84px] truncate">
                            {displayWaiter}
                          </span>
                        )}

                        {!effectiveCustomerMode &&
                          (table.status === 'Occupied' ||
                            table.status === 'Pending Payment' ||
                            Boolean(activeTab)) && (
                            <span className="mt-0.5 px-1.5 py-0.5 rounded bg-[#0B3D2E] text-[#C9A227] font-mono text-[9px] font-bold whitespace-nowrap tabular-nums">
                              {orderTotal > 0 ? `R${orderTotal.toFixed(0)} · ` : ''}
                              {mins > 0 ? `${mins}m` : 'now'}
                            </span>
                          )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-[11px] text-[#4A5D54] flex items-center justify-between gap-2">
              <span>
                {adminDesignerActive
                  ? 'Click-hold and drag tables to rearrange. Positions save automatically.'
                  : !effectiveCustomerMode
                    ? 'Staff mode: click any table to view photo, seats, status, waiter, and pinpoint.'
                    : 'Tap any table marker to inspect seating and reserve.'}
              </span>
              <span className="font-mono tabular-nums shrink-0">
                {tables.length} tables
              </span>
            </p>
          </div>

          {/* RIGHT: Selected Table Inspector + Bookings Feed */}
          <div className="xl:col-span-4 space-y-5">
            <section className="bg-white border border-[#D4C8AA] rounded-2xl p-5">
              {selectedTable ? (
                renderTableCardContent(selectedTable)
              ) : (
                <div className="py-8 text-center space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#FAF4E6] border border-[#C9A227]/60 text-[#0B3D2E] flex items-center justify-center mx-auto">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <h2 className="text-base font-bold text-[#0B3D2E]">
                    Select a Table on the Map
                  </h2>
                  <p className="text-xs text-[#4A5D54] max-w-[260px] mx-auto leading-relaxed">
                    {effectiveCustomerMode
                      ? 'Tap any green table to check its exact spot and reserve.'
                      : 'Click any table to see its photo, seats, status, waiter, and pinpoint location.'}
                  </p>
                </div>
              )}
            </section>

            {!effectiveCustomerMode && (
              <section className="bg-white border border-[#D4C8AA] rounded-2xl p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#0B3D2E]">
                    Upcoming Bookings
                  </h2>
                  <button
                    type="button"
                    onClick={() => setBookingsModalOpen(true)}
                    className="font-mono text-xs font-bold text-[#0B3D2E] hover:text-[#9F7C17] underline tabular-nums"
                  >
                    Open All ({activeReservationCount})
                  </button>
                </div>

                {bookings.filter((b) => isBookingBlocking(b.status)).length === 0 ? (
                  <p className="text-xs text-[#4A5D54] py-4">
                    No active table bookings yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#EFE8DA] max-h-[300px] overflow-y-auto">
                    {bookings
                      .filter((b) => isBookingBlocking(b.status))
                      .map((bk) => {
                        const normStatus = normalizeBookingStatus(bk.status);
                        return (
                          <div
                            key={bk.id}
                            className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const tbl = tables.find((t) => t.id === bk.tableId);
                                if (tbl) handleLocatePinpoint(tbl);
                              }}
                              className="text-left min-w-0 flex-1 hover:opacity-80"
                            >
                              <p className="text-xs font-bold text-[#0B3D2E] truncate">
                                {bk.tableNumber} · {bk.customerName} ({bk.partySize}p)
                              </p>
                              <p className="text-[11px] text-[#4A5D54] tabular-nums truncate">
                                {bk.date} {bk.time} · {normStatus} · {bk.bookedBy || 'Staff'}
                              </p>
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const tbl = tables.find((t) => t.id === bk.tableId);
                                  if (tbl) handleLocatePinpoint(tbl);
                                }}
                                className="min-h-[32px] px-2 py-1 rounded-lg bg-[#C9A227] text-[#0B3D2E] text-[11px] font-bold"
                              >
                                Locate
                              </button>
                              {isBookingReserved(bk.status) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateBookingStatus(bk.id, 'Arrived');
                                    onUpdateTableStatus(bk.tableId, 'Occupied', {
                                      occupiedSinceIso: new Date().toISOString(),
                                    });
                                  }}
                                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[11px] font-bold"
                                >
                                  Arrived
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </div>

      {/* Bookings Management Modal (Visible to Admin, Cashier, Waiter) */}
      {bookingsModalOpen && !effectiveCustomerMode && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Table Bookings Directory"
        >
          <div className="bg-white border border-[#D4C8AA] rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between gap-3 shrink-0">
              <div>
                <p className="text-xs font-bold text-[#C9A227]">
                  Reservations &amp; Arrival Control
                </p>
                <h3 className="text-lg font-extrabold text-white">
                  Table Bookings ({bookings.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBookingsModalOpen(false)}
                aria-label="Close bookings modal"
                className="p-2 rounded-lg text-white/80 hover:bg-[#072A1F]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-[#EFE8DA] bg-[#FAF4E6] space-y-3 shrink-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {/* Today / Upcoming / All */}
                <div className="flex items-center gap-1.5">
                  {(['today', 'upcoming', 'all'] as const).map((period) => (
                    <button
                      key={period}
                      type="button"
                      onClick={() => setBookingsPeriodFilter(period)}
                      className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize transition-colors ${
                        bookingsPeriodFilter === period
                          ? 'bg-[#0B3D2E] text-[#C9A227]'
                          : 'bg-white border border-[#D4C8AA] text-[#0B3D2E]'
                      }`}
                    >
                      {period === 'today'
                        ? 'Today'
                        : period === 'upcoming'
                          ? 'Upcoming'
                          : 'All'}
                    </button>
                  ))}
                </div>

                {/* Search by name / table / phone */}
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-[#4A5D54] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={bookingsSearch}
                    onChange={(e) => setBookingsSearch(e.target.value)}
                    placeholder="Search guest name, phone, or table (e.g. T5)..."
                    className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl bg-white border border-[#D4C8AA] text-xs text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    'All',
                    'Pending Payment',
                    'Confirmed',
                    'Arrived',
                    'Seated',
                    'Completed',
                    'Cancelled',
                    'No-show',
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setBookingsStatusFilter(st)}
                    className={`min-h-[30px] px-3 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                      bookingsStatusFilter === st
                        ? 'bg-[#C9A227] text-[#0B3D2E]'
                        : 'bg-white border border-[#D4C8AA] text-[#4A5D54]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 flex-1">
              {(() => {
                const today = getTodayDateString();
                const q = bookingsSearch.trim().toLowerCase();
                const filtered = bookings.filter((b) => {
                  const norm = normalizeBookingStatus(b.status);
                  if (bookingsPeriodFilter === 'today' && b.date !== today) return false;
                  if (bookingsPeriodFilter === 'upcoming' && b.date < today) return false;
                  if (bookingsStatusFilter !== 'All') {
                    if (bookingsStatusFilter === 'Confirmed') {
                      if (norm !== 'Reserved') return false;
                    } else if (bookingsStatusFilter === 'Seated') {
                      if (b.status !== 'Seated' && norm !== 'Arrived') return false;
                    } else if (norm !== bookingsStatusFilter && b.status !== bookingsStatusFilter) {
                      return false;
                    }
                  }
                  if (q) {
                    const matchName = b.customerName.toLowerCase().includes(q);
                    const matchTable = b.tableNumber.toLowerCase().includes(q);
                    const matchPhone = b.phone.toLowerCase().includes(q);
                    const matchArea = b.area.toLowerCase().includes(q);
                    const matchRef = (b.referenceCode || '').toLowerCase().includes(q);
                    if (!matchName && !matchTable && !matchPhone && !matchArea && !matchRef) return false;
                  }
                  return true;
                });

                if (filtered.length === 0) {
                  return (
                    <div className="py-12 text-center text-sm text-[#4A5D54]">
                      No reservations match the selected filter.
                    </div>
                  );
                }

                return filtered.map((bk) => {
                  const norm = normalizeBookingStatus(bk.status);
                  const badgeStyle =
                    norm === 'Pending Payment'
                      ? 'bg-[#EAB308] text-[#111A16]'
                      : norm === 'Reserved'
                        ? 'bg-[#EA580C] text-white'
                        : norm === 'Arrived'
                          ? 'bg-[#DC2626] text-white'
                          : norm === 'Completed'
                            ? 'bg-[#16A34A] text-white'
                            : norm === 'No-show'
                              ? 'bg-[#374151] text-white'
                              : 'bg-[#9CA3AF] text-white';
                  const tbl = tables.find((t) => t.id === bk.tableId);
                  const lateInfo = reservationPolicy
                    ? isBookingLateForArrival(bk, reservationPolicy)
                    : { isLate: false, minutesLate: 0, deadlineTimeLabel: '' };

                  return (
                    <div
                      key={bk.id}
                      className="rounded-xl border border-[#D4C8AA] bg-[#FAF4E6]/60 p-4 flex flex-col gap-3"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (tbl) handleLocatePinpoint(tbl);
                        }}
                        className="text-left flex-1 min-w-0 space-y-1 hover:opacity-85"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-lg bg-[#0B3D2E] text-[#C9A227] font-mono text-xs font-extrabold">
                            {bk.tableNumber}
                          </span>
                          {bk.referenceCode && (
                            <span className="px-2 py-0.5 rounded bg-white border border-[#D4C8AA] font-mono text-[10px] font-bold text-[#0B3D2E]">
                              {bk.referenceCode}
                            </span>
                          )}
                          <span className="text-xs font-bold text-[#0B3D2E]">
                            {bk.area}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${badgeStyle}`}>
                            {bk.status}
                          </span>
                          {bk.channel && (
                            <span className="px-1.5 py-0.5 rounded bg-[#EFE8DA] text-[10px] font-bold uppercase text-[#4A5D54]">
                              {bk.channel}
                            </span>
                          )}
                          {bk.paymentStatus && bk.paymentStatus !== 'not_required' && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                bk.paymentStatus === 'verified_paid'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : bk.paymentStatus === 'pending'
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-slate-200 text-slate-800'
                              }`}
                            >
                              {bk.paymentStatus === 'verified_paid'
                                ? `Paid ${formatRandComma(bk.depositPaid ?? 0)}`
                                : bk.paymentStatus === 'pending'
                                  ? `Deposit Due ${formatRandComma(bk.depositRequired ?? 0)}`
                                  : bk.paymentStatus.replace('_', ' ')}
                            </span>
                          )}
                          {lateInfo.isLate && (
                            <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 border border-red-300 text-[10px] font-extrabold">
                              Late +{lateInfo.minutesLate}m (Grace ended {lateInfo.deadlineTimeLabel})
                            </span>
                          )}
                          {bk.movedFromTableNumber && (
                            <span className="text-[10px] font-semibold text-[#9A3412]">
                              Moved from {bk.movedFromTableNumber}
                            </span>
                          )}
                        </div>

                        <p className="text-sm font-extrabold text-[#0B3D2E]">
                          {bk.customerName} · {bk.partySize} guests ·{' '}
                          <span className="font-mono text-xs font-semibold text-[#4A5D54]">
                            {bk.phone}
                          </span>
                          {bk.email ? (
                            <span className="text-[11px] font-normal text-[#4A5D54]"> · {bk.email}</span>
                          ) : null}
                        </p>

                        <p className="text-xs text-[#4A5D54] tabular-nums">
                          {bk.date} at {bk.time} · Booked by:{' '}
                          <span className="font-semibold text-[#0B3D2E]">
                            {bk.bookedBy || 'Staff'}
                          </span>
                          {bk.actualArrivedAtIso && (
                            <span>
                              {' '}
                              · Arrived{' '}
                              {new Date(bk.actualArrivedAtIso).toLocaleTimeString('en-ZA', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          )}
                        </p>

                        {bk.notes && (
                          <p className="text-xs text-[#0B3D2E] italic">
                            Guest notes: {bk.notes}
                          </p>
                        )}
                        {bk.moveReason && (
                          <p className="text-[11px] text-[#9A3412]">
                            Move reason: {bk.moveReason}
                          </p>
                        )}
                        {bk.cancelReason && (
                          <p className="text-[11px] text-red-700 font-semibold">
                            Cancel reason: {bk.cancelReason}
                          </p>
                        )}
                        {paymentCheckMsg[bk.id] && (
                          <p className="text-[11px] text-[#0B3D2E] font-bold">
                            {paymentCheckMsg[bk.id]}
                          </p>
                        )}
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {tbl && (
                          <button
                            type="button"
                            onClick={() => handleLocatePinpoint(tbl)}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-bold inline-flex items-center gap-1"
                          >
                            <Crosshair className="w-3.5 h-3.5" />
                            <span>Locate</span>
                          </button>
                        )}

                        {(norm === 'Reserved' || norm === 'Arrived') &&
                          (onStartOrderForBooking || onStartOrderForTable) && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setBookingsModalOpen(false);
                                  if (onStartOrderForBooking) {
                                    onStartOrderForBooking(bk, 'pay_now');
                                  } else if (onStartOrderForTable) {
                                    onStartOrderForTable(
                                      bk.tableNumber,
                                      areaToOrderType(bk.area),
                                      'pay_now'
                                    );
                                  }
                                }}
                                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1"
                              >
                                <Store className="w-3.5 h-3.5" />
                                <span>Open Order</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setBookingsModalOpen(false);
                                  if (onStartOrderForBooking) {
                                    onStartOrderForBooking(bk, 'open_tab');
                                  } else if (onStartOrderForTable) {
                                    onStartOrderForTable(
                                      bk.tableNumber,
                                      areaToOrderType(bk.area),
                                      'open_tab'
                                    );
                                  }
                                }}
                                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#072A1F] hover:bg-[#0B3D2E] text-white border border-[#C9A227]/70 text-xs font-bold inline-flex items-center gap-1"
                              >
                                <Wine className="w-3.5 h-3.5 text-[#C9A227]" />
                                <span>Open Tab</span>
                              </button>
                            </>
                          )}

                        {norm === 'Reserved' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateBookingStatus(bk.id, 'Arrived');
                                onUpdateTableStatus(bk.tableId, 'Occupied', {
                                  occupiedSinceIso: new Date().toISOString(),
                                });
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Arrived / Occupied</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onUpdateBookingStatus(bk.id, 'No-show')}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] bg-white text-[#4A5D54] text-xs font-semibold"
                            >
                              No-show
                            </button>
                          </>
                        )}

                        {canEditTimeGuests && onEditBooking && (norm === 'Reserved' || norm === 'Arrived') && (
                          <button
                            type="button"
                            onClick={() => openEditBookingDialog(bk)}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] bg-white text-[#0B3D2E] text-xs font-bold inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}

                        {canCancelOrMoveBooking && onEditBooking && norm === 'Reserved' && (
                          <button
                            type="button"
                            onClick={() => openMoveBookingDialog(bk)}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#C9A227] bg-white text-[#0B3D2E] text-xs font-bold inline-flex items-center gap-1"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>Move</span>
                          </button>
                        )}

                        {bk.status === 'Pending Payment' && onVerifyReservationPayment && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ref = bk.paymentReference || bk.referenceCode || '';
                              if (!ref) return;
                              try {
                                const resp = await fetch(`/api/reservations/payfast/status/${encodeURIComponent(ref)}`);
                                const data = await resp.json() as {
                                  status?: string;
                                  verifiedServerSide?: boolean;
                                  providerPaymentId?: string;
                                  amountGross?: number;
                                };
                                if (data.verifiedServerSide && data.status === 'verified_paid') {
                                  await onVerifyReservationPayment({
                                    bookingId: bk.id,
                                    reference: ref,
                                    providerPaymentId: data.providerPaymentId,
                                    amountGross: data.amountGross,
                                  });
                                  setPaymentCheckMsg((p) => ({
                                    ...p,
                                    [bk.id]: 'Payment verified by server. Booking confirmed.',
                                  }));
                                } else {
                                  setPaymentCheckMsg((p) => ({
                                    ...p,
                                    [bk.id]: `Server status: ${data.status || 'pending'}. Not verified yet.`,
                                  }));
                                }
                              } catch {
                                setPaymentCheckMsg((p) => ({
                                  ...p,
                                  [bk.id]: 'Unable to reach payment verification endpoint.',
                                }));
                              }
                            }}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                          >
                            Verify Payment
                          </button>
                        )}

                        {norm === 'Reserved' && onExtendBookingGrace && (
                          <button
                            type="button"
                            onClick={() => onExtendBookingGrace(bk.id, 15)}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#C9A227] bg-white text-[#0B3D2E] text-xs font-bold"
                          >
                            +15m Grace
                          </button>
                        )}

                        {norm === 'Arrived' && (
                          <button
                            type="button"
                            onClick={() => onUpdateBookingStatus(bk.id, 'Completed')}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold"
                          >
                            Complete
                          </button>
                        )}

                        {canAuthorizeRefunds &&
                          onRecordReservationRefund &&
                          (bk.depositPaid ?? 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundTargetBooking(bk);
                                setRefundAmountInput(String(bk.depositPaid ?? 0));
                                setRefundReasonInput('');
                              }}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-indigo-300 bg-indigo-50 text-indigo-900 text-xs font-bold"
                            >
                              Refund / Deposit
                            </button>
                          )}

                        {canCancelOrMoveBooking && (norm === 'Reserved' || norm === 'Arrived') && (
                          <button
                            type="button"
                            onClick={() => openCancelBookingDialog(bk)}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-bold inline-flex items-center gap-1"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        )}
                      </div>
                      </div>

                      {/* Internal Staff Notes */}
                      {onUpdateBookingInternalNote && (
                        <div className="pt-2 border-t border-[#EFE8DA] flex items-center gap-2 text-xs">
                          <input
                            type="text"
                            maxLength={240}
                            value={
                              internalNoteDrafts[bk.id] !== undefined
                                ? internalNoteDrafts[bk.id]
                                : bk.internalNotes || ''
                            }
                            onChange={(e) =>
                              setInternalNoteDrafts((p) => ({ ...p, [bk.id]: e.target.value }))
                            }
                            placeholder="Internal staff note (not shown to guest)..."
                            className="flex-1 min-h-[32px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateBookingInternalNote(
                                bk.id,
                                (internalNoteDrafts[bk.id] ?? bk.internalNotes ?? '').trim()
                              )
                            }
                            className="min-h-[32px] px-3 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[11px] font-bold"
                          >
                            Save Note
                          </button>
                        </div>
                      )}
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          {refundTargetBooking && canAuthorizeRefunds && onRecordReservationRefund && (
            <div className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4">
              <div className="bg-white border-2 border-[#0B3D2E] rounded-2xl max-w-md w-full p-5 space-y-3 text-xs text-[#0B3D2E] shadow-2xl">
                <h4 className="text-sm font-extrabold">
                  Authorize Deposit Decision · {refundTargetBooking.referenceCode || refundTargetBooking.tableNumber}
                </h4>
                <p className="text-[#4A5D54]">
                  Verified Deposit Paid: <strong className="font-mono">{formatRandComma(refundTargetBooking.depositPaid ?? 0)}</strong>
                </p>
                <label className="space-y-1 block">
                  <span className="font-bold block">Decision</span>
                  <select
                    value={refundDecisionInput}
                    onChange={(e) =>
                      setRefundDecisionInput(
                        e.target.value as 'full_refund' | 'partial_refund' | 'forfeited' | 'waived' | 'credit_kept'
                      )
                    }
                    className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA]"
                  >
                    <option value="full_refund">Full Refund</option>
                    <option value="partial_refund">Partial Refund</option>
                    <option value="forfeited">Forfeited (No-Show / Late Cancel)</option>
                    <option value="credit_kept">Keep as Restaurant Credit</option>
                    <option value="waived">Waived</option>
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="font-bold block">Refund Amount (R)</span>
                  <input
                    type="number"
                    min={0}
                    max={refundTargetBooking.depositPaid ?? 0}
                    step={10}
                    value={refundAmountInput}
                    onChange={(e) => setRefundAmountInput(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] font-mono"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-bold block">Reason (required for audit log)</span>
                  <input
                    type="text"
                    value={refundReasonInput}
                    onChange={(e) => setRefundReasonInput(e.target.value)}
                    placeholder="Reason for refund / forfeiture..."
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA]"
                  />
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRefundTargetBooking(null)}
                    className="min-h-[38px] px-3 rounded-xl border border-[#D4C8AA]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!refundReasonInput.trim()}
                    onClick={() => {
                      onRecordReservationRefund({
                        bookingId: refundTargetBooking.id,
                        amount: Math.max(0, Number(refundAmountInput) || 0),
                        decision: refundDecisionInput,
                        reason: refundReasonInput.trim(),
                      });
                      setRefundTargetBooking(null);
                    }}
                    className="min-h-[38px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-extrabold disabled:opacity-50"
                  >
                    Record Decision
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Booking Form Modal (No Double Booking Protection) */}
      {bookingTableId && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Book table form"
        >
          <form
            onSubmit={handleBookingSubmit}
            className="bg-white border border-[#D4C8AA] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-[#C9A227]">Reserve Table</p>
                <h3 className="text-base font-extrabold text-white">
                  Book {bookingTargetTable?.tableNumber} — {bookingTargetTable?.area}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBookingTableId(null);
                  setBookingErrorBanner('');
                }}
                aria-label="Close booking form"
                className="p-1.5 rounded-lg text-white/80 hover:bg-[#072A1F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 max-h-[82vh] overflow-y-auto">
              {(bookingConflictCheck.hasConflict || bookingErrorBanner) && (
                <div className="p-3.5 rounded-xl bg-[#FEF2F2] border-2 border-[#DC2626] text-[#7F1D1D] flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <p className="font-extrabold uppercase tracking-wide">
                      Double Booking Blocked
                    </p>
                    <p className="font-bold">
                      {bookingErrorBanner || bookingConflictCheck.reason}
                    </p>
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Name *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#4A5D54] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={bookingName}
                    onChange={(e) => setBookingName(e.target.value)}
                    placeholder="Guest full name"
                    className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Phone *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#4A5D54] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    maxLength={32}
                    value={bookingPhone}
                    onChange={(e) => setBookingPhone(e.target.value)}
                    placeholder="082 123 4567"
                    className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={bookingDate}
                    onChange={(e) => {
                      setBookingDate(e.target.value);
                      setBookingErrorBanner('');
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                    Time *
                  </label>
                  <input
                    type="time"
                    required
                    value={bookingTime}
                    onChange={(e) => {
                      setBookingTime(e.target.value);
                      setBookingErrorBanner('');
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  How many people *
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-[#4A5D54] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    min={1}
                    max={24}
                    required
                    value={bookingPartySize}
                    onChange={(e) => setBookingPartySize(e.target.value)}
                    className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#D4C8AA] text-sm font-mono text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Notes (optional)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={bookingNotes}
                  onChange={(e) => setBookingNotes(e.target.value)}
                  placeholder="Birthday, high chair, braai preference..."
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                />
              </div>

              <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#C9A227] text-xs font-semibold text-[#0B3D2E] flex items-center justify-between">
                <span>Remote Booking Deposit (credited off bill)</span>
                <span className="font-mono font-extrabold text-[#9F7C17]">R 100,00</span>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setBookingTableId(null);
                    setBookingErrorBanner('');
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D4C8AA] text-xs font-semibold text-[#4A5D54]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bookingConflictCheck.hasConflict}
                  className={`min-h-[44px] px-5 py-2 rounded-xl text-xs font-bold ${
                    bookingConflictCheck.hasConflict
                      ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                      : 'bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227]'
                  }`}
                >
                  Confirm Reservation
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Admin Cancel Booking Modal (Reason Required) */}
      {cancelTargetBooking && canCancelOrMoveBooking && (
        <div
          className="fixed inset-0 z-[60] bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cancel Booking with Reason"
        >
          <form
            onSubmit={handleConfirmCancelBooking}
            className="bg-white border border-[#D4C8AA] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#C9A227]">
                Admin: Cancel Booking ({cancelTargetBooking.tableNumber})
              </h3>
              <button
                type="button"
                onClick={() => setCancelTargetBooking(null)}
                className="p-1.5 rounded-lg text-white/80 hover:bg-[#072A1F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <p className="text-xs font-semibold text-[#0B3D2E]">
                Cancelling reservation for{' '}
                <span className="font-extrabold">
                  {cancelTargetBooking.customerName}
                </span>{' '}
                ({cancelTargetBooking.date} at {cancelTargetBooking.time}).
              </p>
              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Reason for Cancellation *
                </label>
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={cancelReasonInput}
                  onChange={(e) => setCancelReasonInput(e.target.value)}
                  placeholder="e.g. Guest called to cancel, VIP reallocation..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTargetBooking(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D4C8AA] text-xs font-semibold text-[#4A5D54]"
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                >
                  Confirm Cancel
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Admin Move Booking Modal (Reason Required + Conflict Guard) */}
      {moveTargetBooking && canCancelOrMoveBooking && (
        <div
          className="fixed inset-0 z-[60] bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Move Booking to Another Table"
        >
          <form
            onSubmit={handleConfirmMoveBooking}
            className="bg-white border border-[#D4C8AA] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#C9A227]">
                Admin: Move Booking ({moveTargetBooking.customerName})
              </h3>
              <button
                type="button"
                onClick={() => setMoveTargetBooking(null)}
                className="p-1.5 rounded-lg text-white/80 hover:bg-[#072A1F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              {moveErrorText && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#DC2626] text-xs font-bold text-[#7F1D1D]">
                  {moveErrorText}
                </div>
              )}
              <p className="text-xs text-[#4A5D54]">
                Current Table:{' '}
                <span className="font-bold text-[#0B3D2E]">
                  {moveTargetBooking.tableNumber} ({moveTargetBooking.area})
                </span>{' '}
                · {moveTargetBooking.date} {moveTargetBooking.time}
              </p>
              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  New Table *
                </label>
                <select
                  required
                  value={moveDestTableId}
                  onChange={(e) => {
                    setMoveDestTableId(e.target.value);
                    setMoveErrorText('');
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                >
                  <option value="">Select destination table...</option>
                  {tables
                    .filter((t) => t.id !== moveTargetBooking.tableId)
                    .map((t) => {
                      const conflict = checkTableDoubleBooking({
                        table: t,
                        date: moveTargetBooking.date,
                        time: moveTargetBooking.time,
                        bookings,
                        excludeBookingId: moveTargetBooking.id,
                      });
                      return (
                        <option
                          key={t.id}
                          value={t.id}
                          disabled={conflict.hasConflict}
                        >
                          {t.tableNumber} · {t.area} ({t.seats} seats)
                          {conflict.hasConflict ? ' [Blocked]' : ` [${t.status}]`}
                        </option>
                      );
                    })}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Reason for Moving Booking *
                </label>
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={moveReasonInput}
                  onChange={(e) => setMoveReasonInput(e.target.value)}
                  placeholder="e.g. Larger party requested patio shade..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMoveTargetBooking(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D4C8AA] text-xs font-semibold text-[#4A5D54]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold"
                >
                  Move Booking
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Edit Time / Guests Modal (Admin & Cashier) */}
      {editTargetBooking && canEditTimeGuests && (
        <div
          className="fixed inset-0 z-[60] bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Booking Time and Guests"
        >
          <form
            onSubmit={handleConfirmEditBooking}
            className="bg-white border border-[#D4C8AA] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#C9A227]">
                Edit Booking — {editTargetBooking.tableNumber}
              </h3>
              <button
                type="button"
                onClick={() => setEditTargetBooking(null)}
                className="p-1.5 rounded-lg text-white/80 hover:bg-[#072A1F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              {editErrorText && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#DC2626] text-xs font-bold text-[#7F1D1D]">
                  {editErrorText}
                </div>
              )}
              <p className="text-xs font-bold text-[#0B3D2E]">
                {editTargetBooking.customerName} · {editTargetBooking.date}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                    Time *
                  </label>
                  <input
                    type="time"
                    required
                    value={editTimeInput}
                    onChange={(e) => {
                      setEditTimeInput(e.target.value);
                      setEditErrorText('');
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                    Guests *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    required
                    value={editGuestsInput}
                    onChange={(e) => setEditGuestsInput(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] font-mono text-sm text-[#0B3D2E]"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={editNotesInput}
                  onChange={(e) => setEditNotesInput(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTargetBooking(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D4C8AA] text-xs font-semibold text-[#4A5D54]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Add Table Modal (Admin Mode) */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add new table"
        >
          <form
            onSubmit={handleCreateTableSubmit}
            className="bg-white border border-[#D4C8AA] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#C9A227]">
                Add Table(s) to Floor Map
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Close add table modal"
                className="p-1.5 rounded-lg text-white/80 hover:bg-[#072A1F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 max-h-[82vh] overflow-y-auto">
              <div className="px-3 py-2 rounded-xl bg-[#FAF4E6] border border-[#C9A227]/60 text-[11px] font-semibold text-[#0B3D2E] flex items-center justify-between gap-2">
                <span>Adding inside: <strong className="font-extrabold">{newTableArea}</strong></span>
                <span className="text-[#4A5D54]">Includes Locate &amp; QR</span>
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Selected Area *
                </label>
                <select
                  value={newTableArea}
                  onChange={(e) => setNewTableArea(e.target.value as FloorArea)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                >
                  {activeAreas.map((area) => (
                    <option key={area.id} value={area.name}>
                      {area.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                    Table # *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={16}
                    value={newTableNumber}
                    onChange={(e) => setNewTableNumber(e.target.value)}
                    placeholder="P1"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm font-mono font-bold text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                    Seats *
                  </label>
                  <select
                    value={newTableSeats}
                    onChange={(e) => setNewTableSeats(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                  >
                    {[1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? 'seat' : 'seats'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                    Qty (1-12)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={newTableCount}
                    onChange={(e) => setNewTableCount(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] font-mono text-sm text-[#0B3D2E]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Table Photo (optional)
                </label>
                <input
                  ref={addPhotoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleUploadNewPhoto(e)}
                  className="hidden"
                />
                <input
                  ref={addCameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleUploadNewPhoto(e)}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => addPhotoInputRef.current?.click()}
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{newTablePhotoUrl ? 'Photo Attached ✓' : 'Upload Photo'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addCameraInputRef.current?.click()}
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-[#C9A227] bg-white text-[#0B3D2E] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Camera className="w-4 h-4 text-[#9F7C17]" />
                    <span>Take Photo</span>
                  </button>
                  {newTablePhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setNewTablePhotoUrl('')}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-xs font-semibold"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Location Note
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={newTableNote}
                  onChange={(e) => setNewTableNote(e.target.value)}
                  placeholder="e.g. Patio terrace near braai"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Initial Status
                </label>
                <select
                  value={newTableStatus}
                  onChange={(e) => setNewTableStatus(e.target.value as TableStatus)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                >
                  {ALL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D4C8AA] text-xs font-semibold text-[#4A5D54]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold"
                >
                  Add to Map
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Single Table QR / General QR Modal */}
      {qrModalTable && (() => {
        const effectiveSingleMode = qrSettings
          ? globalQrMode === 'single_qr'
            ? 'general'
            : 'table'
          : qrModalViewMode;
        return (
          <div
            className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Table QR Code"
          >
            <div className="bg-white border border-[#D4C8AA] rounded-2xl max-w-sm w-full overflow-hidden shadow-2xl text-center">
              <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between">
                <h3 className="text-base font-extrabold text-[#C9A227]">
                  {!qrEnabled
                    ? 'QR Codes Turned OFF'
                    : effectiveSingleMode === 'general'
                      ? 'Option 1: General QR (All)'
                      : `Option 2: QR — ${qrModalTable.tableNumber}`}
                </h3>
                <button
                  type="button"
                  onClick={() => setQrModalTable(null)}
                  aria-label="Close QR modal"
                  className="p-1.5 rounded-lg text-white/80 hover:bg-[#072A1F]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {canEditLayout && qrSettings && onUpdateQrSettings ? (
                  <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-2 text-xs text-left">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0B3D2E]">Admin QR Status:</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateQrSettings({ ...qrSettings, qrEnabled: !qrEnabled })
                        }
                        className={`min-h-[30px] px-3 rounded-lg font-extrabold text-white ${
                          qrEnabled ? 'bg-[#16A34A]' : 'bg-[#DC2626]'
                        }`}
                      >
                        {qrEnabled ? 'QR ON' : 'QR OFF'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white border border-[#D4C8AA]">
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateQrSettings({ ...qrSettings, distributionMode: 'single_qr' });
                          setQrModalViewMode('general');
                        }}
                        className={`min-h-[32px] px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                          globalQrMode === 'single_qr'
                            ? 'bg-[#0B3D2E] text-[#C9A227]'
                            : 'text-[#0B3D2E] hover:bg-[#FAF4E6]'
                        }`}
                      >
                        Opt 1: General QR
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateQrSettings({ ...qrSettings, distributionMode: 'per_table' });
                          setQrModalViewMode('table');
                        }}
                        className={`min-h-[32px] px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                          globalQrMode === 'per_table'
                            ? 'bg-[#0B3D2E] text-[#C9A227]'
                            : 'text-[#0B3D2E] hover:bg-[#FAF4E6]'
                        }`}
                      >
                        Opt 2: Dedicated QR
                      </button>
                    </div>
                  </div>
                ) : !qrSettings ? (
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA]">
                    <button
                      type="button"
                      onClick={() => setQrModalViewMode('table')}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                        qrModalViewMode === 'table'
                          ? 'bg-[#0B3D2E] text-[#C9A227]'
                          : 'text-[#0B3D2E] hover:bg-white'
                      }`}
                    >
                      Table {qrModalTable.tableNumber} QR
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrModalViewMode('general')}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                        qrModalViewMode === 'general'
                          ? 'bg-[#0B3D2E] text-[#C9A227]'
                          : 'text-[#0B3D2E] hover:bg-white'
                      }`}
                    >
                      General QR (All)
                    </button>
                  </div>
                ) : null}

                {!qrEnabled ? (
                  <div className="p-6 rounded-2xl bg-[#FAF4E6] border border-[#D4C8AA] text-xs text-[#4A5D54] space-y-1">
                    <p className="font-bold text-sm text-[#0B3D2E]">QR Ordering Paused</p>
                    <p>Admin has turned QR codes OFF for tables and rooms.</p>
                  </div>
                ) : (
                  <>
                    <div className="inline-flex p-4 rounded-2xl bg-white border-2 border-[#C9A227]">
                      <QRCodeSVG
                        value={
                          effectiveSingleMode === 'general'
                            ? buildGeneralQrUrl()
                            : buildTableQrUrl(qrModalTable.tableNumber)
                        }
                        size={184}
                        fgColor="#0B3D2E"
                        bgColor="#FFFFFF"
                      />
                    </div>

                    <div>
                      <p className="text-base font-extrabold text-[#0B3D2E]">
                        {effectiveSingleMode === 'general'
                          ? `${restaurantName} — General QR (All Tables & Rooms)`
                          : `Dedicated QR: ${qrModalTable.tableNumber} - ${qrModalTable.area}`}
                      </p>
                      <p className="text-xs text-[#4A5D54] mt-0.5">
                        {effectiveSingleMode === 'general'
                          ? 'Guest scans, then must enter their table or room number plus their details.'
                          : `Locked to ${qrModalTable.tableNumber} (${qrModalTable.seats} seats) — guest cannot change table number.`}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {effectiveSingleMode === 'table' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewScannedCode(qrModalTable.tableNumber);
                            setCustomerPreview(true);
                            setQrModalTable(null);
                            handleLocatePinpoint(qrModalTable);
                          }}
                          className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-bold"
                        >
                          Preview Map Spot
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className={`${
                          effectiveSingleMode === 'general' ? 'flex-1 justify-center' : ''
                        } min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5`}
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* All Table QR Codes / General QR Printable Sheet Modal */}
      {allQrModalOpen && (() => {
        const effectiveAllMode = qrSettings
          ? globalQrMode === 'single_qr'
            ? 'general_poster'
            : 'all_tables'
          : allQrViewMode;
        return (
          <div
            className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Table QR Codes"
          >
            <div className="bg-white border border-[#D4C8AA] rounded-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="px-5 py-4 bg-[#0B3D2E] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div>
                  <h3 className="text-base font-extrabold text-[#C9A227]">
                    Table &amp; Room QR Settings &amp; Print Sheet
                  </h3>
                  <p className="text-xs text-white/80">
                    {!qrEnabled
                      ? 'QR Codes are OFF for all tables & rooms.'
                      : effectiveAllMode === 'general_poster'
                        ? 'Option 1 Active: One General QR for all tables & rooms.'
                        : `Option 2 Active: Dedicated QR per Table (${tables.length}) and Room.`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canEditLayout && qrSettings && onUpdateQrSettings && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateQrSettings({ ...qrSettings, qrEnabled: !qrEnabled })
                        }
                        className={`min-h-[36px] px-3 rounded-xl font-extrabold text-xs text-white ${
                          qrEnabled ? 'bg-[#16A34A]' : 'bg-[#DC2626]'
                        }`}
                      >
                        {qrEnabled ? 'QR ON' : 'QR OFF'}
                      </button>
                      <div className="inline-flex p-1 rounded-xl bg-[#072A1F] border border-[#C9A227]/40">
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateQrSettings({ ...qrSettings, distributionMode: 'single_qr' });
                            setAllQrViewMode('general_poster');
                          }}
                          className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                            globalQrMode === 'single_qr'
                              ? 'bg-[#C9A227] text-[#0B3D2E]'
                              : 'text-white/85 hover:text-white'
                          }`}
                        >
                          Opt 1: General QR
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateQrSettings({ ...qrSettings, distributionMode: 'per_table' });
                            setAllQrViewMode('all_tables');
                          }}
                          className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                            globalQrMode === 'per_table'
                              ? 'bg-[#C9A227] text-[#0B3D2E]'
                              : 'text-white/85 hover:text-white'
                          }`}
                        >
                          Opt 2: Dedicated ({tables.length})
                        </button>
                      </div>
                    </>
                  )}

                  {qrEnabled && (
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#C9A227] text-[#0B3D2E] text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{effectiveAllMode === 'general_poster' ? 'Print Poster' : 'Print All'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAllQrModalOpen(false)}
                    aria-label="Close all QR codes modal"
                    className="p-1.5 rounded-lg text-white/80 hover:bg-[#072A1F]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {!qrEnabled ? (
                <div className="p-8 text-center text-sm text-[#4A5D54] space-y-2">
                  <p className="text-base font-extrabold text-[#0B3D2E]">
                    QR Ordering is Turned OFF
                  </p>
                  <p className="text-xs">
                    Admin can click QR ON above to activate General or Dedicated QRs across all tables and rooms.
                  </p>
                </div>
              ) : effectiveAllMode === 'general_poster' ? (
                <div className="p-8 overflow-y-auto flex flex-col items-center justify-center text-center space-y-4">
                  <div className="p-6 rounded-2xl border-2 border-[#C9A227] bg-[#FAF4E6] max-w-sm w-full flex flex-col items-center gap-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-[#9A7412]">
                      {restaurantName}
                    </p>
                    <h4 className="text-lg font-extrabold text-[#0B3D2E]">
                      Option 1: General Menu &amp; Ordering QR
                    </h4>
                    <div className="p-4 bg-white rounded-2xl border-2 border-[#0B3D2E]">
                      <QRCodeSVG
                        value={buildGeneralQrUrl()}
                        size={210}
                        fgColor="#0B3D2E"
                        bgColor="#FFFFFF"
                      />
                    </div>
                    <p className="text-xs font-semibold text-[#4A5D54]">
                      One QR for all tables &amp; rooms — guest scans, then enters their table or room number plus their details.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-5 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {tables.map((table) => (
                    <div
                      key={table.id}
                      className="p-4 rounded-xl border border-[#C9A227]/60 bg-[#FAF4E6] flex flex-col items-center text-center gap-2"
                    >
                      <p className="font-mono text-sm font-extrabold text-[#0B3D2E]">
                        {table.tableNumber} · {table.seats} seats
                      </p>
                      <div className="p-2 bg-white rounded-lg border border-[#D4C8AA]">
                        <QRCodeSVG
                          value={buildTableQrUrl(table.tableNumber)}
                          size={112}
                          fgColor="#0B3D2E"
                          bgColor="#FFFFFF"
                        />
                      </div>
                      <p className="text-[11px] font-bold text-[#0B3D2E]">
                        {table.area}
                      </p>
                      <p className="text-[10px] text-[#4A5D54] truncate max-w-full">
                        Locked to {table.tableNumber}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Rename / Redesign / Reorder / Remove Area Modal */}
      {renamingArea && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit floor area"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = newAreaNameInput.trim();
              if (!clean) return;
              const origWidth = renamingArea.bounds.xMax - renamingArea.bounds.xMin;
              const origHeight = renamingArea.bounds.yMax - renamingArea.bounds.yMin;
              const safeLeft = Math.min(82, Math.max(1, areaEditBounds.xMin));
              const safeTop = Math.min(440, Math.max(2, areaEditBounds.yMin));
              const safeWidth = Math.min(99 - safeLeft, Math.max(16, areaEditBounds.width));
              const safeHeight = Math.min(440, Math.max(18, areaEditBounds.height));
              const nextBounds = {
                xMin: safeLeft,
                xMax: safeLeft + safeWidth,
                yMin: safeTop,
                yMax: safeTop + safeHeight,
              };
              const boundsChanged =
                Math.abs(safeLeft - renamingArea.bounds.xMin) > 0.1 ||
                Math.abs(safeTop - renamingArea.bounds.yMin) > 0.1 ||
                Math.abs(safeWidth - origWidth) > 0.1 ||
                Math.abs(safeHeight - origHeight) > 0.1;

              if (designModeActive) {
                const oldName = renamingArea.name;
                const dx = safeLeft - renamingArea.bounds.xMin;
                const dy = safeTop - renamingArea.bounds.yMin;
                setDraftAreas((prev) =>
                  prev.map((a) =>
                    a.id === renamingArea.id || a.name === oldName
                      ? {
                          ...a,
                          name: clean,
                          subtitle: newAreaSubtitleInput.trim(),
                          bounds: boundsChanged ? nextBounds : a.bounds,
                        }
                      : a
                  )
                );
                if (boundsChanged || clean !== oldName) {
                  const b = boundsChanged ? nextBounds : renamingArea.bounds;
                  const padX = Math.min(4, (b.xMax - b.xMin) * 0.12);
                  const padTop = Math.min(10, (b.yMax - b.yMin) * 0.24);
                  const padBot = Math.min(5, (b.yMax - b.yMin) * 0.14);
                  setDraftTables((prev) =>
                    prev.map((t) => {
                      if (t.area !== oldName) return t;
                      const rawX = boundsChanged ? t.x + dx : t.x;
                      const rawY = boundsChanged ? t.y + dy : t.y;
                      return {
                        ...t,
                        area: clean,
                        x: Number(Math.min(b.xMax - padX, Math.max(b.xMin + padX, rawX)).toFixed(1)),
                        y: Number(Math.min(b.yMax - padBot, Math.max(b.yMin + padTop, rawY)).toFixed(1)),
                      };
                    })
                  );
                }
                setAreaFocus('All');
              } else {
                if (boundsChanged && onMoveArea) {
                  const dx = safeLeft - renamingArea.bounds.xMin;
                  const dy = safeTop - renamingArea.bounds.yMin;
                  void onMoveArea(renamingArea.name, nextBounds, dx, dy);
                }
                if (onRenameArea) {
                  onRenameArea(renamingArea.name, clean, newAreaSubtitleInput);
                }
                if (areaFocus === renamingArea.name) setAreaFocus(clean);
              }
              setRenamingArea(null);
            }}
            className="bg-white border border-[#D4C8AA] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#C9A227]">
                Edit &amp; Redesign Area — {renamingArea.name}
              </h3>
              <button
                type="button"
                onClick={() => setRenamingArea(null)}
                aria-label="Close edit area modal"
                className="p-1.5 rounded-lg text-white/80 hover:bg-[#072A1F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Area Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={48}
                  value={newAreaNameInput}
                  onChange={(e) => setNewAreaNameInput(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm font-bold text-[#0B3D2E]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Subtitle / Description
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={newAreaSubtitleInput}
                  onChange={(e) => setNewAreaSubtitleInput(e.target.value)}
                  placeholder="e.g. Open-air deck & terrace"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>

              {/* Reorder Area Tab Position */}
              {(designModeActive || onReorderArea) && activeAreas.length > 1 && (
                <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-2">
                  <span className="text-[11px] font-extrabold text-[#0B3D2E] uppercase tracking-wide block">
                    Reorder Area Tab Position
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={activeAreas.findIndex((a) => a.name === renamingArea.name) === 0}
                      onClick={() => {
                        if (designModeActive) {
                          setDraftAreas((prev) => {
                            const idx = prev.findIndex((a) => a.id === renamingArea.id);
                            if (idx <= 0) return prev;
                            const copy = [...prev];
                            const [moved] = copy.splice(idx, 1);
                            copy.splice(idx - 1, 0, moved);
                            return copy;
                          });
                        } else if (onReorderArea) {
                          onReorderArea(renamingArea.name, 'left');
                        }
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#D4C8AA] bg-white hover:bg-[#EFE8DA] disabled:opacity-40 text-xs font-bold text-[#0B3D2E]"
                    >
                      ← Move Earlier
                    </button>
                    <button
                      type="button"
                      disabled={
                        activeAreas.findIndex((a) => a.name === renamingArea.name) ===
                        activeAreas.length - 1
                      }
                      onClick={() => {
                        if (designModeActive) {
                          setDraftAreas((prev) => {
                            const idx = prev.findIndex((a) => a.id === renamingArea.id);
                            if (idx === -1 || idx >= prev.length - 1) return prev;
                            const copy = [...prev];
                            const [moved] = copy.splice(idx, 1);
                            copy.splice(idx + 1, 0, moved);
                            return copy;
                          });
                        } else if (onReorderArea) {
                          onReorderArea(renamingArea.name, 'right');
                        }
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#D4C8AA] bg-white hover:bg-[#EFE8DA] disabled:opacity-40 text-xs font-bold text-[#0B3D2E]"
                    >
                      Move Later →
                    </button>
                  </div>
                </div>
              )}

              {/* Redesign Area Size & Position (Tables stay inside automatically) */}
              <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#C9A227]/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-[#0B3D2E] uppercase tracking-wide">
                    Redesign Position &amp; Size (%)
                  </span>
                  <span className="text-[10px] text-[#4A5D54] font-semibold">
                    Tables stay inside area
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="text-[10px] font-bold text-[#4A5D54] block mb-0.5">
                      Left (%)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={80}
                      value={areaEditBounds.xMin}
                      onChange={(e) =>
                        setAreaEditBounds((b) => ({
                          ...b,
                          xMin: Number(e.target.value) || 1,
                        }))
                      }
                      className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] bg-white font-mono text-xs font-bold text-[#0B3D2E]"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#4A5D54] block mb-0.5">
                      Top (%)
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={440}
                      value={areaEditBounds.yMin}
                      onChange={(e) =>
                        setAreaEditBounds((b) => ({
                          ...b,
                          yMin: Number(e.target.value) || 2,
                        }))
                      }
                      className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] bg-white font-mono text-xs font-bold text-[#0B3D2E]"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#4A5D54] block mb-0.5">
                      Width (%)
                    </label>
                    <input
                      type="number"
                      min={16}
                      max={96}
                      value={areaEditBounds.width}
                      onChange={(e) =>
                        setAreaEditBounds((b) => ({
                          ...b,
                          width: Number(e.target.value) || 24,
                        }))
                      }
                      className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] bg-white font-mono text-xs font-bold text-[#0B3D2E]"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#4A5D54] block mb-0.5">
                      Height (%)
                    </label>
                    <input
                      type="number"
                      min={18}
                      max={440}
                      value={areaEditBounds.height}
                      onChange={(e) =>
                        setAreaEditBounds((b) => ({
                          ...b,
                          height: Number(e.target.value) || 30,
                        }))
                      }
                      className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] bg-white font-mono text-xs font-bold text-[#0B3D2E]"
                    />
                  </div>
                </div>
              </div>

              {/* Remove Area Section */}
              {(designModeActive || onDeleteArea) && activeAreas.length > 1 && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-red-200 space-y-2">
                  <label className="text-[11px] font-bold text-red-800 block">
                    Delete Area ({tables.filter((t) => t.area === renamingArea.name).length} tables inside)
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={removeReassignArea}
                      onChange={(e) => setRemoveReassignArea(e.target.value)}
                      className="flex-1 min-h-[36px] px-2.5 py-1 rounded-lg border border-red-200 bg-white text-xs font-semibold text-[#0B3D2E]"
                    >
                      {activeAreas
                        .filter((a) => a.name !== renamingArea.name)
                        .map((a) => (
                          <option key={a.id} value={a.name}>
                            Move tables to: {a.name}
                          </option>
                        ))}
                      <option value="__DELETE_TABLES__">Delete tables in this area too</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const target =
                          removeReassignArea === '__DELETE_TABLES__'
                            ? undefined
                            : removeReassignArea ||
                              activeAreas.find((a) => a.name !== renamingArea.name)?.name;
                        if (designModeActive) {
                          setDraftAreas((prev) => prev.filter((a) => a.name !== renamingArea.name));
                          if (target) {
                            const targetArea = draftAreas.find((a) => a.name === target);
                            setDraftTables((prev) =>
                              prev.map((t) => {
                                if (t.area !== renamingArea.name) return t;
                                const spot = findOpenSpotInArea(target, prev, draftAreas);
                                return {
                                  ...t,
                                  area: target,
                                  x: targetArea ? spot.x : t.x,
                                  y: targetArea ? spot.y : t.y,
                                };
                              })
                            );
                          } else {
                            setDraftTables((prev) =>
                              prev.filter((t) => t.area !== renamingArea.name)
                            );
                          }
                          setAreaFocus('All');
                        } else if (onDeleteArea) {
                          onDeleteArea(renamingArea.name, target);
                          if (areaFocus === renamingArea.name) setAreaFocus('All');
                        }
                        setRenamingArea(null);
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Area</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#EFE8DA]">
                <button
                  type="button"
                  onClick={() => setRenamingArea(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D4C8AA] text-xs font-semibold text-[#4A5D54]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Apply Changes</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Add New Floor Area Modal */}
      {addAreaModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add new floor area"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = createAreaName.trim();
              if (!clean) return;
              if (activeAreas.some((a) => a.name.toLowerCase() === clean.toLowerCase())) {
                return;
              }

              let bounds: FloorAreaConfig['bounds'];
              if (createAreaPlacement === 'inside' && activeAreas.length > 0) {
                const host =
                  activeAreas.find((a) => a.name === createAreaHostName) ?? activeAreas[0];
                const hw = host.bounds.xMax - host.bounds.xMin;
                const hh = host.bounds.yMax - host.bounds.yMin;
                const insetW = Math.max(16, Math.round(hw * 0.65));
                const insetH = Math.max(18, Math.round(hh * 0.6));
                const left = Number((host.bounds.xMin + (hw - insetW) / 2).toFixed(1));
                const top = Number((host.bounds.yMin + Math.max(6, (hh - insetH) / 2)).toFixed(1));
                bounds = {
                  xMin: left,
                  xMax: Number((left + insetW).toFixed(1)),
                  yMin: top,
                  yMax: Number((top + insetH).toFixed(1)),
                };
              } else {
                bounds = findSeparateAreaSlot(activeAreas);
              }

              if (designModeActive) {
                const createdArea: FloorAreaConfig = {
                  id: `area_${Date.now()}`,
                  name: clean,
                  subtitle: createAreaSubtitle.trim() || 'Custom Dining Zone',
                  iconKey: 'default',
                  bounds,
                };
                setDraftAreas((prev) => [...prev, createdArea]);
                setAreaFocus('All');
              } else if (onAddArea) {
                onAddArea(clean, createAreaSubtitle);
                setAreaFocus('All');
              }
              setAddAreaModalOpen(false);
            }}
            className="bg-white border border-[#D4C8AA] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#C9A227]">
                Add New Floor Area
              </h3>
              <button
                type="button"
                onClick={() => setAddAreaModalOpen(false)}
                aria-label="Close add area modal"
                className="p-1.5 rounded-lg text-white/80 hover:bg-[#072A1F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Area Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={48}
                  value={createAreaName}
                  onChange={(e) => setCreateAreaName(e.target.value)}
                  placeholder="e.g. Garden Lounge"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm font-bold text-[#0B3D2E]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B3D2E] block mb-1">
                  Subtitle / Description (optional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={createAreaSubtitle}
                  onChange={(e) => setCreateAreaSubtitle(e.target.value)}
                  placeholder="e.g. Shaded garden seating"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>

              <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-2">
                <span className="text-[11px] font-extrabold text-[#0B3D2E] uppercase tracking-wide block">
                  Where to Create This Area
                </span>
                <label className="flex items-start gap-2 text-xs text-[#0B3D2E] cursor-pointer">
                  <input
                    type="radio"
                    name="createAreaPlacement"
                    checked={createAreaPlacement === 'separate'}
                    onChange={() => setCreateAreaPlacement('separate')}
                    className="mt-0.5 accent-[#0B3D2E]"
                  />
                  <span>
                    <strong className="block">Separate New Area (Recommended)</strong>
                    <span className="text-[11px] text-[#4A5D54]">
                      Creates an independent area on its own floor space — never inside another area.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-xs text-[#0B3D2E] cursor-pointer">
                  <input
                    type="radio"
                    name="createAreaPlacement"
                    checked={createAreaPlacement === 'inside'}
                    onChange={() => {
                      setCreateAreaPlacement('inside');
                      if (!createAreaHostName && activeAreas[0]) {
                        setCreateAreaHostName(activeAreas[0].name);
                      }
                    }}
                    className="mt-0.5 accent-[#0B3D2E]"
                  />
                  <span>
                    <strong className="block">Inside Another Area</strong>
                    <span className="text-[11px] text-[#4A5D54]">
                      Place this sub-zone inside an existing area you select.
                    </span>
                  </span>
                </label>

                {createAreaPlacement === 'inside' && activeAreas.length > 0 && (
                  <select
                    value={createAreaHostName || activeAreas[0].name}
                    onChange={(e) => setCreateAreaHostName(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] bg-white text-xs font-bold text-[#0B3D2E]"
                  >
                    {activeAreas.map((a) => (
                      <option key={a.id} value={a.name}>
                        Inside: {a.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddAreaModalOpen(false)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D4C8AA] text-xs font-semibold text-[#4A5D54]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold"
                >
                  Create Area
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
