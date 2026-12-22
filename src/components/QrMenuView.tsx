import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Ban,
  Banknote,
  BedDouble,
  CalendarClock,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Download,
  Eye,
  Flame,
  History,
  Lock,
  MessageSquarePlus,
  Minus,
  Percent,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import {
  BnbRoom,
  CartItem,
  CustomerFeedback,
  FloorAreaConfig,
  Ingredient,
  MenuSpecial,
  OrderType,
  PaymentMethod,
  PosOrder,
  Product,
  QrDistributionMode,
  QrMenuSettings,
  QrPaymentMode,
  QrRoundingRule,
  Recipe,
  RememberedCustomerOrder,
  ReservationPolicyConfig,
  RestaurantTable,
  RoomServiceDetails,
  TableBooking,
} from '../types/pos';
import { computeInclusiveVat, formatRandComma } from '../utils/rand';
import { getAutoSpecialBanner } from '../utils/settlementUtils';
import { isDrinkProduct } from '../utils/menuClassification';
import {
  buildQrUrl,
  computeAdjustedPrice,
  formatPercentBadge,
  generateQrToken,
  QR_ROUNDING_OPTIONS,
  resolvePriceAdjustmentPercent,
} from '../utils/qrPricing';
import {
  calculateQueueEstimatedMinutes,
  formatOptionsLabel,
  formatRoomServiceSummary,
  getQuickChoicesForProduct,
  hasRoomServiceDetails,
  ORDER_QUICK_CHOICES,
  ROOM_SERVICE_LOCATIONS,
} from '../utils/orderPreferences';
import { ProductVisual } from './ProductVisual';
import { CustomerReservationFlow } from './CustomerReservationFlow';

function downloadQrSvg(wrapperId: string, filename: string) {
  if (typeof document === 'undefined') return;
  const container = document.getElementById(wrapperId);
  const svgEl = container?.querySelector('svg');
  if (!svgEl) return;
  const cloned = svgEl.cloneNode(true) as SVGSVGElement;
  if (!cloned.getAttribute('xmlns')) {
    cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }
  const serialized = new XMLSerializer().serializeToString(cloned);
  const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.svg') ? filename : `${filename}.svg`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function qrDomId(qrKey: string): string {
  return `qr-svg-${qrKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

interface QrMenuViewProps {
  products: Product[];
  tables: RestaurantTable[];
  areas?: FloorAreaConfig[];
  rooms?: BnbRoom[];
  orders?: PosOrder[];
  taxRate?: number;
  settings: QrMenuSettings;
  rememberedOrders: RememberedCustomerOrder[];
  recipes?: Recipe[];
  ingredients?: Ingredient[];
  specials?: MenuSpecial[];
  maxTipPercent?: number;
  initialTableCode?: string | null;
  initialRoomCode?: string | null;
  isCustomerStandalone?: boolean;
  canAdminQr?: boolean;
  onUpdateSettings: (next: QrMenuSettings) => void;
  onSubmitQrOrder: (
    order: Omit<PosOrder, 'id' | 'orderNumber' | 'createdAtIso'>,
    rememberPayload?: RememberedCustomerOrder
  ) => PosOrder | void;
  onSubmitFeedback?: (fb: Omit<CustomerFeedback, 'id' | 'createdAtIso'>) => void;
  onRequestBill?: (orderId: string, orderNumber: string, tableLabel: string) => Promise<{ ok: boolean; error?: string }> | void;
  onExitStandalone?: () => void;
  bookings?: TableBooking[];
  reservationPolicy?: ReservationPolicyConfig;
  supportPhone?: string;
  restaurantName?: string;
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
}

const PAYMENT_MODES: Array<{
  id: QrPaymentMode;
  title: string;
  desc: string;
}> = [
  {
    id: 'pay_before',
    title: 'Pay Before',
    desc: 'Guest pays full bill online before ticket fires to Kitchen.',
  },
  {
    id: 'pay_after',
    title: 'Pay After',
    desc: 'Guest orders from table now and settles bill with Cashier.',
  },
  {
    id: 'hybrid_deposit',
    title: 'Hybrid Deposit R100',
    desc: 'Guest pays R 100,00 upfront deposit; balance settled at table.',
  },
];

const TIP_VISUAL_CARDS: Array<{
  percent: number;
  label: string;
  caption: string;
  badge: string;
}> = [
  { percent: 0, label: 'No Tip', caption: 'Standard', badge: '—' },
  { percent: 5, label: '5%', caption: 'Warm Thanks', badge: '☕' },
  { percent: 10, label: '10%', caption: 'Great Service', badge: '😊' },
  { percent: 15, label: '15%', caption: 'Awesome', badge: '⭐' },
  { percent: 20, label: '20%', caption: 'Five-Star', badge: '🏆' },
];

export const QrMenuView: React.FC<QrMenuViewProps> = ({
  products,
  tables,
  areas = [],
  rooms = [],
  orders = [],
  taxRate = 15,
  settings,
  rememberedOrders,
  recipes = [],
  ingredients = [],
  specials = [],
  maxTipPercent = 20,
  initialTableCode,
  initialRoomCode,
  isCustomerStandalone = false,
  canAdminQr = true,
  onUpdateSettings,
  onSubmitQrOrder,
  onSubmitFeedback,
  onRequestBill,
  onExitStandalone,
  bookings = [],
  reservationPolicy,
  supportPhone,
  restaurantName = 'NPS SUMMERBREEZE',
  onCreateUnifiedReservation,
  onLookupCancelReservation,
  onVerifyReservationPayment,
}) => {
  const [reserveModalOpen, setReserveModalOpen] = useState(false);
  const qrEnabled = settings.qrEnabled !== false;
  const isViewOnly = settings.orderingMode === 'view_only';
  const roundingRule: QrRoundingRule = settings.priceRoundingRule ?? 'none';
  const serviceChargePct = Math.max(0, Math.min(25, Number(settings.serviceChargePercent) || 0));
  const isGeneralQrMode = settings.distributionMode === 'single_qr';
  const [subTab, setSubTab] = useState<'customer' | 'settings'>(
    isCustomerStandalone ? 'customer' : 'settings'
  );
  const isGuestView = isCustomerStandalone || subTab === 'customer';

  const [lockedSlot, setLockedSlot] = useState<{
    type: 'table' | 'room';
    code: string;
  } | null>(() => {
    if (initialRoomCode) return { type: 'room', code: initialRoomCode };
    if (initialTableCode) return { type: 'table', code: initialTableCode };
    return null;
  });

  const isDedicatedLocked =
    !isGeneralQrMode &&
    lockedSlot !== null;

  const [guestTargetType, setGuestTargetType] = useState<'table' | 'room'>(
    initialRoomCode ? 'room' : 'table'
  );
  const [guestName, setGuestName] = useState('');
  const [guestCell, setGuestCell] = useState('');
  const [guestTable, setGuestTable] = useState(
    initialTableCode || (isGeneralQrMode ? '' : tables[0]?.tableNumber || 'T1')
  );
  const [guestRoom, setGuestRoom] = useState(
    initialRoomCode || (isGeneralQrMode ? '' : rooms[0]?.roomNumber || '101')
  );
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  // Payment, Tip, Order Notes, Room Service Requests & Customer Review state
  const [guestPayChoice, setGuestPayChoice] = useState<'Card' | 'Cash'>('Card');
  const [tipPercent, setTipPercent] = useState<number>(0);
  const [orderQuickChoices, setOrderQuickChoices] = useState<string[]>([]);
  const [orderCustomNote, setOrderCustomNote] = useState('');
  const [roomServiceDetails, setRoomServiceDetails] = useState<RoomServiceDetails>({});
  const [reviewModalOpen, setReviewModalOpen] = useState(false);

  // Dish Detail Modal state
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [optDoubleCheese, setOptDoubleCheese] = useState(false);
  const [optDoublePortion, setOptDoublePortion] = useState(false);
  const [dishQuickChoices, setDishQuickChoices] = useState<string[]>([]);
  const [dishNote, setDishNote] = useState('');
  const [editingQrItem, setEditingQrItem] = useState<CartItem | null>(null);
  const [editQrQuickChoices, setEditQrQuickChoices] = useState<string[]>([]);
  const [editQrNote, setEditQrNote] = useState('');

  // Post-order confirmation & feedback prompt
  const [orderPlacedBanner, setOrderPlacedBanner] = useState('');
  const [lastPlacedOrderMeta, setLastPlacedOrderMeta] = useState<{
    orderId: string;
    orderNumber: string;
    tableLabel: string;
    waiterName?: string;
    estimatedMinutes?: number;
  } | null>(null);
  const [fbServiceRating, setFbServiceRating] = useState(5);
  const [fbFoodRating, setFbFoodRating] = useState(5);
  const [fbComment, setFbComment] = useState('');
  const [fbSubmitted, setFbSubmitted] = useState(false);
  const [billRequested, setBillRequested] = useState(false);
  const [billRequestBusy, setBillRequestBusy] = useState(false);
  const [billRequestError, setBillRequestError] = useState('');

  // Admin QR Pricing & Action feedback state
  const [selectedOverrideTable, setSelectedOverrideTable] = useState('');
  const [qrActionNotice, setQrActionNotice] = useState('');

  const scannedToken = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('tok') || '';
  }, []);

  const uniqueAreas = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    areas.forEach((a) => {
      const n = a.name.trim();
      const key = n.toLowerCase();
      if (n && !seen.has(key)) {
        seen.add(key);
        list.push(n);
      }
    });
    tables.forEach((t) => {
      const n = (t.area || '').trim();
      const key = n.toLowerCase();
      if (n && !seen.has(key)) {
        seen.add(key);
        list.push(n);
      }
    });
    return list;
  }, [areas, tables]);

  const effectiveTargetType = isDedicatedLocked && lockedSlot ? lockedSlot.type : guestTargetType;
  const effectiveOrderType: OrderType =
    effectiveTargetType === 'room' ? 'Room Service' : 'In-Store';

  const activeTargetCode = useMemo(() => {
    if (isDedicatedLocked && lockedSlot) return lockedSlot.code;
    return effectiveTargetType === 'room' ? guestRoom.trim() : guestTable.trim();
  }, [isDedicatedLocked, lockedSlot, effectiveTargetType, guestRoom, guestTable]);

  const matchedActiveTable = useMemo(() => {
    if (effectiveTargetType !== 'table' || !activeTargetCode) return undefined;
    return tables.find(
      (t) => t.tableNumber.trim().toLowerCase() === activeTargetCode.toLowerCase()
    );
  }, [effectiveTargetType, activeTargetCode, tables]);

  const activeQrKey = useMemo(() => {
    if (isDedicatedLocked && lockedSlot) {
      return `${lockedSlot.type}:${lockedSlot.code}`;
    }
    if (isCustomerStandalone) {
      if (initialRoomCode) return `room:${initialRoomCode}`;
      if (initialTableCode) return `table:${initialTableCode}`;
      return 'general';
    }
    return isGeneralQrMode
      ? 'general'
      : activeTargetCode
        ? `${effectiveTargetType}:${activeTargetCode}`
        : 'general';
  }, [
    isDedicatedLocked,
    lockedSlot,
    isCustomerStandalone,
    initialRoomCode,
    initialTableCode,
    isGeneralQrMode,
    effectiveTargetType,
    activeTargetCode,
  ]);

  const revokedQrKeys = settings.revokedQrKeys || [];
  const qrTokens = settings.qrTokens || {};
  const isActiveQrRevoked = revokedQrKeys.includes(activeQrKey);
  const expectedActiveToken = qrTokens[activeQrKey];
  const isTokenMismatch =
    isCustomerStandalone &&
    Boolean(expectedActiveToken) &&
    Boolean(scannedToken) &&
    scannedToken !== expectedActiveToken;

  const activeAdj = useMemo(() => {
    if (effectiveTargetType !== 'table') {
      return { percent: 0, source: 'default' as const };
    }
    return resolvePriceAdjustmentPercent(settings, activeTargetCode, matchedActiveTable?.area);
  }, [effectiveTargetType, settings, activeTargetCode, matchedActiveTable]);

  const getDisplayPrice = (basePrice: number) =>
    computeAdjustedPrice(basePrice, activeAdj.percent, roundingRule);

  const flashNotice = (msg: string) => {
    setQrActionNotice(msg);
  };

  const handleSetAreaAdjustment = (areaName: string, rawPercent: string | number) => {
    if (!canAdminQr) return;
    const num = Number(rawPercent);
    const nextMap = { ...(settings.areaPriceAdjustments || {}) };
    if (!Number.isFinite(num) || num === 0) {
      delete nextMap[areaName];
    } else {
      nextMap[areaName] = Math.max(-50, Math.min(100, num));
    }
    onUpdateSettings({ ...settings, areaPriceAdjustments: nextMap });
  };

  const handleSetTableAdjustment = (tableNumber: string, rawPercent: string | number) => {
    if (!canAdminQr || !tableNumber) return;
    const num = Number(rawPercent);
    const nextMap = { ...(settings.tablePriceAdjustments || {}) };
    if (!Number.isFinite(num) || num === 0) {
      delete nextMap[tableNumber];
    } else {
      nextMap[tableNumber] = Math.max(-50, Math.min(100, num));
    }
    onUpdateSettings({ ...settings, tablePriceAdjustments: nextMap });
  };

  const handleRegenerateQr = (qrKey: string, label: string) => {
    if (!canAdminQr) return;
    const nextToken = generateQrToken();
    onUpdateSettings({
      ...settings,
      qrTokens: { ...(settings.qrTokens || {}), [qrKey]: nextToken },
      revokedQrKeys: (settings.revokedQrKeys || []).filter((k) => k !== qrKey),
    });
    flashNotice(`Regenerated QR for ${label}. Previous printed code is replaced.`);
  };

  const handleToggleRevokeQr = (qrKey: string, label: string) => {
    if (!canAdminQr) return;
    const currentlyRevoked = (settings.revokedQrKeys || []).includes(qrKey);
    const nextRevoked = currentlyRevoked
      ? (settings.revokedQrKeys || []).filter((k) => k !== qrKey)
      : [...(settings.revokedQrKeys || []), qrKey];
    onUpdateSettings({ ...settings, revokedQrKeys: nextRevoked });
    flashNotice(
      currentlyRevoked
        ? `Restored QR for ${label}.`
        : `Revoked QR for ${label}. Scans will be blocked.`
    );
  };

  const specialBanner = useMemo(() => getAutoSpecialBanner(new Date()), []);

  const availableProducts = useMemo(
    () => products.filter((p) => p.available),
    [products]
  );

  const categories = useMemo(() => {
    const cats = Array.from(new Set(availableProducts.map((p) => p.category)));
    return ['All', ...cats];
  }, [availableProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return availableProducts.filter((p) => {
      const catOk = selectedCategory === 'All' || p.category === selectedCategory;
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [availableProducts, selectedCategory, searchQuery]);

  const ingredientNameMap = useMemo(() => {
    const m = new Map<string, string>();
    ingredients.forEach((ing) => m.set(ing.id, ing.name));
    return m;
  }, [ingredients]);

  const getProductIngredients = (prod: Product): string[] => {
    const rec = recipes.find((r) => r.productId === prod.id);
    if (rec && rec.items.length > 0) {
      return rec.items
        .map((line) => {
          const name = ingredientNameMap.get(line.ingredientId);
          return name ? `${name}` : null;
        })
        .filter((x): x is string => Boolean(x));
    }
    return [];
  };

  const matchedRemembered = useMemo(() => {
    if (!settings.rememberLastOrder) return undefined;
    const cleanCell = guestCell.replace(/\D/g, '');
    if (cleanCell.length >= 6) {
      return rememberedOrders.find(
        (r) => r.cell.replace(/\D/g, '') === cleanCell
      );
    }
    if (guestTable) {
      return rememberedOrders.find(
        (r) => r.tableNumber.toLowerCase() === guestTable.toLowerCase()
      );
    }
    return undefined;
  }, [settings.rememberLastOrder, guestCell, guestTable, rememberedOrders]);

  const addItemToCart = (
    p: Product,
    options: {
      doubleCheese?: boolean;
      doublePortion?: boolean;
      quickChoices?: string[];
      note?: string;
    } = {}
  ) => {
    if (isViewOnly) return;
    const extras: string[] = [];
    const baseAdjusted = getDisplayPrice(p.price);
    let unitPrice = baseAdjusted;
    if (options.doublePortion) {
      unitPrice = Number((baseAdjusted * 1.5).toFixed(2));
      extras.push('Double Portion');
    }
    if (options.doubleCheese) {
      unitPrice = Number((unitPrice + 20).toFixed(2));
      extras.push('Double Cheese');
    }
    const cleanedQuick = (options.quickChoices || []).map((c) => c.trim()).filter(Boolean);
    const combinedExtras = [...extras, ...cleanedQuick];
    const cleanNote = (options.note || '').trim();
    const label = formatOptionsLabel(combinedExtras, cleanNote);
    const uniqueLineId = `${p.id}::row_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    const displayName = extras.length > 0 ? `${p.name} (${extras.join(', ')})` : p.name;

    setCart((prev) => [
      ...prev,
      {
        productId: uniqueLineId,
        baseProductId: p.id,
        name: displayName,
        price: unitPrice,
        quantity: 1,
        category: p.category,
        optionsLabel: label,
        quickChoices: combinedExtras.length > 0 ? combinedExtras : undefined,
        itemNote: cleanNote || undefined,
        imageUrl: p.imageUrl,
        imageKey: p.imageKey,
      },
    ]);
  };

  const decQrCart = (rowOrBaseId: string) => {
    setCart((prev) => {
      const exactIdx = prev.findIndex((i) => i.productId === rowOrBaseId);
      if (exactIdx !== -1) {
        const target = prev[exactIdx];
        if (target.quantity > 1) {
          return prev.map((i, idx) =>
            idx === exactIdx ? { ...i, quantity: i.quantity - 1 } : i
          );
        }
        return prev.filter((_, idx) => idx !== exactIdx);
      }

      // Remove last un-noted row for base product first, falling back to last matching row
      let matchIdx = -1;
      for (let i = prev.length - 1; i >= 0; i -= 1) {
        const base = prev[i].baseProductId || prev[i].productId.split('::')[0];
        if (base === rowOrBaseId && !prev[i].itemNote && !(prev[i].quickChoices?.length)) {
          matchIdx = i;
          break;
        }
      }
      if (matchIdx === -1) {
        for (let i = prev.length - 1; i >= 0; i -= 1) {
          const base = prev[i].baseProductId || prev[i].productId.split('::')[0];
          if (base === rowOrBaseId) {
            matchIdx = i;
            break;
          }
        }
      }
      if (matchIdx === -1) return prev;
      return prev.filter((_, idx) => idx !== matchIdx);
    });
  };

  const removeQrCartRow = (rowProductId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== rowProductId));
  };

  const openQrItemEditor = (item: CartItem) => {
    setEditingQrItem(item);
    setEditQrQuickChoices(item.quickChoices ?? []);
    setEditQrNote(item.itemNote ?? '');
  };

  const saveQrItemNote = () => {
    if (!editingQrItem) return;
    const cleanedQuick = editQrQuickChoices.map((c) => c.trim()).filter(Boolean);
    const cleanedNote = editQrNote.trim();
    const label = formatOptionsLabel(cleanedQuick, cleanedNote);
    setCart((prev) =>
      prev.map((i) =>
        i.productId === editingQrItem.productId
          ? {
              ...i,
              quickChoices: cleanedQuick.length > 0 ? cleanedQuick : undefined,
              itemNote: cleanedNote || undefined,
              optionsLabel: label,
            }
          : i
      )
    );
    setEditingQrItem(null);
  };

  const openDishModal = (p: Product) => {
    setDetailProduct(p);
    setOptDoubleCheese(false);
    setOptDoublePortion(false);
    setDishQuickChoices([]);
    setDishNote('');
  };

  const loadRememberedOrder = (rec: RememberedCustomerOrder) => {
    const nextCart: CartItem[] = [];
    const stamp = Date.now().toString(36);
    let seq = 0;
    rec.items.forEach((item) => {
      const baseId = item.baseProductId || item.productId.split('::')[0];
      const prod = products.find((p) => p.id === baseId);
      const qty = Math.max(0, Math.round(item.quantity));
      for (let q = 0; q < qty; q += 1) {
        seq += 1;
        nextCart.push({
          productId: `${baseId}::row_${stamp}_${seq}`,
          baseProductId: baseId,
          name: item.name,
          price: prod && item.productId === baseId ? getDisplayPrice(prod.price) : item.price,
          quantity: 1,
          category: prod?.category ?? 'Menu',
          optionsLabel: item.optionsLabel,
          quickChoices: item.quickChoices,
          itemNote: item.itemNote,
          imageUrl: prod?.imageUrl,
          imageKey: prod?.imageKey,
        });
      }
    });
    setCart(nextCart);
    if (!guestName) setGuestName(rec.customerName);
    if (!guestCell && rec.cell) setGuestCell(rec.cell);
  };

  const estimatedMinutes = useMemo(
    () =>
      calculateQueueEstimatedMinutes({
        items: cart,
        products,
        activeOrders: orders,
        orderType: effectiveOrderType,
      }),
    [cart, products, orders, effectiveOrderType]
  );

  const subtotal = Number(
    cart.reduce((s, i) => s + i.price * i.quantity, 0).toFixed(2)
  );
  const serviceChargeAmount = Number(((subtotal * serviceChargePct) / 100).toFixed(2));
  const vatIncludedAmount = computeInclusiveVat(subtotal, taxRate);
  const cappedTipPct = Math.min(tipPercent, maxTipPercent);
  const tipAmount = Number(((subtotal * cappedTipPct) / 100).toFixed(2));
  const grandTotal = Number((subtotal + serviceChargeAmount + tipAmount).toFixed(2));

  const depositDueNow =
    settings.paymentMode === 'pay_before'
      ? grandTotal
      : settings.paymentMode === 'hybrid_deposit'
        ? Math.min(grandTotal, settings.depositAmount || 100)
        : 0;

  const livePlacedOrder = useMemo(
    () =>
      lastPlacedOrderMeta
        ? orders.find((o) => o.id === lastPlacedOrderMeta.orderId) ?? null
        : null,
    [orders, lastPlacedOrderMeta]
  );

  const handleOpenReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrEnabled || isViewOnly || cart.length === 0) return;
    const rawTargetCode =
      effectiveTargetType === 'room'
        ? isDedicatedLocked && lockedSlot
          ? lockedSlot.code
          : guestRoom.trim()
        : isDedicatedLocked && lockedSlot
          ? lockedSlot.code
          : guestTable.trim();
    if (!rawTargetCode) return;
    if (isGeneralQrMode && (!guestName.trim() || !guestCell.trim())) return;
    setReviewModalOpen(true);
  };

  const handleConfirmSubmitOrder = () => {
    if (!qrEnabled || isViewOnly || cart.length === 0) return;

    const targetType = effectiveTargetType;
    const rawTargetCode =
      targetType === 'room'
        ? isDedicatedLocked && lockedSlot
          ? lockedSlot.code
          : guestRoom.trim()
        : isDedicatedLocked && lockedSlot
          ? lockedSlot.code
          : guestTable.trim();

    if (!rawTargetCode) return;
    if (isGeneralQrMode && (!guestName.trim() || !guestCell.trim())) return;

    const matchedRoom =
      targetType === 'room'
        ? rooms.find(
            (r) => r.roomNumber.trim().toLowerCase() === rawTargetCode.toLowerCase()
          )
        : undefined;
    const matchedTable =
      targetType === 'table'
        ? tables.find(
            (t) => t.tableNumber.trim().toLowerCase() === rawTargetCode.toLowerCase()
          )
        : undefined;

    const targetLabel =
      targetType === 'room'
        ? `Room ${matchedRoom?.roomNumber || rawTargetCode}`
        : matchedTable?.tableNumber || rawTargetCode;

    const cleanName = guestName.trim() || `${targetLabel} Guest`;
    const cleanCell = guestCell.trim();
    const payMethod: PaymentMethod =
      settings.paymentMode === 'pay_before' && guestPayChoice === 'Card'
        ? 'Already Paid Online'
        : guestPayChoice;

    const rsText = formatRoomServiceSummary(roomServiceDetails);
    const notesParts = [
      targetType === 'room'
        ? `QR Room Service (${guestPayChoice})`
        : `Table Self-Order (${guestPayChoice})`,
      activeAdj.percent !== 0
        ? `Price Adj ${formatPercentBadge(activeAdj.percent)} (${activeAdj.source})`
        : '',
      serviceChargeAmount > 0
        ? `Service Charge ${serviceChargePct}% (${formatRandComma(serviceChargeAmount)})`
        : '',
      cleanCell ? `Cell: ${cleanCell}` : '',
      orderCustomNote.trim(),
      rsText ? `Room Req: ${rsText}` : '',
      cappedTipPct > 0 ? `Tip ${cappedTipPct}% (${formatRandComma(tipAmount)})` : '',
    ].filter(Boolean);

    const assignedWaiter =
      matchedTable?.waiterName && matchedTable.waiterName !== 'Unassigned'
        ? matchedTable.waiterName
        : undefined;

    const hasFood = cart.some((c) => !isDrinkProduct({ category: c.category, name: c.name }));
    const hasDrinks = cart.some((c) => isDrinkProduct({ category: c.category, name: c.name }));

    const created = onSubmitQrOrder(
      {
        tableOrCustomer: targetLabel,
        orderType: (targetType === 'room' ? 'Room Service' : 'In-Store') as OrderType,
        roomId: matchedRoom?.id,
        roomNumber: matchedRoom?.roomNumber || (targetType === 'room' ? rawTargetCode : undefined),
        paymentMethod: payMethod,
        status: 'Preparing',
        customerApproved: true,
        approvedAtIso: new Date().toISOString(),
        sentToKitchen: hasFood,
        sentToBar: hasDrinks,
        sentToRoomService: targetType === 'room',
        sentAtIso: new Date().toISOString(),
        estimatedMinutes,
        etaMinutes: estimatedMinutes,
        estimatedReadyAtIso: new Date(Date.now() + estimatedMinutes * 60000).toISOString(),
        orderQuickChoices: orderQuickChoices.length > 0 ? orderQuickChoices : undefined,
        roomServiceDetails:
          targetType === 'room' && hasRoomServiceDetails(roomServiceDetails)
            ? roomServiceDetails
            : undefined,
        items: cart.map((i) => ({
          productId: i.productId,
          baseProductId: i.baseProductId || i.productId.split('::')[0],
          name: i.name,
          price: i.price,
          quantity: i.quantity,
          optionsLabel: i.optionsLabel,
          quickChoices: i.quickChoices,
          itemNote: i.itemNote,
        })),
        subtotal,
        discount: 0,
        tax: vatIncludedAmount,
        tipAmount: tipAmount > 0 ? tipAmount : undefined,
        tipPercent: tipAmount > 0 ? cappedTipPct : undefined,
        tipType: tipAmount > 0 ? 'qr' : undefined,
        tipRecipient: tipAmount > 0 ? assignedWaiter || 'Table Service Team' : undefined,
        waiterName: assignedWaiter,
        total: grandTotal,
        depositDeducted:
          settings.paymentMode === 'hybrid_deposit'
            ? Math.min(grandTotal, settings.depositAmount || 100)
            : 0,
        customerName: cleanName,
        customerPhone: cleanCell || undefined,
        qrOrderMode: settings.paymentMode,
        notes: notesParts.join(' · '),
      },
      settings.rememberLastOrder
        ? {
            cell: cleanCell || targetLabel,
            customerName: cleanName,
            tableNumber: targetLabel,
            items: cart.map((i) => ({
              productId: i.productId,
              baseProductId: i.baseProductId || i.productId.split('::')[0],
              name: i.name,
              price: i.price,
              quantity: i.quantity,
              optionsLabel: i.optionsLabel,
              quickChoices: i.quickChoices,
              itemNote: i.itemNote,
            })),
            updatedAtIso: new Date().toISOString(),
          }
        : undefined
    );

    const createdId =
      created && typeof created === 'object' && 'id' in created
        ? created.id
        : `qr_${Date.now()}`;
    const createdNum =
      created && typeof created === 'object' && 'orderNumber' in created
        ? created.orderNumber
        : 'NEW';

    setReviewModalOpen(false);
    setOrderPlacedBanner(
      `Order #${createdNum} sent for ${targetLabel}! Total ${formatRandComma(grandTotal)} (${guestPayChoice})`
    );
    setLastPlacedOrderMeta({
      orderId: createdId,
      orderNumber: createdNum,
      tableLabel: `${targetLabel} · ${cleanName}`,
      waiterName: assignedWaiter || 'Waiter',
      estimatedMinutes,
    });
    setFbSubmitted(false);
    setFbComment('');
    setBillRequested(false);
    setBillRequestError('');
    setCart([]);
    setOrderQuickChoices([]);
    setOrderCustomNote('');
    setRoomServiceDetails({});
  };

  const universalQrUrl = buildQrUrl('general', '', qrTokens.general);

  const modalBaseAdjusted = detailProduct ? getDisplayPrice(detailProduct.price) : 0;
  const modalUnitPrice = detailProduct
    ? Number(
        (
          modalBaseAdjusted * (optDoublePortion ? 1.5 : 1) +
          (optDoubleCheese ? 20 : 0)
        ).toFixed(2)
      )
    : 0;
  const modalIngredients = detailProduct ? getProductIngredients(detailProduct) : [];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Header — Zero internal config text in Guest View */}
      <div className="bg-[#F5EEDD] border border-[#C9A227]/60 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shrink-0">
            {isGuestView ? <Utensils className="w-5 h-5" /> : <QrCode className="w-5 h-5" />}
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#0B3D2E]">
              {isGuestView
                ? 'NPS SUMMERBREEZE · Digital Table Menu'
                : 'QR Menu & Self-Ordering Management'}
            </h1>
            <p className="text-xs text-[#4A5D54]">
              {isGuestView
                ? 'Tap any dish picture to view ingredients, cooking time, double cheese & double portion options.'
                : 'Manage table QR posters, payment options, and preview the live guest menu.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isCustomerStandalone && (
            <div className="flex items-center gap-1 bg-[#E7DEC7] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setSubTab('settings')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold ${
                  subTab === 'settings'
                    ? 'bg-[#0B3D2E] text-[#C9A227]'
                    : 'text-[#0B3D2E]'
                }`}
              >
                QR Settings &amp; Codes
              </button>
              <button
                type="button"
                onClick={() => setSubTab('customer')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold ${
                  subTab === 'customer'
                    ? 'bg-[#0B3D2E] text-[#C9A227]'
                    : 'text-[#0B3D2E]'
                }`}
              >
                Guest Menu View
              </button>
            </div>
          )}

          {isGuestView && reservationPolicy && onCreateUnifiedReservation && (
            <button
              type="button"
              onClick={() => setReserveModalOpen(true)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Reserve Table</span>
            </button>
          )}

          {onExitStandalone && (
            <button
              type="button"
              onClick={onExitStandalone}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
            >
              Back to Staff Login
            </button>
          )}
        </div>
      </div>

      {reserveModalOpen && reservationPolicy && onCreateUnifiedReservation && (
        <CustomerReservationFlow
          channel="qr"
          tables={tables}
          bookings={bookings}
          policy={reservationPolicy}
          initialTableCode={initialTableCode || activeTargetCode || null}
          restaurantName={restaurantName}
          supportPhone={supportPhone}
          onCreateReservation={onCreateUnifiedReservation}
          onLookupCancelRequest={onLookupCancelReservation}
          onVerifyPaymentConfirmed={onVerifyReservationPayment}
          onClose={() => setReserveModalOpen(false)}
        />
      )}

      {/* SETTINGS & QR CODES TAB (Staff Only) */}
      {subTab === 'settings' && !isCustomerStandalone && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-5 bg-[#F5EEDD] border border-[#D4C8AA] rounded-2xl p-5 space-y-5">
            {/* Master Admin QR ON / OFF Switch */}
            <div className="p-4 rounded-xl bg-white border-2 border-[#C9A227] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-[#0B3D2E]">
                  Admin QR Status (Rooms &amp; Tables)
                </h2>
                <p className="text-[11px] text-[#4A5D54]">
                  {qrEnabled
                    ? 'Active: Guests can scan & order from Tables and BNB Rooms.'
                    : 'Paused: QR ordering is turned OFF for all Tables & Rooms.'}
                </p>
              </div>
              <button
                type="button"
                disabled={!canAdminQr}
                onClick={() =>
                  canAdminQr &&
                  onUpdateSettings({ ...settings, qrEnabled: !qrEnabled })
                }
                className={`min-h-[38px] px-4 rounded-xl text-xs font-extrabold text-white shrink-0 transition-colors ${
                  qrEnabled
                    ? 'bg-[#16A34A] hover:bg-[#15803D]'
                    : 'bg-[#DC2626] hover:bg-[#B91C1C]'
                } disabled:opacity-60`}
              >
                {qrEnabled ? 'QR ON' : 'QR OFF'}
              </button>
            </div>

            {/* Ordering ON / View-Only Switch */}
            <div className="p-3.5 rounded-xl bg-white border border-[#D4C8AA] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#0B3D2E] flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-[#9F7C17]" />
                  Guest Ordering Mode
                </span>
                {!canAdminQr && (
                  <span className="text-[10px] font-bold text-[#9F7C17] uppercase">Admin Only</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!canAdminQr}
                  onClick={() =>
                    canAdminQr && onUpdateSettings({ ...settings, orderingMode: 'order' })
                  }
                  className={`min-h-[36px] rounded-lg border-2 text-xs font-bold transition-all disabled:opacity-60 ${
                    !isViewOnly
                      ? 'bg-[#0B3D2E] border-[#C9A227] text-[#C9A227]'
                      : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                  }`}
                >
                  Ordering ON
                </button>
                <button
                  type="button"
                  disabled={!canAdminQr}
                  onClick={() =>
                    canAdminQr && onUpdateSettings({ ...settings, orderingMode: 'view_only' })
                  }
                  className={`min-h-[36px] rounded-lg border-2 text-xs font-bold transition-all disabled:opacity-60 ${
                    isViewOnly
                      ? 'bg-[#0B3D2E] border-[#C9A227] text-[#C9A227]'
                      : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                  }`}
                >
                  View-Only Menu
                </button>
              </div>
              <p className="text-[11px] text-[#4A5D54]">
                {isViewOnly
                  ? 'Guests can browse menu & adjusted prices only. Ordering buttons are hidden.'
                  : 'Guests can add items and send orders directly to Table, Kitchen & Bar.'}
              </p>
            </div>

            <div>
              <h2 className="text-base font-bold text-[#0B3D2E]">
                1. QR Payment Mode
              </h2>
              <div className="mt-2.5 space-y-2">
                {PAYMENT_MODES.map((m) => {
                  const active = settings.paymentMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ ...settings, paymentMode: m.id })
                      }
                      className={`w-full text-left p-3.5 rounded-xl border-2 transition-all ${
                        active
                          ? 'bg-[#0B3D2E] border-[#C9A227] text-[#F5EEDD]'
                          : 'bg-white border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                      }`}
                    >
                      <p className="text-sm font-bold flex items-center justify-between">
                        <span>{m.title}</span>
                        {active && (
                          <span className="text-xs font-mono text-[#C9A227]">
                            Active
                          </span>
                        )}
                      </p>
                      <p
                        className={`text-xs mt-1 ${
                          active ? 'text-[#F5EEDD]/80' : 'text-[#4A5D54]'
                        }`}
                      >
                        {m.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#0B3D2E]">
                  2. Admin QR Mode (Tables &amp; Rooms)
                </h2>
                {!canAdminQr && (
                  <span className="text-[10px] font-bold text-[#9F7C17] uppercase">
                    Admin Only
                  </span>
                )}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: 'single_qr',
                      title: 'Option 1: General QR',
                      desc: 'One QR for all. Guest enters table or room # + details.',
                    },
                    {
                      id: 'per_table',
                      title: 'Option 2: Dedicated QR',
                      desc: 'QR per table & per room. Locked — cannot change #.',
                    },
                  ] as Array<{
                    id: QrDistributionMode;
                    title: string;
                    desc: string;
                  }>
                ).map((opt) => {
                  const active = settings.distributionMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!canAdminQr}
                      onClick={() =>
                        canAdminQr &&
                        onUpdateSettings({ ...settings, distributionMode: opt.id })
                      }
                      className={`p-3 rounded-xl border-2 text-left transition-all disabled:opacity-75 ${
                        active
                          ? 'bg-[#0B3D2E] border-[#C9A227] text-[#F5EEDD]'
                          : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                      }`}
                    >
                      <p className="text-xs font-bold">{opt.title}</p>
                      <p
                        className={`text-[11px] mt-1 ${
                          active ? 'text-[#F5EEDD]/80' : 'text-[#4A5D54]'
                        }`}
                      >
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white border border-[#D4C8AA] cursor-pointer">
              <div>
                <p className="text-xs font-bold text-[#0B3D2E]">
                  Remember Customer Last Order
                </p>
                <p className="text-[11px] text-[#4A5D54]">
                  Shows 1-tap Reorder card when returning guest enters cell or table.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.rememberLastOrder}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    rememberLastOrder: e.target.checked,
                  })
                }
                className="w-5 h-5 accent-[#0B3D2E]"
              />
            </label>

            {/* 3. Area / Table Percentage Pricing, Rounding & Service Charge */}
            <div className="p-4 rounded-xl bg-white border border-[#C9A227] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-[#0B3D2E] flex items-center gap-1.5">
                  <Percent className="w-4 h-4 text-[#9F7C17]" />
                  3. Area &amp; Table Price Adjustment %
                </h2>
                {!canAdminQr && (
                  <span className="text-[10px] font-bold text-[#9F7C17] uppercase">Admin Only</span>
                )}
              </div>
              <p className="text-[11px] text-[#4A5D54]">
                Set markup or discount per area/table (e.g. Booth/VIP +10%, Bar -5%, normal 0%). QR menu &amp; bill update automatically.
              </p>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] font-bold text-[#0B3D2E] block">Rounding Rule</span>
                  <select
                    disabled={!canAdminQr}
                    value={roundingRule}
                    onChange={(e) =>
                      canAdminQr &&
                      onUpdateSettings({
                        ...settings,
                        priceRoundingRule: e.target.value as QrRoundingRule,
                      })
                    }
                    className="w-full min-h-[34px] px-2 rounded-lg border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] font-semibold"
                  >
                    {QR_ROUNDING_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-bold text-[#0B3D2E] block">
                    Service Charge % (separate)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={25}
                    step={0.5}
                    disabled={!canAdminQr}
                    value={serviceChargePct}
                    onChange={(e) =>
                      canAdminQr &&
                      onUpdateSettings({
                        ...settings,
                        serviceChargePercent: Math.max(0, Math.min(25, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full min-h-[34px] px-2.5 rounded-lg border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] font-mono font-bold"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-1 border-t border-[#EFE8DA]">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B3D2E]">
                  By Area / Zone
                </p>
                {uniqueAreas.length === 0 ? (
                  <p className="text-[11px] text-[#4A5D54]">No areas configured yet.</p>
                ) : (
                  uniqueAreas.map((areaName) => {
                    const currentVal = settings.areaPriceAdjustments?.[areaName] ?? 0;
                    return (
                      <div
                        key={areaName}
                        className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-[#FAF4E6] border border-[#D4C8AA] text-xs"
                      >
                        <span className="font-bold text-[#0B3D2E] truncate flex-1 min-w-[90px]">
                          {areaName}
                        </span>
                        <div className="flex items-center gap-1">
                          {[-5, 0, 10].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={!canAdminQr}
                              onClick={() => handleSetAreaAdjustment(areaName, preset)}
                              className={`px-1.5 py-1 rounded text-[10px] font-bold border ${
                                currentVal === preset
                                  ? 'bg-[#0B3D2E] text-[#C9A227] border-[#0B3D2E]'
                                  : 'bg-white text-[#0B3D2E] border-[#D4C8AA]'
                              }`}
                            >
                              {formatPercentBadge(preset)}
                            </button>
                          ))}
                          <input
                            type="number"
                            min={-50}
                            max={100}
                            step={1}
                            disabled={!canAdminQr}
                            value={currentVal}
                            onChange={(e) => handleSetAreaAdjustment(areaName, e.target.value)}
                            aria-label={`${areaName} price adjustment percent`}
                            className="w-16 min-h-[28px] px-1.5 rounded border border-[#D4C8AA] bg-white text-right font-mono font-bold text-[#0B3D2E]"
                          />
                          <span className="text-[10px] font-bold text-[#4A5D54]">%</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-[#EFE8DA]">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B3D2E]">
                  Table / Booth Override
                </p>
                <div className="flex items-center gap-1.5 text-xs">
                  <select
                    disabled={!canAdminQr}
                    value={selectedOverrideTable}
                    onChange={(e) => setSelectedOverrideTable(e.target.value)}
                    className="flex-1 min-h-[34px] px-2 rounded-lg border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] font-semibold"
                  >
                    <option value="">Select table/booth...</option>
                    {tables.map((t) => (
                      <option key={t.id} value={t.tableNumber}>
                        {t.tableNumber} · {t.area}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={-50}
                    max={100}
                    step={1}
                    disabled={!canAdminQr || !selectedOverrideTable}
                    value={
                      selectedOverrideTable
                        ? settings.tablePriceAdjustments?.[selectedOverrideTable] ?? 0
                        : 0
                    }
                    onChange={(e) =>
                      handleSetTableAdjustment(selectedOverrideTable, e.target.value)
                    }
                    placeholder="%"
                    className="w-16 min-h-[34px] px-2 rounded-lg border border-[#D4C8AA] bg-white text-right font-mono font-bold text-[#0B3D2E] disabled:opacity-50"
                  />
                  <span className="text-[11px] font-bold text-[#4A5D54]">%</span>
                </div>

                {Object.entries(settings.tablePriceAdjustments || {}).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(settings.tablePriceAdjustments || {}).map(([tbl, pct]) => (
                      <span
                        key={tbl}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[10px] font-bold font-mono"
                      >
                        {tbl}: {formatPercentBadge(pct)}
                        {canAdminQr && (
                          <button
                            type="button"
                            aria-label={`Remove override for ${tbl}`}
                            onClick={() => handleSetTableAdjustment(tbl, 0)}
                            className="hover:text-white"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="lg:col-span-7 bg-[#F5EEDD] border border-[#D4C8AA] rounded-2xl p-5 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#0B3D2E]">
                  {!qrEnabled
                    ? 'QR Codes Paused (OFF)'
                    : settings.distributionMode === 'per_table'
                      ? `Option 2: Dedicated QRs (${tables.length} Tables · ${rooms.length} Rooms)`
                      : 'Option 1: General QR Poster (All Tables & Rooms)'}
                </h2>
                <p className="text-xs text-[#4A5D54]">
                  {!qrEnabled
                    ? 'Activate QR ON to print or preview table and room QR codes.'
                    : 'Print or click any card to test the live guest ordering experience.'}
                </p>
              </div>
              {qrEnabled && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print QRs
                </button>
              )}
            </div>

            {qrActionNotice && (
              <div className="p-2.5 rounded-xl bg-[#DCFCE7] border border-[#16A34A]/50 text-[#14532D] text-xs font-bold flex items-center justify-between gap-2">
                <span>{qrActionNotice}</span>
                <button
                  type="button"
                  onClick={() => setQrActionNotice('')}
                  className="text-[#14532D] hover:opacity-75"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {!qrEnabled ? (
              <div className="bg-white border border-[#D4C8AA] rounded-2xl p-8 text-center space-y-2">
                <p className="text-base font-extrabold text-[#0B3D2E]">
                  QR Ordering is Turned OFF
                </p>
                <p className="text-xs text-[#4A5D54]">
                  Admin can turn QR ON on the left to activate General or Dedicated QR codes for all tables and BNB rooms.
                </p>
              </div>
            ) : settings.distributionMode === 'single_qr' ? (
              (() => {
                const generalKey = 'general';
                const generalRevoked = revokedQrKeys.includes(generalKey);
                const generalDomId = qrDomId(generalKey);
                return (
                  <div
                    className={`bg-white border-2 rounded-2xl p-6 text-center max-w-sm mx-auto space-y-3 ${
                      generalRevoked ? 'border-[#DC2626] opacity-85' : 'border-[#C9A227]'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-2">
                      <p className="font-serif-brand text-2xl font-bold text-[#C9A227]">
                        NPS
                      </p>
                      {generalRevoked && (
                        <span className="px-2 py-0.5 rounded bg-[#DC2626] text-white text-[10px] font-extrabold">
                          REVOKED
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold tracking-widest text-[#0B3D2E]">
                      OPTION 1 · GENERAL QR (ALL TABLES &amp; ROOMS)
                    </p>
                    <div
                      id={generalDomId}
                      className="inline-block p-3 rounded-2xl bg-[#F5EEDD] border border-[#D4C8AA]"
                    >
                      <QRCodeSVG value={universalQrUrl} size={170} />
                    </div>
                    <p className="text-xs text-[#4A5D54]">
                      Guest scans, then must enter Table # or Room # + Name &amp; Cell · Mode:{' '}
                      <strong className="text-[#0B3D2E]">
                        {PAYMENT_MODES.find((m) => m.id === settings.paymentMode)?.title}
                      </strong>
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setLockedSlot(null);
                        setGuestTable('');
                        setGuestRoom('');
                        setSubTab('customer');
                      }}
                      className="w-full min-h-[40px] rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
                    >
                      Test General QR Guest Scan
                    </button>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          downloadQrSvg(generalDomId, 'NPS-General-QR.svg');
                          flashNotice('Downloaded NPS General QR label (SVG).');
                        }}
                        className="py-1.5 rounded-lg border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] text-[10px] font-bold inline-flex items-center justify-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        Save
                      </button>
                      <button
                        type="button"
                        disabled={!canAdminQr}
                        onClick={() => handleRegenerateQr(generalKey, 'General QR')}
                        className="py-1.5 rounded-lg border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] text-[10px] font-bold inline-flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Regen
                      </button>
                      <button
                        type="button"
                        disabled={!canAdminQr}
                        onClick={() => handleToggleRevokeQr(generalKey, 'General QR')}
                        className={`py-1.5 rounded-lg text-[10px] font-bold inline-flex items-center justify-center gap-1 disabled:opacity-50 ${
                          generalRevoked
                            ? 'bg-[#16A34A] text-white'
                            : 'border border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]'
                        }`}
                      >
                        <Ban className="w-3 h-3" />
                        {generalRevoked ? 'Restore' : 'Revoke'}
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0B3D2E] mb-2">
                    Dedicated Table &amp; Booth QRs ({tables.length})
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {tables.map((t) => {
                      const qrKey = `table:${t.tableNumber}`;
                      const domId = qrDomId(qrKey);
                      const isRevoked = revokedQrKeys.includes(qrKey);
                      const url = buildQrUrl('table', t.tableNumber, qrTokens[qrKey]);
                      const tblAdj = resolvePriceAdjustmentPercent(settings, t.tableNumber, t.area);
                      return (
                        <div
                          key={t.id}
                          className={`bg-white border rounded-xl p-3 text-center space-y-2 ${
                            isRevoked ? 'border-[#DC2626] opacity-80' : 'border-[#D4C8AA]'
                          }`}
                        >
                          <div className="flex items-center justify-center gap-1 flex-wrap">
                            <p className="text-xs font-extrabold text-[#0B3D2E]">
                              {t.tableNumber} · {t.area}
                            </p>
                            {tblAdj.percent !== 0 && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-extrabold ${
                                  tblAdj.percent > 0
                                    ? 'bg-[#FEF3C7] text-[#92400E]'
                                    : 'bg-[#DCFCE7] text-[#166534]'
                                }`}
                              >
                                {formatPercentBadge(tblAdj.percent)}
                              </span>
                            )}
                            {isRevoked && (
                              <span className="px-1.5 py-0.5 rounded bg-[#DC2626] text-white text-[9px] font-extrabold">
                                REVOKED
                              </span>
                            )}
                          </div>
                          <div id={domId} className="inline-block p-2 rounded-lg bg-[#FAF4E6]">
                            <QRCodeSVG value={url} size={90} />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setLockedSlot({ type: 'table', code: t.tableNumber });
                              setGuestTargetType('table');
                              setGuestTable(t.tableNumber);
                              setSubTab('customer');
                            }}
                            className="w-full py-1.5 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[11px] font-bold"
                          >
                            Test {t.tableNumber}
                          </button>
                          <div className="grid grid-cols-3 gap-1">
                            <button
                              type="button"
                              title="Download QR SVG"
                              onClick={() => {
                                downloadQrSvg(domId, `NPS-Table-${t.tableNumber}.svg`);
                                flashNotice(`Downloaded QR label for Table ${t.tableNumber}.`);
                              }}
                              className="py-1 rounded border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] flex items-center justify-center"
                            >
                              <Download className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              title="Regenerate QR token"
                              disabled={!canAdminQr}
                              onClick={() => handleRegenerateQr(qrKey, `Table ${t.tableNumber}`)}
                              className="py-1 rounded border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] flex items-center justify-center disabled:opacity-50"
                            >
                              <RefreshCw className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              title={isRevoked ? 'Restore QR' : 'Revoke QR'}
                              disabled={!canAdminQr}
                              onClick={() => handleToggleRevokeQr(qrKey, `Table ${t.tableNumber}`)}
                              className={`py-1 rounded flex items-center justify-center disabled:opacity-50 ${
                                isRevoked
                                  ? 'bg-[#16A34A] text-white'
                                  : 'border border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]'
                              }`}
                            >
                              <Ban className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {rooms.length > 0 && (
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0B3D2E] mb-2">
                      Dedicated BNB Room QRs ({rooms.length})
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {rooms.map((rm) => {
                        const qrKey = `room:${rm.roomNumber}`;
                        const domId = qrDomId(qrKey);
                        const isRevoked = revokedQrKeys.includes(qrKey);
                        const url = buildQrUrl('room', rm.roomNumber, qrTokens[qrKey]);
                        return (
                          <div
                            key={rm.id}
                            className={`bg-white border rounded-xl p-3 text-center space-y-2 ${
                              isRevoked ? 'border-[#DC2626] opacity-80' : 'border-[#D4C8AA]'
                            }`}
                          >
                            <div className="flex items-center justify-center gap-1 flex-wrap">
                              <p className="text-xs font-extrabold text-[#0B3D2E] truncate">
                                Room {rm.roomNumber} · {rm.name}
                              </p>
                              {isRevoked && (
                                <span className="px-1.5 py-0.5 rounded bg-[#DC2626] text-white text-[9px] font-extrabold">
                                  REVOKED
                                </span>
                              )}
                            </div>
                            <div id={domId} className="inline-block p-2 rounded-lg bg-[#FAF4E6]">
                              <QRCodeSVG value={url} size={90} />
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setLockedSlot({ type: 'room', code: rm.roomNumber });
                                setGuestTargetType('room');
                                setGuestRoom(rm.roomNumber);
                                setSubTab('customer');
                              }}
                              className="w-full py-1.5 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[11px] font-bold"
                            >
                              Test Room {rm.roomNumber}
                            </button>
                            <div className="grid grid-cols-3 gap-1">
                              <button
                                type="button"
                                title="Download QR SVG"
                                onClick={() => {
                                  downloadQrSvg(domId, `NPS-Room-${rm.roomNumber}.svg`);
                                  flashNotice(`Downloaded QR label for Room ${rm.roomNumber}.`);
                                }}
                                className="py-1 rounded border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] flex items-center justify-center"
                              >
                                <Download className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                title="Regenerate QR token"
                                disabled={!canAdminQr}
                                onClick={() => handleRegenerateQr(qrKey, `Room ${rm.roomNumber}`)}
                                className="py-1 rounded border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] flex items-center justify-center disabled:opacity-50"
                              >
                                <RefreshCw className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                title={isRevoked ? 'Restore QR' : 'Revoke QR'}
                                disabled={!canAdminQr}
                                onClick={() => handleToggleRevokeQr(qrKey, `Room ${rm.roomNumber}`)}
                                className={`py-1 rounded flex items-center justify-center disabled:opacity-50 ${
                                  isRevoked
                                    ? 'bg-[#16A34A] text-white'
                                    : 'border border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]'
                                }`}
                              >
                                <Ban className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* CUSTOMER QR ORDERING EXPERIENCE */}
      {isGuestView && !qrEnabled && (
        <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl p-8 text-center space-y-3">
          <p className="text-lg font-extrabold text-[#0B3D2E]">
            QR Self-Ordering is Currently Turned OFF
          </p>
          <p className="text-xs text-[#4A5D54]">
            Please order directly with your Waiter, Barman, or Reception.
          </p>
          {onExitStandalone && (
            <button
              type="button"
              onClick={onExitStandalone}
              className="min-h-[40px] px-5 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
            >
              Back
            </button>
          )}
        </div>
      )}

      {isGuestView && qrEnabled && (isActiveQrRevoked || isTokenMismatch) && (
        <div className="bg-[#FEF2F2] border-2 border-[#DC2626] rounded-2xl p-8 text-center space-y-3">
          <p className="text-lg font-extrabold text-[#991B1B]">
            {isActiveQrRevoked
              ? 'This QR Code Has Been Revoked'
              : 'This QR Code Was Replaced'}
          </p>
          <p className="text-xs text-[#7F1D1D]">
            Please ask a staff member for the updated table or room QR code.
          </p>
          {onExitStandalone && (
            <button
              type="button"
              onClick={onExitStandalone}
              className="min-h-[40px] px-5 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
            >
              Back
            </button>
          )}
        </div>
      )}

      {isGuestView && qrEnabled && !isActiveQrRevoked && !isTokenMismatch && (
        <div className="space-y-4">
          {isViewOnly && (
            <div className="p-3.5 rounded-2xl bg-[#FEF3C7] border border-[#C9A227] text-[#92400E] text-xs font-bold flex items-center gap-2">
              <Eye className="w-4 h-4 shrink-0" />
              <span>
                View-Only Menu: Prices shown below are live for your table. Please ask your waiter to place an order.
              </span>
            </div>
          )}

          {(activeAdj.percent !== 0 || serviceChargePct > 0) && (
            <div className="p-3 rounded-xl bg-white border border-[#C9A227] text-[#0B3D2E] text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">
                {activeAdj.percent !== 0
                  ? `${matchedActiveTable?.area || activeTargetCode || 'Table'} pricing applied (${formatPercentBadge(activeAdj.percent)})`
                  : 'Standard menu pricing'}
                {activeAdj.percent !== 0 && roundingRule !== 'none'
                  ? ` · Rounded: ${QR_ROUNDING_OPTIONS.find((r) => r.id === roundingRule)?.label}`
                  : ''}
              </span>
              {serviceChargePct > 0 && (
                <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#D4C8AA] font-mono font-bold text-[#9F7C17]">
                  Service Charge: {serviceChargePct}% (separate on bill)
                </span>
              )}
            </div>
          )}

          {/* Auto-Updating Special Day / Moment Banner */}
          <div className="rounded-2xl bg-gradient-to-r from-[#0B3D2E] via-[#0F4D3B] to-[#0B3D2E] border-2 border-[#C9A227] p-4 sm:p-5 text-[#F5EEDD] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#C9A227] text-[#0B3D2E] flex items-center justify-center shrink-0">
                <Flame className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-[#C9A227] text-[#0B3D2E] text-[10px] font-extrabold uppercase tracking-wider">
                    {specialBanner.badge}
                  </span>
                  <span className="text-[11px] text-[#C9A227] font-mono">
                    {new Date().toLocaleDateString('en-ZA', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </span>
                </div>
                <h2 className="text-base sm:text-lg font-extrabold text-[#F5EEDD] mt-1">
                  {specialBanner.title}
                </h2>
                <p className="text-xs text-[#F5EEDD]/85">{specialBanner.subtitle}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left: Menu Photos, Search, Categories & Last Order Memory */}
            <div className={isViewOnly ? 'lg:col-span-12 space-y-4' : 'lg:col-span-8 space-y-4'}>
              {orderPlacedBanner && (
                <div className="p-4 rounded-2xl bg-[#16A34A] text-white space-y-3 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold">
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <span>{orderPlacedBanner}</span>
                    </div>
                    <span className="px-3 py-1 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-mono text-xs font-extrabold self-start sm:self-auto">
                      {livePlacedOrder?.status === 'Completed' || livePlacedOrder?.kitchenStage === 'Ready'
                        ? 'ORDER READY!'
                        : `Ready in ~${livePlacedOrder?.estimatedMinutes ?? livePlacedOrder?.etaMinutes ?? lastPlacedOrderMeta?.estimatedMinutes ?? 15} mins`}
                    </span>
                  </div>

                  {livePlacedOrder && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {livePlacedOrder.sentToKitchen && (
                        <span className="px-2 py-0.5 rounded bg-white/95 text-[#0B3D2E] font-bold">
                          Sent to Kitchen ✓ ({livePlacedOrder.kitchenStage || livePlacedOrder.status})
                        </span>
                      )}
                      {livePlacedOrder.sentToBar && (
                        <span className="px-2 py-0.5 rounded bg-white/95 text-[#0B3D2E] font-bold">
                          Sent to Bar ✓
                        </span>
                      )}
                      {livePlacedOrder.sentToRoomService && (
                        <span className="px-2 py-0.5 rounded bg-[#C9A227] text-[#0B3D2E] font-extrabold">
                          Sent to Room Service ✓
                        </span>
                      )}
                      {livePlacedOrder.etaUpdatedBy && (
                        <span className="px-2 py-0.5 rounded bg-black/20 text-white font-semibold">
                          ETA updated by {livePlacedOrder.etaUpdatedBy}
                        </span>
                      )}
                    </div>
                  )}

                  {onRequestBill && lastPlacedOrderMeta && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={billRequested || billRequestBusy}
                        onClick={async () => {
                          setBillRequestError('');
                          setBillRequestBusy(true);
                          try {
                            const res = await onRequestBill(
                              lastPlacedOrderMeta.orderId,
                              lastPlacedOrderMeta.orderNumber,
                              lastPlacedOrderMeta.tableLabel
                            );
                            if (res && !res.ok) {
                              setBillRequestError(res.error || 'Could not notify waiter yet.');
                            } else {
                              setBillRequested(true);
                            }
                          } finally {
                            setBillRequestBusy(false);
                          }
                        }}
                        className={`min-h-[38px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                          billRequested
                            ? 'bg-white/25 text-white cursor-default'
                            : 'bg-[#0B3D2E] hover:bg-[#114D3A] text-[#C9A227]'
                        }`}
                      >
                        <Banknote className="w-4 h-4" />
                        {billRequested
                          ? 'Bill Requested — Waiter Notified'
                          : billRequestBusy
                            ? 'Requesting Bill...'
                            : 'Request Bill'}
                      </button>
                      {billRequestError && (
                        <span className="text-[11px] font-semibold text-[#FEF2F2]">
                          {billRequestError}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Guest Feedback Prompt Right After Payment/Order */}
                  {onSubmitFeedback && lastPlacedOrderMeta && !fbSubmitted && (
                    <div className="p-3.5 rounded-xl bg-white text-[#0B3D2E] space-y-2.5 text-xs">
                      <p className="font-extrabold text-sm">
                        How was your experience? Rate Service &amp; Food (1–5 ★)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <span className="block font-bold mb-1">Service Rating</span>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => setFbServiceRating(star)}
                                className="p-1"
                              >
                                <Star
                                  className={`w-5 h-5 ${
                                    star <= fbServiceRating
                                      ? 'fill-[#C9A227] text-[#C9A227]'
                                      : 'text-[#D4C8AA]'
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <span className="block font-bold mb-1">Food &amp; Drinks Rating</span>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => setFbFoodRating(star)}
                                className="p-1"
                              >
                                <Star
                                  className={`w-5 h-5 ${
                                    star <= fbFoodRating
                                      ? 'fill-[#C9A227] text-[#C9A227]'
                                      : 'text-[#D4C8AA]'
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={fbComment}
                          onChange={(e) => setFbComment(e.target.value)}
                          placeholder="Tell us about your waiter or meal (optional)..."
                          className="flex-1 min-h-[36px] px-3 rounded-lg border border-[#D4C8AA]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onSubmitFeedback({
                              orderId: lastPlacedOrderMeta.orderId,
                              orderNumber: lastPlacedOrderMeta.orderNumber,
                              tableOrCustomer: lastPlacedOrderMeta.tableLabel,
                              staffName: lastPlacedOrderMeta.waiterName || 'Waiter',
                              staffRole: 'Waiter',
                              serviceRating: fbServiceRating,
                              foodRating: fbFoodRating,
                              comment: fbComment.trim() || 'Rated via QR Table Menu',
                            });
                            setFbSubmitted(true);
                          }}
                          className="min-h-[36px] px-4 rounded-lg bg-[#0B3D2E] text-[#C9A227] font-bold shrink-0"
                        >
                          Submit Rating
                        </button>
                      </div>
                    </div>
                  )}

                  {fbSubmitted && (
                    <p className="text-xs font-semibold text-white/95">
                      Thank you for your feedback! Our team appreciates it.
                    </p>
                  )}
                </div>
              )}

              {matchedRemembered && (
                <div className="p-4 rounded-2xl bg-[#C9A227] text-[#0B3D2E] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-start gap-2.5">
                    <History className="w-5 h-5 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-extrabold">
                        Welcome back, {matchedRemembered.customerName}! Remembered Last Order:
                      </p>
                      <p className="text-xs font-medium mt-0.5">
                        {matchedRemembered.items
                          .map((i) => `${i.quantity}x ${i.name}`)
                          .join(', ')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadRememberedOrder(matchedRemembered)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reorder Last Order
                  </button>
                </div>
              )}

              {/* Active Admin Specials Synced Automatically */}
              {specials.some((s) => s.active) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {specials
                    .filter((s) => s.active)
                    .slice(0, 4)
                    .map((spc) => {
                      const linkedProd = products.find((p) => p.id === spc.productId);
                      return (
                        <button
                          key={spc.id}
                          type="button"
                          onClick={() => linkedProd && openDishModal(linkedProd)}
                          className="p-2.5 rounded-xl bg-[#F5EEDD] border border-[#C9A227] flex items-center gap-3 text-left hover:shadow-sm transition-all"
                        >
                          <div className="w-16 shrink-0">
                            <ProductVisual
                              name={spc.title}
                              category={spc.category}
                              imageUrl={spc.imageUrl || linkedProd?.imageUrl}
                              imageKey={spc.imageKey || linkedProd?.imageKey || 'svg_main'}
                              available={true}
                            />
                          </div>
                          <div className="min-w-0 flex-1 text-xs">
                            <span className="inline-block px-1.5 py-0.5 rounded bg-[#0B3D2E] text-[#C9A227] text-[9px] font-bold">
                              {spc.badge}
                            </span>
                            <p className="font-bold text-[#0B3D2E] truncate mt-0.5">{spc.title}</p>
                            <div className="flex items-center gap-1.5 font-mono">
                              <span className="font-extrabold text-[#9F7C17]">
                                {formatRandComma(getDisplayPrice(spc.price))}
                              </span>
                              {spc.originalPrice && (
                                <span className="text-[10px] line-through text-[#6D6552]">
                                  {formatRandComma(getDisplayPrice(spc.originalPrice))}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                </div>
              )}

              {/* Search & Category Pills */}
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#0B3D2E]/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search burgers, steaks, seafood, cocktails..."
                    className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[#F5EEDD] border border-[#C9A227]/60 text-sm text-[#0B3D2E]"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-[34px] px-3.5 py-1 rounded-xl text-xs font-bold whitespace-nowrap ${
                        selectedCategory === cat
                          ? 'bg-[#C9A227] text-[#0B3D2E] shadow-xs'
                          : 'bg-[#F5EEDD] border border-[#D4C8AA] text-[#0B3D2E]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dish Cards Synced with Main Menu Pictures & Prices */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                {filteredProducts.map((p) => {
                  const totalQtyForDish = cart
                    .filter((c) => (c.baseProductId || c.productId.split('::')[0]) === p.id)
                    .reduce((s, c) => s + c.quantity, 0);

                  return (
                    <article
                      key={p.id}
                      className="bg-[#F5EEDD] border border-[#D4C8AA] rounded-2xl overflow-hidden flex flex-col justify-between shadow-sm hover:border-[#C9A227] transition-all"
                    >
                      {/* Tap picture for Dish Detail Modal */}
                      <button
                        type="button"
                        onClick={() => openDishModal(p)}
                        className="relative w-full text-left group focus:outline-none"
                      >
                        <ProductVisual
                          name={p.name}
                          category={p.category}
                          imageUrl={p.imageUrl}
                          imageKey={p.imageKey}
                          available={p.available}
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#0B3D2E]/85 text-[#C9A227] text-[10px] font-bold">
                          {p.category}
                        </span>
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/65 text-white text-[10px] font-semibold inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#C9A227]" />
                          {p.prepMinutes}m · Details
                        </span>
                      </button>

                      <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openDishModal(p)}
                          className="text-left"
                        >
                          <h3 className="text-sm font-bold text-[#0B3D2E] group-hover:underline">
                            {p.name}
                          </h3>
                          <p className="text-xs text-[#4A5D54] line-clamp-2 mt-0.5">
                            {p.description}
                          </p>
                        </button>

                        <div className="flex items-center justify-between pt-2 border-t border-[#DFD4BC]">
                          <div className="flex items-baseline gap-1.5">
                            <span className="font-mono text-sm font-extrabold text-[#0B3D2E]">
                              {formatRandComma(getDisplayPrice(p.price))}
                            </span>
                            {activeAdj.percent !== 0 && (
                              <span className="font-mono text-[10px] text-[#6D6552] line-through">
                                {formatRandComma(p.price)}
                              </span>
                            )}
                          </div>
                          {isViewOnly ? (
                            <button
                              type="button"
                              onClick={() => openDishModal(p)}
                              className="min-h-[32px] px-3 rounded-lg bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E] text-xs font-bold"
                            >
                              Details
                            </button>
                          ) : totalQtyForDish > 0 ? (
                            <div className="flex items-center gap-1 bg-white rounded-lg border border-[#C9A227] p-0.5">
                              <button
                                type="button"
                                onClick={() => decQrCart(p.id)}
                                className="w-7 h-7 flex items-center justify-center text-[#0B3D2E]"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-mono text-xs font-bold px-1">
                                {totalQtyForDish}
                              </span>
                              <button
                                type="button"
                                onClick={() => addItemToCart(p)}
                                className="w-7 h-7 flex items-center justify-center bg-[#0B3D2E] text-[#C9A227] rounded-md"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openDishModal(p)}
                              className="min-h-[32px] px-3 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
                            >
                              + Choose
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>

            {/* Right: Guest Details, Notes, Room Service, Card/Cash, Tip Picture Cards & Review -> Order */}
            {!isViewOnly && (
            <form
              onSubmit={handleOpenReview}
              className="lg:col-span-4 bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl p-4 space-y-3 text-[#0B3D2E]"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#0B3D2E] flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#9F7C17]" />
                  {guestTargetType === 'room' ? 'Room Service Order' : 'Your Table Order'}
                </h2>
                <span className="px-2 py-0.5 rounded bg-[#0B3D2E] text-[#C9A227] text-[10px] font-bold inline-flex items-center gap-1">
                  {isDedicatedLocked && <Lock className="w-2.5 h-2.5" />}
                  {guestTargetType === 'room'
                    ? `Room ${guestRoom || '?'}`
                    : guestTable || 'Enter Table'}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <input
                  type="text"
                  required={isGeneralQrMode}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder={isGeneralQrMode ? 'Your Full Name *' : 'Your Name (optional)'}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                />
                <input
                  type="tel"
                  required={isGeneralQrMode}
                  value={guestCell}
                  onChange={(e) => setGuestCell(e.target.value)}
                  placeholder={
                    isGeneralQrMode
                      ? 'Cell Number * (required)'
                      : 'Cell Number (remembers last order)'
                  }
                  className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                />

                {isDedicatedLocked && lockedSlot ? (
                  <div className="p-2.5 rounded-xl bg-[#0B3D2E] text-[#F5EEDD] border border-[#C9A227] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {lockedSlot.type === 'room' ? (
                        <BedDouble className="w-4 h-4 text-[#C9A227] shrink-0" />
                      ) : (
                        <Lock className="w-4 h-4 text-[#C9A227] shrink-0" />
                      )}
                      <div>
                        <p className="font-extrabold text-xs text-[#C9A227]">
                          {lockedSlot.type === 'room'
                            ? `Locked to Room ${lockedSlot.code}`
                            : `Locked to Table ${lockedSlot.code}`}
                        </p>
                        <p className="text-[10px] text-[#F5EEDD]/80">
                          Dedicated QR — table/room number cannot be changed.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white border border-[#D4C8AA]">
                      <button
                        type="button"
                        onClick={() => setGuestTargetType('table')}
                        className={`min-h-[32px] rounded-lg font-bold text-xs ${
                          guestTargetType === 'table'
                            ? 'bg-[#0B3D2E] text-[#C9A227]'
                            : 'text-[#0B3D2E]'
                        }`}
                      >
                        Restaurant Table
                      </button>
                      <button
                        type="button"
                        onClick={() => setGuestTargetType('room')}
                        className={`min-h-[32px] rounded-lg font-bold text-xs ${
                          guestTargetType === 'room'
                            ? 'bg-[#0B3D2E] text-[#C9A227]'
                            : 'text-[#0B3D2E]'
                        }`}
                      >
                        BNB Room
                      </button>
                    </div>

                    {guestTargetType === 'table' ? (
                      isGeneralQrMode ? (
                        <>
                          <input
                            type="text"
                            required
                            list="qr-table-datalist"
                            value={guestTable}
                            onChange={(e) => setGuestTable(e.target.value)}
                            placeholder="Enter Table Number (e.g. P1, T4) *"
                            className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#C9A227] font-semibold text-[#0B3D2E]"
                          />
                          <datalist id="qr-table-datalist">
                            {tables.map((t) => (
                              <option key={t.id} value={t.tableNumber}>
                                {t.tableNumber} · {t.area} ({t.seats} seats)
                              </option>
                            ))}
                          </datalist>
                        </>
                      ) : (
                        <select
                          value={guestTable}
                          onChange={(e) => setGuestTable(e.target.value)}
                          className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-semibold text-[#0B3D2E]"
                        >
                          {tables.map((t) => (
                            <option key={t.id} value={t.tableNumber}>
                              {t.tableNumber} · {t.area} ({t.seats} seats)
                            </option>
                          ))}
                        </select>
                      )
                    ) : isGeneralQrMode ? (
                      <>
                        <input
                          type="text"
                          required
                          list="qr-room-datalist"
                          value={guestRoom}
                          onChange={(e) => setGuestRoom(e.target.value)}
                          placeholder="Enter BNB Room Number (e.g. 101) *"
                          className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#C9A227] font-semibold text-[#0B3D2E]"
                        />
                        <datalist id="qr-room-datalist">
                          {rooms.map((rm) => (
                            <option key={rm.id} value={rm.roomNumber}>
                              Room {rm.roomNumber} · {rm.name}
                            </option>
                          ))}
                        </datalist>
                      </>
                    ) : (
                      <select
                        value={guestRoom}
                        onChange={(e) => setGuestRoom(e.target.value)}
                        className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-semibold text-[#0B3D2E]"
                      >
                        {rooms.map((rm) => (
                          <option key={rm.id} value={rm.roomNumber}>
                            Room {rm.roomNumber} · {rm.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </div>

              {/* Cart Items (Every tap is a separate row with its own note & remove) */}
              <div className="bg-white rounded-xl border border-[#D4C8AA] p-3 space-y-2 max-h-56 overflow-y-auto text-xs">
                {cart.length === 0 ? (
                  <p className="text-center text-[#4A5D54] py-4">
                    Tap any dish picture to view options &amp; add to your order.
                  </p>
                ) : (
                  cart.map((item, idx) => (
                    <div
                      key={item.productId}
                      className="flex items-start justify-between gap-2 pb-1.5 border-b border-[#EFE8DA] last:border-b-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold block">
                          <span className="text-[10px] font-mono text-[#6D6552] mr-1">
                            #{idx + 1}
                          </span>
                          <strong className="font-mono">{item.quantity}x</strong> {item.name}
                        </span>
                        {item.optionsLabel && (
                          <span className="text-[10px] text-[#9A3412] font-semibold block">
                            Note: {item.optionsLabel}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => openQrItemEditor(item)}
                          className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FAF4E6] hover:bg-[#EFE4C8] border border-[#D4C8AA] text-[10px] font-bold text-[#0B3D2E]"
                        >
                          <MessageSquarePlus className="w-2.5 h-2.5 text-[#9F7C17]" />
                          {item.optionsLabel ? 'Edit Note' : '+ Note'}
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono font-bold text-[#0B3D2E]">
                          {formatRandComma(item.price * item.quantity)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove row ${idx + 1} ${item.name}`}
                          onClick={() => removeQrCartRow(item.productId)}
                          className="w-6 h-6 rounded bg-[#FAF4E6] hover:bg-[#FEE2E2] hover:text-[#991B1B] border border-[#D4C8AA] flex items-center justify-center"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Per-Order Preferences, Room Service Requests & Free Text Note */}
              <div className="p-2.5 rounded-xl bg-white border border-[#D4C8AA] space-y-2 text-xs">
                <p className="font-bold text-[#0B3D2E] text-[11px]">
                  Preferences, Allergies &amp; Serving Notes
                </p>
                <div className="flex flex-wrap gap-1">
                  {ORDER_QUICK_CHOICES.map((ch) => {
                    const active = orderQuickChoices.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() =>
                          setOrderQuickChoices((prev) =>
                            active ? prev.filter((x) => x !== ch) : [...prev, ch]
                          )
                        }
                        className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${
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
                <input
                  type="text"
                  maxLength={160}
                  value={orderCustomNote}
                  onChange={(e) => setOrderCustomNote(e.target.value)}
                  placeholder="Special order note (how to serve, allergies...)"
                  className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#FAF4E6] border border-[#D4C8AA] text-[11px]"
                />

                {effectiveTargetType === 'room' && (
                  <div className="pt-2 border-t border-[#EFE8DA] space-y-2">
                    <p className="font-bold text-[11px] text-[#0B3D2E]">
                      Room Service Requests (Where / Towels / Cleaning / Wake-Up)
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {ROOM_SERVICE_LOCATIONS.map((loc) => {
                        const active = roomServiceDetails.serveLocation === loc;
                        return (
                          <button
                            key={loc}
                            type="button"
                            onClick={() =>
                              setRoomServiceDetails((prev) => ({
                                ...prev,
                                serveLocation: active ? undefined : loc,
                              }))
                            }
                            className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${
                              active
                                ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                                : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                            }`}
                          >
                            {loc}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(roomServiceDetails.extraTowels)}
                          onChange={(e) =>
                            setRoomServiceDetails((prev) => ({
                              ...prev,
                              extraTowels: e.target.checked,
                              towelsCount: e.target.checked ? prev.towelsCount || 2 : undefined,
                            }))
                          }
                          className="accent-[#0B3D2E]"
                        />
                        <span>Extra Towels</span>
                      </label>
                      <input
                        type="text"
                        maxLength={35}
                        value={roomServiceDetails.cleaningTime || ''}
                        onChange={(e) =>
                          setRoomServiceDetails((prev) => ({
                            ...prev,
                            cleaningTime: e.target.value,
                          }))
                        }
                        placeholder="Cleaning time (e.g. 11:00)"
                        className="flex-1 min-w-[110px] px-2 py-1 rounded-lg bg-[#FAF4E6] border border-[#D4C8AA] text-[10px]"
                      />
                      <input
                        type="text"
                        maxLength={35}
                        value={roomServiceDetails.wakeUpTime || ''}
                        onChange={(e) =>
                          setRoomServiceDetails((prev) => ({
                            ...prev,
                            wakeUpTime: e.target.value,
                          }))
                        }
                        placeholder="Wake-up (e.g. 06:30)"
                        className="flex-1 min-w-[110px] px-2 py-1 rounded-lg bg-[#FAF4E6] border border-[#D4C8AA] text-[10px]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Payment Choice: Card vs Cash */}
              <div className="space-y-1.5 text-xs">
                <p className="font-bold text-[#0B3D2E]">How would you like to pay?</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setGuestPayChoice('Card')}
                    className={`min-h-[40px] rounded-xl border-2 font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                      guestPayChoice === 'Card'
                        ? 'bg-[#0B3D2E] border-[#C9A227] text-[#C9A227]'
                        : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    Card
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuestPayChoice('Cash')}
                    className={`min-h-[40px] rounded-xl border-2 font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                      guestPayChoice === 'Cash'
                        ? 'bg-[#0B3D2E] border-[#C9A227] text-[#C9A227]'
                        : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                    }`}
                  >
                    <Banknote className="w-4 h-4" />
                    Cash
                  </button>
                </div>
              </div>

              {/* Tip Picture Cards (5 / 10 / 15 / 20%) */}
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-[#0B3D2E]">Tip Your Server</p>
                  {tipAmount > 0 && (
                    <span className="font-mono font-bold text-[#9F7C17]">
                      +{formatRandComma(tipAmount)}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {TIP_VISUAL_CARDS.filter((c) => c.percent <= maxTipPercent).map((card) => {
                    const active = tipPercent === card.percent;
                    const randTip = Number(((subtotal * card.percent) / 100).toFixed(0));
                    return (
                      <button
                        key={card.percent}
                        type="button"
                        onClick={() => setTipPercent(card.percent)}
                        className={`p-1.5 rounded-xl border text-center transition-all ${
                          active
                            ? 'bg-[#C9A227] border-[#0B3D2E] text-[#0B3D2E] shadow-xs'
                            : 'bg-white border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                        }`}
                      >
                        <div className="text-sm leading-none">{card.badge}</div>
                        <div className="text-[11px] font-extrabold mt-1">{card.label}</div>
                        <div className="text-[9px] font-mono opacity-80">
                          {card.percent === 0 ? card.caption : `R${randTip}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1 text-xs pt-2 border-t border-[#D4C8AA]">
                <div className="flex justify-between text-[#4A5D54]">
                  <span>
                    Subtotal (Items Sum{activeAdj.percent !== 0 ? ` · ${formatPercentBadge(activeAdj.percent)}` : ''})
                  </span>
                  <span className="font-mono font-bold">{formatRandComma(subtotal)}</span>
                </div>
                {serviceChargeAmount > 0 && (
                  <div className="flex justify-between text-[#0B3D2E] font-semibold">
                    <span>Service Charge ({serviceChargePct}%)</span>
                    <span className="font-mono">+{formatRandComma(serviceChargeAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[11px] text-[#4A5D54]">
                  <span>VAT {taxRate}% Included (info only)</span>
                  <span className="font-mono">{formatRandComma(vatIncludedAmount)}</span>
                </div>
                {tipAmount > 0 && (
                  <div className="flex justify-between text-[#0B3D2E] font-semibold">
                    <span>Server Tip ({cappedTipPct}%)</span>
                    <span className="font-mono">+{formatRandComma(tipAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-extrabold text-sm text-[#0B3D2E] pt-1">
                  <span>Order Total</span>
                  <span className="font-mono">{formatRandComma(grandTotal)}</span>
                </div>
                {cart.length > 0 && (
                  <div className="flex justify-between text-[11px] font-bold text-[#15803D] pt-0.5">
                    <span>Est. Ready / Service Time</span>
                    <span className="font-mono">~{estimatedMinutes} mins</span>
                  </div>
                )}
                {settings.paymentMode === 'hybrid_deposit' && cart.length > 0 && (
                  <div className="flex justify-between text-[#9A3412] font-bold">
                    <span>Deposit Due Now</span>
                    <span className="font-mono">{formatRandComma(depositDueNow)}</span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={cart.length === 0}
                className="w-full min-h-[46px] rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] disabled:bg-[#D4C8AA] text-[#C9A227] text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                Review &amp; Send Order ({formatRandComma(grandTotal)})
              </button>
            </form>
            )}
          </div>
        </div>
      )}

      {/* Dish Detail Modal (Big Picture, Ingredients, Double Cheese, Double Portion, Cooking Time) */}
      {detailProduct && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl text-[#0B3D2E]">
            <div className="relative">
              <div className="max-h-60 overflow-hidden">
                <ProductVisual
                  name={detailProduct.name}
                  category={detailProduct.category}
                  imageUrl={detailProduct.imageUrl}
                  imageKey={detailProduct.imageKey}
                  available={detailProduct.available}
                />
              </div>
              <button
                type="button"
                aria-label="Close dish details"
                onClick={() => setDetailProduct(null)}
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-[#0B3D2E]/90 text-[#F5EEDD] flex items-center justify-center hover:bg-[#0B3D2E]"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-[#0B3D2E]/90 text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Cooking Time: ~{detailProduct.prepMinutes} mins
              </span>
            </div>

            <div className="p-5 space-y-4 bg-white text-xs">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#9F7C17]">
                      {detailProduct.category}
                    </span>
                    <h2 className="text-lg font-extrabold text-[#0B3D2E]">
                      {detailProduct.name}
                    </h2>
                  </div>
                  <span className="font-mono text-lg font-extrabold text-[#0B3D2E]">
                    {formatRandComma(modalUnitPrice)}
                  </span>
                </div>
                <p className="text-xs text-[#4A5D54] mt-1">{detailProduct.description}</p>
              </div>

              {/* Ingredients List */}
              <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-1.5">
                <p className="font-bold text-[#0B3D2E] flex items-center gap-1.5">
                  <ChefHat className="w-3.5 h-3.5 text-[#9F7C17]" />
                  Ingredients &amp; Portion
                </p>
                {modalIngredients.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {modalIngredients.map((ing) => (
                      <span
                        key={ing}
                        className="px-2 py-0.5 rounded bg-white border border-[#D4C8AA] text-[11px] font-medium text-[#0B3D2E]"
                      >
                        {ing}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#4A5D54]">
                    {detailProduct.description}
                    {detailProduct.portionSize ? ` · ${detailProduct.portionSize}` : ''}
                  </p>
                )}
              </div>

              {/* Custom Options: Double Cheese / Double Portion / Quick Preparation Choices */}
              <div className="space-y-2.5">
                <p className="font-bold text-[#0B3D2E]">Customize Your Dish</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOptDoubleCheese((v) => !v)}
                    className={`p-2.5 rounded-xl border-2 text-left transition-all ${
                      optDoubleCheese
                        ? 'bg-[#0B3D2E] border-[#C9A227] text-[#F5EEDD]'
                        : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                    }`}
                  >
                    <p className="font-bold text-xs">Double Cheese</p>
                    <p className="font-mono text-[11px] text-[#C9A227]">+ R 20,00</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOptDoublePortion((v) => !v)}
                    className={`p-2.5 rounded-xl border-2 text-left transition-all ${
                      optDoublePortion
                        ? 'bg-[#0B3D2E] border-[#C9A227] text-[#F5EEDD]'
                        : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                    }`}
                  >
                    <p className="font-bold text-xs">Double Portion</p>
                    <p className="font-mono text-[11px] text-[#C9A227]">+50% Size</p>
                  </button>
                </div>

                {(() => {
                  const cfg = getQuickChoicesForProduct(detailProduct.category, detailProduct.name);
                  const toggleChoice = (ch: string) =>
                    setDishQuickChoices((prev) =>
                      prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch]
                    );
                  return (
                    <div className="space-y-2">
                      {cfg.primaryChoices && cfg.primaryChoices.length > 0 && (
                        <div>
                          <p className="font-bold text-[11px] text-[#0B3D2E] mb-1">
                            {cfg.primaryLabel}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {cfg.primaryChoices.map((ch) => (
                              <button
                                key={ch}
                                type="button"
                                onClick={() => toggleChoice(ch)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                                  dishQuickChoices.includes(ch)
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
                        <p className="font-bold text-[11px] text-[#0B3D2E] mb-1">
                          Quick Choices &amp; Allergies
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {cfg.secondaryChoices.map((ch) => (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => toggleChoice(ch)}
                              className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${
                                dishQuickChoices.includes(ch)
                                  ? 'bg-[#C9A227] border-[#9F7C17] text-[#0B3D2E]'
                                  : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                              }`}
                            >
                              {ch}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <input
                  type="text"
                  maxLength={120}
                  value={dishNote}
                  onChange={(e) => setDishNote(e.target.value)}
                  placeholder="Special note (e.g. medium rare, sauce on side, allergy)..."
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA]"
                />
              </div>

              {!isViewOnly && (
                <button
                  type="button"
                  onClick={() => {
                    addItemToCart(detailProduct, {
                      doubleCheese: optDoubleCheese,
                      doublePortion: optDoublePortion,
                      quickChoices: dishQuickChoices,
                      note: dishNote,
                    });
                    setDetailProduct(null);
                  }}
                  className="w-full min-h-[46px] rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] font-bold text-sm flex items-center justify-between px-4"
                >
                  <span>Add to My Order</span>
                  <span className="font-mono font-extrabold">
                    {formatRandComma(modalUnitPrice)}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Customer Order Review Modal (Before Sending Online / QR Order) */}
      {reviewModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Customer Review Before Sending"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl text-[#0B3D2E]">
            <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#C9A227]">
                  Customer Order Review
                </span>
                <h3 className="text-lg font-extrabold text-white">
                  {effectiveTargetType === 'room'
                    ? `Room ${isDedicatedLocked && lockedSlot ? lockedSlot.code : guestRoom}`
                    : isDedicatedLocked && lockedSlot
                      ? lockedSlot.code
                      : guestTable}
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-[#C9A227] text-[#0B3D2E] font-mono text-xs font-extrabold">
                Est. ~{estimatedMinutes} mins
              </span>
            </div>

            <div className="p-4 sm:p-5 bg-white overflow-y-auto space-y-3 text-xs">
              <p className="font-extrabold text-sm text-[#0B3D2E]">
                Please check your items &amp; notes before sending:
              </p>
              <div className="divide-y divide-[#EFE8DA] border border-[#D4C8AA] rounded-2xl p-2.5 bg-[#FAF4E6]/40 max-h-56 overflow-y-auto">
                {cart.map((item, idx) => (
                  <div key={item.productId} className="py-2 flex items-center justify-between gap-2.5">
                    <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-[#F5EEDD] border border-[#D4C8AA]">
                      <ProductVisual
                        name={item.name}
                        category={item.category}
                        imageUrl={item.imageUrl}
                        imageKey={item.imageKey || 'svg_boerewors'}
                        available={true}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-extrabold text-[#0B3D2E] truncate">
                        <span className="text-[10px] font-mono text-[#6D6552] mr-1">#{idx + 1}</span>
                        {item.quantity}x {item.name}
                      </p>
                      {item.optionsLabel && (
                        <p className="text-[11px] text-[#9A3412] font-semibold">
                          Note: {item.optionsLabel}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => openQrItemEditor(item)}
                        className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-[#D4C8AA] text-[10px] font-bold text-[#0B3D2E]"
                      >
                        <MessageSquarePlus className="w-2.5 h-2.5 text-[#9F7C17]" />
                        {item.optionsLabel ? 'Edit Note' : '+ Note'}
                      </button>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-extrabold text-[#0B3D2E]">
                        {formatRandComma(item.price * item.quantity)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove row ${idx + 1} ${item.name}`}
                        onClick={() => removeQrCartRow(item.productId)}
                        className="w-7 h-7 rounded-lg border border-[#D4C8AA] bg-white hover:bg-[#FEE2E2] hover:text-[#991B1B] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {(orderQuickChoices.length > 0 ||
                orderCustomNote.trim() ||
                hasRoomServiceDetails(roomServiceDetails)) && (
                <div className="p-2.5 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] space-y-1">
                  <p className="font-extrabold text-[11px]">Special Preferences &amp; Requests:</p>
                  {orderQuickChoices.length > 0 && (
                    <p className="text-[11px] font-semibold">{orderQuickChoices.join(' • ')}</p>
                  )}
                  {hasRoomServiceDetails(roomServiceDetails) && (
                    <p className="text-[11px] font-semibold">
                      Room Service: {formatRoomServiceSummary(roomServiceDetails)}
                    </p>
                  )}
                  {orderCustomNote.trim() && <p className="text-[11px]">{orderCustomNote.trim()}</p>}
                </div>
              )}

              <div className="p-3 rounded-xl bg-[#DCFCE7] border border-[#16A34A]/50 text-[#14532D] flex items-center justify-between font-bold">
                <span>Estimated Ready / Service Time:</span>
                <span className="font-mono text-sm font-extrabold">~{estimatedMinutes} mins</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#FAF4E6] border border-[#C9A227] space-y-1">
                <div className="flex justify-between">
                  <span>
                    Subtotal{activeAdj.percent !== 0 ? ` (${formatPercentBadge(activeAdj.percent)} adj)` : ''}:
                  </span>
                  <span className="font-mono font-bold">{formatRandComma(subtotal)}</span>
                </div>
                {serviceChargeAmount > 0 && (
                  <div className="flex justify-between text-[#0B3D2E] font-semibold">
                    <span>Service Charge ({serviceChargePct}%):</span>
                    <span className="font-mono">+{formatRandComma(serviceChargeAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[11px] text-[#4A5D54]">
                  <span>VAT {taxRate}% Included (info only):</span>
                  <span className="font-mono">{formatRandComma(vatIncludedAmount)}</span>
                </div>
                {tipAmount > 0 && (
                  <div className="flex justify-between text-[#0B3D2E] font-semibold">
                    <span>Server Tip ({cappedTipPct}%):</span>
                    <span className="font-mono">+{formatRandComma(tipAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-extrabold pt-1 border-t border-[#D4C8AA]">
                  <span>Total:</span>
                  <span className="font-mono text-lg">{formatRandComma(grandTotal)}</span>
                </div>
              </div>
            </div>

            <div className="px-5 py-4 bg-[#F5EEDD] border-t border-[#D4C8AA] flex items-center gap-3">
              <button
                type="button"
                onClick={() => setReviewModalOpen(false)}
                className="flex-1 min-h-[44px] px-4 rounded-xl border border-[#0B3D2E] bg-white text-[#0B3D2E] text-xs font-extrabold"
              >
                Change Order (Back)
              </button>
              <button
                type="button"
                onClick={handleConfirmSubmitOrder}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold shadow-md"
              >
                {settings.paymentMode === 'pay_before'
                  ? `Approve & Pay ${formatRandComma(grandTotal)}`
                  : settings.paymentMode === 'hybrid_deposit'
                    ? `Approve & Pay Deposit`
                    : 'Approve & Send Order'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Per-Row QR Item Note Editor Modal */}
      {editingQrItem && (
        <div
          className="fixed inset-0 z-[60] bg-[#072A1F]/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Row Note"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl text-[#0B3D2E]">
            <div className="px-4 py-3 bg-[#0B3D2E] text-white flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#C9A227]">
                  How You Want It Prepared
                </p>
                <h4 className="text-sm font-extrabold truncate">{editingQrItem.name}</h4>
              </div>
              <button
                type="button"
                onClick={() => setEditingQrItem(null)}
                className="p-1.5 rounded-lg bg-[#124B39] text-[#F5EEDD]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-white space-y-3 text-xs">
              {(() => {
                const cfg = getQuickChoicesForProduct(editingQrItem.category, editingQrItem.name);
                const toggleChoice = (ch: string) =>
                  setEditQrQuickChoices((prev) =>
                    prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch]
                  );
                return (
                  <div className="space-y-2.5">
                    {cfg.primaryChoices && cfg.primaryChoices.length > 0 && (
                      <div>
                        <p className="font-bold text-[11px] mb-1">{cfg.primaryLabel}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {cfg.primaryChoices.map((ch) => (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => toggleChoice(ch)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                                editQrQuickChoices.includes(ch)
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
                      <p className="font-bold text-[11px] mb-1">Quick Choices &amp; Allergies</p>
                      <div className="flex flex-wrap gap-1.5">
                        {cfg.secondaryChoices.map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => toggleChoice(ch)}
                            className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${
                              editQrQuickChoices.includes(ch)
                                ? 'bg-[#C9A227] border-[#9F7C17] text-[#0B3D2E]'
                                : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                            }`}
                          >
                            {ch}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}
              <input
                type="text"
                maxLength={140}
                value={editQrNote}
                onChange={(e) => setEditQrNote(e.target.value)}
                placeholder="Type any note (e.g. medium rare, no ice, allergy...)"
                className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA]"
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingQrItem(null)}
                  className="flex-1 min-h-[38px] rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveQrItemNote}
                  className="flex-1 min-h-[38px] rounded-xl bg-[#0B3D2E] text-[#C9A227] font-extrabold"
                >
                  Save Note
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
