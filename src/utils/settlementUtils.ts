import { CartItem, PosOrder, SplitBillEntry, TipCategory } from '../types/pos';

export const TIP_CATEGORY_OPTIONS: Array<{ id: TipCategory; label: string }> = [
  { id: 'cash', label: 'Cash' },
  { id: 'card', label: 'Card' },
  { id: 'qr', label: 'QR' },
  { id: 'split', label: 'Split' },
  { id: 'bar', label: 'Bar' },
  { id: 'room', label: 'Room' },
];

export function formatTipCategoryLabel(cat?: TipCategory): string {
  switch (cat) {
    case 'cash':
      return 'Cash Tip';
    case 'card':
      return 'Card Tip';
    case 'qr':
      return 'QR Tip';
    case 'split':
      return 'Split Tip';
    case 'bar':
      return 'Bar Tip';
    case 'room':
      return 'Room Tip';
    default:
      return 'Tip';
  }
}

export function resolveOrderTipCategory(order: PosOrder): TipCategory {
  if (order.tipType) return order.tipType;
  if (order.id.startsWith('qr_') || order.qrOrderMode) return 'qr';
  if (order.orderType === 'Room Service' || order.paymentMethod === 'Room Folio') {
    return 'room';
  }
  if (order.paymentMethod === 'Split' || order.settlementMode?.startsWith('split')) {
    return 'split';
  }
  if (order.paymentMethod === 'Cash') return 'cash';
  return 'card';
}

export function getOrderSalesExclTip(order: PosOrder): number {
  return Math.max(0, Number((order.total - (order.tipAmount || 0)).toFixed(2)));
}

export interface TipReportSummary {
  totalSalesExclTip: number;
  totalTips: number;
  tippedOrderCount: number;
  byCategory: Record<TipCategory, number>;
  byServer: Array<{
    serverName: string;
    totalTips: number;
    tipCount: number;
    salesHandled: number;
    byCategory: Record<TipCategory, number>;
  }>;
  salesByMethod: {
    cash: number;
    card: number;
    eft: number;
    splitCash: number;
    splitCard: number;
    room: number;
    online: number;
    openTabsUnpaid: number;
  };
}

export function summarizeSalesAndTips(orders: PosOrder[]): TipReportSummary {
  const active = orders.filter((o) => o.status !== 'Voided');
  const byCategory: Record<TipCategory, number> = {
    cash: 0,
    card: 0,
    qr: 0,
    split: 0,
    bar: 0,
    room: 0,
  };
  const serverMap = new Map<
    string,
    {
      serverName: string;
      totalTips: number;
      tipCount: number;
      salesHandled: number;
      byCategory: Record<TipCategory, number>;
    }
  >();

  const salesByMethod = {
    cash: 0,
    card: 0,
    eft: 0,
    splitCash: 0,
    splitCard: 0,
    room: 0,
    online: 0,
    openTabsUnpaid: 0,
  };

  let totalSalesExclTip = 0;
  let totalTips = 0;
  let tippedOrderCount = 0;

  active.forEach((ord) => {
    const tipAmt = Math.max(0, ord.tipAmount || 0);
    const salesAmt = getOrderSalesExclTip(ord);
    totalSalesExclTip += salesAmt;

    if (ord.isOpenTab && !ord.tabSettled) {
      salesByMethod.openTabsUnpaid += Math.max(0, (ord.balanceDue ?? ord.total) - tipAmt);
    } else if (ord.paymentMethod === 'Cash') {
      salesByMethod.cash += salesAmt;
    } else if (ord.paymentMethod === 'Card') {
      salesByMethod.card += salesAmt;
    } else if (ord.paymentMethod === 'EFT' || ord.paymentMethod === 'SnapScan') {
      salesByMethod.eft += salesAmt;
    } else if (ord.paymentMethod === 'Room Folio') {
      salesByMethod.room += salesAmt;
    } else if (ord.paymentMethod === 'Already Paid Online') {
      salesByMethod.online += salesAmt;
    } else if (ord.paymentMethod === 'Split') {
      const cashPart = Math.max(0, ord.splitCashAmount ?? salesAmt / 2);
      const cardPart = Math.max(0, ord.splitCardAmount ?? Math.max(0, salesAmt - cashPart));
      salesByMethod.splitCash += cashPart;
      salesByMethod.splitCard += cardPart;
    }

    const serverKey = (ord.tipRecipient || ord.waiterName || ord.cashierName || 'Staff').trim();
    const existingServer = serverMap.get(serverKey.toLowerCase()) || {
      serverName: serverKey,
      totalTips: 0,
      tipCount: 0,
      salesHandled: 0,
      byCategory: { cash: 0, card: 0, qr: 0, split: 0, bar: 0, room: 0 },
    };
    existingServer.salesHandled += salesAmt;

    if (tipAmt > 0) {
      const cat = resolveOrderTipCategory(ord);
      totalTips += tipAmt;
      tippedOrderCount += 1;
      byCategory[cat] += tipAmt;
      existingServer.totalTips += tipAmt;
      existingServer.tipCount += 1;
      existingServer.byCategory[cat] += tipAmt;
    }

    serverMap.set(serverKey.toLowerCase(), existingServer);
  });

  return {
    totalSalesExclTip: Number(totalSalesExclTip.toFixed(2)),
    totalTips: Number(totalTips.toFixed(2)),
    tippedOrderCount,
    byCategory,
    byServer: Array.from(serverMap.values()).sort(
      (a, b) => b.totalTips - a.totalTips || b.salesHandled - a.salesHandled
    ),
    salesByMethod,
  };
}

export function buildEqualSplits(
  totalAmount: number,
  peopleCount: number,
  tipPerPerson = 0
): SplitBillEntry[] {
  const count = Math.max(2, Math.min(12, Math.round(peopleCount)));
  const baseShare = Number((totalAmount / count).toFixed(2));
  const entries: SplitBillEntry[] = [];
  let running = 0;

  for (let i = 0; i < count; i++) {
    const share =
      i === count - 1
        ? Number(Math.max(0, totalAmount - running).toFixed(2))
        : baseShare;
    running += share;
    entries.push({
      id: `sp_${i + 1}`,
      label: `Guest ${i + 1}`,
      amount: share,
      tipAmount: tipPerPerson > 0 ? Number((tipPerPerson / count).toFixed(2)) : 0,
      method: 'Pending',
      paid: false,
    });
  }
  return entries;
}

export function buildByItemSplits(
  items: CartItem[],
  assignments: Record<string, string>,
  guestLabels: string[]
): SplitBillEntry[] {
  const activeLabels = guestLabels.length > 0 ? guestLabels : ['Guest 1', 'Guest 2'];
  const totals = new Map<string, { amount: number; items: string[] }>();
  activeLabels.forEach((lbl) => totals.set(lbl, { amount: 0, items: [] }));

  items.forEach((item) => {
    const key = item.productId;
    const assigned = assignments[key] || activeLabels[0];
    const entry = totals.get(assigned) || { amount: 0, items: [] };
    entry.amount = Number((entry.amount + item.price * item.quantity).toFixed(2));
    entry.items.push(`${item.quantity}x ${item.name}`);
    totals.set(assigned, entry);
  });

  return Array.from(totals.entries())
    .filter(([, data]) => data.amount > 0 || activeLabels.length <= 2)
    .map(([label, data], idx) => ({
      id: `sp_item_${idx + 1}`,
      label,
      amount: data.amount,
      tipAmount: 0,
      method: 'Pending',
      paid: false,
      itemNames: data.items,
    }));
}

export function summarizeSplits(entries: SplitBillEntry[] | undefined, totalBill: number) {
  if (!entries || entries.length === 0) {
    return {
      paidTotal: 0,
      owesTotal: totalBill,
      paidList: [] as SplitBillEntry[],
      owesList: [] as SplitBillEntry[],
    };
  }
  const paidList = entries.filter((e) => e.paid);
  const owesList = entries.filter((e) => !e.paid);
  const paidTotal = Number(
    paidList.reduce((s, e) => s + e.amount + (e.tipAmount || 0), 0).toFixed(2)
  );
  const owesTotal = Number(
    Math.max(
      0,
      owesList.reduce((s, e) => s + e.amount + (e.tipAmount || 0), 0)
    ).toFixed(2)
  );
  return { paidTotal, owesTotal, paidList, owesList };
}

export function getAutoSpecialBanner(now: Date = new Date()): {
  title: string;
  subtitle: string;
  badge: string;
} {
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const mmdd = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const dow = now.getDay(); // 0=Sun, 5=Fri, 6=Sat
  const hour = now.getHours();

  // South African public & hospitality holiday calendar highlights
  const holidayMap: Record<string, { title: string; subtitle: string; badge: string }> = {
    '01-01': {
      title: "New Year's Day Summerstrand Brunch",
      subtitle: 'Bottomless filter coffee & coastal breakfast plates served fresh today.',
      badge: "New Year's Special",
    },
    '02-14': {
      title: "Valentine's Oceanview Dinner",
      subtitle: 'Steak & Kingklip platters for two with complimentary dessert pairing.',
      badge: "Valentine's Day",
    },
    '03-21': {
      title: 'Human Rights Day Braai Gathering',
      subtitle: 'Full Karoo lamb & boerewors braai boards straight from the flames.',
      badge: 'Public Holiday',
    },
    '04-27': {
      title: 'Freedom Day Coastal Braai',
      subtitle: 'Celebrate with Summerbreeze signature steaks, pap & sheba sauce.',
      badge: 'Freedom Day',
    },
    '06-16': {
      title: 'Youth Day Burger & Shake Feast',
      subtitle: 'Flame-grilled beef burgers with crisp chips and craft milkshakes.',
      badge: 'Youth Day',
    },
    '08-09': {
      title: "Women's Day High Tea & Sea Breeze Lunch",
      subtitle: 'Complimentary Rooibos & dessert spotlight for every table booking.',
      badge: "Women's Day",
    },
    '09-24': {
      title: 'Heritage Day · National Braai Day',
      subtitle: 'Double-grilled braai platters, chakalaka & ice-cold local drafts!',
      badge: 'Braai Day',
    },
    '12-16': {
      title: 'Day of Reconciliation Coastal Feast',
      subtitle: 'Fresh Gqeberha hake, calamari & sunset patio drinks.',
      badge: 'Summer Holiday',
    },
    '12-25': {
      title: 'Christmas Day Summerbreeze Feast',
      subtitle: 'Festive roast platters, seafood grills & warm pudding specials.',
      badge: 'Christmas Special',
    },
    '12-26': {
      title: 'Day of Goodwill Beachfront Special',
      subtitle: 'Lazy coastal brunch and afternoon braai platters all day.',
      badge: 'Festive Week',
    },
    '12-31': {
      title: "New Year's Eve Sunset & Grill Countdown",
      subtitle: 'Cocktails, tapas & prime grill platters to ring in the new year.',
      badge: "New Year's Eve",
    },
  };

  if (holidayMap[mmdd]) return holidayMap[mmdd];

  // Time-of-day + Day-of-week automatic restaurant moment
  if (hour >= 6 && hour < 11) {
    return {
      title:
        dow === 0 || dow === 6
          ? 'Weekend Coastal Breakfast & Coffee'
          : 'Morning Summerstrand Breakfast',
      subtitle:
        'Freshly brewed espresso, eggs & bacon platters made hot to order before 11:00.',
      badge: 'Morning Moment',
    };
  }
  if (hour >= 11 && hour < 15) {
    return {
      title:
        dow === 5
          ? 'Friday Seafood & Grill Lunch'
          : dow === 0
            ? 'Sunday Family Roast & Braai Lunch'
            : 'Midday Oceanfront Lunch Menu',
      subtitle:
        'Crispy Gqeberha hake, flame-grilled burgers & cold drinks served fast to your table.',
      badge: 'Lunch Special',
    };
  }
  if (hour >= 15 && hour < 18) {
    return {
      title: 'Summerstrand Sunset Hour',
      subtitle:
        'Cocktails, wood-fired pizzas & shareable platters as the sea breeze rolls in.',
      badge: 'Sunset Moment',
    };
  }
  if (dow === 5 || dow === 6) {
    return {
      title: 'Weekend Braai & Grill Evening',
      subtitle:
        'Prime steaks, seafood platters & signature cocktails straight from the kitchen & bar.',
      badge: 'Weekend Dinner',
    };
  }
  return {
    title: 'Evening Summerbreeze Grill & Kitchen',
    subtitle:
      'Tap any dish photo below to inspect ingredients, cooking time & double-cheese options.',
    badge: 'Dinner Service',
  };
}
