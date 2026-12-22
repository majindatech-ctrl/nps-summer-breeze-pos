import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRightLeft,
  Banknote,
  BedDouble,
  Calculator,
  Calendar,
  CheckCircle2,
  ChefHat,
  ChevronRight,
  Clock,
  CreditCard,
  Eye,
  FolderOpen,
  HeartHandshake,
  Landmark,
  MapPin,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Minus,
  Monitor,
  Plus,
  Printer,
  Receipt,
  Settings2,
  ShoppingBag,
  SlidersHorizontal,
  Split,
  Trash2,
  Users,
  Utensils,
  Wine,
  X,
} from 'lucide-react';
import {
  BnbRoom,
  CartItem,
  KitchenTicketStage,
  OrderType,
  PaymentMethod,
  PosOrder,
  Product,
  RestaurantTable,
  RoomServiceDetails,
  SettlementMode,
  SplitBillEntry,
  StaffMember,
  StaffRole,
  TableBooking,
  TipCategory,
  UniversalDisplayConfig,
} from '../types/pos';
import { DELIVERY_ZONES } from '../data/defaultDeliveries';
import { computeInclusiveVat, formatRandComma } from '../utils/rand';
import { isDrinkProduct } from '../utils/menuClassification';
import { ManagerOverrideModal } from './ManagerOverrideModal';
import { canPerformPrivilegedAction } from '../utils/deviceAccess';
import {
  formatOptionsLabel,
  formatRoomServiceSummary,
  getQuickChoicesForProduct,
  hasRoomServiceDetails,
  ORDER_QUICK_CHOICES,
  ROOM_CLEANING_TIMES,
  ROOM_SERVICE_LOCATIONS,
  ROOM_WAKEUP_TIMES,
} from '../utils/orderPreferences';
import { CashUpModal } from './CashUpModal';
import {
  buildByItemSplits,
  buildEqualSplits,
  formatTipCategoryLabel,
  getOrderSalesExclTip,
  resolveOrderTipCategory,
  summarizeSalesAndTips,
  summarizeSplits,
  TIP_CATEGORY_OPTIONS,
} from '../utils/settlementUtils';
import { ProductVisual } from './ProductVisual';

export interface CheckoutPayload {
  cashTendered?: number;
  splitCashAmount?: number;
  splitCardAmount?: number;
  depositDeducted?: number;
  depositPaid?: number;
  balanceDue?: number;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  deliveryArea?: string;
  deliveryFee?: number;
  appFee?: number;
  roomId?: string;
  roomNumber?: string;
  postToRoomFolio?: boolean;
  settlementMode?: SettlementMode;
  paymentMethod?: PaymentMethod;
  isOpenTab?: boolean;
  customerApproved?: boolean;
  sentToKitchen?: boolean;
  sentToBar?: boolean;
  sentToRoomService?: boolean;
  estimatedMinutes?: number;
  tipAmount?: number;
  tipPercent?: number;
  tipType?: TipCategory;
  tipRecipient?: string;
  waiterName?: string;
  splitEntries?: SplitBillEntry[];
  bookingId?: string;
}

interface CartPanelProps {
  cashierName: string;
  cart: CartItem[];
  orderType: OrderType;
  onOrderTypeChange: (type: OrderType) => void;
  tableOrCustomer: string;
  onTableOrCustomerChange: (val: string) => void;
  discountPercent: number;
  onDiscountPercentChange: (pct: number) => void;
  paymentMethod: PaymentMethod;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  notes: string;
  onNotesChange: (val: string) => void;
  taxRate: number;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  total: number;
  onIncrement: (productId: string) => void;
  onDecrement: (productId: string) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onCheckout: (payload: CheckoutPayload) => void;
  isSubmitting: boolean;
  onOpenReceipts?: () => void;
  onCloseMobileDrawer?: () => void;
  tables?: RestaurantTable[];
  bookings?: TableBooking[];
  rooms?: BnbRoom[];
  canTakePayment?: boolean;
  canDelivery?: boolean;
  barTillMode?: boolean;
  openBarTabs?: PosOrder[];
  onSettleBarTab?: (orderId: string, method: 'Cash' | 'Card') => void;
  onOpenTableMap?: () => void;
  onSeatBooking?: (booking: TableBooking) => void;
  activeOpenTab?: PosOrder | null;
  openTabs?: PosOrder[];
  onAppendToOpenTab?: (
    orderId: string,
    items: CartItem[],
    note: string,
    customerApproved?: boolean,
    stationMeta?: {
      sentToKitchen?: boolean;
      sentToBar?: boolean;
      sentToRoomService?: boolean;
      estimatedMinutes?: number;
    }
  ) => void;
  onUpdateOpenTab?: (
    orderId: string,
    updates: Partial<PosOrder> & { appendItems?: CartItem[]; appendNote?: string }
  ) => void;
  onSelectOpenTabTarget?: (order: PosOrder) => void;
  maxTipPercent?: number;
  isAdmin?: boolean;
  onUpdateMaxTipPercent?: (pct: number) => void;
  waiters?: StaffMember[];
  activeBookingForTable?: TableBooking | null;
  displays?: UniversalDisplayConfig[];
  customerDisplayEnabled?: boolean;
  onToggleCustomerDisplay?: (enabled: boolean) => void;
  selectedCustomerDisplaySlug?: string;
  onChangeCustomerDisplaySlug?: (slug: string) => void;
  customerDisplayStageMode?: 'auto' | 'idle' | 'paying' | 'thank_you';
  onChangeCustomerDisplayStageMode?: (mode: 'auto' | 'idle' | 'paying' | 'thank_you') => void;
  onOpenCustomerDisplayPreview?: () => void;
  onSelectedTipChange?: (pct: number) => void;
  staffList?: StaffMember[];
  allOrders?: PosOrder[];
  canViewCashUp?: boolean;
  initialSettlementMode?: SettlementMode | null;
  onConsumeInitialSettlementMode?: () => void;
  onHandoverTabs?: (orderIds: string[], toStaffName: string, note?: string) => void;
  onAddStaff?: (member: Omit<StaffMember, 'id'>) => void;
  products?: Product[];
  categories?: string[];
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
  onBackToMenu?: () => void;
  orderQuickChoices?: string[];
  onOrderQuickChoicesChange?: (choices: string[]) => void;
  roomServiceDetails?: RoomServiceDetails;
  onRoomServiceDetailsChange?: (details: RoomServiceDetails) => void;
  estimatedMinutes?: number;
  autoEstimatedMinutes?: number;
  manualEtaMinutes?: number | null;
  onManualEtaChange?: (mins: number | null) => void;
  onUpdateCartItemNote?: (
    productId: string,
    prefs: { quickChoices?: string[]; itemNote?: string; splitOne?: boolean }
  ) => void;
  onUpdateOrderEta?: (orderId: string, mins: number) => void;
  currentStaffRole?: StaffRole;
  onDiscountApproved?: (pct: number, approvedBy: string, reason: string) => void;
  readOnly?: boolean;
  canOperateCashUp?: boolean;
  onBlockedAction?: () => void;
}

const ORDER_SOURCES: Array<{
  id: OrderType;
  label: string;
  activeClass: string;
}> = [
  { id: 'In-Store', label: 'In-Store / Table', activeClass: 'bg-[#16A34A] text-white border-[#14532D]' },
  { id: 'Takeaway', label: 'Takeaway', activeClass: 'bg-[#C9A227] text-[#0B3D2E] border-[#9F7C17]' },
  { id: 'Room Service', label: 'Room Service', activeClass: 'bg-[#0B3D2E] text-[#C9A227] border-[#072A1F]' },
  { id: 'Own Delivery', label: 'Delivery', activeClass: 'bg-[#2563EB] text-white border-[#1E40AF]' },
];

const DISCOUNT_OPTIONS = [0, 10, 15, 25];
const DELIVERY_SOURCE_TYPES: OrderType[] = ['Own Delivery', 'Uber Eats', 'Bolt Food', 'Mr D'];
const TIP_PERCENT_PRESETS = [0, 5, 10, 15, 20];

const SETTLEMENT_MODE_OPTIONS: Array<{ id: SettlementMode; label: string }> = [
  { id: 'pay_now', label: 'Pay Full' },
  { id: 'split_equal', label: 'Split Equal' },
  { id: 'split_by_item', label: 'Split Item' },
  { id: 'split_by_person', label: 'Split Person' },
  { id: 'deposit_balance', label: 'Deposit + Bal' },
  { id: 'charge_to_room', label: 'To Room' },
];

export const CartPanel: React.FC<CartPanelProps> = ({
  cashierName,
  cart,
  orderType,
  onOrderTypeChange,
  tableOrCustomer,
  onTableOrCustomerChange,
  discountPercent,
  onDiscountPercentChange,
  paymentMethod,
  onPaymentMethodChange,
  notes,
  onNotesChange,
  taxRate,
  subtotal,
  discountAmount,
  taxAmount,
  total,
  onIncrement,
  onDecrement,
  onRemoveItem,
  onClearCart,
  onCheckout,
  isSubmitting,
  onOpenReceipts,
  onCloseMobileDrawer,
  tables = [],
  bookings = [],
  rooms = [],
  canTakePayment = true,
  canDelivery = true,
  barTillMode = false,
  openBarTabs = [],
  onSettleBarTab,
  onOpenTableMap,
  onSeatBooking,
  activeOpenTab = null,
  openTabs = [],
  onAppendToOpenTab,
  onUpdateOpenTab,
  onSelectOpenTabTarget,
  maxTipPercent = 20,
  isAdmin = false,
  onUpdateMaxTipPercent,
  waiters = [],
  activeBookingForTable = null,
  displays = [],
  customerDisplayEnabled = true,
  onToggleCustomerDisplay,
  selectedCustomerDisplaySlug = 'customer1',
  onChangeCustomerDisplaySlug,
  customerDisplayStageMode = 'auto',
  onChangeCustomerDisplayStageMode,
  onOpenCustomerDisplayPreview,
  onSelectedTipChange,
  staffList = [],
  allOrders = [],
  canViewCashUp = false,
  initialSettlementMode = null,
  onConsumeInitialSettlementMode,
  onHandoverTabs,
  onAddStaff,
  products = [],
  categories = [],
  selectedCategory = 'All',
  onSelectCategory,
  onBackToMenu,
  orderQuickChoices = [],
  onOrderQuickChoicesChange,
  roomServiceDetails = {},
  onRoomServiceDetailsChange,
  estimatedMinutes = 15,
  autoEstimatedMinutes = 15,
  manualEtaMinutes = null,
  onManualEtaChange,
  onUpdateCartItemNote,
  onUpdateOrderEta,
  currentStaffRole,
  onDiscountApproved,
  readOnly = false,
  canOperateCashUp = true,
  onBlockedAction,
}) => {
  // Modal states
  const [pendingDiscountPct, setPendingDiscountPct] = useState<number | null>(null);
  const [customerReviewModalOpen, setCustomerReviewModalOpen] = useState<boolean>(false);
  const [customerApproved, setCustomerApproved] = useState<boolean>(false);
  const [reviewPromptHint, setReviewPromptHint] = useState<boolean>(false);
  const [sendConfirmBanner, setSendConfirmBanner] = useState<{
    roundLabel: string;
    foodCount: number;
    drinkCount: number;
    roomService?: boolean;
    etaMins: number;
    target: string;
  } | null>(null);
  const [viewTabModalOpen, setViewTabModalOpen] = useState<boolean>(false);
  const [payBillModalOpen, setPayBillModalOpen] = useState<boolean>(false);
  const [tabsModalScope, setTabsModalScope] = useState<'my' | 'all' | null>(null);
  const [myTipsModalOpen, setMyTipsModalOpen] = useState<boolean>(false);
  const [cashUpModalOpen, setCashUpModalOpen] = useState<boolean>(false);
  const [editingCartItem, setEditingCartItem] = useState<CartItem | null>(null);
  const [itemEditChoices, setItemEditChoices] = useState<string[]>([]);
  const [itemEditNote, setItemEditNote] = useState<string>('');
  const [itemEditSplitOne, setItemEditSplitOne] = useState<boolean>(false);
  const [orderOptionsModalOpen, setOrderOptionsModalOpen] = useState<boolean>(false);
  const [expandedReviewOpen, setExpandedReviewOpen] = useState<boolean>(false);
  const [autoCollapseSeconds, setAutoCollapseSeconds] = useState<number>(10);
  const [lastExpandedActivityMs, setLastExpandedActivityMs] = useState<number>(() => Date.now());

  const openExpandedReview = () => {
    setLastExpandedActivityMs(Date.now());
    setAutoCollapseSeconds(10);
    setExpandedReviewOpen(true);
  };

  const touchExpandedActivity = () => {
    setLastExpandedActivityMs(Date.now());
    setAutoCollapseSeconds(10);
  };

  // Auto-return from full-screen review to small panel after 10s of inactivity (without losing order)
  const hasSubModalOpen =
    customerReviewModalOpen ||
    viewTabModalOpen ||
    payBillModalOpen ||
    Boolean(tabsModalScope) ||
    myTipsModalOpen ||
    cashUpModalOpen ||
    Boolean(editingCartItem) ||
    orderOptionsModalOpen;

  useEffect(() => {
    if (!expandedReviewOpen) return;
    if (hasSubModalOpen) {
      setLastExpandedActivityMs(Date.now());
      setAutoCollapseSeconds(10);
      return;
    }
    const timer = window.setInterval(() => {
      const elapsedMs = Date.now() - lastExpandedActivityMs;
      const remaining = Math.max(0, Math.ceil((10000 - elapsedMs) / 1000));
      setAutoCollapseSeconds(remaining);
      if (elapsedMs >= 10000) {
        setExpandedReviewOpen(false);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [expandedReviewOpen, hasSubModalOpen, lastExpandedActivityMs]);

  // Reset customer approval whenever cart or table changes
  useEffect(() => {
    setCustomerApproved(false);
    setReviewPromptHint(false);
    if (cart.length > 0) {
      setSendConfirmBanner(null);
    }
  }, [cart, tableOrCustomer]);

  useEffect(() => {
    setSendConfirmBanner(null);
  }, [tableOrCustomer]);

  // Pay Bill modal settlement state
  const [billSettlementMode, setBillSettlementMode] = useState<SettlementMode>('pay_now');
  const [billPayMethod, setBillPayMethod] = useState<'Card' | 'Cash' | 'Split' | 'EFT' | 'Room Folio'>('Card');
  const [cashTenderedInput, setCashTenderedInput] = useState<string>('');
  const [splitCashInput, setSplitCashInput] = useState<string>('');
  const [splitCardInput, setSplitCardInput] = useState<string>('');
  const [splitCount, setSplitCount] = useState<number>(2);
  const [splitEntries, setSplitEntries] = useState<SplitBillEntry[]>([]);
  const [itemAssignments, setItemAssignments] = useState<Record<string, string>>({});
  const [personLabels, setPersonLabels] = useState<string[]>(['Guest 1', 'Guest 2']);
  const [depositInput, setDepositInput] = useState<string>('0');
  const [billRoomId, setBillRoomId] = useState<string>(rooms[0]?.id ?? '');

  // Tip state inside Pay Bill
  const [tipMode, setTipMode] = useState<'none' | 'percent' | 'custom'>('none');
  const [tipPercent, setTipPercent] = useState<number>(0);
  const [customTipInput, setCustomTipInput] = useState<string>('');
  const [tipType, setTipType] = useState<TipCategory>(barTillMode ? 'bar' : 'card');
  const [tipTypeManual, setTipTypeManual] = useState<boolean>(false);
  const [tipRecipient, setTipRecipient] = useState<string>(
    activeOpenTab?.waiterName || cashierName
  );

  // Handover shift state
  const [handoverTargetName, setHandoverTargetName] = useState<string>('');
  const [handoverNote, setHandoverNote] = useState<string>('');
  const [handoverFeedback, setHandoverFeedback] = useState<string>('');

  // Delivery details
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('hartenbos');

  // Room service details
  const activeRooms = rooms.filter((r) => r.status === 'Occupied' || r.status === 'Reserved');
  const [selectedRoomId, setSelectedRoomId] = useState<string>(
    activeRooms[0]?.id ?? rooms[0]?.id ?? ''
  );
  const [postToRoomFolio, setPostToRoomFolio] = useState<boolean>(true);

  // Keep selectedRoomId and billRoomId synced with tableOrCustomer / activeOpenTab
  useEffect(() => {
    const cleanTarget = tableOrCustomer.trim();
    const roomMatch = cleanTarget.match(/^Room\s+([a-z0-9-]+)/i);
    const matchedRoom =
      (activeOpenTab?.roomId && rooms.find((r) => r.id === activeOpenTab.roomId)) ||
      (roomMatch &&
        rooms.find((r) => r.roomNumber.trim().toLowerCase() === roomMatch[1].toLowerCase())) ||
      (activeOpenTab?.roomNumber &&
        rooms.find(
          (r) => r.roomNumber.trim().toLowerCase() === activeOpenTab.roomNumber!.trim().toLowerCase()
        ));
    if (matchedRoom) {
      setSelectedRoomId(matchedRoom.id);
      setBillRoomId(matchedRoom.id);
    }
  }, [tableOrCustomer, activeOpenTab?.id, activeOpenTab?.roomId, activeOpenTab?.roomNumber, rooms]);

  // Sync initial settlement mode if passed from Table Map / BNB Rooms without blocking menu ordering
  useEffect(() => {
    if (initialSettlementMode) {
      setBillSettlementMode(initialSettlementMode);
      if (initialSettlementMode === 'open_tab' && activeOpenTab && cart.length === 0) {
        setViewTabModalOpen(true);
      }
      onConsumeInitialSettlementMode?.();
    }
  }, [initialSettlementMode, activeOpenTab, cart.length, onConsumeInitialSettlementMode]);

  // Sync tip recipient from active tab or cashier
  useEffect(() => {
    if (activeOpenTab?.waiterName) {
      setTipRecipient(activeOpenTab.waiterName);
    } else if (!tipRecipient) {
      setTipRecipient(cashierName);
    }
  }, [activeOpenTab?.id, activeOpenTab?.waiterName, cashierName, tipRecipient]);

  // Auto-set tip type based on method
  useEffect(() => {
    if (tipTypeManual) return;
    if (barTillMode) {
      setTipType('bar');
    } else if (orderType === 'Room Service' || billSettlementMode === 'charge_to_room') {
      setTipType('room');
    } else if (billPayMethod === 'Cash') {
      setTipType('cash');
    } else if (billPayMethod === 'Split') {
      setTipType('split');
    } else {
      setTipType('card');
    }
  }, [barTillMode, orderType, billSettlementMode, billPayMethod, tipTypeManual]);

  const isDelivery = DELIVERY_SOURCE_TYPES.includes(orderType);
  const isRoomService = orderType === 'Room Service' || billSettlementMode === 'charge_to_room';
  const selectedZone = DELIVERY_ZONES.find((z) => z.id === selectedZoneId) ?? DELIVERY_ZONES[1];
  const deliveryFee = isDelivery ? selectedZone.fee : 0;

  // Booking deposit match
  const matchedBookingDeposit = useMemo(() => {
    if (
      activeBookingForTable &&
      !activeBookingForTable.depositApplied &&
      (activeBookingForTable.depositAmount ?? 100) > 0
    ) {
      return activeBookingForTable;
    }
    return bookings.find(
      (b) =>
        (b.status === 'Reserved' ||
          b.status === 'Arrived' ||
          b.status === 'Confirmed' ||
          b.status === 'Seated') &&
        !b.depositApplied &&
        (b.depositAmount ?? 100) > 0 &&
        tableOrCustomer.trim().toLowerCase() === b.tableNumber.toLowerCase()
    );
  }, [activeBookingForTable, bookings, tableOrCustomer]);

  const depositDeducted =
    orderType === 'In-Store' && matchedBookingDeposit
      ? Math.min(total + deliveryFee, matchedBookingDeposit.depositAmount ?? 100)
      : 0;

  // Tab calculations
  const tabBaseBalance = activeOpenTab
    ? (activeOpenTab.balanceDue ?? activeOpenTab.total)
    : 0;

  // Total Calculation Fix:
  // line items sum = subtotal
  // VAT 15% is included (show amount only, do not add again)
  // tip only if selected
  // Total = subtotal - discount + tip (e.g. 295 + 225 = 520)
  const currentCartLineSum = useMemo(() => {
    return Number(cart.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2));
  }, [cart]);

  const billBaseAmount = Number(
    (tabBaseBalance + (cart.length > 0 ? currentCartLineSum - discountAmount : 0)).toFixed(2)
  );

  const billMaxTipRand = Number(((billBaseAmount * maxTipPercent) / 100).toFixed(2));

  const computedTipAmount = useMemo(() => {
    if (billBaseAmount <= 0 || tipMode === 'none') return 0;
    if (tipMode === 'percent') {
      const cappedPct = Math.min(tipPercent, maxTipPercent);
      return Number(((billBaseAmount * cappedPct) / 100).toFixed(2));
    }
    const rawCustom = Math.max(0, parseFloat(customTipInput) || 0);
    return Number(Math.min(rawCustom, billMaxTipRand).toFixed(2));
  }, [billBaseAmount, tipMode, tipPercent, maxTipPercent, customTipInput, billMaxTipRand]);

  // Grand Total = billBaseAmount + tip (VAT 15% is already included in prices)
  const billGrandTotal = Number((billBaseAmount + computedTipAmount).toFixed(2));

  // Split calculations
  useEffect(() => {
    if (billSettlementMode === 'split_equal') {
      setSplitEntries(buildEqualSplits(billGrandTotal, splitCount, 0));
    } else if (billSettlementMode === 'split_by_person') {
      setSplitEntries((prev) => {
        if (prev.length === personLabels.length) return prev;
        return buildEqualSplits(billGrandTotal, personLabels.length, 0).map((sp, i) => ({
          ...sp,
          label: personLabels[i] || sp.label,
        }));
      });
    } else if (billSettlementMode === 'split_by_item') {
      const itemsToSplit = activeOpenTab ? [...activeOpenTab.items, ...cart] : cart;
      setSplitEntries(
        buildByItemSplits(
          itemsToSplit.map((i) => ({
            productId: i.productId,
            name: i.name,
            price: i.price,
            quantity: i.quantity,
            category: 'Main Dishes',
          })),
          itemAssignments,
          personLabels
        )
      );
    } else {
      setSplitEntries([]);
    }
  }, [billSettlementMode, splitCount, billGrandTotal, activeOpenTab, cart, itemAssignments, personLabels]);

  const splitSummary = useMemo(
    () => summarizeSplits(splitEntries, billGrandTotal),
    [splitEntries, billGrandTotal]
  );

  // Cash tendered calculations
  const parsedCash = parseFloat(cashTenderedInput);
  const changeDue =
    billPayMethod === 'Cash' && !Number.isNaN(parsedCash)
      ? Math.max(0, parsedCash - billGrandTotal)
      : 0;
  const cashInsufficient =
    billSettlementMode === 'pay_now' &&
    billPayMethod === 'Cash' &&
    cashTenderedInput.trim() !== '' &&
    !Number.isNaN(parsedCash) &&
    parsedCash < billGrandTotal;

  // Split cash + card calculations
  const parsedSplitCash = Math.max(0, parseFloat(splitCashInput) || 0);
  const parsedSplitCard = Math.max(0, parseFloat(splitCardInput) || 0);
  const splitSum = Number((parsedSplitCash + parsedSplitCard).toFixed(2));
  const splitShort =
    billSettlementMode === 'pay_now' &&
    billPayMethod === 'Split' &&
    splitSum + 0.001 < billGrandTotal;

  // My Tabs, All Tabs & Handover targets
  const myTabs = useMemo(
    () =>
      openTabs.filter((t) => {
        const owner = (t.waiterName || t.cashierName || '').trim().toLowerCase();
        return owner === cashierName.trim().toLowerCase();
      }),
    [openTabs, cashierName]
  );

  const handoverTargets = useMemo(() => {
    const pool = staffList.length > 0 ? staffList : waiters;
    return pool.filter(
      (s) =>
        s.active &&
        s.name.trim().toLowerCase() !== cashierName.trim().toLowerCase() &&
        (s.role === 'Waiter' ||
          s.role === 'Barman' ||
          s.role === 'Cashier' ||
          s.role === 'Manager' ||
          s.role === 'Admin')
    );
  }, [staffList, waiters, cashierName]);

  useEffect(() => {
    if (!handoverTargetName && handoverTargets.length > 0) {
      setHandoverTargetName(handoverTargets[0].name);
    }
  }, [handoverTargets, handoverTargetName]);

  // Daily metrics for Tips & Cash-Up
  const todayOrders = useMemo(() => {
    const todayKey = new Date().toDateString();
    const source = allOrders.length > 0 ? allOrders : openTabs;
    return source.filter(
      (o) => o.status !== 'Voided' && new Date(o.createdAtIso).toDateString() === todayKey
    );
  }, [allOrders, openTabs]);

  const todaySalesAndTips = useMemo(() => summarizeSalesAndTips(todayOrders), [todayOrders]);

  const myTipsTodayEntry = useMemo(
    () =>
      todaySalesAndTips.byServer.find(
        (row) => row.serverName.trim().toLowerCase() === cashierName.trim().toLowerCase()
      ) ?? null,
    [todaySalesAndTips, cashierName]
  );

  const myTipOrdersToday = useMemo(
    () =>
      todayOrders.filter(
        (o) =>
          (o.tipAmount || 0) > 0 &&
          (o.tipRecipient || o.waiterName || o.cashierName || '').trim().toLowerCase() ===
            cashierName.trim().toLowerCase()
      ),
    [todayOrders, cashierName]
  );

  const formatElapsedShort = (iso: string): string => {
    const diffMins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
    if (diffMins < 60) return `${diffMins}m ago`;
    const hrs = Math.floor(diffMins / 60);
    return `${hrs}h ${diffMins % 60}m ago`;
  };

  const totalCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const selectedRoomObj = rooms.find((r) => r.id === selectedRoomId);

  // Helper to find product picture/category for line item
  const findProductForLine = (productId: string, name: string, baseProductId?: string): Product | undefined => {
    const baseId = baseProductId || productId.split('::')[0];
    return products.find(
      (p) => p.id === baseId || p.id === productId || p.name.toLowerCase() === name.toLowerCase()
    );
  };

  // Food (Chef) vs Drink (Barman) split count for current cart
  const cartRoutingCounts = useMemo(() => {
    let food = 0;
    let drinks = 0;
    for (const item of cart) {
      const baseId = item.baseProductId || item.productId.split('::')[0];
      const prod = products.find(
        (p) => p.id === baseId || p.id === item.productId || p.name.toLowerCase() === item.name.toLowerCase()
      );
      const cat = item.category || prod?.category || '';
      if (isDrinkProduct({ category: cat, name: item.name })) {
        drinks += item.quantity;
      } else {
        food += item.quantity;
      }
    }
    return { food, drinks };
  }, [cart, products]);

  // Display Totals (VAT 15% included in prices, shown for info only — never added again)
  const displaySubtotal = activeOpenTab
    ? Number((tabBaseBalance + currentCartLineSum).toFixed(2))
    : subtotal;
  const displayTotal = activeOpenTab ? billBaseAmount : total;
  const displayVatIncluded = computeInclusiveVat(displayTotal, taxRate);

  // Determine current round number
  const roundNumber = activeOpenTab ? (activeOpenTab.currentRound || 1) + 1 : 1;
  const roundLabel = `Round ${roundNumber}`;

  // Handle order source switching while keeping target linked
  const handleSelectOrderSource = (nextType: OrderType) => {
    onOrderTypeChange(nextType);
    if (nextType === 'Room Service') {
      const fallbackRoom = selectedRoomObj || activeRooms[0] || rooms[0];
      if (fallbackRoom && !/^room\s+/i.test(tableOrCustomer.trim())) {
        setSelectedRoomId(fallbackRoom.id);
        setBillRoomId(fallbackRoom.id);
        onTableOrCustomerChange(
          `Room ${fallbackRoom.roomNumber}${fallbackRoom.guestName ? ` · ${fallbackRoom.guestName}` : ''}`
        );
      }
    } else if (nextType === 'In-Store' && !barTillMode) {
      if (!tableOrCustomer.trim() || /^room\s+/i.test(tableOrCustomer.trim())) {
        onTableOrCustomerChange(tables[0]?.tableNumber || 'T1');
      }
    }
  };

  // ACTION 1: SEND ORDER TO KITCHEN / BAR / ROOM SERVICE
  // Requires Customer Review first; routes Food -> Chef bumper, Drinks -> Barman bumper, Room Service -> Room ticket
  const handleSendOrderToStation = (
    targetStation: 'all' | 'kitchen' | 'bar' | 'room_service' = 'all'
  ) => {
    if (cart.length === 0) {
      if (activeOpenTab) {
        setViewTabModalOpen(true);
      }
      return;
    }

    if (!customerApproved) {
      setReviewPromptHint(true);
      setCustomerReviewModalOpen(true);
      return;
    }

    const sentFood = targetStation === 'bar' ? 0 : cartRoutingCounts.food;
    const sentDrinks = targetStation === 'kitchen' ? 0 : cartRoutingCounts.drinks;
    const sentRoomServiceFlag =
      targetStation === 'room_service' || (targetStation === 'all' && isRoomService);
    const sentKitchenFlag =
      targetStation === 'kitchen' || (targetStation === 'all' && sentFood > 0);
    const sentBarFlag =
      targetStation === 'bar' || (targetStation === 'all' && sentDrinks > 0);
    const sentRoundLabel = roundLabel;
    const usedEta = estimatedMinutes;

    if (activeOpenTab && onUpdateOpenTab) {
      onUpdateOpenTab(activeOpenTab.id, {
        appendItems: cart,
        appendNote: notes,
        customerApproved: true,
        estimatedMinutes: usedEta,
        etaMinutes: usedEta,
        sentToKitchen: Boolean(activeOpenTab.sentToKitchen || sentKitchenFlag),
        sentToBar: Boolean(activeOpenTab.sentToBar || sentBarFlag),
        sentToRoomService: Boolean(activeOpenTab.sentToRoomService || sentRoomServiceFlag),
        sentAtIso: new Date().toISOString(),
        kitchenStage: 'New',
        status: 'Preparing',
      });
      onClearCart();
      onNotesChange('');
      setCustomerApproved(false);
      setReviewPromptHint(false);
      setSendConfirmBanner({
        roundLabel: sentRoundLabel,
        foodCount: sentFood,
        drinkCount: sentDrinks,
        roomService: sentRoomServiceFlag,
        etaMins: usedEta,
        target: activeOpenTab.tableOrCustomer,
      });
      return;
    }

    const targetLabel =
      isRoomService && selectedRoomObj
        ? `Room ${selectedRoomObj.roomNumber}`
        : barTillMode
          ? tableOrCustomer.trim() || 'Bar Counter'
          : tableOrCustomer.trim() || tables[0]?.tableNumber || 'T1';

    onCheckout({
      settlementMode: 'open_tab',
      isOpenTab: true,
      customerApproved: true,
      sentToKitchen: sentKitchenFlag,
      sentToBar: sentBarFlag,
      sentToRoomService: sentRoomServiceFlag,
      estimatedMinutes: usedEta,
      waiterName: cashierName,
      customerName: customerName.trim() || undefined,
      customerPhone: customerPhone.trim() || undefined,
      deliveryAddress: deliveryAddress.trim() || undefined,
      deliveryFee: deliveryFee > 0 ? deliveryFee : undefined,
      roomId: isRoomService ? selectedRoomObj?.id : undefined,
      roomNumber: isRoomService ? selectedRoomObj?.roomNumber : undefined,
      postToRoomFolio: isRoomService && postToRoomFolio,
      bookingId: activeBookingForTable?.id || matchedBookingDeposit?.id,
    });

    onClearCart();
    onNotesChange('');
    setCustomerApproved(false);
    setReviewPromptHint(false);
    setSendConfirmBanner({
      roundLabel: sentRoundLabel,
      foodCount: sentFood,
      drinkCount: sentDrinks,
      roomService: sentRoomServiceFlag,
      etaMins: usedEta,
      target: targetLabel,
    });
  };

  const openItemEditor = (item: CartItem) => {
    setEditingCartItem(item);
    setItemEditChoices(item.quickChoices ? [...item.quickChoices] : []);
    setItemEditNote(item.itemNote || (!item.quickChoices && item.optionsLabel ? item.optionsLabel : ''));
    setItemEditSplitOne(false);
  };

  const activeOrderOptionsCount =
    orderQuickChoices.length + (hasRoomServiceDetails(roomServiceDetails) ? 1 : 0);
  const activeDisplayEta =
    cart.length > 0
      ? estimatedMinutes
      : activeOpenTab?.estimatedMinutes ?? activeOpenTab?.etaMinutes ?? estimatedMinutes;
  const rsSummaryText = formatRoomServiceSummary(roomServiceDetails);

  // ACTION 2: VIEW TAB
  const handleOpenViewTab = () => {
    if (activeOpenTab || cart.length > 0) {
      setViewTabModalOpen(true);
    } else {
      setTabsModalScope('my');
    }
  };

  // ACTION 3: PAY BILL / QUICK CASH OR CARD
  const handleOpenPayBill = (preferredMethod?: 'Cash' | 'Card') => {
    if (preferredMethod) {
      onPaymentMethodChange(preferredMethod);
      setBillPayMethod(preferredMethod);
      setBillSettlementMode('pay_now');
    }
    if (activeOpenTab) {
      if (!preferredMethod) {
        setBillSettlementMode(activeOpenTab.settlementMode || 'pay_now');
      }
      setPayBillModalOpen(true);
    } else if (cart.length > 0) {
      setBillSettlementMode('pay_now');
      setPayBillModalOpen(true);
    } else {
      setTabsModalScope('my');
    }
  };

  // COMPLETE PAYMENT & CLOSE TAB
  const handleExecutePayment = (markFullySettled = true) => {
    if (activeOpenTab && onUpdateOpenTab) {
      const isSplit =
        billSettlementMode === 'split_equal' ||
        billSettlementMode === 'split_by_person' ||
        billSettlementMode === 'split_by_item';

      const depPaid =
        billSettlementMode === 'deposit_balance'
          ? Math.min(billGrandTotal, Math.max(0, parseFloat(depositInput) || 0))
          : activeOpenTab.depositPaid || 0;

      const remainingBalance = markFullySettled
        ? 0
        : isSplit
          ? splitSummary.owesTotal
          : billSettlementMode === 'deposit_balance'
            ? Math.max(0, Number((billGrandTotal - depPaid).toFixed(2)))
            : billGrandTotal;

      const targetRoom = rooms.find((r) => r.id === billRoomId);

      onUpdateOpenTab(activeOpenTab.id, {
        settlementMode: billSettlementMode,
        paymentMethod:
          billSettlementMode === 'charge_to_room'
            ? 'Room Folio'
            : markFullySettled
              ? billPayMethod
              : 'Tab',
        tipAmount: computedTipAmount > 0 ? computedTipAmount : undefined,
        tipPercent: computedTipAmount > 0 ? tipPercent : undefined,
        tipType: computedTipAmount > 0 ? tipType : undefined,
        tipRecipient: tipRecipient || cashierName,
        balanceDue: remainingBalance,
        depositPaid: depPaid > 0 ? depPaid : undefined,
        splitEntries: isSplit ? splitEntries : undefined,
        roomId: billSettlementMode === 'charge_to_room' ? targetRoom?.id : undefined,
        roomNumber: billSettlementMode === 'charge_to_room' ? targetRoom?.roomNumber : undefined,
        isOpenTab: !markFullySettled,
        tabSettled: markFullySettled,
        status: markFullySettled ? 'Completed' : activeOpenTab.status,
        appendItems: cart.length > 0 ? cart : undefined,
        appendNote: notes.trim() || undefined,
      });

      if (markFullySettled || cart.length > 0) {
        onClearCart();
        onNotesChange('');
        setCustomerApproved(false);
        setReviewPromptHint(false);
      }

      if (markFullySettled) {
        setTipMode('none');
        setTipPercent(0);
        setCustomTipInput('');
        setCashTenderedInput('');
      }

      setPayBillModalOpen(false);
      setViewTabModalOpen(false);
      setExpandedReviewOpen(false);
      onCloseMobileDrawer?.();
      return;
    }

    // Direct sale without open tab
    onCheckout({
      settlementMode: billSettlementMode,
      paymentMethod: billPayMethod,
      cashTendered: billPayMethod === 'Cash' ? parsedCash : undefined,
      splitCashAmount: billPayMethod === 'Split' ? parsedSplitCash : undefined,
      splitCardAmount: billPayMethod === 'Split' ? parsedSplitCard : undefined,
      tipAmount: computedTipAmount > 0 ? computedTipAmount : undefined,
      tipPercent: computedTipAmount > 0 ? tipPercent : undefined,
      tipType: computedTipAmount > 0 ? tipType : undefined,
      tipRecipient: tipRecipient || cashierName,
      waiterName: cashierName,
      customerApproved,
      isOpenTab: !markFullySettled,
      balanceDue: markFullySettled ? 0 : billGrandTotal,
      roomId: billSettlementMode === 'charge_to_room' ? selectedRoomId : undefined,
      roomNumber: billSettlementMode === 'charge_to_room' ? selectedRoomObj?.roomNumber : undefined,
      postToRoomFolio: billSettlementMode === 'charge_to_room',
    });

    setTipMode('none');
    setTipPercent(0);
    setCustomTipInput('');
    setCashTenderedInput('');
    setPayBillModalOpen(false);
    setViewTabModalOpen(false);
    setExpandedReviewOpen(false);
    onCloseMobileDrawer?.();
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#F5EEDD] text-[#0B3D2E] select-none">
      {/* 1. Top Buttons: Back to Menu / Add More Items & Category Shortcuts */}
      <div className="px-3 py-1.5 bg-[#0B3D2E] text-[#F5EEDD] border-b border-[#072A1F] space-y-1 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onBackToMenu?.();
              onCloseMobileDrawer?.();
            }}
            className="min-h-[30px] px-2.5 py-1 rounded-xl bg-[#C9A227] hover:bg-[#DFB93D] text-[#0B3D2E] text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-transform active:scale-95 shadow-sm"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Menu / Add More Items</span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={openExpandedReview}
              title="Expand full-screen bill & review"
              aria-label="Expand full-screen bill review"
              className="min-h-[28px] px-2 py-0.5 rounded-lg bg-[#072A1F] hover:bg-[#114D3A] border border-[#C9A227]/70 text-[#C9A227] text-[10px] font-extrabold inline-flex items-center gap-1 transition-colors"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Expand</span>
            </button>
            <span className="px-2 py-0.5 rounded-lg bg-[#072A1F] border border-[#C9A227]/50 text-[#C9A227] font-mono text-[11px] font-bold max-w-[96px] truncate">
              {tableOrCustomer || (barTillMode ? 'Bar Counter' : 'T1')}
            </span>
            {onCloseMobileDrawer && (
              <button
                type="button"
                aria-label="Close drawer"
                onClick={onCloseMobileDrawer}
                className="p-1 rounded-lg text-[#F5EEDD]/80 hover:bg-[#072A1F]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Categories Pills: Mains, Drinks, Desserts etc. Return to menu keeping table & cart */}
        {categories.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            <span className="text-[10px] text-[#F5EEDD]/75 font-semibold shrink-0 mr-0.5">
              Menu:
            </span>
            {['All', ...categories].map((cat) => {
              const isSelected = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    onSelectCategory?.(cat);
                    onBackToMenu?.();
                    onCloseMobileDrawer?.();
                  }}
                  className={`min-h-[22px] px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap transition-colors ${
                    isSelected
                      ? 'bg-[#C9A227] text-[#0B3D2E]'
                      : 'bg-[#072A1F] border border-[#C9A227]/40 text-[#F5EEDD] hover:border-[#C9A227]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Staff Quick Strip: My Tabs, All Tabs, My Tips, Cash-Up (ALWAYS VISIBLE!) */}
      <div className="px-3 py-1 bg-[#0A3427] border-b border-[#C9A227]/30 flex flex-wrap items-center gap-1 text-[10px] shrink-0">
        <button
          type="button"
          onClick={() => {
            setHandoverFeedback('');
            setTabsModalScope('my');
          }}
          className={`min-h-[26px] px-2 py-0.5 rounded-lg font-bold inline-flex items-center gap-1 transition-colors ${
            myTabs.length > 0
              ? 'bg-[#C9A227] text-[#0B3D2E] ring-1 ring-[#F5EEDD]/50'
              : 'bg-[#072A1F] border border-[#C9A227]/45 text-[#F5EEDD]'
          }`}
        >
          <FolderOpen className="w-3 h-3" />
          <span>My Tabs ({myTabs.length})</span>
        </button>

        {(canTakePayment || isAdmin) && (
          <button
            type="button"
            onClick={() => {
              setHandoverFeedback('');
              setTabsModalScope('all');
            }}
            className="min-h-[26px] px-2 py-0.5 rounded-lg bg-[#072A1F] border border-[#C9A227]/45 hover:border-[#C9A227] text-[#F5EEDD] font-bold inline-flex items-center gap-1 transition-colors"
          >
            <Users className="w-3 h-3 text-[#C9A227]" />
            <span>All Tabs ({openTabs.length})</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setMyTipsModalOpen(true)}
          className="min-h-[26px] px-2 py-0.5 rounded-lg bg-[#072A1F] border border-[#C9A227]/45 hover:border-[#C9A227] text-[#C9A227] font-bold inline-flex items-center gap-1 transition-colors"
        >
          <HeartHandshake className="w-3 h-3" />
          <span>Tips {formatRandComma(myTipsTodayEntry?.totalTips ?? 0)}</span>
        </button>

        {(canViewCashUp || canTakePayment || isAdmin) && (
          <button
            type="button"
            disabled={!canOperateCashUp}
            onClick={() => canOperateCashUp && setCashUpModalOpen(true)}
            title={
              !canOperateCashUp
                ? 'Cash-Up unavailable'
                : 'Open shift cash-up'
            }
            className="min-h-[26px] px-2 py-0.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] disabled:bg-[#C8C2B4] disabled:text-[#6B6559] disabled:cursor-not-allowed text-white font-bold inline-flex items-center gap-1 transition-colors ml-auto"
          >
            <Calculator className="w-3 h-3" />
            <span>Cash-Up</span>
          </button>
        )}
      </div>

      {/* 3. Active Tab Banner (if current table/room has an active tab) */}
      {activeOpenTab && (
        <div className="px-3 py-1.5 bg-[#C9A227] text-[#0B3D2E] border-b border-[#9F7C17] flex items-center justify-between gap-2 shadow-xs shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold truncate leading-tight">
              Tab #{activeOpenTab.orderNumber} · Rnd {activeOpenTab.currentRound || 1} ·{' '}
              {activeOpenTab.items.reduce((s, i) => s + i.quantity, 0)} sent
              {activeOpenTab.sentToKitchen ? ' · Kitchen ✓' : ''}
              {activeOpenTab.sentToBar ? ' · Bar ✓' : ''}
              {activeOpenTab.sentToRoomService ? ' · Room ✓' : ''}
            </p>
            <p className="text-[10px] font-mono font-bold leading-tight truncate">
              Owes: {formatRandComma(activeOpenTab.balanceDue ?? activeOpenTab.total)} · Est. ~
              {activeOpenTab.estimatedMinutes ?? activeOpenTab.etaMinutes ?? estimatedMinutes}m (
              {activeOpenTab.kitchenStage || activeOpenTab.status})
            </p>
          </div>
          <button
            type="button"
            onClick={() => setViewTabModalOpen(true)}
            className="min-h-[28px] px-2.5 py-0.5 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 shadow-xs"
          >
            <FolderOpen className="w-3 h-3" />
            View Tab
          </button>
        </div>
      )}

      {/* 4. Order Target Selector (Compact) */}
      <div className="px-3 py-1.5 bg-[#FAF4E6] border-b border-[#DFD4BC] space-y-1 shrink-0">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {ORDER_SOURCES.map((src) => {
              const active = orderType === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => {
                    if (readOnly) {
                      onBlockedAction?.();
                      return;
                    }
                    handleSelectOrderSource(src.id);
                  }}
                  className={`min-h-[24px] px-2 rounded-md text-[10px] font-bold border transition-all whitespace-nowrap ${
                    readOnly ? 'opacity-50 cursor-not-allowed' : ''
                  } ${
                    active
                      ? `${src.activeClass} shadow-2xs`
                      : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                  }`}
                >
                  {barTillMode && src.id === 'In-Store' ? 'Bar Counter' : src.label}
                </button>
              );
            })}
          </div>

          {onOpenReceipts && canTakePayment && (
            <button
              type="button"
              onClick={onOpenReceipts}
              className="min-h-[24px] px-2 rounded-lg bg-white border border-[#D4C8AA] hover:border-[#C9A227] text-[10px] font-bold text-[#0B3D2E] inline-flex items-center gap-1 shrink-0"
            >
              <Receipt className="w-3 h-3 text-[#9F7C17]" />
              Receipts
            </button>
          )}
        </div>

        {/* Table Selector */}
        {orderType === 'In-Store' && !barTillMode && (
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Select table"
              value={tableOrCustomer}
              onChange={(e) => onTableOrCustomerChange(e.target.value)}
              className="flex-1 min-h-[32px] px-2.5 py-0.5 rounded-xl bg-white border border-[#D4C8AA] text-xs font-bold text-[#0B3D2E]"
            >
              {tables.map((t) => (
                <option key={t.id} value={t.tableNumber}>
                  {t.tableNumber} · {t.seats} seats ({t.area}) · {t.status}
                </option>
              ))}
              {!tables.some((t) => t.tableNumber === tableOrCustomer) && tableOrCustomer && (
                <option value={tableOrCustomer}>{tableOrCustomer}</option>
              )}
            </select>
            {onOpenTableMap && (
              <button
                type="button"
                onClick={onOpenTableMap}
                className="min-h-[32px] px-2.5 py-0.5 rounded-xl bg-white border border-[#D4C8AA] hover:border-[#C9A227] text-[#0B3D2E] text-xs font-bold inline-flex items-center gap-1 shrink-0"
              >
                <MapPin className="w-3.5 h-3.5 text-[#9F7C17]" />
                Map
              </button>
            )}
          </div>
        )}

        {barTillMode && (
          <input
            type="text"
            maxLength={60}
            value={tableOrCustomer}
            onChange={(e) => onTableOrCustomerChange(e.target.value)}
            placeholder="Bar tab name, stool or guest (e.g. Bar Stool #2)"
            className="w-full min-h-[32px] px-3 py-0.5 rounded-xl bg-white border border-[#D4C8AA] text-xs font-bold text-[#0B3D2E]"
          />
        )}

        {orderType === 'Room Service' && (
          <div className="flex items-center gap-1.5">
            <BedDouble className="w-4 h-4 text-[#0B3D2E] shrink-0" />
            <select
              aria-label="Select BNB Room"
              value={selectedRoomId}
              onChange={(e) => {
                setSelectedRoomId(e.target.value);
                setBillRoomId(e.target.value);
                const rm = rooms.find((r) => r.id === e.target.value);
                if (rm) {
                  onTableOrCustomerChange(
                    `Room ${rm.roomNumber}${rm.guestName ? ` · ${rm.guestName}` : ''}`
                  );
                }
              }}
              className="flex-1 min-h-[32px] px-2.5 py-0.5 rounded-xl bg-white border border-[#D4C8AA] text-xs font-bold text-[#0B3D2E]"
            >
              {rooms.map((rm) => (
                <option key={rm.id} value={rm.id}>
                  Room {rm.roomNumber} · {rm.name} {rm.guestName ? `(${rm.guestName})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {orderType === 'Takeaway' && (
          <input
            type="text"
            maxLength={60}
            value={tableOrCustomer}
            onChange={(e) => onTableOrCustomerChange(e.target.value)}
            placeholder="Guest name or takeaway tag (e.g. Walk-in #3)"
            className="w-full min-h-[32px] px-3 py-0.5 rounded-xl bg-white border border-[#D4C8AA] text-xs font-bold text-[#0B3D2E]"
          />
        )}
      </div>

      {/* 5. Items List (Scrolls Inside Panel; Tap non-button area to Expand Full-Screen Review) */}
      <div
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button, input, select, textarea, a')) return;
          openExpandedReview();
        }}
        title="Tap panel to expand full-screen bill review"
        className="flex-1 min-h-0 overflow-y-auto px-3 py-1.5 divide-y divide-[#EFE8DA] bg-white cursor-pointer"
      >
        {sendConfirmBanner && (
          <div className="mb-2 p-2 rounded-xl bg-[#DCFCE7] border border-[#16A34A] text-[#14532D] flex items-start justify-between gap-2 shadow-2xs">
            <div className="min-w-0 text-[11px] leading-snug">
              <p className="font-extrabold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                <span>
                  Sent ({sendConfirmBanner.roundLabel}) · {sendConfirmBanner.target} · ~
                  {sendConfirmBanner.etaMins}m
                </span>
              </p>
              <p className="font-semibold mt-0.5 text-[#15803D]">
                {sendConfirmBanner.foodCount > 0 ? `Kitchen ✓ (${sendConfirmBanner.foodCount})` : ''}
                {sendConfirmBanner.foodCount > 0 && sendConfirmBanner.drinkCount > 0 ? ' · ' : ''}
                {sendConfirmBanner.drinkCount > 0 ? `Bar ✓ (${sendConfirmBanner.drinkCount})` : ''}
                {sendConfirmBanner.roomService ? ' · Room Service ✓' : ''}
              </p>
            </div>
            <button
              type="button"
              aria-label="Dismiss confirmation"
              onClick={() => setSendConfirmBanner(null)}
              className="p-0.5 text-[#14532D]/70 hover:text-[#14532D]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {cart.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-4 px-3">
            <div className="w-10 h-10 rounded-xl bg-[#F5EEDD] border border-[#C9A227]/60 flex items-center justify-center text-[#0B3D2E] mb-2 shadow-xs">
              <ShoppingBag className="w-4 h-4 text-[#9F7C17]" />
            </div>
            <p className="text-xs font-bold text-[#0B3D2E]">
              {activeOpenTab ? `Tab #${activeOpenTab.orderNumber} Active` : 'Current Order Empty'}
            </p>
            <p className="mt-0.5 text-[11px] text-[#4A5D54] max-w-[250px]">
              {activeOpenTab
                ? `Tap dishes on menu to add ${roundLabel} items, or tap Cash / Card / Pay Bill below.`
                : 'Tap dishes from the menu to start order for ' + (tableOrCustomer || 'T1') + '.'}
            </p>
          </div>
        ) : (
          cart.map((item, idx) => {
            const lineTotal = item.price * item.quantity;
            return (
              <div
                key={`${item.productId}-${idx}`}
                className="py-1.5 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-1.5 transition-colors hover:bg-[#FAF4E6]/50 rounded-lg px-1"
              >
                {/* Dish Picture Thumbnail */}
                <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0 bg-[#F5EEDD] border border-[#D4C8AA] shadow-2xs">
                  <ProductVisual
                    name={item.name}
                    category={item.category}
                    imageUrl={item.imageUrl}
                    imageKey={item.imageKey || 'svg_boerewors'}
                    available={true}
                  />
                </div>

                {/* Name, Row Number, Options & Per-Row Note Trigger */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-[10px] font-bold text-[#9F7C17] shrink-0">
                      #{idx + 1}
                    </span>
                    <p className="text-xs font-bold text-[#0B3D2E] truncate leading-tight">
                      {item.name}
                    </p>
                  </div>
                  {item.optionsLabel && (
                    <p className="text-[10px] text-[#9A3412] font-semibold truncate leading-tight">
                      {item.optionsLabel}
                    </p>
                  )}
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <p className="text-[10px] text-[#4A5D54] font-mono tabular-nums leading-tight">
                      {formatRandComma(item.price)}
                    </p>
                    {onUpdateCartItemNote && (
                      <button
                        type="button"
                        onClick={() => openItemEditor(item)}
                        className={`px-1.5 py-0.2 rounded border text-[9px] font-bold inline-flex items-center gap-0.5 transition-colors ${
                          item.optionsLabel
                            ? 'bg-[#FFF7ED] border-[#FDBA74] text-[#9A3412]'
                            : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                        }`}
                      >
                        <MessageSquarePlus className="w-2.5 h-2.5" />
                        <span>{item.optionsLabel ? 'Edit Note' : '+ Note'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Separate Row Qty Badge (1x) or Controls if > 1 */}
                {item.quantity === 1 ? (
                  <span className="px-2 py-0.5 rounded-lg border border-[#D4C8AA] bg-[#FAF4E6] font-mono text-[11px] font-extrabold text-[#0B3D2E] tabular-nums shrink-0">
                    1x
                  </span>
                ) : (
                  <div className="flex items-center border border-[#D4C8AA] rounded-lg bg-[#FAF4E6] p-0.5 shrink-0 shadow-2xs">
                    <button
                      type="button"
                      aria-label={`Decrease quantity of ${item.name}`}
                      onClick={() => onDecrement(item.productId)}
                      className="min-h-[24px] min-w-[24px] flex items-center justify-center text-[#0B3D2E] hover:bg-[#E7DEC7] rounded-md active:scale-95 transition-transform"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="min-w-[18px] text-center font-mono text-xs font-extrabold text-[#0B3D2E] tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`Add another ${item.name} row`}
                      onClick={() => onIncrement(item.productId)}
                      className="min-h-[24px] min-w-[24px] flex items-center justify-center text-[#0B3D2E] hover:bg-[#E7DEC7] rounded-md active:scale-95 transition-transform"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* Line Total */}
                <div className="w-[56px] text-right shrink-0">
                  <span className="font-mono text-xs font-extrabold text-[#0B3D2E] tabular-nums">
                    {formatRandComma(lineTotal)}
                  </span>
                </div>

                {/* Remove Row Button */}
                <button
                  type="button"
                  aria-label={`Remove ${item.name} row ${idx + 1}`}
                  onClick={() => onRemoveItem(item.productId)}
                  className="min-h-[24px] min-w-[22px] flex items-center justify-center text-[#8A7F66] hover:text-red-700 active:scale-95 transition-transform shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* 6. Note + Options + ETA + Live Subtotal & Total Box + Always-Visible Bottom Payment Controls */}
      <div className="px-3 py-1.5 bg-[#F5EEDD] border-t border-[#D4C8AA] space-y-1 shrink-0">
        {/* Note input + Order Options / Room Req trigger + Discount */}
        <div className="flex items-center gap-1">
          <input
            type="text"
            maxLength={180}
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder={
              isRoomService
                ? 'Room / food note (towels, balcony...)'
                : barTillMode
                  ? 'Bar note (no ice, extra lime...)'
                  : 'Order note (allergies, how served...)'
            }
            className="flex-1 min-w-0 min-h-[26px] px-2 py-0.5 rounded-lg bg-white border border-[#D4C8AA] text-[11px] text-[#0B3D2E] placeholder:text-[#7B725D]"
          />
          <button
            type="button"
            onClick={() => setOrderOptionsModalOpen(true)}
            title="Order Quick Choices & Room Service Requests"
            className={`min-h-[26px] px-2 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap ${
              activeOrderOptionsCount > 0
                ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                : 'bg-white border-[#D4C8AA] hover:border-[#C9A227] text-[#0B3D2E]'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>{isRoomService ? 'Room Req' : 'Options'}</span>
            {activeOrderOptionsCount > 0 && (
              <span className="px-1 rounded bg-[#C9A227] text-[#0B3D2E] text-[9px] font-extrabold">
                {activeOrderOptionsCount}
              </span>
            )}
          </button>
          <div className="flex items-center gap-0.5 bg-[#E7DEC7] p-0.5 rounded-lg shrink-0">
            {DISCOUNT_OPTIONS.map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => {
                  const privileged =
                    pct === 0 ||
                    isAdmin ||
                    (currentStaffRole &&
                      canPerformPrivilegedAction({
                        id: 'tmp',
                        name: cashierName,
                        role: currentStaffRole,
                        pinHash: '',
                        active: true,
                      }));
                  if (privileged) {
                    onDiscountPercentChange(pct);
                    if (pct > 0) {
                      onDiscountApproved?.(pct, cashierName, 'Direct authorized discount');
                    }
                  } else {
                    setPendingDiscountPct(pct);
                  }
                }}
                className={`min-h-[22px] px-1 rounded text-[9px] font-bold tabular-nums transition-colors ${
                  discountPercent === pct
                    ? 'bg-[#C9A227] text-[#0B3D2E]'
                    : 'text-[#0B3D2E] hover:bg-[#F5EEDD]'
                }`}
              >
                {pct === 0 ? '0%' : `${pct}%`}
              </button>
            ))}
          </div>
        </div>

        {/* Compact Summary Chip Bar if Order Quick Choices or Room Service Requests active */}
        {(orderQuickChoices.length > 0 || rsSummaryText) && (
          <button
            type="button"
            onClick={() => setOrderOptionsModalOpen(true)}
            className="w-full px-2 py-0.5 rounded-md bg-[#FAF4E6] border border-[#C9A227]/60 text-[10px] text-[#9A3412] font-semibold truncate text-left"
          >
            {[...orderQuickChoices, rsSummaryText].filter(Boolean).join(' • ')}
          </button>
        )}

        {/* Compact Queue ETA Bar (Staff Adjustable -5m / +5m / Auto) */}
        <div className="flex items-center justify-between gap-1.5 px-2 py-0.5 rounded-lg bg-white border border-[#D4C8AA] text-[10px]">
          <span className="font-bold text-[#0B3D2E] inline-flex items-center gap-1 truncate">
            <Clock className="w-3 h-3 text-[#9F7C17] shrink-0" />
            <span>
              Est. Ready: <strong className="font-mono text-[#0B3D2E]">~{activeDisplayEta}m</strong>
            </span>
            {cart.length > 0 && manualEtaMinutes !== null && (
              <span className="text-[9px] text-[#9A3412] font-bold">(Adj)</span>
            )}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (cart.length > 0 && onManualEtaChange) {
                  onManualEtaChange(Math.max(5, estimatedMinutes - 5));
                } else if (activeOpenTab && onUpdateOrderEta) {
                  onUpdateOrderEta(activeOpenTab.id, Math.max(5, activeDisplayEta - 5));
                }
              }}
              className="px-1.5 py-0.2 rounded bg-[#FAF4E6] border border-[#D4C8AA] hover:border-[#C9A227] font-mono font-bold text-[#0B3D2E]"
            >
              -5m
            </button>
            <button
              type="button"
              onClick={() => {
                if (cart.length > 0 && onManualEtaChange) {
                  onManualEtaChange(Math.min(120, estimatedMinutes + 5));
                } else if (activeOpenTab && onUpdateOrderEta) {
                  onUpdateOrderEta(activeOpenTab.id, Math.min(120, activeDisplayEta + 5));
                }
              }}
              className="px-1.5 py-0.2 rounded bg-[#FAF4E6] border border-[#D4C8AA] hover:border-[#C9A227] font-mono font-bold text-[#0B3D2E]"
            >
              +5m
            </button>
            {cart.length > 0 && manualEtaMinutes !== null && onManualEtaChange && (
              <button
                type="button"
                onClick={() => onManualEtaChange(null)}
                className="px-1.5 py-0.2 rounded bg-[#0B3D2E] text-[#C9A227] text-[9px] font-bold"
              >
                Auto ({autoEstimatedMinutes}m)
              </button>
            )}
          </div>
        </div>

        {/* Live Subtotal, VAT Included & Total Box (Always Visible; Tap to Expand) */}
        <div
          onClick={openExpandedReview}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openExpandedReview();
            }
          }}
          title="Tap to expand full-screen bill & review"
          className="px-2.5 py-1 rounded-xl bg-white border border-[#D4C8AA] hover:border-[#C9A227] space-y-0.5 shadow-2xs cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] text-[#4A5D54]">
            <span>{activeOpenTab ? 'Subtotal (Tab + New Items)' : 'Subtotal'}</span>
            <span className="font-mono font-bold text-[#0B3D2E] tabular-nums">
              {formatRandComma(displaySubtotal)}
            </span>
          </div>

          {discountAmount > 0 && (
            <div className="flex items-center justify-between text-[10px] text-[#9A3412] font-semibold">
              <span>Discount ({discountPercent}%)</span>
              <span className="font-mono tabular-nums">-{formatRandComma(discountAmount)}</span>
            </div>
          )}

          {depositDeducted > 0 && (
            <div className="flex items-center justify-between text-[10px] text-[#16A34A] font-semibold">
              <span>Booking Deposit Credit</span>
              <span className="font-mono tabular-nums">-{formatRandComma(depositDeducted)}</span>
            </div>
          )}

          <div className="flex items-center justify-between text-[10px] text-[#4A5D54]">
            <span>VAT 15% Included (info only)</span>
            <span className="font-mono font-bold text-[#0B3D2E] tabular-nums">
              {formatRandComma(displayVatIncluded)}
            </span>
          </div>

          <div className="pt-0.5 border-t border-[#D4C8AA] flex items-center justify-between">
            <span className="text-sm font-extrabold text-[#0B3D2E]">
              {activeOpenTab ? 'Total Due' : 'Total'}
            </span>
            <span className="font-mono text-lg font-extrabold text-[#0B3D2E] tabular-nums">
              {formatRandComma(displayTotal)}
            </span>
          </div>
        </div>

        {/* Customer Review Button (when items in cart) */}
        {cart.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setReviewPromptHint(false);
              setCustomerReviewModalOpen(true);
            }}
            className={`w-full min-h-[30px] px-2.5 py-0.5 rounded-xl border-2 text-[11px] font-extrabold flex items-center justify-between transition-all shadow-xs ${
              customerApproved
                ? 'border-[#16A34A] bg-[#DCFCE7] text-[#15803D]'
                : 'border-[#C9A227] bg-white hover:bg-[#FAF4E6] text-[#0B3D2E]'
            }`}
          >
            <span className="inline-flex items-center gap-1 truncate">
              <Eye className="w-3.5 h-3.5 text-[#9F7C17] shrink-0" />
              <span className="truncate">Customer Review ({tableOrCustomer || 'T1'})</span>
            </span>
            <span className="inline-flex items-center gap-1 shrink-0">
              {customerApproved ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                  <span>Approved</span>
                </>
              ) : (
                <span className="px-1.5 py-0.5 rounded-md bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E] text-[10px] font-bold">
                  Review (~{estimatedMinutes}m)
                </span>
              )}
            </span>
          </button>
        )}

        {/* Explicit Send Actions After Approval: Send Kitchen / Send Bar / Send Room Service / Send All */}
        {cart.length > 0 && customerApproved ? (
          <div className="space-y-1">
            <div className="flex flex-wrap gap-1">
              {cartRoutingCounts.food > 0 && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleSendOrderToStation('kitchen')}
                  className="flex-1 min-w-[95px] min-h-[32px] px-2 py-1 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-extrabold text-[10px] inline-flex items-center justify-center gap-1 shadow-xs"
                >
                  <ChefHat className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Send Kitchen ({cartRoutingCounts.food})</span>
                </button>
              )}
              {cartRoutingCounts.drinks > 0 && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleSendOrderToStation('bar')}
                  className="flex-1 min-w-[90px] min-h-[32px] px-2 py-1 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] font-extrabold text-[10px] inline-flex items-center justify-center gap-1 shadow-xs"
                >
                  <Wine className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Send Bar ({cartRoutingCounts.drinks})</span>
                </button>
              )}
              {isRoomService && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleSendOrderToStation('room_service')}
                  className="flex-1 min-w-[105px] min-h-[32px] px-2 py-1 rounded-xl bg-[#C9A227] hover:bg-[#DFB93D] text-[#0B3D2E] font-extrabold text-[10px] inline-flex items-center justify-center gap-1 shadow-xs"
                >
                  <BedDouble className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Send Room Service</span>
                </button>
              )}
            </div>
            {(cartRoutingCounts.food > 0 && cartRoutingCounts.drinks > 0) || !isRoomService ? (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleSendOrderToStation('all')}
                className="w-full min-h-[34px] px-3 py-1 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-extrabold text-[11px] flex items-center justify-between shadow-sm"
              >
                <span>
                  Send All ({roundLabel} · ~{estimatedMinutes}m)
                </span>
                <span className="font-mono">+{formatRandComma(total)}</span>
              </button>
            ) : null}
          </div>
        ) : (
          (cart.length > 0 || activeOpenTab) && (
            <button
              type="button"
              onClick={() => handleSendOrderToStation('all')}
              disabled={isSubmitting || (cart.length === 0 && !activeOpenTab)}
              className="w-full min-h-[36px] px-3 py-1.5 rounded-xl font-extrabold text-xs flex items-center justify-between transition-all shadow-md active:scale-[0.99] bg-[#16A34A] hover:bg-[#15803D] text-white disabled:bg-[#D4C8AA] disabled:text-[#7B725D]"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <ChefHat className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {cart.length > 0
                    ? `Review & Send (${roundLabel} · ${totalCount} items)`
                    : `Tab Active (${activeOpenTab?.items.reduce((s, i) => s + i.quantity, 0) ?? 0} sent · ~${activeDisplayEta}m)`}
                </span>
              </span>
              <span className="font-mono text-white text-xs font-extrabold tabular-nums shrink-0 ml-2">
                {cart.length > 0 ? `+${formatRandComma(total)}` : activeOpenTab ? 'View' : ''}
              </span>
            </button>
          )
        )}

        {/* Always-Visible Bottom Row: Cash, Card, View Tab & Pay Bill (Mouse & Touch Friendly) */}
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (readOnly) {
                onBlockedAction?.();
                return;
              }
              handleOpenPayBill('Cash');
            }}
            disabled={!readOnly && cart.length === 0 && !activeOpenTab}
            className={`min-h-[34px] px-1.5 py-1 rounded-xl border-2 font-extrabold text-[11px] flex items-center justify-center gap-1 transition-all shadow-2xs ${
              readOnly
                ? 'border-[#C8C2B4] bg-[#DFDDD6] text-[#7D7668] cursor-not-allowed'
                : 'bg-white hover:bg-[#DCFCE7] border-[#16A34A] disabled:border-[#C8C2B4] disabled:bg-[#DFDDD6] disabled:text-[#7D7668] disabled:cursor-not-allowed text-[#14532D]'
            }`}
          >
            <Banknote className="w-3.5 h-3.5 shrink-0" />
            <span>Cash</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (readOnly) {
                onBlockedAction?.();
                return;
              }
              handleOpenPayBill('Card');
            }}
            disabled={!readOnly && cart.length === 0 && !activeOpenTab}
            className={`min-h-[34px] px-1.5 py-1 rounded-xl font-extrabold text-[11px] flex items-center justify-center gap-1 transition-all shadow-2xs ${
              readOnly
                ? 'bg-[#D6D3CB] text-[#7D7668] cursor-not-allowed'
                : 'bg-[#0B3D2E] hover:bg-[#072A1F] disabled:bg-[#D6D3CB] disabled:text-[#7D7668] disabled:cursor-not-allowed text-[#C9A227]'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5 shrink-0" />
            <span>Card</span>
          </button>

          <button
            type="button"
            onClick={handleOpenViewTab}
            className={`min-h-[34px] px-1.5 py-1 rounded-xl border font-bold text-[11px] flex items-center justify-center gap-1 transition-all shadow-2xs ${
              activeOpenTab
                ? 'border-[#0B3D2E] bg-white text-[#0B3D2E] hover:bg-[#FAF4E6]'
                : 'border-[#D4C8AA] bg-white text-[#4A5D54] hover:border-[#0B3D2E]'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#9F7C17] shrink-0" />
            <span className="truncate">
              {activeOpenTab ? `Tab (${activeOpenTab.items.reduce((s, i) => s + i.quantity, 0)})` : 'Tab'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (readOnly) {
                onBlockedAction?.();
                return;
              }
              handleOpenPayBill();
            }}
            disabled={!readOnly && cart.length === 0 && !activeOpenTab}
            className={`min-h-[34px] px-1.5 py-1 rounded-xl font-extrabold text-[11px] flex items-center justify-center gap-1 transition-all shadow-sm ${
              readOnly
                ? 'bg-[#DFDDD6] text-[#7D7668] cursor-not-allowed'
                : 'bg-[#C9A227] hover:bg-[#DFB93D] active:scale-[0.99] disabled:bg-[#DFDDD6] disabled:text-[#7D7668] disabled:cursor-not-allowed text-[#0B3D2E]'
            }`}
          >
            <Landmark className="w-3.5 h-3.5 shrink-0" />
            <span>Pay</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* FULL-SCREEN EXPANDED BILL & ORDER REVIEW OVERLAY         */}
      {/* Auto-returns to small panel after 10s inactivity         */}
      {/* ======================================================== */}
      {expandedReviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Expanded Full-Screen Bill and Order Review"
          onMouseMove={touchExpandedActivity}
          onMouseDown={touchExpandedActivity}
          onTouchStart={touchExpandedActivity}
          onKeyDown={touchExpandedActivity}
          onWheel={touchExpandedActivity}
          onClick={touchExpandedActivity}
        >
          <div className="w-full h-full max-w-5xl max-h-[96vh] bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl sm:rounded-3xl overflow-hidden flex flex-col shadow-2xl text-[#0B3D2E]">
            {/* Top Bar */}
            <div className="px-4 sm:px-6 py-3 bg-[#0B3D2E] text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-[#C9A227]">
                    Full-Screen Order &amp; Bill Review
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#072A1F] border border-[#C9A227]/40 font-mono text-[10px] font-bold text-[#C9A227]">
                    {orderType} · {tableOrCustomer || (barTillMode ? 'Bar Counter' : 'T1')}
                  </span>
                </div>
                <h2 className="text-base sm:text-xl font-extrabold text-white truncate mt-0.5">
                  {totalCount} {totalCount === 1 ? 'Item' : 'Items'} ({roundLabel}) · Ready in ~{activeDisplayEta}m
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 rounded-xl bg-[#072A1F] border border-[#C9A227]/45 text-[11px] font-mono font-bold text-[#C9A227]">
                  Auto-minimise: {autoCollapseSeconds}s
                </span>
                <button
                  type="button"
                  onClick={() => setExpandedReviewOpen(false)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#C9A227] hover:bg-[#DFB93D] text-[#0B3D2E] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Minimise</span>
                </button>
                <button
                  type="button"
                  aria-label="Close full-screen review"
                  onClick={() => setExpandedReviewOpen(false)}
                  className="p-1.5 rounded-xl text-[#F5EEDD]/80 hover:bg-[#072A1F]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Items & Notes Body */}
            <div
              onScroll={touchExpandedActivity}
              className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-4 bg-white"
            >
              {activeOpenTab && (
                <div className="p-3 rounded-2xl bg-[#FAF4E6] border border-[#C9A227] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-extrabold text-[#0B3D2E]">
                      Open Tab #{activeOpenTab.orderNumber} · {activeOpenTab.items.reduce((s, i) => s + i.quantity, 0)} sent items
                      {activeOpenTab.sentToKitchen ? ' · Kitchen ✓' : ''}
                      {activeOpenTab.sentToBar ? ' · Bar ✓' : ''}
                      {activeOpenTab.sentToRoomService ? ' · Room ✓' : ''}
                    </p>
                    <p className="text-[11px] text-[#4A5D54] font-mono">
                      Tab Balance Due: {formatRandComma(activeOpenTab.balanceDue ?? activeOpenTab.total)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewTabModalOpen(true)}
                    className="min-h-[32px] px-3 py-1 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    View Sent Tab
                  </button>
                </div>
              )}

              {cart.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm font-bold text-[#0B3D2E]">
                    {activeOpenTab ? `Tab #${activeOpenTab.orderNumber} Active — No New Unsent Items` : 'Current Order is Empty'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedReviewOpen(false);
                      onBackToMenu?.();
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-extrabold inline-flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Back to Menu / Add Items
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#EFE8DA] border border-[#D4C8AA] rounded-2xl bg-[#FAF4E6]/35 px-3 sm:px-4">
                  {cart.map((item, idx) => {
                    const prod = findProductForLine(item.productId, item.name, item.baseProductId);
                    const isDrink = isDrinkProduct({
                      category: item.category || prod?.category || '',
                      name: item.name,
                    });
                    return (
                      <div
                        key={`exp-${item.productId}-${idx}`}
                        className="py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="font-mono text-xs font-extrabold text-[#9F7C17] w-6 shrink-0">
                            #{idx + 1}
                          </span>
                          <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-[#F5EEDD] border border-[#D4C8AA]">
                            <ProductVisual
                              name={item.name}
                              category={item.category}
                              imageUrl={item.imageUrl}
                              imageKey={item.imageKey || 'svg_boerewors'}
                              available={true}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded-md bg-[#0B3D2E] text-[#C9A227] font-mono text-xs font-extrabold">
                                {item.quantity}x
                              </span>
                              <p className="text-sm font-extrabold text-[#0B3D2E] truncate">
                                {item.name}
                              </p>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                                  isDrink ? 'bg-[#0B3D2E] text-[#C9A227]' : 'bg-[#DCFCE7] text-[#14532D]'
                                }`}
                              >
                                {isDrink ? 'Bar' : 'Kitchen'}
                              </span>
                            </div>
                            {item.optionsLabel ? (
                              <p className="text-xs font-bold text-[#9A3412] mt-1">
                                Note: {item.optionsLabel}
                              </p>
                            ) : (
                              <p className="text-[11px] text-[#4A5D54] mt-0.5">
                                {formatRandComma(item.price)} each · No special note
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 ml-auto">
                          {onUpdateCartItemNote && (
                            <button
                              type="button"
                              onClick={() => openItemEditor(item)}
                              className={`min-h-[34px] px-3 py-1 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 ${
                                item.optionsLabel
                                  ? 'bg-[#FFF7ED] border-[#FDBA74] text-[#9A3412]'
                                  : 'bg-white border-[#D4C8AA] hover:border-[#C9A227] text-[#0B3D2E]'
                              }`}
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5" />
                              <span>{item.optionsLabel ? 'Edit Note' : 'Add Note'}</span>
                            </button>
                          )}

                          <span className="font-mono text-sm font-extrabold text-[#0B3D2E] tabular-nums min-w-[72px] text-right">
                            {formatRandComma(item.price * item.quantity)}
                          </span>

                          <button
                            type="button"
                            aria-label={`Remove ${item.name} row ${idx + 1}`}
                            onClick={() => onRemoveItem(item.productId)}
                            className="min-h-[34px] min-w-[34px] rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Order Note, Quick Choices, Room Service Requests & ETA */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-2xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-[#0B3D2E]">Order &amp; Room Service Notes</span>
                    <button
                      type="button"
                      onClick={() => setOrderOptionsModalOpen(true)}
                      className="px-2.5 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>{isRoomService ? 'Room Req' : 'Options'}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={180}
                    value={notes}
                    onChange={(e) => onNotesChange(e.target.value)}
                    placeholder="Order note (allergies, how served, room request...)"
                    className="w-full min-h-[36px] px-3 rounded-xl bg-white border border-[#D4C8AA] text-xs text-[#0B3D2E]"
                  />
                  {(orderQuickChoices.length > 0 || rsSummaryText) && (
                    <p className="text-[11px] font-bold text-[#9A3412]">
                      {[...orderQuickChoices, rsSummaryText].filter(Boolean).join(' • ')}
                    </p>
                  )}
                </div>

                <div className="p-3 rounded-2xl bg-[#FAF4E6] border border-[#D4C8AA] flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-[#0B3D2E] inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-[#9F7C17]" />
                      Estimated Ready / Service Time
                    </span>
                    <span className="font-mono text-base font-extrabold text-[#0B3D2E]">
                      ~{activeDisplayEta} mins
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (cart.length > 0 && onManualEtaChange) {
                          onManualEtaChange(Math.max(5, estimatedMinutes - 5));
                        } else if (activeOpenTab && onUpdateOrderEta) {
                          onUpdateOrderEta(activeOpenTab.id, Math.max(5, activeDisplayEta - 5));
                        }
                      }}
                      className="flex-1 min-h-[34px] rounded-xl bg-white border border-[#D4C8AA] hover:border-[#C9A227] font-mono font-bold"
                    >
                      -5m
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (cart.length > 0 && onManualEtaChange) {
                          onManualEtaChange(Math.min(120, estimatedMinutes + 5));
                        } else if (activeOpenTab && onUpdateOrderEta) {
                          onUpdateOrderEta(activeOpenTab.id, Math.min(120, activeDisplayEta + 5));
                        }
                      }}
                      className="flex-1 min-h-[34px] rounded-xl bg-white border border-[#D4C8AA] hover:border-[#C9A227] font-mono font-bold"
                    >
                      +5m
                    </button>
                    {cart.length > 0 && manualEtaMinutes !== null && onManualEtaChange && (
                      <button
                        type="button"
                        onClick={() => onManualEtaChange(null)}
                        className="px-3 min-h-[34px] rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold"
                      >
                        Auto ({autoEstimatedMinutes}m)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Summary + Actions (Always Visible & Never Cut Off) */}
            <div className="px-4 sm:px-6 py-3 bg-[#F5EEDD] border-t border-[#D4C8AA] space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#D4C8AA] rounded-2xl px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#4A5D54]">
                  <span>
                    Subtotal:{' '}
                    <strong className="font-mono text-[#0B3D2E]">{formatRandComma(displaySubtotal)}</strong>
                  </span>
                  {discountAmount > 0 && (
                    <span className="text-[#9A3412] font-semibold">
                      Discount: -{formatRandComma(discountAmount)}
                    </span>
                  )}
                  <span>
                    VAT 15% Included (info):{' '}
                    <strong className="font-mono text-[#0B3D2E]">{formatRandComma(displayVatIncluded)}</strong>
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-extrabold text-[#0B3D2E]">
                    {activeOpenTab ? 'Total Due:' : 'Total:'}
                  </span>
                  <span className="font-mono text-2xl font-extrabold text-[#0B3D2E] tabular-nums">
                    {formatRandComma(displayTotal)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setExpandedReviewOpen(false);
                    onBackToMenu?.();
                    onCloseMobileDrawer?.();
                  }}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-[#D4C8AA] hover:border-[#0B3D2E] text-xs font-extrabold text-[#0B3D2E] inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Add More Items</span>
                </button>

                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCustomerApproved((prev) => !prev)}
                    className={`min-h-[42px] px-3.5 py-2 rounded-xl border-2 text-xs font-extrabold inline-flex items-center gap-1.5 ${
                      customerApproved
                        ? 'bg-[#DCFCE7] border-[#16A34A] text-[#15803D]'
                        : 'bg-white border-[#C9A227] text-[#0B3D2E]'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{customerApproved ? 'Customer Approved ✓' : 'Approve Order'}</span>
                  </button>
                )}

                {cart.length > 0 && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleSendOrderToStation('all')}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
                  >
                    <ChefHat className="w-4 h-4" />
                    <span>
                      {customerApproved ? `Send Order (${roundLabel})` : `Review & Send (${roundLabel})`}
                    </span>
                  </button>
                )}

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => handleOpenPayBill('Cash')}
                    disabled={cart.length === 0 && !activeOpenTab}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-[#DCFCE7] border-2 border-[#16A34A] disabled:border-[#D4C8AA] disabled:text-[#8C8370] text-[#14532D] text-xs font-extrabold inline-flex items-center gap-1.5"
                  >
                    <Banknote className="w-4 h-4" />
                    <span>Cash</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenPayBill('Card')}
                    disabled={cart.length === 0 && !activeOpenTab}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] disabled:bg-[#D4C8AA] text-[#C9A227] text-xs font-extrabold inline-flex items-center gap-1.5"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Card</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenPayBill()}
                    disabled={cart.length === 0 && !activeOpenTab}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#C9A227] hover:bg-[#DFB93D] disabled:bg-[#E7DEC7] text-[#0B3D2E] text-xs font-extrabold inline-flex items-center gap-1.5"
                  >
                    <Landmark className="w-4 h-4" />
                    <span>Pay</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 0: CUSTOMER REVIEW MODAL                            */}
      {/* ======================================================== */}
      {customerReviewModalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-[#072A1F]/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Customer Order Review"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl max-w-lg w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl text-[#0B3D2E]">
            {/* Header */}
            <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-[#C9A227]">
                  Customer Order Review
                </span>
                <h3 className="text-lg font-extrabold text-white">
                  {tableOrCustomer || 'Table T1'}
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-[#C9A227] text-[#0B3D2E] font-bold text-xs font-mono">
                {roundLabel} · {totalCount} items
              </span>
            </div>

            {/* Customer Review Items List with Pictures, Routing, Qty & Line Total */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 bg-white text-xs">
              {reviewPromptHint && (
                <div className="p-2.5 rounded-xl bg-[#FAF4E6] border border-[#C9A227] text-[#0B3D2E] text-xs font-bold flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#9F7C17] shrink-0" />
                  <span>Please show the customer to approve before sending to Kitchen &amp; Bar.</span>
                </div>
              )}

              <div className="flex items-center justify-between">
                <p className="font-extrabold text-sm text-[#0B3D2E]">
                  Please review your order items:
                </p>
                <span className="text-[11px] font-bold text-[#4A5D54]">
                  Kitchen: {cartRoutingCounts.food} · Bar: {cartRoutingCounts.drinks}
                </span>
              </div>

              <div className="divide-y divide-[#EFE8DA] border border-[#D4C8AA] rounded-2xl p-2.5 bg-[#FAF4E6]/40 max-h-64 overflow-y-auto">
                {cart.map((item, idx) => {
                  const prod = findProductForLine(item.productId, item.name, item.baseProductId);
                  const isDrink = isDrinkProduct({
                    category: item.category || prod?.category || '',
                    name: item.name,
                  });
                  return (
                    <div key={`${item.productId}-${idx}`} className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                      <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-[#F5EEDD] border border-[#D4C8AA]">
                        <ProductVisual
                          name={item.name}
                          category={item.category}
                          imageUrl={item.imageUrl}
                          imageKey={item.imageKey || 'svg_boerewors'}
                          available={true}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-extrabold text-[#0B3D2E] truncate">
                            {item.quantity}x {item.name}
                          </p>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold shrink-0 ${
                              isDrink
                                ? 'bg-[#0B3D2E] text-[#C9A227]'
                                : 'bg-[#DCFCE7] text-[#14532D]'
                            }`}
                          >
                            {isDrink ? 'Bar' : 'Kitchen'}
                          </span>
                        </div>
                        {item.optionsLabel && (
                          <p className="text-[11px] text-[#9A3412] font-semibold">{item.optionsLabel}</p>
                        )}
                        <p className="text-xs text-[#4A5D54] font-mono">
                          {formatRandComma(item.price)} each
                        </p>
                      </div>
                      <span className="font-mono text-sm font-extrabold text-[#0B3D2E] tabular-nums shrink-0">
                        {formatRandComma(item.price * item.quantity)}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Customer Review: Notes, Room Service Requests & Estimated Time */}
              {(orderQuickChoices.length > 0 || notes.trim() || rsSummaryText) && (
                <div className="p-2.5 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] space-y-1">
                  <p className="font-extrabold text-[11px]">Special Notes &amp; Preferences:</p>
                  {orderQuickChoices.length > 0 && (
                    <p className="text-[11px] font-semibold">{orderQuickChoices.join(' • ')}</p>
                  )}
                  {rsSummaryText && (
                    <p className="text-[11px] font-semibold">Room Service: {rsSummaryText}</p>
                  )}
                  {notes.trim() && <p className="text-[11px]">Note: {notes.trim()}</p>}
                </div>
              )}

              <div className="p-2.5 rounded-xl bg-[#DCFCE7] border border-[#16A34A]/50 text-[#14532D] flex items-center justify-between">
                <span className="font-extrabold text-xs inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#16A34A]" />
                  Estimated Ready / Service Time:
                </span>
                <span className="font-mono text-sm font-extrabold">~{estimatedMinutes} mins</span>
              </div>

              {/* Formula summary */}
              <div className="p-3.5 rounded-2xl bg-[#FAF4E6] border border-[#C9A227] space-y-1.5">
                <div className="flex justify-between font-bold text-xs text-[#0B3D2E]">
                  <span>Subtotal (Items Sum):</span>
                  <span className="font-mono text-sm">{formatRandComma(subtotal)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-[#4A5D54]">
                  <span>VAT 15% Included (amount only):</span>
                  <span className="font-mono">{formatRandComma(taxAmount)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-xs text-[#9A3412] font-semibold">
                    <span>Discount:</span>
                    <span className="font-mono">-{formatRandComma(discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-extrabold text-[#0B3D2E] pt-1.5 border-t border-[#D4C8AA]">
                  <span>Total Due:</span>
                  <span className="font-mono text-xl text-[#0B3D2E]">{formatRandComma(total)}</span>
                </div>
              </div>
            </div>

            {/* Customer Review Buttons: Change Order (Back) / Approve Order (Yes) */}
            <div className="px-5 py-4 bg-[#F5EEDD] border-t border-[#D4C8AA] flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setReviewPromptHint(false);
                  setCustomerReviewModalOpen(false);
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl border border-[#0B3D2E] bg-white hover:bg-[#FAF4E6] text-[#0B3D2E] text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                Change Order (Back)
              </button>

              <button
                type="button"
                onClick={() => {
                  setCustomerApproved(true);
                  setReviewPromptHint(false);
                  setCustomerReviewModalOpen(false);
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-md"
              >
                <CheckCircle2 className="w-4 h-4 text-white" />
                Approve Order (Yes)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 1: VIEW TAB MODAL                                   */}
      {/* ======================================================== */}
      {viewTabModalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-[#072A1F]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="View Tab Detail"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl text-[#0B3D2E]">
            {/* Header */}
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[#C9A227] flex items-center gap-1.5">
                  <FolderOpen className="w-4 h-4" />
                  {activeOpenTab
                    ? `Tab #${activeOpenTab.orderNumber} · ${activeOpenTab.tableOrCustomer}`
                    : `Order Draft · ${tableOrCustomer || 'Current Order'}`}
                </h3>
                <p className="text-[11px] text-[#F5EEDD]/80">
                  {activeOpenTab
                    ? `Opened ${formatElapsedShort(activeOpenTab.createdAtIso)} · Server: ${activeOpenTab.waiterName || cashierName}`
                    : `Unsent items in cart · Cashier: ${cashierName}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewTabModalOpen(false)}
                className="p-1.5 rounded-lg text-[#F5EEDD]/80 hover:bg-[#072A1F]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 bg-white text-xs">
              {/* Sent Items on this Tab */}
              <div>
                <p className="font-extrabold text-[#0B3D2E] mb-2 flex items-center justify-between">
                  <span>Items Sent to Kitchen &amp; Bar</span>
                  <span className="font-mono text-[#9F7C17]">
                    {activeOpenTab ? `${activeOpenTab.items.reduce((s, i) => s + i.quantity, 0)} items` : '0 items'}
                  </span>
                </p>

                {activeOpenTab && activeOpenTab.items.length > 0 ? (
                  <div className="divide-y divide-[#EFE8DA] border border-[#D4C8AA] rounded-2xl p-2 bg-[#FAF4E6]/50 max-h-56 overflow-y-auto">
                    {activeOpenTab.items.map((it, idx) => {
                      const prod = findProductForLine(it.productId, it.name);
                      return (
                        <div key={`${it.productId}-${idx}`} className="py-2 first:pt-1 last:pb-1 flex items-center justify-between gap-2.5">
                          <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-[#F5EEDD] border border-[#D4C8AA]">
                            <ProductVisual
                              name={it.name}
                              category={prod?.category || 'Main Dishes'}
                              imageUrl={prod?.imageUrl}
                              imageKey={prod?.imageKey || 'svg_boerewors'}
                              available={true}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="font-bold text-[#0B3D2E] truncate">
                                {it.quantity}x {it.name}
                              </p>
                              {it.roundLabel && (
                                <span className="px-1.5 py-0.2 rounded text-[10px] font-extrabold bg-[#C9A227] text-[#0B3D2E]">
                                  {it.roundLabel}
                                </span>
                              )}
                            </div>
                            {it.optionsLabel && (
                              <p className="text-[10px] text-[#9A3412] font-semibold truncate">
                                {it.optionsLabel}
                              </p>
                            )}
                            <p className="text-[10px] text-[#4A5D54]">
                              {formatRandComma(it.price)} each ·{' '}
                              <span className="text-[#16A34A] font-semibold">
                                {it.itemStatus || activeOpenTab.kitchenStage || 'Preparing'}
                              </span>
                            </p>
                          </div>
                          <span className="font-mono font-bold text-[#0B3D2E] tabular-nums shrink-0">
                            {formatRandComma(it.price * it.quantity)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[#4A5D54] p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-center">
                    No items sent to kitchen yet.
                  </p>
                )}
              </div>

              {activeOpenTab && (
                <div className="p-3 rounded-2xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {activeOpenTab.sentToKitchen && (
                        <span className="px-2 py-0.5 rounded bg-[#DCFCE7] text-[#14532D] text-[10px] font-bold">
                          Kitchen ✓
                        </span>
                      )}
                      {activeOpenTab.sentToBar && (
                        <span className="px-2 py-0.5 rounded bg-[#0B3D2E] text-[#C9A227] text-[10px] font-bold">
                          Bar ✓
                        </span>
                      )}
                      {activeOpenTab.sentToRoomService && (
                        <span className="px-2 py-0.5 rounded bg-[#C9A227] text-[#0B3D2E] text-[10px] font-bold">
                          Room Service ✓
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="font-mono font-bold text-[#0B3D2E] text-[11px]">
                        Ready ~{activeOpenTab.estimatedMinutes ?? activeOpenTab.etaMinutes ?? estimatedMinutes}m
                      </span>
                      {onUpdateOrderEta && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateOrderEta(
                                activeOpenTab.id,
                                Math.max(
                                  5,
                                  (activeOpenTab.estimatedMinutes ?? activeOpenTab.etaMinutes ?? 15) - 5
                                )
                              )
                            }
                            className="px-1.5 py-0.5 rounded bg-white border border-[#D4C8AA] text-[10px] font-bold"
                          >
                            -5m
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateOrderEta(
                                activeOpenTab.id,
                                Math.min(
                                  120,
                                  (activeOpenTab.estimatedMinutes ?? activeOpenTab.etaMinutes ?? 15) + 5
                                )
                              )
                            }
                            className="px-1.5 py-0.5 rounded bg-white border border-[#D4C8AA] text-[10px] font-bold"
                          >
                            +5m
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {(activeOpenTab.orderQuickChoices?.length ||
                    activeOpenTab.notes ||
                    hasRoomServiceDetails(activeOpenTab.roomServiceDetails)) && (
                    <p className="text-[11px] text-[#9A3412] font-semibold">
                      {[
                        ...(activeOpenTab.orderQuickChoices || []),
                        formatRoomServiceSummary(activeOpenTab.roomServiceDetails),
                        activeOpenTab.notes,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </p>
                  )}
                </div>
              )}

              {/* Unsent Items in Cart (if any) */}
              {cart.length > 0 && (
                <div className="p-3 rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-[#9A3412] flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Unsent New Items in Cart ({totalCount})
                    </span>
                    <span className="font-mono font-bold text-[#9A3412]">
                      +{formatRandComma(total)}
                    </span>
                  </div>
                  <div className="space-y-1 max-h-24 overflow-y-auto">
                    {cart.map((i, idx) => (
                      <div key={`${i.productId}-${idx}`} className="flex justify-between text-[11px] text-[#7C2D12]">
                        <span>
                          {i.quantity}x {i.name}
                          {i.optionsLabel ? ` (${i.optionsLabel})` : ''}
                        </span>
                        <span className="font-mono">{formatRandComma(i.price * i.quantity)}</span>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setViewTabModalOpen(false);
                      handleSendOrderToStation('all');
                    }}
                    className="w-full min-h-[34px] px-3 py-1 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center justify-center gap-1"
                  >
                    <ChefHat className="w-3.5 h-3.5" />
                    {customerApproved
                      ? `Send Food (${cartRoutingCounts.food}) & Drinks (${cartRoutingCounts.drinks}) (+${formatRandComma(total)})`
                      : `Customer Review & Send (+${formatRandComma(total)})`}
                  </button>
                </div>
              )}

              {/* Balance Owing Box */}
              <div className="p-3.5 rounded-2xl bg-[#FAF4E6] border border-[#C9A227] space-y-1">
                <div className="flex justify-between font-bold text-[#0B3D2E]">
                  <span>Tab Balance Owing:</span>
                  <span className="font-mono text-base text-[#0B3D2E]">
                    {formatRandComma(activeOpenTab?.balanceDue ?? activeOpenTab?.total ?? 0)}
                  </span>
                </div>
                {cart.length > 0 && (
                  <div className="flex justify-between text-xs text-[#9A3412] font-semibold">
                    <span>Plus Unsent Cart Items:</span>
                    <span className="font-mono">+{formatRandComma(total)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-extrabold text-[#0B3D2E] pt-1 border-t border-[#D4C8AA]">
                  <span>Total Due If Settling:</span>
                  <span className="font-mono text-lg text-[#0B3D2E]">
                    {formatRandComma(billBaseAmount)}
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Buttons: Add More Items / Pay Bill */}
            <div className="px-5 py-3.5 bg-[#F5EEDD] border-t border-[#D4C8AA] flex items-center gap-2">
              <button
                type="button"
                onClick={() => setViewTabModalOpen(false)}
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-[#0B3D2E] bg-white hover:bg-[#FAF4E6] text-[#0B3D2E] text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Add More Items
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewTabModalOpen(false);
                  setPayBillModalOpen(true);
                }}
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#C9A227] hover:bg-[#DFB93D] text-[#0B3D2E] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-md"
              >
                <CreditCard className="w-4 h-4 text-[#0B3D2E]" />
                Pay Bill ({formatRandComma(billBaseAmount)})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: PAY BILL MODAL                                   */}
      {/* ======================================================== */}
      {payBillModalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-[#072A1F]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pay Bill and Settlement"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl max-w-lg w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl text-[#0B3D2E]">
            {/* Header */}
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[#C9A227] flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4" />
                  Pay Bill · {activeOpenTab ? `Tab #${activeOpenTab.orderNumber} (${activeOpenTab.tableOrCustomer})` : tableOrCustomer || 'Direct Sale'}
                </h3>
                <p className="text-[11px] text-[#F5EEDD]/80">
                  Select payment method, tip, or split options to close tab
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayBillModalOpen(false)}
                className="p-1.5 rounded-lg text-[#F5EEDD]/80 hover:bg-[#072A1F]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 bg-white text-xs">
              {/* Grand Total Box (Formula: Subtotal + Tip, VAT included) */}
              <div className="p-4 rounded-2xl bg-[#0B3D2E] text-white flex items-center justify-between shadow-md">
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-[#C9A227]">
                    Total Bill Balance
                  </span>
                  <p className="font-mono text-2xl font-extrabold tabular-nums text-white mt-0.5">
                    {formatRandComma(billGrandTotal)}
                  </p>
                </div>
                <div className="text-right text-[11px] text-[#F5EEDD]/80">
                  <p>Subtotal: {formatRandComma(billBaseAmount)}</p>
                  <p className="text-[10px]">VAT 15% included</p>
                  {computedTipAmount > 0 && (
                    <p className="text-[#C9A227] font-bold">
                      Tip: +{formatRandComma(computedTipAmount)} ({tipPercent}%)
                    </p>
                  )}
                </div>
              </div>

              {/* Settlement Mode Selection */}
              <div className="space-y-1.5">
                <span className="font-bold text-[#0B3D2E] text-xs">Settlement Option</span>
                <div className="flex flex-wrap gap-1.5">
                  {SETTLEMENT_MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBillSettlementMode(opt.id)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                        billSettlementMode === opt.id
                          ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227] shadow-xs'
                          : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Split Breakdown (Equal / Person / Item) */}
              {(billSettlementMode === 'split_equal' ||
                billSettlementMode === 'split_by_person' ||
                billSettlementMode === 'split_by_item') && (
                <div className="p-3.5 rounded-2xl bg-[#FAF4E6] border border-[#C9A227] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0B3D2E] flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-[#9F7C17]" />
                      {billSettlementMode === 'split_equal'
                        ? 'Equal Split'
                        : billSettlementMode === 'split_by_item'
                          ? 'Split by Dish'
                          : 'Split by Person'}
                    </span>
                    {billSettlementMode === 'split_equal' && (
                      <div className="flex items-center gap-1">
                        {[2, 3, 4, 5, 6].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setSplitCount(n)}
                            className={`w-7 h-7 rounded-lg font-mono text-xs font-bold ${
                              splitCount === n
                                ? 'bg-[#0B3D2E] text-[#C9A227]'
                                : 'bg-white border border-[#D4C8AA] text-[#0B3D2E]'
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {splitEntries.map((sp, idx) => (
                      <div
                        key={sp.id}
                        className="flex items-center justify-between gap-2 bg-white rounded-xl p-2 border border-[#E7DEC7]"
                      >
                        <span className="font-bold text-[#0B3D2E]">
                          {sp.label} · <strong className="font-mono">{formatRandComma(sp.amount)}</strong>
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {(['Card', 'Cash', 'Pending'] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                setSplitEntries((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, method: m, paid: m !== 'Pending' }
                                      : row
                                  )
                                );
                              }}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                sp.method === m
                                  ? m === 'Pending'
                                    ? 'bg-[#EA580C] text-white'
                                    : 'bg-[#16A34A] text-white'
                                  : 'bg-[#FAF4E6] border border-[#D4C8AA]'
                              }`}
                            >
                              {m === 'Pending' ? 'Owes' : m}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-between font-bold text-xs pt-1 border-t border-[#D4C8AA]">
                    <span className="text-[#16A34A]">
                      Paid: {formatRandComma(splitSummary.paidTotal)}
                    </span>
                    <span className="text-[#EA580C]">
                      Still Owes: {formatRandComma(splitSummary.owesTotal)}
                    </span>
                  </div>
                </div>
              )}

              {/* Payment Method Selector */}
              <div className="space-y-1.5">
                <span className="font-bold text-[#0B3D2E] text-xs">Payment Method</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['Card', 'Cash', 'EFT', 'Split'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBillPayMethod(m)}
                      className={`min-h-[38px] rounded-xl border text-xs font-bold transition-all ${
                        billPayMethod === m
                          ? 'bg-[#C9A227] border-[#C9A227] text-[#0B3D2E] shadow-xs'
                          : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                      }`}
                    >
                      {m === 'Split' ? 'Card+Cash' : m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Cash Tendered Presets */}
              {billPayMethod === 'Cash' && (
                <div className="p-3 rounded-2xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0B3D2E]">Cash Tendered</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={cashTenderedInput}
                      onChange={(e) => setCashTenderedInput(e.target.value)}
                      placeholder={billGrandTotal.toFixed(2)}
                      className="w-32 min-h-[32px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-mono text-right text-xs font-bold"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setCashTenderedInput(billGrandTotal.toFixed(2))}
                      className="px-2.5 py-1 rounded-md bg-white border border-[#D4C8AA] font-mono text-[10px] font-bold"
                    >
                      Exact
                    </button>
                    {[100, 200, 500, 1000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCashTenderedInput(amt.toFixed(2))}
                        className="px-2.5 py-1 rounded-md bg-white border border-[#D4C8AA] font-mono text-[10px] font-bold"
                      >
                        R{amt}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-[#D4C8AA]">
                    <span className="font-semibold text-[#4A5D54]">Change Due</span>
                    <span className={`font-mono font-extrabold ${cashInsufficient ? 'text-red-700' : 'text-[#0B3D2E]'}`}>
                      {cashInsufficient ? 'Amount Short' : formatRandComma(changeDue)}
                    </span>
                  </div>
                </div>
              )}

              {/* Tip Selector */}
              <div className="p-3 rounded-2xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0B3D2E] flex items-center gap-1">
                    <HeartHandshake className="w-3.5 h-3.5 text-[#9F7C17]" />
                    Server Tip (Max {maxTipPercent}%)
                  </span>
                  <span className="font-mono font-bold text-[#16A34A]">
                    +{formatRandComma(computedTipAmount)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1">
                  {TIP_PERCENT_PRESETS.filter((p) => p <= maxTipPercent).map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        if (pct === 0) {
                          setTipMode('none');
                          setTipPercent(0);
                        } else {
                          setTipMode('percent');
                          setTipPercent(pct);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                        (pct === 0 && tipMode === 'none') ||
                        (pct > 0 && tipMode === 'percent' && tipPercent === pct)
                          ? 'bg-[#C9A227] text-[#0B3D2E]'
                          : 'bg-white border border-[#D4C8AA]'
                      }`}
                    >
                      {pct === 0 ? 'No Tip' : `${pct}%`}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setTipMode('custom')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                      tipMode === 'custom'
                        ? 'bg-[#0B3D2E] text-[#C9A227]'
                        : 'bg-white border border-[#D4C8AA]'
                    }`}
                  >
                    Custom R
                  </button>
                </div>

                {tipMode === 'custom' && (
                  <input
                    type="number"
                    min="0"
                    max={billMaxTipRand}
                    value={customTipInput}
                    onChange={(e) => setCustomTipInput(e.target.value)}
                    placeholder={`Max ${formatRandComma(billMaxTipRand)}`}
                    className="w-full min-h-[32px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-mono text-xs font-bold"
                  />
                )}

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#EFE8DA]">
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] font-bold text-[#4A5D54]">Type:</span>
                    {TIP_CATEGORY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTipType(opt.id);
                          setTipTypeManual(true);
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          tipType === opt.id
                            ? 'bg-[#0B3D2E] text-[#C9A227] border-[#0B3D2E]'
                            : 'bg-white border-[#D4C8AA]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="Tip recipient server"
                    value={tipRecipient}
                    onChange={(e) => setTipRecipient(e.target.value)}
                    className="min-h-[26px] px-2 rounded-lg border border-[#D4C8AA] bg-white text-[10px] font-bold text-[#0B3D2E]"
                  >
                    <option value={cashierName}>Cashier: {cashierName}</option>
                    {waiters.map((w) => (
                      <option key={w.id} value={w.name}>
                        {w.role}: {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="px-5 py-3.5 bg-[#F5EEDD] border-t border-[#D4C8AA] flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExecutePayment(false)}
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-[#0B3D2E] bg-white hover:bg-[#FAF4E6] text-[#0B3D2E] text-xs font-bold"
              >
                Keep Tab Open (Save)
              </button>
              <button
                type="button"
                disabled={cashInsufficient || splitShort}
                onClick={() => handleExecutePayment(true)}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] disabled:bg-[#D4C8AA] text-[#C9A227] text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-md"
              >
                <CheckCircle2 className="w-4 h-4 text-[#C9A227]" />
                Close Tab &amp; Settle ({formatRandComma(billGrandTotal)})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: MY TABS / ALL TABS & HANDOVER MODAL              */}
      {/* ======================================================== */}
      {tabsModalScope && (
        <div
          className="fixed inset-0 z-[60] bg-[#072A1F]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Open tabs list"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl text-[#0B3D2E]">
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[#C9A227] flex items-center gap-2">
                  <FolderOpen className="w-5 h-5" />
                  {tabsModalScope === 'my' ? `My Open Tabs (${myTabs.length})` : `All Open Tabs (${openTabs.length})`}
                </h3>
                <p className="text-[11px] text-[#F5EEDD]/80">
                  Signed in as {cashierName} · Tap any tab to open its Order Panel directly
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTabsModalScope(null)}
                className="p-1.5 rounded-lg text-[#F5EEDD]/80 hover:bg-[#072A1F]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 bg-white text-xs">
              {(canTakePayment || isAdmin) && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTabsModalScope('my')}
                    className={`min-h-[34px] px-3.5 py-1 rounded-xl font-bold border transition-colors ${
                      tabsModalScope === 'my'
                        ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                        : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                    }`}
                  >
                    My Tabs ({myTabs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTabsModalScope('all')}
                    className={`min-h-[34px] px-3.5 py-1 rounded-xl font-bold border transition-colors ${
                      tabsModalScope === 'all'
                        ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                        : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                    }`}
                  >
                    All Staff Tabs ({openTabs.length})
                  </button>
                </div>
              )}

              {/* Handover shift */}
              {onHandoverTabs && handoverTargets.length > 0 && (
                <div className="p-3 rounded-2xl bg-[#FAF4E6] border border-[#C9A227] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-[#0B3D2E] flex items-center gap-1.5">
                      <ArrowRightLeft className="w-4 h-4 text-[#9F7C17]" />
                      Handover Shift (Transfer Open Tabs)
                    </span>
                    {handoverFeedback && (
                      <span className="text-[11px] font-bold text-[#16A34A]">{handoverFeedback}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      aria-label="Target staff member"
                      value={handoverTargetName}
                      onChange={(e) => setHandoverTargetName(e.target.value)}
                      className="min-h-[34px] px-2.5 rounded-xl border border-[#D4C8AA] bg-white font-bold text-xs"
                    >
                      {handoverTargets.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name} ({s.role})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      maxLength={60}
                      value={handoverNote}
                      onChange={(e) => setHandoverNote(e.target.value)}
                      placeholder="Shift note (e.g. Knocking off 17:00)"
                      className="min-h-[34px] px-2.5 rounded-xl border border-[#D4C8AA] bg-white text-xs"
                    />
                    <button
                      type="button"
                      disabled={!handoverTargetName || (tabsModalScope === 'my' ? myTabs.length === 0 : openTabs.length === 0)}
                      onClick={() => {
                        const targetList = tabsModalScope === 'my' ? myTabs : openTabs;
                        if (targetList.length === 0 || !handoverTargetName) return;
                        onHandoverTabs(
                          targetList.map((t) => t.id),
                          handoverTargetName,
                          handoverNote.trim() || undefined
                        );
                        setHandoverFeedback(`Transferred ${targetList.length} tab(s) to ${handoverTargetName}`);
                        setHandoverNote('');
                      }}
                      className="min-h-[34px] px-3 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] font-bold"
                    >
                      Transfer All {tabsModalScope === 'my' ? `Mine (${myTabs.length})` : `(${openTabs.length})`}
                    </button>
                  </div>
                </div>
              )}

              {/* Tabs List: Tap any tab to open Order Panel directly! */}
              {(() => {
                const list = tabsModalScope === 'my' ? myTabs : openTabs;
                if (list.length === 0) {
                  return (
                    <div className="py-12 text-center text-[#4A5D54]">
                      <FolderOpen className="w-10 h-10 mx-auto text-[#D4C8AA] mb-2" />
                      <p className="font-bold text-[#0B3D2E]">No open tabs found.</p>
                      <p className="text-[11px]">Start an order to create a tab.</p>
                    </div>
                  );
                }

                return (
                  <div className="space-y-2">
                    {list.map((tab) => {
                      const bal = tab.balanceDue ?? tab.total;
                      const owner = tab.waiterName || tab.cashierName;
                      return (
                        <div
                          key={tab.id}
                          onClick={() => {
                            onSelectOpenTabTarget?.(tab);
                            setTabsModalScope(null);
                          }}
                          className="p-3.5 rounded-2xl border-2 border-[#D4C8AA] hover:border-[#0B3D2E] bg-[#FAF4E6] flex items-center justify-between gap-3 cursor-pointer transition-all hover:shadow-md"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-sm text-[#0B3D2E]">
                                {tab.tableOrCustomer}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-[#0B3D2E] text-[#C9A227] font-mono text-[10px] font-bold">
                                Tab #{tab.orderNumber}
                              </span>
                              <span className="text-[10px] text-[#4A5D54] font-medium">
                                {formatElapsedShort(tab.createdAtIso)}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#4A5D54] mt-0.5">
                              Server: <strong className="text-[#0B3D2E]">{owner}</strong> · {tab.items.reduce((s, i) => s + i.quantity, 0)} items sent
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-base font-extrabold text-[#0B3D2E] tabular-nums">
                              {formatRandComma(bal)}
                            </span>
                            <div className="w-8 h-8 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center">
                              <ChevronRight className="w-4 h-4" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: MY TIPS TODAY MODAL                              */}
      {/* ======================================================== */}
      {myTipsModalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-[#072A1F]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl text-[#0B3D2E]">
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[#C9A227]">My Tips Today — {cashierName}</h3>
                <p className="text-[11px] text-[#F5EEDD]/80">Tracked separately from store food &amp; drinks sales</p>
              </div>
              <button
                type="button"
                onClick={() => setMyTipsModalOpen(false)}
                className="p-1.5 rounded-lg text-[#F5EEDD]/80 hover:bg-[#072A1F]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 bg-white text-xs">
              <div className="p-4 rounded-2xl bg-[#0B3D2E] text-white flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#C9A227]">Total Tips Today</span>
                  <p className="font-mono text-2xl font-extrabold tabular-nums mt-0.5">
                    {formatRandComma(myTipsTodayEntry?.totalTips ?? 0)}
                  </p>
                </div>
                <div className="text-right text-[11px]">
                  <p>Tipped Bills: <strong>{myTipsTodayEntry?.tipCount ?? 0}</strong></p>
                  <p className="text-[#C9A227] font-mono">
                    Sales Handled: {formatRandComma(myTipsTodayEntry?.salesHandled ?? 0)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {TIP_CATEGORY_OPTIONS.map((opt) => (
                  <div key={opt.id} className="p-2.5 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA]">
                    <span className="text-[10px] font-bold text-[#4A5D54] block">{opt.label}</span>
                    <span className="font-mono text-xs font-extrabold text-[#0B3D2E]">
                      {formatRandComma(myTipsTodayEntry?.byCategory[opt.id] ?? 0)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                <p className="font-bold text-[#0B3D2E]">Tipped Orders Today ({myTipOrdersToday.length})</p>
                {myTipOrdersToday.map((o) => (
                  <div
                    key={o.id}
                    className="p-2.5 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#0B3D2E]">#{o.orderNumber} · {o.tableOrCustomer}</p>
                      <p className="text-[10px] text-[#4A5D54]">
                        {formatTipCategoryLabel(resolveOrderTipCategory(o))} ·{' '}
                        {new Date(o.createdAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <span className="font-mono font-extrabold text-[#16A34A]">
                      +{formatRandComma(o.tipAmount || 0)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 5: REDESIGNED CASH-UP & SHIFT RECONCILIATION CENTER  */}
      {/* ======================================================== */}
      {cashUpModalOpen && (
        <CashUpModal
          cashierName={cashierName}
          staffList={staffList}
          openTabs={openTabs}
          todayOrders={todayOrders}
          onHandoverTabs={(orderIds: string[], toName: string, note?: string) => {
            if (onHandoverTabs) onHandoverTabs(orderIds, toName, note);
          }}
          onAddStaff={onAddStaff}
          onClose={() => setCashUpModalOpen(false)}
          isAdmin={isAdmin}
        />
      )}

      {/* ======================================================== */}
      {/* MODAL 6: PER-ITEM QUICK CHOICES & CUSTOM NOTE MODAL       */}
      {/* ======================================================== */}
      {editingCartItem && (
        <div
          className="fixed inset-0 z-[60] bg-[#072A1F]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Customize ${editingCartItem.name}`}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onUpdateCartItemNote?.(editingCartItem.productId, {
                quickChoices: itemEditChoices,
                itemNote: itemEditNote.trim() || undefined,
                splitOne: itemEditSplitOne,
              });
              setEditingCartItem(null);
            }}
            className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl max-w-md w-full overflow-hidden shadow-2xl text-[#0B3D2E]"
          >
            <div className="px-5 py-3.5 bg-[#0B3D2E] text-white flex items-center justify-between">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#C9A227]">
                  Item Preparation &amp; Note
                </span>
                <h3 className="text-sm font-extrabold text-white truncate">
                  {editingCartItem.quantity}x {editingCartItem.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingCartItem(null)}
                className="p-1.5 rounded-lg text-[#F5EEDD]/80 hover:bg-[#072A1F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 bg-white space-y-3 text-xs max-h-[70vh] overflow-y-auto">
              {(() => {
                const cfg = getQuickChoicesForProduct(
                  editingCartItem.category,
                  editingCartItem.name
                );
                const toggle = (choice: string) =>
                  setItemEditChoices((prev) =>
                    prev.includes(choice) ? prev.filter((c) => c !== choice) : [...prev, choice]
                  );
                return (
                  <>
                    {cfg.primaryChoices && cfg.primaryChoices.length > 0 && (
                      <div>
                        <p className="font-bold text-[#0B3D2E] mb-1.5">{cfg.primaryLabel}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {cfg.primaryChoices.map((ch) => (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => toggle(ch)}
                              className={`min-h-[30px] px-2.5 py-1 rounded-xl border text-xs font-bold ${
                                itemEditChoices.includes(ch)
                                  ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                                  : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                              }`}
                            >
                              {ch}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div>
                      <p className="font-bold text-[#0B3D2E] mb-1.5">Quick Choices &amp; Allergies</p>
                      <div className="flex flex-wrap gap-1.5">
                        {cfg.secondaryChoices.map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => toggle(ch)}
                            className={`min-h-[28px] px-2 py-1 rounded-xl border text-[11px] font-bold ${
                              itemEditChoices.includes(ch)
                                ? 'bg-[#C9A227] border-[#9F7C17] text-[#0B3D2E]'
                                : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                            }`}
                          >
                            {ch}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                );
              })()}

              <div>
                <label className="block font-bold text-[#0B3D2E] mb-1">
                  Custom Item Note (How guest wants it done / served)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={itemEditNote}
                  onChange={(e) => setItemEditNote(e.target.value)}
                  placeholder="e.g. No salt, ice on side, nut allergy, extra crispy..."
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-xs text-[#0B3D2E]"
                />
              </div>

              {editingCartItem.quantity > 1 && (
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemEditSplitOne}
                    onChange={(e) => setItemEditSplitOne(e.target.checked)}
                    className="w-4 h-4 accent-[#0B3D2E]"
                  />
                  <span className="font-bold text-[11px] text-[#0B3D2E]">
                    Apply this note to 1 portion only (split from {editingCartItem.quantity}x)
                  </span>
                </label>
              )}
            </div>

            <div className="px-5 py-3.5 bg-[#F5EEDD] border-t border-[#D4C8AA] flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateCartItemNote?.(editingCartItem.productId, {
                    quickChoices: [],
                    itemNote: '',
                  });
                  setEditingCartItem(null);
                }}
                className="px-3 min-h-[38px] rounded-xl border border-[#D4C8AA] bg-white text-xs font-bold text-[#B42318]"
              >
                Clear Note
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[38px] rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-extrabold"
              >
                Save Item Preference
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 7: ORDER OPTIONS & ROOM SERVICE REQUESTS MODAL      */}
      {/* ======================================================== */}
      {orderOptionsModalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-[#072A1F]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Order Options and Room Service Requests"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl text-[#0B3D2E]">
            <div className="px-5 py-3.5 bg-[#0B3D2E] text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#C9A227]">
                  Order Preferences &amp; Service Instructions
                </span>
                <h3 className="text-base font-extrabold text-white">
                  {tableOrCustomer || 'Current Order'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOrderOptionsModalOpen(false)}
                className="p-1.5 rounded-lg text-[#F5EEDD]/80 hover:bg-[#072A1F]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 bg-white space-y-4 text-xs overflow-y-auto">
              <div>
                <p className="font-extrabold text-[#0B3D2E] mb-1.5">Order Quick Choices</p>
                <div className="flex flex-wrap gap-1.5">
                  {ORDER_QUICK_CHOICES.map((ch) => {
                    const active = orderQuickChoices.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => {
                          if (!onOrderQuickChoicesChange) return;
                          onOrderQuickChoicesChange(
                            active
                              ? orderQuickChoices.filter((x) => x !== ch)
                              : [...orderQuickChoices, ch]
                          );
                        }}
                        className={`min-h-[30px] px-2.5 py-1 rounded-xl border text-[11px] font-bold ${
                          active
                            ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                            : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                        }`}
                      >
                        {ch}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-extrabold text-[#0B3D2E] mb-1">
                  Order Note (Serving / Allergies / Special Request)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={notes}
                  onChange={(e) => onNotesChange(e.target.value)}
                  placeholder="Any special serving instructions or customer note..."
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-xs text-[#0B3D2E]"
                />
              </div>

              {/* Room Service & Guest Comfort Section (Always accessible, ideal for Room Service / Patio / Pool) */}
              <div className="p-3.5 rounded-2xl bg-[#FAF4E6] border border-[#C9A227] space-y-3">
                <p className="font-extrabold text-[#0B3D2E] flex items-center gap-1.5">
                  <BedDouble className="w-4 h-4 text-[#9F7C17]" />
                  Where to Serve &amp; Room Service Requests
                </p>

                <div>
                  <span className="font-bold text-[11px] text-[#4A5D54] block mb-1">
                    Serve Location / Delivery Style
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {ROOM_SERVICE_LOCATIONS.map((loc) => {
                      const active = roomServiceDetails.serveLocation === loc;
                      return (
                        <button
                          key={loc}
                          type="button"
                          onClick={() =>
                            onRoomServiceDetailsChange?.({
                              ...roomServiceDetails,
                              serveLocation: active ? undefined : loc,
                            })
                          }
                          className={`min-h-[28px] px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                            active
                              ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                              : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                          }`}
                        >
                          {loc}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 font-bold text-[#0B3D2E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(roomServiceDetails.extraTowels)}
                      onChange={(e) =>
                        onRoomServiceDetailsChange?.({
                          ...roomServiceDetails,
                          extraTowels: e.target.checked,
                          towelsCount: e.target.checked ? roomServiceDetails.towelsCount || 2 : undefined,
                        })
                      }
                      className="w-4 h-4 accent-[#0B3D2E]"
                    />
                    <span>Extra Towels</span>
                  </label>
                  {roomServiceDetails.extraTowels && (
                    <div className="inline-flex items-center gap-1">
                      {[1, 2, 3, 4].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() =>
                            onRoomServiceDetailsChange?.({
                              ...roomServiceDetails,
                              towelsCount: cnt,
                            })
                          }
                          className={`w-7 h-7 rounded-lg font-mono text-xs font-bold ${
                            (roomServiceDetails.towelsCount || 2) === cnt
                              ? 'bg-[#0B3D2E] text-[#C9A227]'
                              : 'bg-white border border-[#D4C8AA]'
                          }`}
                        >
                          {cnt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <span className="font-bold text-[11px] text-[#4A5D54] block mb-1">
                    Room Cleaning Time
                  </span>
                  <div className="flex flex-wrap gap-1.5 mb-1.5">
                    {ROOM_CLEANING_TIMES.map((t) => {
                      const active = roomServiceDetails.cleaningTime === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() =>
                            onRoomServiceDetailsChange?.({
                              ...roomServiceDetails,
                              cleaningTime: active ? undefined : t,
                            })
                          }
                          className={`min-h-[26px] px-2 py-0.5 rounded-lg border text-[10px] font-bold ${
                            active
                              ? 'bg-[#16A34A] border-[#14532D] text-white'
                              : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    maxLength={40}
                    value={roomServiceDetails.cleaningTime || ''}
                    onChange={(e) =>
                      onRoomServiceDetailsChange?.({
                        ...roomServiceDetails,
                        cleaningTime: e.target.value,
                      })
                    }
                    placeholder="Or custom cleaning time (e.g. 11:30 AM)"
                    className="w-full min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-[#D4C8AA] text-[11px]"
                  />
                </div>

                <div>
                  <span className="font-bold text-[11px] text-[#4A5D54] block mb-1">
                    Wake-Up Call Time
                  </span>
                  <div className="flex flex-wrap gap-1.5 mb-1.5">
                    {ROOM_WAKEUP_TIMES.map((w) => {
                      const active = roomServiceDetails.wakeUpTime === w;
                      return (
                        <button
                          key={w}
                          type="button"
                          onClick={() =>
                            onRoomServiceDetailsChange?.({
                              ...roomServiceDetails,
                              wakeUpTime: active ? undefined : w,
                            })
                          }
                          className={`min-h-[26px] px-2 py-0.5 rounded-lg border text-[10px] font-bold ${
                            active
                              ? 'bg-[#C9A227] border-[#9F7C17] text-[#0B3D2E]'
                              : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                          }`}
                        >
                          {w}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    maxLength={40}
                    value={roomServiceDetails.wakeUpTime || ''}
                    onChange={(e) =>
                      onRoomServiceDetailsChange?.({
                        ...roomServiceDetails,
                        wakeUpTime: e.target.value,
                      })
                    }
                    placeholder="Or custom wake-up time (e.g. 05:45 AM)"
                    className="w-full min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-[#D4C8AA] text-[11px]"
                  />
                </div>

                <div>
                  <span className="font-bold text-[11px] text-[#4A5D54] block mb-1">
                    Extra Room / Guest Note
                  </span>
                  <input
                    type="text"
                    maxLength={120}
                    value={roomServiceDetails.customNote || ''}
                    onChange={(e) =>
                      onRoomServiceDetailsChange?.({
                        ...roomServiceDetails,
                        customNote: e.target.value,
                      })
                    }
                    placeholder="Any other room or service request..."
                    className="w-full min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-[#D4C8AA] text-[11px]"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F5EEDD] border-t border-[#D4C8AA] flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onOrderQuickChoicesChange?.([]);
                  onRoomServiceDetailsChange?.({});
                }}
                className="px-3 min-h-[40px] rounded-xl border border-[#D4C8AA] bg-white text-xs font-bold text-[#B42318]"
              >
                Reset Options
              </button>
              <button
                type="button"
                onClick={() => setOrderOptionsModalOpen(false)}
                className="flex-1 min-h-[40px] rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-extrabold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingDiscountPct !== null && (
        <ManagerOverrideModal
          title="Manager PIN Required for Discount"
          actionLabel={`Apply ${pendingDiscountPct}% Discount`}
          actionDetail={`Order for ${tableOrCustomer || 'Walk-in'} · Subtotal ${formatRandComma(subtotal)}`}
          staffList={staffList}
          onApprove={(approver, reason) => {
            onDiscountPercentChange(pendingDiscountPct);
            onDiscountApproved?.(pendingDiscountPct, approver.name, reason);
            setPendingDiscountPct(null);
          }}
          onClose={() => setPendingDiscountPct(null)}
        />
      )}
    </div>
  );
};
