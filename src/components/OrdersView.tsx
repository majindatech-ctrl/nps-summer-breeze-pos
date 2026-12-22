import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BarChart3,
  Calendar,
  Check,
  Clock,
  Download,
  HeartHandshake,
  Package,
  Printer,
  Receipt,
  RotateCcw,
  Star,
  Truck,
} from 'lucide-react';
import {
  BnbRoom,
  CashUpDepartment,
  CashUpSubmission,
  CustomerFeedback,
  EndDayLockRecord,
  GrvRecord,
  Ingredient,
  OrderStatus,
  PaymentMethod,
  PosOrder,
  Product,
  StaffMember,
  StaffRole,
  Supplier,
  WastageEntry,
} from '../types/pos';
import { DepartmentCashUpCenter } from './DepartmentCashUpCenter';
import { ManagerOverrideModal } from './ManagerOverrideModal';
import { canPerformPrivilegedAction } from '../utils/deviceAccess';
import { formatBaseQuantity } from '../utils/units';
import { formatRandComma, formatRandCompact } from '../utils/rand';
import {
  getOrderSalesExclTip,
  summarizeSalesAndTips,
  TIP_CATEGORY_OPTIONS,
} from '../utils/settlementUtils';
import {
  CASH_UP_DEPT_META,
  downloadCsvFile,
  inferOrderDepartment,
  isTimeWithinRange,
  toLocalDateKey,
} from '../utils/cashUpHelpers';

export type DateRangePreset = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

interface OrdersViewProps {
  orders: PosOrder[];
  products: Product[];
  ingredients: Ingredient[];
  suppliers: Supplier[];
  grvs: GrvRecord[];
  wastageEntries?: WastageEntry[];
  feedbackEntries?: CustomerFeedback[];
  staffList?: StaffMember[];
  rooms?: BnbRoom[];
  currentStaffName?: string;
  currentStaffRole?: StaffRole;
  isAdmin?: boolean;
  onHandoverTabs?: (orderIds: string[], toStaffName: string, note?: string) => void;
  onAddStaff?: (member: Omit<StaffMember, 'id'>) => void;
  cashUpRecords?: CashUpSubmission[];
  lockedDays?: EndDayLockRecord[];
  onSaveCashUpRecord?: (record: CashUpSubmission) => void;
  onLockDay?: (record: EndDayLockRecord) => void;
  onUpdateStatus: (
    orderId: string,
    status: OrderStatus,
    approvedBy?: string,
    reason?: string
  ) => void;
  onSelectReceipt: (order: PosOrder) => void;
  canViewCashUp?: boolean;
  canOperateCashUp?: boolean;
  onBlockedCashUp?: () => void;
}

const DATE_PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
];

const STATUS_FILTERS: Array<'All' | OrderStatus> = [
  'All',
  'Preparing',
  'Completed',
  'Voided',
];

const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'Card',
  'EFT',
  'Split',
  'Already Paid Online',
  'Room Folio',
];

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

function getDateWindow(preset: DateRangePreset): {
  start: Date;
  end: Date;
  label: string;
  rangeText: string;
} {
  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);

  const fmtShort = (d: Date) =>
    d.toLocaleDateString('en-ZA', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  if (preset === 'today') {
    return {
      start: todayStart,
      end: todayEnd,
      label: 'Daily Sales Total',
      rangeText: fmtShort(todayStart),
    };
  }

  if (preset === 'yesterday') {
    const yest = new Date(todayStart);
    yest.setDate(yest.getDate() - 1);
    return {
      start: startOfDay(yest),
      end: endOfDay(yest),
      label: "Yesterday's Sales Total",
      rangeText: fmtShort(yest),
    };
  }

  if (preset === 'week') {
    // Local week starting Monday
    const day = todayStart.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(todayStart);
    monday.setDate(todayStart.getDate() + diffToMonday);
    const s = startOfDay(monday);
    return {
      start: s,
      end: todayEnd,
      label: 'This Week Sales Total',
      rangeText: `${s.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })} – ${fmtShort(todayStart)}`,
    };
  }

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  return {
    start: monthStart,
    end: todayEnd,
    label: 'This Month Sales Total',
    rangeText: `${monthStart.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })} – ${fmtShort(todayStart)}`,
  };
}

function parseGrvTimestamp(grv: GrvRecord): number {
  const createdMs = new Date(grv.createdAtIso).getTime();
  if (grv.receivedDate && /^\d{4}-\d{2}-\d{2}$/.test(grv.receivedDate)) {
    const [y, m, d] = grv.receivedDate.split('-').map(Number);
    // If createdAtIso falls on the same local calendar date, keep its exact hour for hourly charts
    if (Number.isFinite(createdMs)) {
      const c = new Date(createdMs);
      if (
        c.getFullYear() === y &&
        c.getMonth() + 1 === m &&
        c.getDate() === d
      ) {
        return createdMs;
      }
    }
    return new Date(y, m - 1, d, 12, 0, 0, 0).getTime();
  }
  return Number.isFinite(createdMs) ? createdMs : 0;
}

function formatRand(amount: number): string {
  return formatRandComma(amount);
}

function formatCompactRand(amount: number): string {
  return formatRandCompact(amount);
}

interface TrendBucket {
  key: string;
  label: string;
  axisLabel: string;
  sales: number;
  costs: number;
  orderCount: number;
}

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  products,
  ingredients,
  suppliers,
  grvs,
  wastageEntries = [],
  feedbackEntries = [],
  staffList = [],
  rooms = [],
  currentStaffName = 'Manager',
  currentStaffRole,
  isAdmin = true,
  onHandoverTabs,
  onAddStaff,
  cashUpRecords = [],
  lockedDays = [],
  onSaveCashUpRecord,
  onLockDay,
  onUpdateStatus,
  onSelectReceipt,
  canViewCashUp = true,
  canOperateCashUp = true,
  onBlockedCashUp,
}) => {
  const [voidOverrideOrder, setVoidOverrideOrder] = useState<PosOrder | null>(null);
  const [datePreset, setDatePreset] = useState<DateRangePreset>('today');
  const [customFromDate, setCustomFromDate] = useState<string>(() => toLocalDateKey());
  const [customToDate, setCustomToDate] = useState<string>(() => toLocalDateKey());
  const [fromTime, setFromTime] = useState<string>('00:00');
  const [toTime, setToTime] = useState<string>('23:59');
  const [departmentFilter, setDepartmentFilter] = useState<'all' | CashUpDepartment>('all');
  const [staffFilter, setStaffFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [feedbackFilter, setFeedbackFilter] = useState<'all' | 'compliments' | 'complaints'>('all');
  const [hoveredBucketKey, setHoveredBucketKey] = useState<string | null>(null);
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const [hoveredDayKey, setHoveredDayKey] = useState<string | null>(null);

  const windowInfo = useMemo(() => {
    if (datePreset === 'custom') {
      const [fy, fm, fd] = (customFromDate || toLocalDateKey()).split('-').map(Number);
      const [ty, tm, td] = (customToDate || customFromDate || toLocalDateKey()).split('-').map(Number);
      const start = new Date(fy, (fm || 1) - 1, fd || 1, 0, 0, 0, 0);
      const end = new Date(ty, (tm || 1) - 1, td || 1, 23, 59, 59, 999);
      const realStart = start <= end ? start : new Date(ty, (tm || 1) - 1, td || 1, 0, 0, 0, 0);
      const realEnd = start <= end ? end : new Date(fy, (fm || 1) - 1, fd || 1, 23, 59, 59, 999);
      const fmt = (d: Date) =>
        d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
      const sameDay = toLocalDateKey(realStart) === toLocalDateKey(realEnd);
      return {
        start: realStart,
        end: realEnd,
        label: sameDay ? 'Selected Day Sales Total' : 'Selected Range Sales Total',
        rangeText: sameDay ? fmt(realStart) : `${fmt(realStart)} – ${fmt(realEnd)}`,
      };
    }
    return getDateWindow(datePreset);
  }, [datePreset, customFromDate, customToDate]);

  const timeRangeActive = fromTime !== '00:00' || toTime !== '23:59';

  const applyPreset = (preset: DateRangePreset) => {
    setDatePreset(preset);
    setHoveredBucketKey(null);
    if (preset !== 'custom') {
      const win = getDateWindow(preset);
      setCustomFromDate(toLocalDateKey(win.start));
      setCustomToDate(toLocalDateKey(win.end));
    }
  };

  const ordersInPeriod = useMemo(() => {
    const startMs = windowInfo.start.getTime();
    const endMs = windowInfo.end.getTime();
    return orders.filter((order) => {
      const d = new Date(order.createdAtIso);
      const ts = d.getTime();
      if (!Number.isFinite(ts) || ts < startMs || ts > endMs) return false;
      if (timeRangeActive && !isTimeWithinRange(d, fromTime, toTime)) return false;
      if (departmentFilter !== 'all' && inferOrderDepartment(order, staffList) !== departmentFilter) {
        return false;
      }
      if (staffFilter !== 'all') {
        const target = staffFilter.trim().toLowerCase();
        const names = [order.waiterName, order.cashierName, order.tipRecipient]
          .filter(Boolean)
          .map((n) => String(n).trim().toLowerCase());
        if (!names.some((n) => n === target || n.includes(target))) return false;
      }
      return true;
    });
  }, [orders, windowInfo, timeRangeActive, fromTime, toTime, departmentFilter, staffFilter, staffList]);

  const activeOrders = useMemo(
    () => ordersInPeriod.filter((o) => o.status !== 'Voided'),
    [ordersInPeriod]
  );

  const voidedCount = useMemo(
    () => ordersInPeriod.filter((o) => o.status === 'Voided').length,
    [ordersInPeriod]
  );

  const grvsInPeriod = useMemo(() => {
    const startMs = windowInfo.start.getTime();
    const endMs = windowInfo.end.getTime();
    return grvs.filter((grv) => {
      const ts = parseGrvTimestamp(grv);
      return ts >= startMs && ts <= endMs;
    });
  }, [grvs, windowInfo]);

  const totalSales = useMemo(
    () => activeOrders.reduce((sum, o) => sum + o.total, 0),
    [activeOrders]
  );

  const totalTax = useMemo(
    () => activeOrders.reduce((sum, o) => sum + o.tax, 0),
    [activeOrders]
  );

  const avgTicket =
    activeOrders.length > 0 ? totalSales / activeOrders.length : 0;

  const totalGrvCost = useMemo(
    () => grvsInPeriod.reduce((sum, g) => sum + g.totalCost, 0),
    [grvsInPeriod]
  );

  // Payment method breakdown (incl. Split, EFT, Online, Room Folio)
  const paymentBreakdown = useMemo(() => {
    const rows = PAYMENT_METHODS.map((method) => {
      const matched = activeOrders.filter((o) => o.paymentMethod === method);
      const amount = matched.reduce((sum, o) => sum + o.total, 0);
      return {
        method,
        count: matched.length,
        amount,
        share: totalSales > 0 ? (amount / totalSales) * 100 : 0,
      };
    }).filter((r) => r.count > 0 || r.method === 'Cash' || r.method === 'Card' || r.method === 'EFT');
    return rows;
  }, [activeOrders, totalSales]);

  // Sales by Source (In-Store vs Uber Eats vs Bolt Food vs Own Delivery vs Mr D vs Takeaway vs Room Service)
  const sourceBreakdown = useMemo(() => {
    const groups: Array<{ label: string; keys: string[]; color: string }> = [
      { label: 'In-Store / Dine-In', keys: ['In-Store', 'Dine-In', 'Patio'], color: '#16A34A' },
      { label: 'Takeaway', keys: ['Takeaway', 'Takeout'], color: '#C9A227' },
      { label: 'Own Delivery', keys: ['Own Delivery'], color: '#2563EB' },
      { label: 'Uber Eats', keys: ['Uber Eats'], color: '#EA580C' },
      { label: 'Bolt Food', keys: ['Bolt Food'], color: '#111827' },
      { label: 'Mr D Food', keys: ['Mr D'], color: '#DC2626' },
      { label: 'BNB Room Service', keys: ['Room Service'], color: '#0B3D2E' },
    ];
    return groups.map((g) => {
      const matched = activeOrders.filter((o) => g.keys.includes(o.orderType));
      const revenue = matched.reduce((s, o) => s + o.total, 0);
      return {
        label: g.label,
        color: g.color,
        count: matched.length,
        revenue,
        share: totalSales > 0 ? (revenue / totalSales) * 100 : 0,
      };
    });
  }, [activeOrders, totalSales]);

  const bestDeliveryArea = useMemo(() => {
    const areaMap = new Map<string, { area: string; count: number; total: number }>();
    activeOrders
      .filter((o) => ['Own Delivery', 'Uber Eats', 'Bolt Food', 'Mr D'].includes(o.orderType))
      .forEach((o) => {
        const area = o.deliveryArea || 'Local Delivery';
        const cur = areaMap.get(area) || { area, count: 0, total: 0 };
        cur.count += 1;
        cur.total += o.total;
        areaMap.set(area, cur);
      });
    return Array.from(areaMap.values()).sort((a, b) => b.total - a.total)[0] ?? null;
  }, [activeOrders]);

  const totalWastageLoss = useMemo(
    () => wastageEntries.reduce((s, w) => s + w.randLoss, 0),
    [wastageEntries]
  );

  const salesAndTipsReport = useMemo(
    () => summarizeSalesAndTips(activeOrders),
    [activeOrders]
  );

  const totalTipsInPeriod = salesAndTipsReport.totalTips;

  const feedbackMetrics = useMemo(() => {
    const count = feedbackEntries.length;
    const avgService =
      count > 0
        ? feedbackEntries.reduce((s, f) => s + f.serviceRating, 0) / count
        : 0;
    const avgFood =
      count > 0
        ? feedbackEntries.reduce((s, f) => s + f.foodRating, 0) / count
        : 0;
    const compliments = feedbackEntries.filter(
      (f) => f.serviceRating >= 4 && f.foodRating >= 4
    ).length;
    const complaints = feedbackEntries.filter(
      (f) => f.serviceRating <= 2 || f.foodRating <= 2
    ).length;
    const filtered = feedbackEntries.filter((f) => {
      if (feedbackFilter === 'compliments') return f.serviceRating >= 4 && f.foodRating >= 4;
      if (feedbackFilter === 'complaints') return f.serviceRating <= 2 || f.foodRating <= 2;
      return true;
    });
    return { count, avgService, avgFood, compliments, complaints, filtered };
  }, [feedbackEntries, feedbackFilter]);

  // Product lookup maps to resolve category for every order line item
  const productCategoryLookup = useMemo(() => {
    const byId = new Map<string, string>();
    const byName = new Map<string, string>();
    products.forEach((p) => {
      byId.set(p.id, p.category);
      byName.set(p.name.trim().toLowerCase(), p.category);
    });
    return { byId, byName };
  }, [products]);

  // Sales by Category
  const categoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { category: string; units: number; revenue: number }
    >();
    activeOrders.forEach((order) => {
      order.items.forEach((item) => {
        const resolvedCategory =
          productCategoryLookup.byId.get(item.productId) ||
          productCategoryLookup.byName.get(item.name.trim().toLowerCase()) ||
          'Other Menu Items';
        const lineRevenue = item.price * item.quantity;
        const current = map.get(resolvedCategory);
        if (current) {
          current.units += item.quantity;
          current.revenue += lineRevenue;
        } else {
          map.set(resolvedCategory, {
            category: resolvedCategory,
            units: item.quantity,
            revenue: lineRevenue,
          });
        }
      });
    });

    const list = Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
    const totalItemRevenue = list.reduce((s, r) => s + r.revenue, 0);
    return list.map((row) => ({
      ...row,
      share: totalItemRevenue > 0 ? (row.revenue / totalItemRevenue) * 100 : 0,
    }));
  }, [activeOrders, productCategoryLookup]);

  // Best Selling Items
  const bestSellingItems = useMemo(() => {
    const map = new Map<
      string,
      { name: string; category: string; qty: number; revenue: number }
    >();
    activeOrders.forEach((order) => {
      order.items.forEach((item) => {
        const resolvedCategory =
          productCategoryLookup.byId.get(item.productId) ||
          productCategoryLookup.byName.get(item.name.trim().toLowerCase()) ||
          'Menu Item';
        const key = item.name.trim().toLowerCase();
        const existing = map.get(key);
        if (existing) {
          existing.qty += item.quantity;
          existing.revenue += item.price * item.quantity;
        } else {
          map.set(key, {
            name: item.name,
            category: resolvedCategory,
            qty: item.quantity,
            revenue: item.price * item.quantity,
          });
        }
      });
    });
    return Array.from(map.values())
      .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
      .slice(0, 8);
  }, [activeOrders, productCategoryLookup]);

  const maxBestSellerQty = useMemo(
    () => Math.max(1, ...bestSellingItems.map((i) => i.qty)),
    [bestSellingItems]
  );

  // GRV / Supplier Costs breakdown
  const supplierLookup = useMemo(() => {
    const map = new Map<string, Supplier>();
    suppliers.forEach((s) => map.set(s.id, s));
    return map;
  }, [suppliers]);

  const supplierCostBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { supplierName: string; grvCount: number; totalCost: number }
    >();
    grvsInPeriod.forEach((grv) => {
      const liveSupplier = supplierLookup.get(grv.supplierId);
      const name = liveSupplier?.name || grv.supplierName || 'Unnamed Supplier';
      const key = grv.supplierId || name.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.grvCount += 1;
        existing.totalCost += grv.totalCost;
      } else {
        map.set(key, {
          supplierName: name,
          grvCount: 1,
          totalCost: grv.totalCost,
        });
      }
    });
    return Array.from(map.values())
      .sort((a, b) => b.totalCost - a.totalCost)
      .map((row) => ({
        ...row,
        share: totalGrvCost > 0 ? (row.totalCost / totalGrvCost) * 100 : 0,
      }));
  }, [grvsInPeriod, supplierLookup, totalGrvCost]);

  // Low Stock Items (live snapshot)
  const lowStockItems = useMemo(() => {
    return ingredients
      .filter((ing) => ing.stockQty <= ing.lowStockThreshold)
      .sort((a, b) => a.stockQty - b.stockQty);
  }, [ingredients]);

  // Trend buckets for Sales vs GRV Costs chart
  const trendBuckets = useMemo<TrendBucket[]>(() => {
    if (datePreset === 'today' || datePreset === 'yesterday') {
      // 8 x 3-hour buckets across the day
      const buckets: TrendBucket[] = Array.from({ length: 8 }, (_, idx) => {
        const startHr = idx * 3;
        const endHr = startHr + 3;
        const pad = (n: number) => String(n).padStart(2, '0');
        return {
          key: `hr-${idx}`,
          label: `${pad(startHr)}:00 – ${pad(endHr)}:00`,
          axisLabel: `${pad(startHr)}h`,
          sales: 0,
          costs: 0,
          orderCount: 0,
        };
      });

      activeOrders.forEach((o) => {
        const h = new Date(o.createdAtIso).getHours();
        const idx = Math.min(7, Math.max(0, Math.floor(h / 3)));
        buckets[idx].sales += o.total;
        buckets[idx].orderCount += 1;
      });

      grvsInPeriod.forEach((g) => {
        const h = new Date(parseGrvTimestamp(g)).getHours();
        const idx = Math.min(7, Math.max(0, Math.floor(h / 3)));
        buckets[idx].costs += g.totalCost;
      });

      return buckets;
    }

    if (datePreset === 'week') {
      const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const buckets: TrendBucket[] = dayLabels.map((lbl, idx) => {
        const d = new Date(windowInfo.start);
        d.setDate(windowInfo.start.getDate() + idx);
        const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        return {
          key,
          label: d.toLocaleDateString('en-ZA', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          }),
          axisLabel: lbl,
          sales: 0,
          costs: 0,
          orderCount: 0,
        };
      });
      const byKey = new Map(buckets.map((b) => [b.key, b]));

      activeOrders.forEach((o) => {
        const d = new Date(o.createdAtIso);
        const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        const bucket = byKey.get(key);
        if (bucket) {
          bucket.sales += o.total;
          bucket.orderCount += 1;
        }
      });

      grvsInPeriod.forEach((g) => {
        const d = new Date(parseGrvTimestamp(g));
        const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        const bucket = byKey.get(key);
        if (bucket) {
          bucket.costs += g.totalCost;
        }
      });

      return buckets;
    }

    // This Month: daily buckets from day 1 to last day of month
    const year = windowInfo.start.getFullYear();
    const month = windowInfo.start.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const buckets: TrendBucket[] = Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const d = new Date(year, month, dayNum);
      const showTick =
        dayNum === 1 ||
        dayNum === 5 ||
        dayNum === 10 ||
        dayNum === 15 ||
        dayNum === 20 ||
        dayNum === 25 ||
        dayNum === daysInMonth;
      return {
        key: `${year}-${month}-${dayNum}`,
        label: d.toLocaleDateString('en-ZA', {
          day: 'numeric',
          month: 'short',
        }),
        axisLabel: showTick ? String(dayNum) : '',
        sales: 0,
        costs: 0,
        orderCount: 0,
      };
    });
    const byKey = new Map(buckets.map((b) => [b.key, b]));

    activeOrders.forEach((o) => {
      const d = new Date(o.createdAtIso);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const bucket = byKey.get(key);
      if (bucket) {
        bucket.sales += o.total;
        bucket.orderCount += 1;
      }
    });

    grvsInPeriod.forEach((g) => {
      const d = new Date(parseGrvTimestamp(g));
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const bucket = byKey.get(key);
      if (bucket) {
        bucket.costs += g.totalCost;
      }
    });

    return buckets;
  }, [datePreset, windowInfo, activeOrders, grvsInPeriod]);

  const maxTrendValue = useMemo(() => {
    const peak = Math.max(
      100,
      ...trendBuckets.map((b) => Math.max(b.sales, b.costs))
    );
    return Math.ceil(peak / 100) * 100;
  }, [trendBuckets]);

  const activeBucket = useMemo(() => {
    if (!hoveredBucketKey) return null;
    return trendBuckets.find((b) => b.key === hoveredBucketKey) ?? null;
  }, [hoveredBucketKey, trendBuckets]);

  const filteredTickets = useMemo(() => {
    if (statusFilter === 'All') return ordersInPeriod;
    return ordersInPeriod.filter((o) => o.status === statusFilter);
  }, [ordersInPeriod, statusFilter]);

  // Hourly sales buckets (00h–23h) with peak/busiest hour highlighted
  const hourlyBuckets = useMemo(() => {
    const buckets = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00 – ${String((hour + 1) % 24).padStart(2, '0')}:00`,
      shortLabel: `${String(hour).padStart(2, '0')}h`,
      sales: 0,
      orderCount: 0,
    }));
    activeOrders.forEach((o) => {
      const d = new Date(o.createdAtIso);
      if (!Number.isFinite(d.getTime())) return;
      const h = d.getHours();
      buckets[h].sales += getOrderSalesExclTip(o);
      buckets[h].orderCount += 1;
    });
    return buckets;
  }, [activeOrders]);

  const peakHourBucket = useMemo(() => {
    const sorted = [...hourlyBuckets].sort(
      (a, b) => b.sales - a.sales || b.orderCount - a.orderCount
    );
    return sorted[0] && (sorted[0].sales > 0 || sorted[0].orderCount > 0)
      ? sorted[0]
      : null;
  }, [hourlyBuckets]);

  const maxHourlySales = useMemo(
    () => Math.max(100, ...hourlyBuckets.map((b) => b.sales)),
    [hourlyBuckets]
  );

  // Daily sales buckets across selected range (or current month if single-day selected)
  const dailyBuckets = useMemo(() => {
    const map = new Map<
      string,
      { key: string; dateLabel: string; shortLabel: string; dayNum: number; sales: number; orderCount: number }
    >();
    const startMs = windowInfo.start.getTime();
    const endMs = windowInfo.end.getTime();
    const daySpan = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24));
    const cursor = new Date(windowInfo.start);
    const useMonthContext = daySpan <= 1;
    const rangeStart = useMonthContext
      ? new Date(cursor.getFullYear(), cursor.getMonth(), 1, 0, 0, 0, 0)
      : startOfDay(windowInfo.start);
    const rangeEnd = useMonthContext
      ? new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59, 999)
      : endOfDay(windowInfo.end);

    const d = new Date(rangeStart);
    while (d <= rangeEnd && map.size < 62) {
      const key = toLocalDateKey(d);
      map.set(key, {
        key,
        dateLabel: d.toLocaleDateString('en-ZA', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }),
        shortLabel: String(d.getDate()),
        dayNum: d.getDate(),
        sales: 0,
        orderCount: 0,
      });
      d.setDate(d.getDate() + 1);
    }

    const sourceOrders = useMonthContext
      ? orders.filter((o) => {
          if (o.status === 'Voided') return false;
          const od = new Date(o.createdAtIso);
          return od >= rangeStart && od <= rangeEnd;
        })
      : activeOrders;

    sourceOrders.forEach((o) => {
      const od = new Date(o.createdAtIso);
      const key = toLocalDateKey(od);
      const entry = map.get(key);
      if (entry) {
        entry.sales += getOrderSalesExclTip(o);
        entry.orderCount += 1;
      }
    });

    return {
      isMonthContext: useMonthContext,
      rows: Array.from(map.values()),
    };
  }, [windowInfo, orders, activeOrders]);

  const busiestDay = useMemo(() => {
    const sorted = [...dailyBuckets.rows].sort(
      (a, b) => b.sales - a.sales || b.orderCount - a.orderCount
    );
    return sorted[0] && (sorted[0].sales > 0 || sorted[0].orderCount > 0)
      ? sorted[0]
      : null;
  }, [dailyBuckets]);

  const maxDailySales = useMemo(
    () => Math.max(100, ...dailyBuckets.rows.map((d) => d.sales)),
    [dailyBuckets]
  );

  // Period of month breakdown (Early 1–10 / Mid 11–20 / Late 21–End)
  const monthPeriods = useMemo(() => {
    const buckets = [
      { id: 'early', label: 'Early Month (1st – 10th)', sales: 0, orders: 0 },
      { id: 'mid', label: 'Mid Month (11th – 20th)', sales: 0, orders: 0 },
      { id: 'late', label: 'Late Month (21st – End)', sales: 0, orders: 0 },
    ];
    dailyBuckets.rows.forEach((r) => {
      const idx = r.dayNum <= 10 ? 0 : r.dayNum <= 20 ? 1 : 2;
      buckets[idx].sales += r.sales;
      buckets[idx].orders += r.orderCount;
    });
    const best = [...buckets].sort((a, b) => b.sales - a.sales)[0];
    return {
      buckets,
      busiestId: best && best.sales > 0 ? best.id : null,
    };
  }, [dailyBuckets]);

  // Department breakdown for selected period
  const departmentBreakdown = useMemo(() => {
    const depts: CashUpDepartment[] = ['cashier', 'waiter', 'barman', 'rooms', 'gate'];
    return depts.map((dept) => {
      const matched = activeOrders.filter((o) => inferOrderDepartment(o, staffList) === dept);
      const sales = matched.reduce((s, o) => s + getOrderSalesExclTip(o), 0);
      const tips = matched.reduce((s, o) => s + (o.tipAmount || 0), 0);
      return {
        dept,
        label: CASH_UP_DEPT_META[dept].label,
        count: matched.length,
        sales,
        tips,
        share: totalSales > 0 ? (sales / totalSales) * 100 : 0,
      };
    });
  }, [activeOrders, staffList, totalSales]);

  // Staff performance breakdown for selected period
  const staffBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { name: string; role: string; orders: number; sales: number; tips: number }
    >();
    activeOrders.forEach((o) => {
      const name = (o.waiterName || o.cashierName || o.tipRecipient || 'Unassigned').trim();
      const key = name.toLowerCase();
      const matchedStaff = staffList.find((s) => s.name.trim().toLowerCase() === key);
      const cur = map.get(key) || {
        name,
        role: matchedStaff?.role || 'Staff',
        orders: 0,
        sales: 0,
        tips: 0,
      };
      cur.orders += 1;
      cur.sales += getOrderSalesExclTip(o);
      cur.tips += o.tipAmount || 0;
      map.set(key, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.sales - a.sales);
  }, [activeOrders, staffList]);

  // Activities log for selected period (orders, voids, cash-ups)
  const periodActivities = useMemo(() => {
    const items: Array<{ id: string; timeIso: string; type: string; summary: string; amount?: number }> = [];
    ordersInPeriod.forEach((o) => {
      items.push({
        id: `ord_${o.id}`,
        timeIso: o.createdAtIso,
        type: o.status === 'Voided' ? 'Voided Order' : o.orderType,
        summary: `#${o.orderNumber} · ${o.tableOrCustomer} · ${o.paymentMethod} (${o.waiterName || o.cashierName || 'Staff'})`,
        amount: o.total,
      });
    });
    const fromKey = toLocalDateKey(windowInfo.start);
    const toKey = toLocalDateKey(windowInfo.end);
    cashUpRecords
      .filter((c) => c.businessDate >= fromKey && c.businessDate <= toKey)
      .forEach((c) => {
        items.push({
          id: `cu_${c.id}`,
          timeIso: c.clearedAtIso || c.submittedAtIso,
          type: `Cash-Up (${c.status})`,
          summary: `${c.staffName} (${CASH_UP_DEPT_META[c.department].label}) · ${c.shiftLabel}${c.clearedBy ? ` · Cleared by ${c.clearedBy}` : ''}`,
          amount: c.counted.cash + c.counted.card + c.counted.eft + c.counted.room,
        });
      });
    return items.sort((a, b) => b.timeIso.localeCompare(a.timeIso)).slice(0, 30);
  }, [ordersInPeriod, cashUpRecords, windowInfo]);

  const handleExportReportCsv = () => {
    const rows: Array<Array<string | number>> = [
      ['NPS Summerbreeze — Sales & Analytics Report'],
      ['Date Range', windowInfo.rangeText, 'Time Range', `${fromTime} - ${toTime}`],
      ['Department Filter', departmentFilter, 'Staff Filter', staffFilter],
      ['Total Sales (Excl. Tips)', salesAndTipsReport.totalSalesExclTip.toFixed(2), 'Total Tips', totalTipsInPeriod.toFixed(2)],
      ['Orders', activeOrders.length, 'Voided', voidedCount],
      ['Peak Hour', peakHourBucket ? `${peakHourBucket.label} (R${peakHourBucket.sales.toFixed(2)})` : 'None'],
      ['Busiest Day', busiestDay ? `${busiestDay.dateLabel} (R${busiestDay.sales.toFixed(2)})` : 'None'],
      [],
      ['Sales per Hour'],
      ['Hour', 'Orders', 'Sales'],
      ...hourlyBuckets.map((h) => [h.label, h.orderCount, h.sales.toFixed(2)]),
      [],
      ['Sales per Day'],
      ['Date', 'Orders', 'Sales'],
      ...dailyBuckets.rows.map((d) => [d.dateLabel, d.orderCount, d.sales.toFixed(2)]),
      [],
      ['Department Breakdown'],
      ['Department', 'Orders', 'Sales', 'Tips'],
      ...departmentBreakdown.map((d) => [d.label, d.count, d.sales.toFixed(2), d.tips.toFixed(2)]),
      [],
      ['Staff Breakdown'],
      ['Staff', 'Role', 'Orders', 'Sales', 'Tips'],
      ...staffBreakdown.map((s) => [s.name, s.role, s.orders, s.sales.toFixed(2), s.tips.toFixed(2)]),
      [],
      ['Payment Methods'],
      ['Method', 'Orders', 'Amount'],
      ...paymentBreakdown.map((p) => [p.method, p.count, p.amount.toFixed(2)]),
      [],
      ['Orders'],
      ['Order #', 'Date/Time', 'Customer/Table', 'Type', 'Staff', 'Payment', 'Status', 'Total', 'Tips'],
      ...ordersInPeriod.map((o) => [
        o.orderNumber,
        o.createdAtIso,
        o.tableOrCustomer,
        o.orderType,
        o.waiterName || o.cashierName || '',
        o.paymentMethod,
        o.status,
        o.total.toFixed(2),
        (o.tipAmount || 0).toFixed(2),
      ]),
    ];
    downloadCsvFile(`nps-report-${toLocalDateKey(windowInfo.start)}-to-${toLocalDateKey(windowInfo.end)}.csv`, rows);
  };

  const [reportSubTab, setReportSubTab] = useState<'sales' | 'cashup'>('sales');

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Page Title & Date Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1E4636]">
            Manager &amp; Admin Reports
          </h1>
          <p className="text-xs sm:text-sm text-[#4A5D54] mt-0.5 tabular-nums">
            Showing {windowInfo.rangeText} · Revenue, categories, stock alerts, and department cash-up
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#E2D9C5] rounded-xl overflow-x-auto">
            <button
              type="button"
              onClick={() => setReportSubTab('sales')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                reportSubTab === 'sales'
                  ? 'bg-[#1E4636] text-[#E8C33A]'
                  : 'text-[#1E4636] hover:bg-[#F5F0E6]'
              }`}
            >
              Sales &amp; Analytics
            </button>
            {canViewCashUp && (
              <button
                type="button"
                onClick={() => setReportSubTab('cashup')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  reportSubTab === 'cashup'
                    ? 'bg-[#1E4636] text-[#E8C33A]'
                    : 'text-[#1E4636] hover:bg-[#F5F0E6]'
                }`}
              >
                Department Cash-Up &amp; Daily Report
              </button>
            )}
          </div>

          {reportSubTab === 'sales' && (
            <div
              role="group"
              aria-label="Report date filter"
              className="inline-flex items-center gap-1 p-1 bg-white border border-[#E2D9C5] rounded-xl overflow-x-auto"
            >
              {DATE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    datePreset === preset.id
                      ? 'bg-[#1E4636] text-[#E8C33A] shadow-xs'
                      : 'text-[#1E4636] hover:bg-[#F5F0E6]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setDatePreset('custom')}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                  datePreset === 'custom'
                    ? 'bg-[#1E4636] text-[#E8C33A] shadow-xs'
                    : 'text-[#1E4636] hover:bg-[#F5F0E6]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Calendar</span>
              </button>
            </div>
          )}

          {reportSubTab === 'sales' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleExportReportCsv}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#E2D9C5] hover:bg-[#F5F0E6] text-[#1E4636] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Calendar Date Range + Hour/Time Range + Department & Staff Filter Bar */}
      {reportSubTab === 'sales' && (
        <section className="bg-white border border-[#E2D9C5] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          <div>
            <label className="font-bold text-[#1E4636] flex items-center gap-1 mb-1">
              <Calendar className="w-3.5 h-3.5 text-[#9A7412]" />
              <span>From Date</span>
            </label>
            <input
              type="date"
              value={customFromDate}
              onChange={(e) => {
                setCustomFromDate(e.target.value);
                setDatePreset('custom');
              }}
              className="w-full min-h-[36px] px-2.5 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-semibold text-[#111A16]"
            />
          </div>
          <div>
            <label className="font-bold text-[#1E4636] flex items-center gap-1 mb-1">
              <Calendar className="w-3.5 h-3.5 text-[#9A7412]" />
              <span>To Date</span>
            </label>
            <input
              type="date"
              value={customToDate}
              onChange={(e) => {
                setCustomToDate(e.target.value);
                setDatePreset('custom');
              }}
              className="w-full min-h-[36px] px-2.5 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-semibold text-[#111A16]"
            />
          </div>
          <div>
            <label className="font-bold text-[#1E4636] flex items-center gap-1 mb-1">
              <Clock className="w-3.5 h-3.5 text-[#9A7412]" />
              <span>From Time</span>
            </label>
            <input
              type="time"
              value={fromTime}
              onChange={(e) => setFromTime(e.target.value || '00:00')}
              className="w-full min-h-[36px] px-2.5 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-mono font-semibold text-[#111A16]"
            />
          </div>
          <div>
            <label className="font-bold text-[#1E4636] flex items-center gap-1 mb-1">
              <Clock className="w-3.5 h-3.5 text-[#9A7412]" />
              <span>To Time</span>
            </label>
            <input
              type="time"
              value={toTime}
              onChange={(e) => setToTime(e.target.value || '23:59')}
              className="w-full min-h-[36px] px-2.5 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-mono font-semibold text-[#111A16]"
            />
          </div>
          <div>
            <label className="block font-bold text-[#1E4636] mb-1">Department</label>
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value as 'all' | CashUpDepartment)}
              className="w-full min-h-[36px] px-2.5 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-semibold text-[#111A16]"
            >
              <option value="all">All Departments</option>
              <option value="cashier">Cashier Till</option>
              <option value="waiter">Waiter Station</option>
              <option value="barman">Barman Counter</option>
              <option value="rooms">Reception &amp; Rooms</option>
              <option value="gate">Gate &amp; Entrance</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-[#1E4636] mb-1">Staff Member</label>
            <select
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              className="w-full min-h-[36px] px-2.5 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-semibold text-[#111A16]"
            >
              <option value="all">All Staff</option>
              {staffList.map((st) => (
                <option key={st.id} value={st.name}>
                  {st.name} ({st.role})
                </option>
              ))}
            </select>
          </div>
        </section>
      )}

      {reportSubTab === 'cashup' && canViewCashUp && (
        <div className="space-y-3">
          <div className={!canOperateCashUp ? 'opacity-90 space-y-3' : 'space-y-3'}>
            <DepartmentCashUpCenter
              staffList={staffList}
              openTabs={orders.filter((o) => o.status === 'Preparing' || (o.isOpenTab && !o.tabSettled))}
              todayOrders={orders}
              rooms={rooms}
              onHandoverTabs={(ids, toName, note) => {
                if (!canOperateCashUp) {
                  onBlockedCashUp?.();
                  return;
                }
                onHandoverTabs?.(ids, toName, note);
              }}
              onAddStaff={onAddStaff}
              isAdmin={isAdmin}
              currentStaffName={currentStaffName}
              cashUpRecords={cashUpRecords}
              lockedDays={lockedDays}
              onSaveCashUpRecord={(rec) => {
                if (!canOperateCashUp) {
                  onBlockedCashUp?.();
                  return;
                }
                onSaveCashUpRecord?.(rec);
              }}
              onLockDay={(lock) => {
                if (!canOperateCashUp) {
                  onBlockedCashUp?.();
                  return;
                }
                onLockDay?.(lock);
              }}
            />
          </div>
        </div>
      )}

      {reportSubTab === 'sales' && (
        <div className="space-y-6">

      {/* 4-Column KPI Strip */}
      <section
        aria-label="Key financial and stock metrics"
        className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2D9C5] rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-[#E2D9C5]"
      >
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-[#4A5D54]">
            {windowInfo.label} (Excl. Tips)
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#9A7412] tabular-nums">
            {formatRand(salesAndTipsReport.totalSalesExclTip)}
          </p>
          <p className="mt-1 text-xs text-[#4A5D54] tabular-nums">
            Incl. {formatRand(totalTax)} VAT · Tips sep. {formatRand(totalTipsInPeriod)}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-[#4A5D54]">Number of Orders</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#1E4636] tabular-nums">
            {activeOrders.length}
          </p>
          <p className="mt-1 text-xs text-[#4A5D54] tabular-nums">
            Avg {formatRand(avgTicket)}
            {voidedCount > 0 ? ` · ${voidedCount} voided` : ''}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-[#4A5D54]">
            GRV / Supplier Costs
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#111A16] tabular-nums">
            {formatRand(totalGrvCost)}
          </p>
          <p className="mt-1 text-xs text-[#4A5D54] tabular-nums">
            {grvsInPeriod.length} {grvsInPeriod.length === 1 ? 'GRV' : 'GRVs'}{' '}
            received
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-[#4A5D54]">Low Stock Items</p>
          <p
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              lowStockItems.length > 0 ? 'text-red-700' : 'text-[#1E4636]'
            }`}
          >
            {lowStockItems.length}
          </p>
          <p className="mt-1 text-xs text-[#4A5D54] tabular-nums">
            Out of {ingredients.length} tracked products
          </p>
        </div>
      </section>

      {/* Primary Chart: Sales vs GRV / Supplier Costs Over Selected Period */}
      <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#1E4636] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#9A7412]" />
              Sales vs GRV Supplier Costs
            </h2>
            <p className="text-xs text-[#4A5D54] mt-0.5 tabular-nums">
              {activeBucket
                ? `${activeBucket.label}: Sales ${formatRand(activeBucket.sales)} (${activeBucket.orderCount} orders) · GRV Cost ${formatRand(activeBucket.costs)}`
                : `Comparison across ${windowInfo.rangeText} — hover or tap a bar for exact Rand values`}
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs font-medium text-[#111A16] shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-3 rounded-xs bg-[#1E4636] inline-block"
                aria-hidden="true"
              />
              Sales (R)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-3 rounded-xs bg-[#D4AF37] inline-block"
                aria-hidden="true"
              />
              GRV Costs (R)
            </span>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <div className="min-w-[540px]">
            <svg
              viewBox="0 0 760 220"
              className="w-full h-56 select-none"
              role="img"
              aria-label="Bar chart comparing sales revenue and GRV supplier costs"
            >
              {/* Horizontal Gridlines & Y-Axis Labels */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 180 - ratio * 150;
                const val = maxTrendValue * ratio;
                return (
                  <g key={ratio}>
                    <line
                      x1="56"
                      y1={y}
                      x2="744"
                      y2={y}
                      stroke="#EFE8DA"
                      strokeWidth="1"
                    />
                    <text
                      x="48"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-[#4A5D54] text-[10px] font-mono"
                    >
                      {formatCompactRand(val)}
                    </text>
                  </g>
                );
              })}

              {/* Grouped Bars */}
              {trendBuckets.map((bucket, idx) => {
                const plotWidth = 684;
                const slotWidth = plotWidth / trendBuckets.length;
                const xStart = 58 + idx * slotWidth;
                const isDense = trendBuckets.length > 14;
                const barWidth = isDense
                  ? Math.max(3, Math.floor((slotWidth - 4) / 2))
                  : Math.min(24, Math.floor((slotWidth - 14) / 2));
                const pairGap = isDense ? 1 : 3;
                const pairTotalWidth = barWidth * 2 + pairGap;
                const pairX = xStart + (slotWidth - pairTotalWidth) / 2;

                const salesHeight =
                  bucket.sales > 0
                    ? Math.max(3, (bucket.sales / maxTrendValue) * 150)
                    : 0;
                const costHeight =
                  bucket.costs > 0
                    ? Math.max(3, (bucket.costs / maxTrendValue) * 150)
                    : 0;
                const isActive = hoveredBucketKey === bucket.key;

                return (
                  <g
                    key={bucket.key}
                    onMouseEnter={() => setHoveredBucketKey(bucket.key)}
                    onMouseLeave={() => setHoveredBucketKey(null)}
                    onClick={() =>
                      setHoveredBucketKey((prev) =>
                        prev === bucket.key ? null : bucket.key
                      )
                    }
                    className="cursor-pointer"
                  >
                    <rect
                      x={xStart}
                      y="20"
                      width={slotWidth}
                      height="160"
                      fill={isActive ? '#FAF7F0' : 'transparent'}
                      rx="4"
                    />
                    {/* Sales Bar */}
                    <rect
                      x={pairX}
                      y={180 - salesHeight}
                      width={barWidth}
                      height={salesHeight}
                      rx={isDense ? '1' : '3'}
                      fill="#1E4636"
                    />
                    {/* GRV Cost Bar */}
                    <rect
                      x={pairX + barWidth + pairGap}
                      y={180 - costHeight}
                      width={barWidth}
                      height={costHeight}
                      rx={isDense ? '1' : '3'}
                      fill="#D4AF37"
                    />
                    {bucket.axisLabel && (
                      <text
                        x={xStart + slotWidth / 2}
                        y="202"
                        textAnchor="middle"
                        className="fill-[#4A5D54] text-[10px] font-medium"
                      >
                        {bucket.axisLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </section>

      {/* Sales per Hour Graph (Peak / Busiest Hour Highlighted) */}
      <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#1E4636] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#9A7412]" />
              Sales per Hour (Peak Hour Highlighted)
            </h2>
            <p className="text-xs text-[#4A5D54] mt-0.5 tabular-nums">
              {hoveredHour !== null
                ? `${hourlyBuckets[hoveredHour].label}: ${formatRand(hourlyBuckets[hoveredHour].sales)} (${hourlyBuckets[hoveredHour].orderCount} orders)`
                : `Hourly breakdown for ${windowInfo.rangeText} (${fromTime}–${toTime})`}
            </p>
          </div>
          {peakHourBucket ? (
            <span className="px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#C9A227] text-xs font-extrabold text-[#1E4636] shrink-0">
              Peak Hour: {peakHourBucket.label} · {formatRand(peakHourBucket.sales)} ({peakHourBucket.orderCount} orders)
            </span>
          ) : (
            <span className="text-xs text-[#4A5D54]">No sales in window yet</span>
          )}
        </div>

        <div className="w-full overflow-x-auto">
          <div className="min-w-[600px]">
            <svg viewBox="0 0 760 190" className="w-full h-48 select-none" role="img" aria-label="Sales per hour bar chart">
              {[0, 0.5, 1].map((ratio) => {
                const y = 152 - ratio * 124;
                return (
                  <g key={ratio}>
                    <line x1="50" y1={y} x2="744" y2={y} stroke="#EFE8DA" strokeWidth="1" />
                    <text x="44" y={y + 4} textAnchor="end" className="fill-[#4A5D54] text-[10px] font-mono">
                      {formatCompactRand(maxHourlySales * ratio)}
                    </text>
                  </g>
                );
              })}
              {hourlyBuckets.map((hb, idx) => {
                const plotWidth = 690;
                const slotWidth = plotWidth / 24;
                const x = 52 + idx * slotWidth;
                const barW = Math.max(10, Math.floor(slotWidth - 6));
                const h = hb.sales > 0 ? Math.max(4, (hb.sales / maxHourlySales) * 124) : 0;
                const isPeak = peakHourBucket?.hour === hb.hour;
                return (
                  <g
                    key={hb.hour}
                    onMouseEnter={() => setHoveredHour(hb.hour)}
                    onMouseLeave={() => setHoveredHour(null)}
                    className="cursor-pointer"
                  >
                    <rect x={x} y="16" width={slotWidth} height="138" fill={hoveredHour === hb.hour ? '#FAF7F0' : 'transparent'} rx="4" />
                    <rect
                      x={x + (slotWidth - barW) / 2}
                      y={152 - h}
                      width={barW}
                      height={h}
                      rx="3"
                      fill={isPeak ? '#C9A227' : '#1E4636'}
                    />
                    {idx % 2 === 0 && (
                      <text x={x + slotWidth / 2} y="172" textAnchor="middle" className={`text-[9px] font-mono ${isPeak ? 'fill-[#9A7412] font-bold' : 'fill-[#4A5D54]'}`}>
                        {hb.shortLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </section>

      {/* Sales per Day & Busiest Day / Period of Month */}
      <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#1E4636] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#9A7412]" />
              Sales per Day {dailyBuckets.isMonthContext ? '(Month Overview)' : `(${windowInfo.rangeText})`}
            </h2>
            <p className="text-xs text-[#4A5D54] mt-0.5 tabular-nums">
              {hoveredDayKey
                ? (() => {
                    const row = dailyBuckets.rows.find((r) => r.key === hoveredDayKey);
                    return row
                      ? `${row.dateLabel}: ${formatRand(row.sales)} (${row.orderCount} orders)`
                      : '';
                  })()
                : 'Daily sales comparison — busiest day highlighted in gold'}
            </p>
          </div>
          {busiestDay && (
            <span className="px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#C9A227] text-xs font-extrabold text-[#1E4636] shrink-0">
              Busiest Day: {busiestDay.dateLabel} · {formatRand(busiestDay.sales)}
            </span>
          )}
        </div>

        <div className="w-full overflow-x-auto">
          <div className="min-w-[600px]">
            <svg viewBox="0 0 760 180" className="w-full h-44 select-none" role="img" aria-label="Sales per day bar chart">
              {[0, 0.5, 1].map((ratio) => {
                const y = 142 - ratio * 116;
                return (
                  <g key={ratio}>
                    <line x1="50" y1={y} x2="744" y2={y} stroke="#EFE8DA" strokeWidth="1" />
                    <text x="44" y={y + 4} textAnchor="end" className="fill-[#4A5D54] text-[10px] font-mono">
                      {formatCompactRand(maxDailySales * ratio)}
                    </text>
                  </g>
                );
              })}
              {dailyBuckets.rows.map((db, idx) => {
                const plotWidth = 690;
                const slotWidth = plotWidth / Math.max(1, dailyBuckets.rows.length);
                const x = 52 + idx * slotWidth;
                const barW = Math.max(5, Math.min(28, Math.floor(slotWidth - 4)));
                const h = db.sales > 0 ? Math.max(4, (db.sales / maxDailySales) * 116) : 0;
                const isBest = busiestDay?.key === db.key;
                const showLabel =
                  dailyBuckets.rows.length <= 14 ||
                  idx === 0 ||
                  idx === dailyBuckets.rows.length - 1 ||
                  db.dayNum % 5 === 0;
                return (
                  <g
                    key={db.key}
                    onMouseEnter={() => setHoveredDayKey(db.key)}
                    onMouseLeave={() => setHoveredDayKey(null)}
                    className="cursor-pointer"
                  >
                    <rect x={x} y="16" width={slotWidth} height="128" fill={hoveredDayKey === db.key ? '#FAF7F0' : 'transparent'} rx="4" />
                    <rect
                      x={x + (slotWidth - barW) / 2}
                      y={142 - h}
                      width={barW}
                      height={h}
                      rx="3"
                      fill={isBest ? '#C9A227' : '#1E4636'}
                    />
                    {showLabel && (
                      <text x={x + slotWidth / 2} y="162" textAnchor="middle" className={`text-[9px] font-mono ${isBest ? 'fill-[#9A7412] font-bold' : 'fill-[#4A5D54]'}`}>
                        {db.shortLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          {monthPeriods.buckets.map((p) => {
            const isBusiestPeriod = monthPeriods.busiestId === p.id;
            return (
              <div
                key={p.id}
                className={`p-3 rounded-xl border text-xs ${
                  isBusiestPeriod
                    ? 'bg-[#FAF4E6] border-[#C9A227]'
                    : 'bg-[#FAF7F0] border-[#E2D9C5]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#1E4636]">{p.label}</span>
                  {isBusiestPeriod && (
                    <span className="px-1.5 py-0.5 rounded bg-[#C9A227] text-[#111A16] text-[10px] font-extrabold">
                      Busiest
                    </span>
                  )}
                </div>
                <p className="font-mono text-base font-extrabold text-[#9A7412] mt-1">
                  {formatRand(p.sales)}
                </p>
                <p className="text-[11px] text-[#4A5D54]">{p.orders} orders</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Department & Staff Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold text-[#1E4636]">Sales by Department</h2>
          <div className="overflow-x-auto border border-[#E2D9C5] rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF7F0] text-[#4A5D54] border-b border-[#E2D9C5]">
                <tr>
                  <th className="px-3 py-2">Department</th>
                  <th className="px-3 py-2 text-right">Orders</th>
                  <th className="px-3 py-2 text-right">Tips</th>
                  <th className="px-3 py-2 text-right">Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8DA]">
                {departmentBreakdown.map((d) => (
                  <tr key={d.dept} className="hover:bg-[#FAF7F0]">
                    <td className="px-3 py-2 font-bold text-[#111A16]">{d.label}</td>
                    <td className="px-3 py-2 text-right font-mono">{d.count}</td>
                    <td className="px-3 py-2 text-right font-mono text-[#16A34A]">{formatRand(d.tips)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-[#9A7412]">{formatRand(d.sales)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold text-[#1E4636]">Sales by Staff Member</h2>
          {staffBreakdown.length === 0 ? (
            <p className="text-xs text-[#4A5D54] py-4">No staff sales recorded in this period.</p>
          ) : (
            <div className="overflow-x-auto border border-[#E2D9C5] rounded-xl max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF7F0] text-[#4A5D54] border-b border-[#E2D9C5]">
                  <tr>
                    <th className="px-3 py-2">Staff</th>
                    <th className="px-3 py-2">Role</th>
                    <th className="px-3 py-2 text-right">Orders</th>
                    <th className="px-3 py-2 text-right">Tips</th>
                    <th className="px-3 py-2 text-right">Sales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DA]">
                  {staffBreakdown.map((s) => (
                    <tr key={s.name} className="hover:bg-[#FAF7F0]">
                      <td className="px-3 py-2 font-bold text-[#111A16]">{s.name}</td>
                      <td className="px-3 py-2 text-[#4A5D54]">{s.role}</td>
                      <td className="px-3 py-2 text-right font-mono">{s.orders}</td>
                      <td className="px-3 py-2 text-right font-mono text-[#16A34A]">{formatRand(s.tips)}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[#9A7412]">{formatRand(s.sales)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Period Activities Log */}
      <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#1E4636]">Period Activities</h2>
          <span className="text-xs text-[#4A5D54]">{periodActivities.length} recent events</span>
        </div>
        {periodActivities.length === 0 ? (
          <p className="text-xs text-[#4A5D54] py-2">No activities recorded in this period.</p>
        ) : (
          <div className="divide-y divide-[#EFE8DA] max-h-56 overflow-y-auto text-xs">
            {periodActivities.map((act) => (
              <div key={act.id} className="py-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="font-bold text-[#1E4636] mr-2">{act.type}</span>
                  <span className="text-[#4A5D54]">{act.summary}</span>
                </div>
                <div className="text-right shrink-0 flex items-center gap-3">
                  {typeof act.amount === 'number' && (
                    <span className="font-mono font-bold text-[#9A7412]">{formatRand(act.amount)}</span>
                  )}
                  <span className="font-mono text-[11px] text-[#4A5D54]">
                    {new Date(act.timeIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Middle Charts Grid: Sales by Payment Method + Sales by Category */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Sales by Payment Method */}
        <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1E4636]">
                Sales by Payment Method
              </h2>
              <p className="text-xs text-[#4A5D54]">
                Cash, Card, EFT, and SnapScan breakdown
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-[#9A7412] tabular-nums">
              {formatRand(totalSales)}
            </span>
          </div>

          <div className="space-y-4">
            {paymentBreakdown.map((row, index) => {
              const barColor =
                index === 0
                  ? '#0B3D2E'
                  : index === 1
                    ? '#C9A227'
                    : index === 2
                      ? '#16A34A'
                      : '#2563EB';
              return (
                <div key={row.method} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: barColor }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[#111A16]">
                        {row.method}
                      </span>
                      <span className="text-xs text-[#4A5D54] tabular-nums">
                        {row.count} {row.count === 1 ? 'order' : 'orders'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs text-[#4A5D54] font-mono tabular-nums">
                        {row.share.toFixed(0)}%
                      </span>
                      <span className="font-mono text-sm font-bold text-[#9A7412] tabular-nums w-24 text-right">
                        {formatRand(row.amount)}
                      </span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full bg-[#F5F0E6] rounded-md overflow-hidden">
                    <div
                      className="h-full rounded-md transition-all duration-300"
                      style={{
                        width: `${row.amount > 0 ? Math.max(3, row.share) : 0}%`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Sales by Category */}
        <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1E4636]">
                Sales by Category
              </h2>
              <p className="text-xs text-[#4A5D54]">
                Revenue share and units sold per menu category
              </p>
            </div>
            <span className="text-xs text-[#4A5D54] font-medium tabular-nums">
              {categoryBreakdown.length} categories
            </span>
          </div>

          {categoryBreakdown.length === 0 ? (
            <p className="text-xs text-[#4A5D54] py-8">
              No completed or preparing orders recorded in this date range yet.
            </p>
          ) : (
            <div className="space-y-4">
              {categoryBreakdown.map((cat, index) => {
                const barColor = index % 2 === 0 ? '#1E4636' : '#D4AF37';
                return (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-[#111A16] truncate block">
                          {cat.category}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs text-[#4A5D54] tabular-nums">
                          {cat.units} sold · {cat.share.toFixed(0)}%
                        </span>
                        <span className="font-mono text-sm font-bold text-[#9A7412] tabular-nums w-24 text-right">
                          {formatRand(cat.revenue)}
                        </span>
                      </div>
                    </div>
                    <div className="h-2.5 w-full bg-[#F5F0E6] rounded-md overflow-hidden">
                      <div
                        className="h-full rounded-md transition-all duration-300"
                        style={{
                          width: `${Math.max(4, cat.share)}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Sales by Channel / Delivery Source & Wastage Loss Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0B3D2E]">
                Sales by Order Source (In-Store vs Delivery Apps)
              </h2>
              <p className="text-xs text-[#4A5D54]">
                In-Store, Takeaway, Own Delivery, Uber Eats, Bolt Food, Mr D &amp; BNB Room Service
              </p>
            </div>
            {bestDeliveryArea && (
              <span className="px-2.5 py-1 rounded-lg bg-[#FAF4E6] border border-[#C9A227] text-[11px] font-bold text-[#0B3D2E] shrink-0">
                Top Delivery Area: {bestDeliveryArea.area} ({bestDeliveryArea.count})
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {sourceBreakdown.map((src) => (
              <div key={src.label} className="p-3 rounded-xl bg-[#FAF4E6] border border-[#E2D9C5] space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 text-[#0B3D2E]">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: src.color }} />
                    {src.label}
                  </span>
                  <span className="font-mono text-[#9A7412] tabular-nums">
                    {formatRand(src.revenue)}
                  </span>
                </div>
                <div className="h-1.5 w-full bg-white rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${src.revenue > 0 ? Math.max(5, src.share) : 0}%`, backgroundColor: src.color }}
                  />
                </div>
                <p className="text-[11px] text-[#4A5D54] tabular-nums">
                  {src.count} orders · {src.share.toFixed(0)}% of revenue
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold text-[#0B3D2E]">Kitchen Wastage Loss</h2>
          <p className="font-mono text-2xl font-extrabold text-[#B42318] tabular-nums">
            -{formatRand(totalWastageLoss)}
          </p>
          <p className="text-xs text-[#4A5D54]">
            {wastageEntries.length} wastage {wastageEntries.length === 1 ? 'entry' : 'entries'} logged from stock
          </p>
          <div className="divide-y divide-[#EFE8DA] pt-1">
            {wastageEntries.slice(0, 4).map((w) => (
              <div key={w.id} className="py-1.5 flex items-center justify-between text-xs">
                <span className="truncate text-[#0B3D2E] font-medium">{w.ingredientName} ({w.quantity}{w.unit})</span>
                <span className="font-mono font-bold text-[#B42318] shrink-0">-{formatRand(w.randLoss)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Customer Feedback, Star Ratings & Staff Tips Report */}
      <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B3D2E] flex items-center gap-2">
              <Star className="w-4 h-4 fill-[#C9A227] text-[#C9A227]" />
              Customer Feedback, Ratings &amp; Tips
            </h2>
            <p className="text-xs text-[#4A5D54]">
              1–5★ Service &amp; Food ratings synced from Till Receipts and QR Table Orders
            </p>
          </div>
          <div className="flex items-center gap-1 bg-[#F5F0E6] p-1 rounded-xl self-start sm:self-auto">
            {(
              [
                { id: 'all', label: `All (${feedbackMetrics.count})` },
                { id: 'compliments', label: `Compliments (${feedbackMetrics.compliments})` },
                { id: 'complaints', label: `Complaints (${feedbackMetrics.complaints})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFeedbackFilter(f.id)}
                className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-bold ${
                  feedbackFilter === f.id
                    ? 'bg-[#0B3D2E] text-[#C9A227]'
                    : 'text-[#0B3D2E]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#E2D9C5]">
            <p className="text-[#4A5D54] font-semibold">Avg Service Score</p>
            <p className="font-mono text-xl font-extrabold text-[#0B3D2E] mt-0.5">
              {feedbackMetrics.count > 0 ? `${feedbackMetrics.avgService.toFixed(1)} ★` : '—'}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#E2D9C5]">
            <p className="text-[#4A5D54] font-semibold">Avg Food Score</p>
            <p className="font-mono text-xl font-extrabold text-[#0B3D2E] mt-0.5">
              {feedbackMetrics.count > 0 ? `${feedbackMetrics.avgFood.toFixed(1)} ★` : '—'}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#E2D9C5]">
            <p className="text-[#4A5D54] font-semibold">Compliments vs Complaints</p>
            <p className="font-mono text-base font-extrabold mt-0.5">
              <span className="text-[#16A34A]">{feedbackMetrics.compliments} Good</span>
              {' / '}
              <span className="text-[#B42318]">{feedbackMetrics.complaints} Low</span>
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#E2D9C5]">
            <p className="text-[#4A5D54] font-semibold">Staff Tips (Period)</p>
            <p className="font-mono text-xl font-extrabold text-[#9A7412] mt-0.5">
              {formatRand(totalTipsInPeriod)}
            </p>
          </div>
        </div>

        {feedbackMetrics.filtered.length === 0 ? (
          <p className="text-xs text-[#4A5D54] py-3">
            No customer feedback entries matching this filter yet.
          </p>
        ) : (
          <div className="divide-y divide-[#EFE8DA] max-h-60 overflow-y-auto">
            {feedbackMetrics.filtered.map((fb) => (
              <div
                key={fb.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-[#0B3D2E]">
                      #{fb.orderNumber}
                    </span>
                    <span className="font-bold text-[#0B3D2E]">
                      {fb.staffName}
                      {fb.staffRole ? ` (${fb.staffRole})` : ''}
                    </span>
                    <span className="text-[#4A5D54]">· {fb.tableOrCustomer}</span>
                  </div>
                  <p className="text-[#111A16]">{fb.comment}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] font-bold">
                  <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#C9A227] text-[#0B3D2E]">
                    Service {fb.serviceRating}★
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E]">
                    Food {fb.foodRating}★
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Admin Tip Report (Separate from Store Sales) */}
      <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B3D2E] flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-[#C9A227]" />
              Staff Tips Report (Separate from Store Sales)
            </h2>
            <p className="text-xs text-[#4A5D54]">
              Breakdown by Tip Type (Cash, Card, QR, Split, Bar, Room) &amp; Server for {windowInfo.rangeText}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <div className="px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA]">
              <span className="text-[#4A5D54]">Store Sales (Excl. Tips): </span>
              <strong className="font-mono text-[#0B3D2E]">
                {formatRand(salesAndTipsReport.totalSalesExclTip)}
              </strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-[#0B3D2E] text-[#C9A227]">
              <span>Total Tips: </span>
              <strong className="font-mono">
                {formatRand(salesAndTipsReport.totalTips)}
              </strong>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          {TIP_CATEGORY_OPTIONS.map((opt) => (
            <div
              key={opt.id}
              className="p-3 rounded-xl bg-[#FAF4E6] border border-[#E2D9C5]"
            >
              <p className="text-[11px] font-semibold text-[#4A5D54]">{opt.label} Tips</p>
              <p className="font-mono text-base font-extrabold text-[#0B3D2E] tabular-nums mt-0.5">
                {formatRand(salesAndTipsReport.byCategory[opt.id])}
              </p>
            </div>
          ))}
        </div>

        {salesAndTipsReport.byServer.length === 0 ? (
          <p className="text-xs text-[#4A5D54] py-2">
            No server tips recorded in this date range yet.
          </p>
        ) : (
          <div className="overflow-x-auto border border-[#E2D9C5] rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF4E6] border-b border-[#E2D9C5] text-[11px] font-bold uppercase text-[#4A5D54]">
                <tr>
                  <th className="py-2.5 px-3">Server</th>
                  <th className="py-2.5 px-2.5 text-right">Bills</th>
                  <th className="py-2.5 px-2.5 text-right">Cash</th>
                  <th className="py-2.5 px-2.5 text-right">Card</th>
                  <th className="py-2.5 px-2.5 text-right">QR</th>
                  <th className="py-2.5 px-2.5 text-right">Bar</th>
                  <th className="py-2.5 px-2.5 text-right">Room</th>
                  <th className="py-2.5 px-2.5 text-right">Split</th>
                  <th className="py-2.5 px-3 text-right">Total Tips</th>
                  <th className="py-2.5 px-3 text-right">Sales (Excl. Tips)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8DA]">
                {salesAndTipsReport.byServer.map((srv) => (
                  <tr key={srv.serverName} className="hover:bg-[#FAF4E6]">
                    <td className="py-2.5 px-3 font-bold text-[#0B3D2E]">{srv.serverName}</td>
                    <td className="py-2.5 px-2.5 text-right font-mono">{srv.tipCount}</td>
                    <td className="py-2.5 px-2.5 text-right font-mono">{formatRand(srv.byCategory.cash)}</td>
                    <td className="py-2.5 px-2.5 text-right font-mono">{formatRand(srv.byCategory.card)}</td>
                    <td className="py-2.5 px-2.5 text-right font-mono">{formatRand(srv.byCategory.qr)}</td>
                    <td className="py-2.5 px-2.5 text-right font-mono">{formatRand(srv.byCategory.bar)}</td>
                    <td className="py-2.5 px-2.5 text-right font-mono">{formatRand(srv.byCategory.room)}</td>
                    <td className="py-2.5 px-2.5 text-right font-mono">{formatRand(srv.byCategory.split)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-extrabold text-[#16A34A]">
                      {formatRand(srv.totalTips)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#4A5D54]">
                      {formatRand(srv.salesHandled)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Bottom Analytics Grid: Best Selling Items, GRV / Supplier Costs, Low Stock Items */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Best Selling Items */}
        <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#1E4636]">
              Best Selling Items
            </h2>
            <p className="text-xs text-[#4A5D54]">
              Ranked by quantity sold in period
            </p>
          </div>

          {bestSellingItems.length === 0 ? (
            <p className="text-xs text-[#4A5D54] py-8">
              Complete orders in Cashier View to populate best selling items.
            </p>
          ) : (
            <div className="space-y-3.5">
              {bestSellingItems.map((item, idx) => {
                const pct = (item.qty / maxBestSellerQty) * 100;
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#111A16] truncate">
                          <span className="font-mono text-xs text-[#4A5D54] mr-1.5 tabular-nums">
                            {idx + 1}.
                          </span>
                          {item.name}
                        </p>
                        <p className="text-xs text-[#4A5D54] tabular-nums">
                          {item.category} · {item.qty} sold
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#9A7412] tabular-nums shrink-0">
                        {formatRand(item.revenue)}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-[#F5F0E6] rounded-md overflow-hidden">
                      <div
                        className="h-full bg-[#1E4636] rounded-md"
                        style={{ width: `${Math.max(5, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* GRV / Supplier Costs */}
        <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1E4636] flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#9A7412]" />
                GRV &amp; Supplier Costs
              </h2>
              <p className="text-xs text-[#4A5D54]">
                Goods Received Vouchers logged in period
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-[#1E4636] tabular-nums shrink-0">
              {formatRand(totalGrvCost)}
            </span>
          </div>

          {supplierCostBreakdown.length === 0 ? (
            <p className="text-xs text-[#4A5D54] py-8">
              No GRVs recorded in this date range. Log deliveries in Inventory to
              track supplier spend.
            </p>
          ) : (
            <div className="space-y-3.5">
              {supplierCostBreakdown.map((sup) => (
                <div key={sup.supplierName} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111A16] truncate">
                        {sup.supplierName}
                      </p>
                      <p className="text-xs text-[#4A5D54] tabular-nums">
                        {sup.grvCount} {sup.grvCount === 1 ? 'GRV' : 'GRVs'} ·{' '}
                        {sup.share.toFixed(0)}% of spend
                      </p>
                    </div>
                    <span className="font-mono text-sm font-bold text-[#9A7412] tabular-nums shrink-0">
                      {formatRand(sup.totalCost)}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#F5F0E6] rounded-md overflow-hidden">
                    <div
                      className="h-full bg-[#D4AF37] rounded-md"
                      style={{ width: `${Math.max(5, sup.share)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Low Stock Items */}
        <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1E4636] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#9A7412]" />
                Low Stock Items
              </h2>
              <p className="text-xs text-[#4A5D54]">
                Ingredients at or below reorder alert level
              </p>
            </div>
            <span className="font-mono text-xs font-bold text-[#4A5D54] tabular-nums shrink-0">
              {lowStockItems.length} alert{lowStockItems.length === 1 ? '' : 's'}
            </span>
          </div>

          {ingredients.length === 0 ? (
            <div className="py-6 text-xs text-[#4A5D54] flex items-center gap-2">
              <Package className="w-4 h-4 text-[#9A7412] shrink-0" />
              <span>
                Add raw products in Inventory to monitor low stock alerts.
              </span>
            </div>
          ) : lowStockItems.length === 0 ? (
            <div className="py-6 text-xs text-[#1E4636] font-medium flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>
                All {ingredients.length} raw inventory products are above
                minimum stock level.
              </span>
            </div>
          ) : (
            <div className="divide-y divide-[#EFE8DA]">
              {lowStockItems.map((ing) => {
                const supName =
                  supplierLookup.get(ing.supplierId)?.name || 'No supplier';
                const isDepleted = ing.stockQty <= 0;
                return (
                  <div
                    key={ing.id}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111A16] truncate">
                        {ing.name}
                      </p>
                      <p className="text-xs text-[#4A5D54] truncate tabular-nums">
                        {supName} · Min{' '}
                        {formatBaseQuantity(ing.lowStockThreshold, ing.baseUnit)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono text-sm font-bold tabular-nums ${
                          isDepleted ? 'text-red-700' : 'text-[#9A7412]'
                        }`}
                      >
                        {formatBaseQuantity(ing.stockQty, ing.baseUnit)}
                      </p>
                      <p className="text-[11px] font-semibold text-red-700">
                        {isDepleted ? 'Out of Stock' : 'Low Stock'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Order History Tickets for Selected Date Range */}
      <section className="bg-white border border-[#E2D9C5] rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[#E2D9C5] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#1E4636]">Order History</h2>
            <p className="text-xs text-[#4A5D54] mt-0.5 tabular-nums">
              Tickets in {windowInfo.rangeText} · Track kitchen status or reprint
              guest receipts
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F5F0E6] rounded-xl overflow-x-auto">
            {STATUS_FILTERS.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === status
                    ? 'bg-[#D4AF37] text-[#11291F] shadow-xs'
                    : 'text-[#1E4636] hover:text-[#111A16]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {filteredTickets.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#F5F0E6] border border-[#D4AF37]/50 text-[#1E4636] flex items-center justify-center mx-auto mb-3">
              <RotateCcw className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#111A16]">
              No orders in this date filter
            </p>
            <p className="mt-1 text-xs text-[#4A5D54]">
              Try switching the date filter above or place an order from Cashier
              View.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#EFE8DA]">
            {filteredTickets.map((order) => {
              const dt = new Date(order.createdAtIso);
              const dateTimeText = `${dt.toLocaleDateString('en-ZA', {
                day: 'numeric',
                month: 'short',
              })} · ${dt.toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}`;

              return (
                <div
                  key={order.id}
                  className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAF7F0] transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center flex-wrap gap-2 text-sm">
                      <span className="font-mono font-bold text-[#1E4636] tabular-nums">
                        #{order.orderNumber}
                      </span>
                      <span className="text-[#8C8577]" aria-hidden="true">
                        /
                      </span>
                      <span className="font-semibold text-[#111A16]">
                        {order.tableOrCustomer}
                      </span>
                      <span className="text-[#8C8577]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-[#4A5D54]">
                        {order.orderType}
                      </span>
                      <span className="text-[#8C8577]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-[#4A5D54] tabular-nums">
                        {dateTimeText}
                      </span>
                    </div>

                    <p className="text-xs text-[#4A5D54] truncate">
                      {order.items
                        .map((i) => `${i.quantity}x ${i.name}`)
                        .join(', ')}
                    </p>

                    <div className="flex items-center flex-wrap gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          order.status === 'Preparing'
                            ? 'text-[#9A7412]'
                            : order.status === 'Completed'
                              ? 'text-[#1E4636]'
                              : 'text-[#8C8577] line-through'
                        }`}
                      >
                        {order.status}
                      </span>
                      <span className="text-[#8C8577]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[#4A5D54]">
                        {order.paymentMethod}
                      </span>
                      <span className="text-[#8C8577]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-[10px] text-[#6B6352]">
                        {order.id}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold text-[10px] border ${
                          (order.syncStatus ?? (order.synced ? 'Synced' : 'Pending')) ===
                          'Synced'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                            : 'bg-amber-50 border-amber-300 text-amber-800'
                        }`}
                      >
                        {order.syncStatus ?? (order.synced ? 'Synced' : 'Pending')}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                    <span className="font-mono text-base font-bold text-[#9A7412] tabular-nums mr-2">
                      {formatRand(order.total)}
                    </span>

                    {order.status === 'Preparing' && (
                      <>
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(order.id, 'Completed')}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Complete
                        </button>
                        <button
                          type="button"
                          aria-label={`Void order ${order.orderNumber}`}
                          onClick={() => {
                            const canDirectVoid =
                              isAdmin ||
                              (currentStaffRole &&
                                canPerformPrivilegedAction({
                                  id: 'tmp',
                                  name: currentStaffName,
                                  role: currentStaffRole,
                                  pinHash: '',
                                  active: true,
                                }));
                            if (canDirectVoid) {
                              onUpdateStatus(order.id, 'Voided', currentStaffName);
                            } else {
                              setVoidOverrideOrder(order);
                            }
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2D9C5] hover:border-red-300 hover:bg-red-50 text-[#4A5D54] hover:text-red-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Void
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectReceipt(order)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2D9C5] bg-white hover:bg-[#F5F0E6] text-[#1E4636] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      Receipt
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
        </div>
      )}

      {voidOverrideOrder && (
        <ManagerOverrideModal
          title="Manager PIN Required to Void"
          actionLabel={`Void Order #${voidOverrideOrder.orderNumber}`}
          actionDetail={`${voidOverrideOrder.tableOrCustomer} · ${formatRandComma(voidOverrideOrder.total)}`}
          staffList={staffList}
          requireReason
          onApprove={(approver, reason) => {
            onUpdateStatus(voidOverrideOrder.id, 'Voided', approver.name, reason);
            setVoidOverrideOrder(null);
          }}
          onClose={() => setVoidOverrideOrder(null)}
        />
      )}
    </div>
  );
};
