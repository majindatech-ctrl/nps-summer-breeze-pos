import React, { useMemo, useState } from 'react';
import {
  Bike,
  Car,
  Check,
  Clock,
  Eye,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  Send,
  Smartphone,
  TrendingUp,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import {
  DeliveryStage,
  DriverInfo,
  OrderType,
  PaymentMethod,
  PosOrder,
  Product,
} from '../types/pos';
import { DELIVERY_ZONES } from '../data/defaultDeliveries';
import { isDrinkProduct } from '../utils/menuClassification';
import {
  calculateQueueEstimatedMinutes,
  formatOptionsLabel,
  getQuickChoicesForProduct,
  ORDER_QUICK_CHOICES,
} from '../utils/orderPreferences';
import { computeInclusiveVat, formatRandComma } from '../utils/rand';

interface DeliveryViewProps {
  orders: PosOrder[];
  products: Product[];
  drivers: DriverInfo[];
  assignedDriverOnly?: boolean;
  loggedInDriverName?: string;
  onUpdateDeliveryStage: (orderId: string, stage: DeliveryStage) => void;
  onAssignDriver: (orderId: string, driver: DriverInfo) => void;
  onCreateDeliveryOrder: (order: Omit<PosOrder, 'id' | 'orderNumber' | 'createdAtIso'>) => void;
  onUpdateOrderEta?: (orderId: string, etaMinutes: number) => void;
}

const SOURCE_STYLE: Record<
  string,
  { label: string; badgeBg: string; headerBg: string; text: string }
> = {
  'In-Store': {
    label: 'In-Store',
    badgeBg: 'bg-[#16A34A] text-white',
    headerBg: 'bg-[#16A34A] text-white',
    text: 'text-[#16A34A]',
  },
  'Uber Eats': {
    label: 'Uber Eats',
    badgeBg: 'bg-[#EA580C] text-white',
    headerBg: 'bg-[#EA580C] text-white',
    text: 'text-[#EA580C]',
  },
  'Bolt Food': {
    label: 'Bolt Food',
    badgeBg: 'bg-[#111827] text-[#F5EEDD]',
    headerBg: 'bg-[#111827] text-[#F5EEDD]',
    text: 'text-[#111827]',
  },
  'Own Delivery': {
    label: 'Own Delivery',
    badgeBg: 'bg-[#2563EB] text-white',
    headerBg: 'bg-[#2563EB] text-white',
    text: 'text-[#2563EB]',
  },
  'Mr D': {
    label: 'Mr D Food',
    badgeBg: 'bg-[#DC2626] text-white',
    headerBg: 'bg-[#DC2626] text-white',
    text: 'text-[#DC2626]',
  },
  Takeaway: {
    label: 'Takeaway',
    badgeBg: 'bg-[#C9A227] text-[#0B3D2E]',
    headerBg: 'bg-[#C9A227] text-[#0B3D2E]',
    text: 'text-[#9F7C17]',
  },
};

const DELIVERY_STAGES: DeliveryStage[] = [
  'New',
  'Preparing',
  'Ready',
  'Out for Delivery',
  'Delivered',
];

const SOURCE_FILTERS: Array<'All Delivery' | OrderType> = [
  'All Delivery',
  'Own Delivery',
  'Uber Eats',
  'Bolt Food',
  'Mr D',
];

export const DeliveryView: React.FC<DeliveryViewProps> = ({
  orders,
  products,
  drivers,
  assignedDriverOnly = false,
  loggedInDriverName = '',
  onUpdateDeliveryStage,
  onAssignDriver,
  onCreateDeliveryOrder,
  onUpdateOrderEta,
}) => {
  const [sourceFilter, setSourceFilter] = useState<'All Delivery' | OrderType>('All Delivery');
  const [driverPhoneMode, setDriverPhoneMode] = useState(assignedDriverOnly);
  const [driverModalOrderId, setDriverModalOrderId] = useState<string | null>(null);
  const [driverName, setDriverName] = useState('');
  const [driverVehicle, setDriverVehicle] = useState<'Bike' | 'Car'>('Bike');
  const [driverPhone, setDriverPhone] = useState('');

  const [trackingOrder, setTrackingOrder] = useState<PosOrder | null>(null);
  const [slipOrder, setSlipOrder] = useState<PosOrder | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  // Quick New Delivery Modal
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [newSource, setNewSource] = useState<OrderType>('Own Delivery');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newZoneId, setNewZoneId] = useState<string>('hartenbos');
  const [newAppFee, setNewAppFee] = useState('32');
  const [newPayment, setNewPayment] = useState<PaymentMethod>('Card');
  const [newProductId, setNewProductId] = useState<string>(products[0]?.id ?? '');
  const [newQty, setNewQty] = useState('1');
  const [newItemQuickChoices, setNewItemQuickChoices] = useState<string[]>([]);
  const [newItemNote, setNewItemNote] = useState('');
  const [newOrderQuickChoices, setNewOrderQuickChoices] = useState<string[]>([]);
  const [newOrderNote, setNewOrderNote] = useState('');
  const [newManualEta, setNewManualEta] = useState<number | null>(null);
  const [newReviewMode, setNewReviewMode] = useState(false);

  const liveTrackingOrder = trackingOrder
    ? orders.find((o) => o.id === trackingOrder.id) ?? trackingOrder
    : null;
  const liveSlipOrder = slipOrder
    ? orders.find((o) => o.id === slipOrder.id) ?? slipOrder
    : null;

  const selectedNewProduct = useMemo(
    () => products.find((p) => p.id === newProductId) ?? products[0],
    [products, newProductId]
  );

  const newItemChoicesConfig = useMemo(
    () =>
      selectedNewProduct
        ? getQuickChoicesForProduct(selectedNewProduct.category, selectedNewProduct.name)
        : { secondaryChoices: [] },
    [selectedNewProduct]
  );

  const parsedNewQty = Math.max(1, parseInt(newQty, 10) || 1);
  const computedNewEta = useMemo(
    () =>
      calculateQueueEstimatedMinutes({
        items: selectedNewProduct
          ? [
              {
                productId: selectedNewProduct.id,
                baseProductId: selectedNewProduct.id,
                quantity: parsedNewQty,
              },
            ]
          : [],
        products,
        activeOrders: orders,
        orderType: newSource,
      }),
    [selectedNewProduct, parsedNewQty, products, orders, newSource]
  );
  const effectiveNewEta = newManualEta ?? computedNewEta;

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((curr) => (curr === msg ? '' : curr)), 3500);
  };

  const deliveryOrders = useMemo(
    () =>
      orders.filter((o) => {
        if (!['Own Delivery', 'Uber Eats', 'Bolt Food', 'Mr D'].includes(o.orderType)) {
          return false;
        }
        if (assignedDriverOnly) {
          if (!o.driver) return false;
          const driverMatch = loggedInDriverName.trim().toLowerCase();
          if (!driverMatch) return false;
          return (
            o.driver.name.trim().toLowerCase() === driverMatch ||
            (driverMatch === 'driver' && o.driver.id === 'drv_driver')
          );
        }
        return true;
      }),
    [assignedDriverOnly, loggedInDriverName, orders]
  );

  const visibleDeliveries = useMemo(() => {
    const base =
      sourceFilter === 'All Delivery'
        ? deliveryOrders
        : deliveryOrders.filter((o) => o.orderType === sourceFilter);
    if (driverPhoneMode) {
      return base.filter(
        (o) =>
          o.deliveryStatus === 'Ready' ||
          o.deliveryStatus === 'Out for Delivery' ||
          o.deliveryStatus === 'Preparing'
      );
    }
    return base;
  }, [deliveryOrders, sourceFilter, driverPhoneMode]);

  // Reports: Sales per source & Best Delivery Area
  const sourceBreakdown = useMemo(() => {
    const sources: Array<{ key: string; label: string; colorClass: string }> = [
      { key: 'In-Store', label: 'In-Store', colorClass: 'bg-[#16A34A]' },
      { key: 'Uber Eats', label: 'Uber Eats', colorClass: 'bg-[#EA580C]' },
      { key: 'Bolt Food', label: 'Bolt Food', colorClass: 'bg-[#111827]' },
      { key: 'Own Delivery', label: 'Own Delivery', colorClass: 'bg-[#2563EB]' },
      { key: 'Mr D', label: 'Mr D Food', colorClass: 'bg-[#DC2626]' },
    ];
    return sources.map((s) => {
      const matching = orders.filter((o) => {
        if (o.status === 'Voided' || o.deliveryStatus === 'Rejected') return false;
        if (s.key === 'In-Store') {
          return o.orderType === 'In-Store' || o.orderType === 'Dine-In' || o.orderType === 'Patio';
        }
        return o.orderType === s.key;
      });
      const total = matching.reduce((sum, o) => sum + o.total, 0);
      return { ...s, count: matching.length, total };
    });
  }, [orders]);

  const bestAreaStats = useMemo(() => {
    const areaMap = new Map<string, { area: string; orders: number; total: number }>();
    deliveryOrders.forEach((o) => {
      if (o.deliveryStatus === 'Rejected') return;
      const area = (o.deliveryArea || 'Summerstrand').trim();
      const curr = areaMap.get(area) || { area, orders: 0, total: 0 };
      curr.orders += 1;
      curr.total += o.total;
      areaMap.set(area, curr);
    });
    return Array.from(areaMap.values()).sort((a, b) => b.total - a.total);
  }, [deliveryOrders]);

  const simulateIncoming = (source: 'Uber Eats' | 'Bolt Food' | 'Own Delivery' | 'Mr D') => {
    const pick1 = products[0] ?? {
      id: 'wagyu-smash',
      name: 'Summerbreeze Wagyu Smash',
      price: 155,
    };
    const pick2 = products[9] ?? {
      id: 'rooibos-tea',
      name: 'Cederberg Rooibos Iced Tea',
      price: 38,
    };
    const zone =
      source === 'Own Delivery'
        ? Math.random() > 0.5
          ? DELIVERY_ZONES[1]
          : DELIVERY_ZONES[2]
        : null;
    const fee = zone ? zone.fee : source === 'Uber Eats' ? 35 : source === 'Bolt Food' ? 28 : 30;
    const subtotal = pick1.price + pick2.price;
    const total = subtotal + fee;
    const sampleNames = ['Thabo N.', 'Annelize P.', 'Kevin M.', 'Sasha R.'];
    const guest = sampleNames[Math.floor(Math.random() * sampleNames.length)];

    const simItems = [
      { productId: pick1.id, name: pick1.name, price: pick1.price, quantity: 1 },
      { productId: pick2.id, name: pick2.name, price: pick2.price, quantity: 1, quickChoices: ['With Ice'], optionsLabel: 'With Ice' },
    ];
    const simEta = calculateQueueEstimatedMinutes({
      items: simItems,
      products,
      activeOrders: orders,
      orderType: source,
    });

    onCreateDeliveryOrder({
      tableOrCustomer: `${source} · ${guest}`,
      orderType: source,
      paymentMethod: source === 'Own Delivery' ? 'Card' : 'Already Paid Online',
      status: 'Preparing',
      items: simItems,
      subtotal,
      discount: 0,
      tax: computeInclusiveVat(total),
      total,
      deliveryFee: fee,
      appFee: source === 'Own Delivery' ? undefined : fee,
      customerName: guest,
      customerPhone: '082 554 9812',
      deliveryAddress:
        zone?.id === 'mossel_bay'
          ? '14 Marsh Street, Mossel Bay'
          : zone?.id === 'hartenbos'
            ? '41 Kaap de Goede Hoop, Hartenbos'
            : '19 Marine Drive, Summerstrand, Gqeberha',
      deliveryArea: zone ? zone.label.replace(' Zone', '') : 'Summerstrand',
      deliveryStatus: 'New',
      etaMinutes: simEta,
      estimatedMinutes: simEta,
      sentToKitchen: true,
      sentToBar: true,
      sentAtIso: new Date().toISOString(),
      notes: 'Fresh incoming order from ' + source,
    });
    showToast(`New ${source} order arrived (Est. ~${simEta} mins)!`);
  };

  const openDriverModal = (order: PosOrder) => {
    setDriverModalOrderId(order.id);
    if (order.driver) {
      setDriverName(order.driver.name);
      setDriverVehicle(order.driver.vehicle);
      setDriverPhone(order.driver.phone);
    } else if (drivers[0]) {
      setDriverName(drivers[0].name);
      setDriverVehicle(drivers[0].vehicle);
      setDriverPhone(drivers[0].phone);
    } else {
      setDriverName('');
      setDriverVehicle('Bike');
      setDriverPhone('');
    }
  };

  const handleSaveDriver = (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverModalOrderId || !driverName.trim()) return;
    onAssignDriver(driverModalOrderId, {
      name: driverName.trim(),
      vehicle: driverVehicle,
      phone: driverPhone.trim() || '082 000 0000',
    });
    setDriverModalOrderId(null);
    showToast(`Driver ${driverName.trim()} assigned.`);
  };

  const handleSendWhatsApp = (order: PosOrder) => {
    const guest = order.customerName || order.tableOrCustomer;
    const eta = order.estimatedMinutes ?? order.etaMinutes ?? 20;
    const statusText = order.deliveryStatus || order.status;
    const text = `Hi ${guest}, your NPS SUMMERBREEZE order #${order.orderNumber} is ${statusText} (Est. Ready/Delivery: ~${eta} mins)!`;
    const cleanPhone = (order.customerPhone || '').replace(/\D/g, '');
    const waPhone = cleanPhone.startsWith('0') ? `27${cleanPhone.slice(1)}` : cleanPhone;
    showToast(`WhatsApp ready: "${text}"`);
    if (waPhone && typeof window !== 'undefined') {
      const a = document.createElement('a');
      a.href = `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    }
  };

  const resetNewOrderModal = () => {
    setNewOrderOpen(false);
    setNewName('');
    setNewPhone('');
    setNewAddress('');
    setNewQty('1');
    setNewItemQuickChoices([]);
    setNewItemNote('');
    setNewOrderQuickChoices([]);
    setNewOrderNote('');
    setNewManualEta(null);
    setNewReviewMode(false);
  };

  const handleCreateManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReviewMode) {
      setNewReviewMode(true);
      return;
    }
    const dish = selectedNewProduct;
    if (!dish) return;
    const zone = DELIVERY_ZONES.find((z) => z.id === newZoneId) ?? DELIVERY_ZONES[1];
    const isOwn = newSource === 'Own Delivery';
    const fee = isOwn ? zone.fee : Math.max(0, parseFloat(newAppFee) || 0);
    const subtotal = Number((dish.price * parsedNewQty).toFixed(2));
    const total = Number((subtotal + fee).toFixed(2));
    const optLabel = formatOptionsLabel(newItemQuickChoices, newItemNote);
    const dishIsDrink = isDrinkProduct(dish);

    onCreateDeliveryOrder({
      tableOrCustomer: `${newSource} · ${newName.trim() || 'Guest'}`,
      orderType: newSource,
      paymentMethod: newPayment,
      status: 'Preparing',
      items: [
        {
          productId: dish.id,
          baseProductId: dish.id,
          name: dish.name,
          price: dish.price,
          quantity: parsedNewQty,
          quickChoices: newItemQuickChoices.length > 0 ? newItemQuickChoices : undefined,
          itemNote: newItemNote.trim() || undefined,
          optionsLabel: optLabel,
        },
      ],
      subtotal,
      discount: 0,
      tax: computeInclusiveVat(total),
      total,
      deliveryFee: fee,
      appFee: isOwn ? undefined : fee,
      customerName: newName.trim() || 'Delivery Guest',
      customerPhone: newPhone.trim() || '082 000 0000',
      deliveryAddress: newAddress.trim() || 'Summerstrand, Gqeberha',
      deliveryArea: isOwn ? zone.label.replace(' Zone', '') : 'Summerstrand',
      deliveryStatus: 'New',
      etaMinutes: effectiveNewEta,
      estimatedMinutes: effectiveNewEta,
      sentToKitchen: !dishIsDrink,
      sentToBar: dishIsDrink,
      sentAtIso: new Date().toISOString(),
      orderQuickChoices: newOrderQuickChoices.length > 0 ? newOrderQuickChoices : undefined,
      notes: newOrderNote.trim(),
    });
    resetNewOrderModal();
    showToast(`${newSource} order sent to ${dishIsDrink ? 'Bar' : 'Kitchen'} (Est. ~${effectiveNewEta}m).`);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Header Toolbar */}
      <div className="bg-[#F5EEDD] border border-[#C9A227]/60 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#0B3D2E]">
              {assignedDriverOnly
                ? `My Assigned Deliveries · ${loggedInDriverName || 'Driver'}`
                : 'Delivery & App Orders Dispatch'}
            </h1>
            <p className="text-xs text-[#4A5D54]">
              {assignedDriverOnly
                ? 'View your assigned delivery stops, navigate to address, and mark Delivered.'
                : 'Own Delivery (Hartenbos R30 · Mossel Bay R50), Uber Eats, Bolt Food & Mr D Food.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!assignedDriverOnly && (
            <>
              <button
                type="button"
                onClick={() => simulateIncoming('Uber Eats')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold whitespace-nowrap"
              >
                + Simulate Uber Eats
              </button>
              <button
                type="button"
                onClick={() => simulateIncoming('Bolt Food')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#111827] hover:bg-black text-[#F5EEDD] text-xs font-bold whitespace-nowrap"
              >
                + Simulate Bolt Food
              </button>
              <button
                type="button"
                onClick={() => setNewOrderOpen(true)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New Delivery Order
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setDriverPhoneMode((v) => !v)}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              driverPhoneMode
                ? 'bg-[#C9A227] border-[#0B3D2E] text-[#0B3D2E]'
                : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            {driverPhoneMode ? 'Active Stops Only' : 'All Statuses'}
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="bg-[#C9A227] text-[#0B3D2E] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between shadow-xs">
          <span>{toastMsg}</span>
          <button type="button" onClick={() => setToastMsg('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sales by Source + Best Delivery Area KPIs (Dispatch/Cashier/Admin only) */}
      {!assignedDriverOnly && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-8 bg-[#F5EEDD] border border-[#D4C8AA] rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[#0B3D2E] inline-flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#9F7C17]" />
                Sales by Source (In-Store vs Uber Eats vs Bolt vs Own Delivery)
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {sourceBreakdown.map((src) => (
                <div
                  key={src.key}
                  className="bg-white border border-[#D4C8AA] rounded-xl p-3 space-y-1"
                >
                  <div className="flex items-center gap-1.5">
                    <span className={`w-2.5 h-2.5 rounded-full ${src.colorClass}`} />
                    <span className="text-[11px] font-bold text-[#0B3D2E] truncate">
                      {src.label}
                    </span>
                  </div>
                  <p className="font-mono text-sm font-extrabold text-[#0B3D2E] tabular-nums">
                    {formatRandComma(src.total)}
                  </p>
                  <p className="text-[11px] text-[#4A5D54] tabular-nums">
                    {src.count} {src.count === 1 ? 'order' : 'orders'}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="xl:col-span-4 bg-[#F5EEDD] border border-[#D4C8AA] rounded-2xl p-4">
            <h2 className="text-sm font-bold text-[#0B3D2E] inline-flex items-center gap-1.5 mb-3">
              <MapPin className="w-4 h-4 text-[#9F7C17]" />
              Best Delivery Areas
            </h2>
            {bestAreaStats.length === 0 ? (
              <p className="text-xs text-[#4A5D54]">No delivery orders recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {bestAreaStats.slice(0, 3).map((area, idx) => (
                  <div
                    key={area.area}
                    className="bg-white border border-[#D4C8AA] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-[#0B3D2E]">
                        #{idx + 1} {area.area}
                      </span>
                      <p className="text-[11px] text-[#4A5D54]">
                        {area.orders} {area.orders === 1 ? 'delivery' : 'deliveries'}
                      </p>
                    </div>
                    <span className="font-mono font-extrabold text-[#0B3D2E] tabular-nums">
                      {formatRandComma(area.total)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {SOURCE_FILTERS.map((f) => {
          const active = sourceFilter === f;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setSourceFilter(f)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#C9A227] text-[#0B3D2E] shadow-xs'
                  : 'bg-[#072A1F] text-[#F5EEDD] border border-[#C9A227]/30 hover:border-[#C9A227]'
              }`}
            >
              {f}
            </button>
          );
        })}
      </div>

      {/* Delivery Orders Grid */}
      {visibleDeliveries.length === 0 ? (
        <div className="bg-[#F5EEDD] border border-[#D4C8AA] rounded-2xl p-12 text-center">
          <p className="text-base font-bold text-[#0B3D2E]">No delivery orders matching filter</p>
          <p className="text-xs text-[#4A5D54] mt-1">
            Create an order on the Till or click Simulate Uber Eats / Bolt Food above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleDeliveries.map((order) => {
            const style = SOURCE_STYLE[order.orderType] ?? SOURCE_STYLE['Own Delivery'];
            const stage = order.deliveryStatus ?? 'New';
            const isRejected = stage === 'Rejected';
            const isDelivered = stage === 'Delivered';

            return (
              <article
                key={order.id}
                className="bg-[#F5EEDD] border border-[#D4C8AA] rounded-2xl overflow-hidden flex flex-col shadow-sm"
              >
                {/* Coloured Source Header */}
                <div className={`px-4 py-3 flex items-center justify-between gap-2 ${style.headerBg}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <span className="uppercase tracking-wide">{style.label}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">#{order.orderNumber}</span>
                    </div>
                    <h3 className="text-base font-extrabold truncate mt-0.5">
                      {order.customerName || order.tableOrCustomer}
                    </h3>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-white/95 text-[#0B3D2E] text-[11px] font-extrabold shrink-0">
                    {stage}
                  </span>
                </div>

                {/* Body */}
                <div className="p-4 bg-white flex-1 space-y-3 text-xs">
                  <div className="space-y-1 text-[#0B3D2E]">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <Phone className="w-3.5 h-3.5 text-[#9F7C17] shrink-0" />
                      <a
                        href={`tel:${(order.customerPhone || '').replace(/\s+/g, '')}`}
                        className="underline decoration-[#C9A227]"
                      >
                        {order.customerPhone || '082 000 0000'}
                      </a>
                    </p>
                    <p className="flex items-start gap-1.5 text-[#4A5D54]">
                      <MapPin className="w-3.5 h-3.5 text-[#9F7C17] shrink-0 mt-0.5" />
                      <span>
                        {order.deliveryAddress || 'Address not specified'}
                        {order.deliveryArea ? ` (${order.deliveryArea})` : ''}
                      </span>
                    </p>
                  </div>

                  {/* Items */}
                  <div className="border-t border-b border-[#EFE8DA] py-2 space-y-1.5">
                    {order.items.map((item, idx) => {
                      const itemOpt =
                        item.optionsLabel ||
                        formatOptionsLabel(item.quickChoices, item.itemNote);
                      return (
                        <div
                          key={`${order.id}-${item.productId}-${idx}`}
                          className="space-y-0.5"
                        >
                          <div className="flex justify-between gap-2">
                            <span className="text-[#111A16]">
                              <span className="font-mono font-bold text-[#0B3D2E]">
                                {item.quantity}x
                              </span>{' '}
                              {item.name}
                            </span>
                            <span className="font-mono font-semibold text-[#0B3D2E] tabular-nums shrink-0">
                              {formatRandComma(item.price * item.quantity)}
                            </span>
                          </div>
                          {itemOpt && (
                            <p className="text-[11px] font-semibold text-[#9F7C17] pl-5">
                              • {itemOpt}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Order Notes, Sent Status & Live ETA */}
                  {(order.orderQuickChoices?.length || order.notes) && (
                    <div className="p-2 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-[11px] text-[#0B3D2E] space-y-0.5">
                      {order.orderQuickChoices && order.orderQuickChoices.length > 0 && (
                        <p className="font-bold">
                          Prefs: {order.orderQuickChoices.join(' • ')}
                        </p>
                      )}
                      {order.notes && <p className="italic">Note: {order.notes}</p>}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-1.5 p-2 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA]">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="px-1.5 py-0.5 rounded bg-[#E7EFE9] text-[#15803D] text-[10px] font-bold">
                        {order.sentToKitchen !== false ? 'Kitchen ✓' : 'Kitchen Pending'}
                      </span>
                      {(order.sentToBar ||
                        order.items.some((i) => {
                          const p = products.find(
                            (pr) => pr.id === (i.baseProductId || i.productId.split('::')[0])
                          );
                          return p ? isDrinkProduct(p) : false;
                        })) && (
                        <span className="px-1.5 py-0.5 rounded bg-[#E7EFE9] text-[#15803D] text-[10px] font-bold">
                          Bar ✓
                        </span>
                      )}
                    </div>
                    {!isRejected && !isDelivered && (
                      <div className="flex items-center gap-1">
                        <span className="font-mono text-[11px] font-extrabold text-[#0B3D2E]">
                          ETA ~{order.estimatedMinutes ?? order.etaMinutes ?? 20}m
                        </span>
                        {onUpdateOrderEta && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                const cur = order.estimatedMinutes ?? order.etaMinutes ?? 20;
                                onUpdateOrderEta(order.id, Math.max(5, cur - 5));
                              }}
                              className="px-1.5 py-0.5 rounded bg-white border border-[#D4C8AA] text-[10px] font-bold text-[#0B3D2E] hover:border-[#0B3D2E]"
                            >
                              -5m
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const cur = order.estimatedMinutes ?? order.etaMinutes ?? 20;
                                onUpdateOrderEta(order.id, Math.min(90, cur + 5));
                              }}
                              className="px-1.5 py-0.5 rounded bg-white border border-[#D4C8AA] text-[10px] font-bold text-[#0B3D2E] hover:border-[#0B3D2E]"
                            >
                              +5m
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Fee, Payment, VAT */}
                  <div className="space-y-1">
                    {(order.deliveryFee ?? 0) > 0 && (
                      <div className="flex justify-between text-[#4A5D54]">
                        <span>
                          {order.orderType === 'Own Delivery'
                            ? `NPS Delivery (${order.deliveryArea || 'Zone'})`
                            : `${order.orderType} App Fee`}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatRandComma(order.deliveryFee ?? 0)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-[#4A5D54]">
                      <span>VAT 15% Included</span>
                      <span className="font-mono tabular-nums">{formatRandComma(order.tax)}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm font-extrabold text-[#0B3D2E] pt-1">
                      <span>Total · {order.paymentMethod}</span>
                      <span className="font-mono tabular-nums">{formatRandComma(order.total)}</span>
                    </div>
                  </div>

                  {/* Assigned Driver Info */}
                  {order.driver && (
                    <div className="p-2.5 rounded-xl bg-[#E7EFE9] border border-[#0B3D2E]/20 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {order.driver.vehicle === 'Bike' ? (
                          <Bike className="w-4 h-4 text-[#0B3D2E] shrink-0" />
                        ) : (
                          <Car className="w-4 h-4 text-[#0B3D2E] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-[#0B3D2E] truncate">
                            {order.driver.name} ({order.driver.vehicle})
                          </p>
                          <p className="text-[11px] text-[#4A5D54] font-mono">
                            {order.driver.phone}
                          </p>
                        </div>
                      </div>
                      <a
                        href={`tel:${order.driver.phone.replace(/\s+/g, '')}`}
                        className="px-2 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[11px] font-bold shrink-0"
                      >
                        Call
                      </a>
                    </div>
                  )}

                  {/* Stage Progress Chips */}
                  {!isRejected && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {DELIVERY_STAGES.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => onUpdateDeliveryStage(order.id, st)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                            stage === st
                              ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                              : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#4A5D54] hover:border-[#0B3D2E]'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Footer Controls */}
                <div className="p-3 bg-[#F5EEDD] border-t border-[#D4C8AA] space-y-2">
                  {stage === 'New' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateDeliveryStage(order.id, 'Preparing')}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center justify-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Accept Order
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateDeliveryStage(order.id, 'Rejected')}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  )}

                  {!isRejected && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {!assignedDriverOnly && (
                        <button
                          type="button"
                          onClick={() => openDriverModal(order)}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white border border-[#D4C8AA] hover:border-[#0B3D2E] text-[#0B3D2E] text-[11px] font-bold inline-flex items-center justify-center gap-1"
                        >
                          <Bike className="w-3.5 h-3.5 text-[#9F7C17]" />
                          {order.driver ? 'Change Driver' : 'Assign Driver'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSlipOrder(order)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white border border-[#D4C8AA] hover:border-[#0B3D2E] text-[#0B3D2E] text-[11px] font-bold inline-flex items-center justify-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5 text-[#9F7C17]" />
                        Delivery Slip
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSendWhatsApp(order)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-[11px] font-bold inline-flex items-center justify-center gap-1"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp Guest
                      </button>
                      <button
                        type="button"
                        onClick={() => setTrackingOrder(order)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-[11px] font-bold inline-flex items-center justify-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {isDelivered ? 'View Summary' : 'Customer Track'}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Assign Driver Modal */}
      {driverModalOrderId && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <h2 className="text-base font-bold">Assign Delivery Driver</h2>
              <button type="button" onClick={() => setDriverModalOrderId(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveDriver} className="p-5 space-y-4">
              {drivers.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[#0B3D2E]">Quick Pick NPS Driver</p>
                  <div className="flex flex-wrap gap-1.5">
                    {drivers.map((drv) => (
                      <button
                        key={drv.name}
                        type="button"
                        onClick={() => {
                          setDriverName(drv.name);
                          setDriverVehicle(drv.vehicle);
                          setDriverPhone(drv.phone);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white border border-[#D4C8AA] hover:border-[#C9A227] text-xs font-semibold text-[#0B3D2E]"
                      >
                        {drv.name} ({drv.vehicle})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B3D2E] mb-1">
                  Driver Name
                </label>
                <input
                  type="text"
                  required
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-[#D4C8AA] text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B3D2E] mb-1">
                    Vehicle
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['Bike', 'Car'] as const).map((veh) => (
                      <button
                        key={veh}
                        type="button"
                        onClick={() => setDriverVehicle(veh)}
                        className={`min-h-[42px] rounded-xl border text-xs font-bold ${
                          driverVehicle === veh
                            ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                            : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                        }`}
                      >
                        {veh}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3D2E] mb-1">
                    Phone
                  </label>
                  <input
                    type="tel"
                    required
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-[#D4C8AA] text-sm font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#0B3D2E] text-[#C9A227] text-sm font-bold"
              >
                Confirm Driver Assignment
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Customer Tracking Preview Modal */}
      {liveTrackingOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <h2 className="text-base font-bold">Customer Live Order Tracking</h2>
              <button type="button" onClick={() => setTrackingOrder(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-[#0B3D2E] text-[#F5EEDD] rounded-2xl p-5 text-center space-y-2 border border-[#C9A227]/60">
                <Clock className="w-7 h-7 text-[#C9A227] mx-auto" />
                <p className="text-lg font-extrabold">
                  Your order is {liveTrackingOrder.deliveryStatus ?? 'Preparing'} -{' '}
                  {liveTrackingOrder.deliveryStatus === 'Delivered'
                    ? 'Enjoy your meal!'
                    : `Ready / Delivery in ~${liveTrackingOrder.estimatedMinutes ?? liveTrackingOrder.etaMinutes ?? 15} mins`}
                </p>
                <p className="text-xs text-[#C9A227]">
                  Order #{liveTrackingOrder.orderNumber} · {liveTrackingOrder.orderType}
                </p>
                {onUpdateOrderEta && liveTrackingOrder.deliveryStatus !== 'Delivered' && (
                  <div className="pt-2 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const cur =
                          liveTrackingOrder.estimatedMinutes ?? liveTrackingOrder.etaMinutes ?? 20;
                        onUpdateOrderEta(liveTrackingOrder.id, Math.max(5, cur - 5));
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#072A1F] border border-[#C9A227]/50 text-[#C9A227] text-xs font-bold"
                    >
                      -5m
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const cur =
                          liveTrackingOrder.estimatedMinutes ?? liveTrackingOrder.etaMinutes ?? 20;
                        onUpdateOrderEta(liveTrackingOrder.id, Math.min(90, cur + 5));
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#072A1F] border border-[#C9A227]/50 text-[#C9A227] text-xs font-bold"
                    >
                      +5m
                    </button>
                  </div>
                )}
              </div>

              <div className="bg-white border border-[#D4C8AA] rounded-xl p-4 space-y-2 text-xs">
                <p className="font-bold text-[#0B3D2E]">
                  Delivering to: {liveTrackingOrder.customerName || liveTrackingOrder.tableOrCustomer}
                </p>
                <p className="text-[#4A5D54]">{liveTrackingOrder.deliveryAddress}</p>
                <div className="border-t border-[#EFE8DA] pt-2 space-y-1">
                  {liveTrackingOrder.items.map((it, idx) => {
                    const opt = it.optionsLabel || formatOptionsLabel(it.quickChoices, it.itemNote);
                    return (
                      <div key={`${liveTrackingOrder.id}-trk-${it.productId}-${idx}`}>
                        <p className="font-semibold text-[#0B3D2E]">
                          {it.quantity}x {it.name}
                        </p>
                        {opt && <p className="text-[11px] text-[#9F7C17] pl-4">• {opt}</p>}
                      </div>
                    );
                  })}
                </div>
                {(liveTrackingOrder.orderQuickChoices?.length || liveTrackingOrder.notes) && (
                  <p className="text-[11px] text-[#4A5D54] pt-1">
                    {liveTrackingOrder.orderQuickChoices?.join(' • ')}
                    {liveTrackingOrder.orderQuickChoices?.length && liveTrackingOrder.notes ? ' — ' : ''}
                    {liveTrackingOrder.notes}
                  </p>
                )}
                {liveTrackingOrder.driver && (
                  <p className="font-semibold text-[#0B3D2E] pt-1">
                    Driver: {liveTrackingOrder.driver.name} ({liveTrackingOrder.driver.vehicle}) ·{' '}
                    {liveTrackingOrder.driver.phone}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleSendWhatsApp(liveTrackingOrder)}
                className="w-full min-h-[44px] rounded-xl bg-[#16A34A] text-white text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                Send WhatsApp Update to Guest
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Delivery Slip Modal */}
      {liveSlipOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border-2 border-[#C9A227] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <h2 className="text-base font-bold">Delivery Dispatch Slip</h2>
              <button type="button" onClick={() => setSlipOrder(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div id="printable-delivery-slip" className="p-5 space-y-3 text-sm">
              <div className="text-center border-b border-dashed border-[#D4C8AA] pb-3">
                <p className="font-serif-brand text-2xl font-bold text-[#C9A227]">NPS</p>
                <p className="text-xs font-bold tracking-widest text-[#0B3D2E]">
                  SUMMERBREEZE DELIVERY SLIP
                </p>
                <p className="text-xs text-[#4A5D54] mt-1">
                  Order #{liveSlipOrder.orderNumber} · {liveSlipOrder.orderType} · Est. ~
                  {liveSlipOrder.estimatedMinutes ?? liveSlipOrder.etaMinutes ?? 20} mins
                </p>
              </div>
              <div className="space-y-1 text-xs bg-[#F5EEDD] p-3 rounded-xl">
                <p className="font-bold text-[#0B3D2E]">
                  Guest: {liveSlipOrder.customerName || liveSlipOrder.tableOrCustomer}
                </p>
                <p className="font-mono font-semibold text-[#0B3D2E]">
                  Phone: {liveSlipOrder.customerPhone || '—'}
                </p>
                <p className="text-[#0B3D2E]">
                  Address: {liveSlipOrder.deliveryAddress || '—'}
                </p>
                {liveSlipOrder.driver && (
                  <p className="font-bold text-[#0B3D2E] pt-1">
                    Driver: {liveSlipOrder.driver.name} ({liveSlipOrder.driver.vehicle}) ·{' '}
                    {liveSlipOrder.driver.phone}
                  </p>
                )}
              </div>
              <div className="space-y-1.5 border-b border-dashed border-[#D4C8AA] pb-3 text-xs">
                {liveSlipOrder.items.map((i, idx) => {
                  const opt = i.optionsLabel || formatOptionsLabel(i.quickChoices, i.itemNote);
                  return (
                    <div key={`${liveSlipOrder.id}-slip-${i.productId}-${idx}`} className="space-y-0.5">
                      <div className="flex justify-between">
                        <span>
                          {i.quantity}x {i.name}
                        </span>
                        <span className="font-mono font-bold">
                          {formatRandComma(i.price * i.quantity)}
                        </span>
                      </div>
                      {opt && <p className="text-[11px] font-semibold text-[#9F7C17] pl-4">• {opt}</p>}
                    </div>
                  );
                })}
              </div>
              {(liveSlipOrder.orderQuickChoices?.length || liveSlipOrder.notes) && (
                <div className="text-xs bg-[#FAF4E6] p-2.5 rounded-lg border border-[#D4C8AA]">
                  <span className="font-bold text-[#0B3D2E]">Order Notes: </span>
                  {liveSlipOrder.orderQuickChoices?.join(' • ')}
                  {liveSlipOrder.orderQuickChoices?.length && liveSlipOrder.notes ? ' — ' : ''}
                  {liveSlipOrder.notes}
                </div>
              )}
              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span>VAT 15% Included</span>
                  <span className="font-mono">{formatRandComma(liveSlipOrder.tax)}</span>
                </div>
                <div className="flex justify-between text-base font-extrabold text-[#0B3D2E]">
                  <span>Total ({liveSlipOrder.paymentMethod})</span>
                  <span className="font-mono">{formatRandComma(liveSlipOrder.total)}</span>
                </div>
              </div>
            </div>
            <div className="p-4 bg-[#F5EEDD] border-t border-[#D4C8AA] flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 min-h-[42px] rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                Print Delivery Slip
              </button>
              <button
                type="button"
                onClick={() => setSlipOrder(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D4C8AA] bg-white text-xs font-bold text-[#0B3D2E]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Manual Delivery Order Modal (with Notes, Queue ETA & Review) */}
      {newOrderOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between shrink-0">
              <h2 className="text-base font-bold">
                {newReviewMode ? 'Review Delivery Order' : 'New Delivery / App Order'}
              </h2>
              <button type="button" onClick={resetNewOrderModal}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={handleCreateManualSubmit}
              className="p-5 space-y-3 text-xs overflow-y-auto bg-[#F5EEDD]"
            >
              {newReviewMode && selectedNewProduct ? (
                <div className="space-y-3">
                  <div className="bg-white border border-[#D4C8AA] rounded-xl p-3 space-y-1.5">
                    <p className="font-bold text-[#0B3D2E]">
                      {newSource} · {newName.trim() || 'Delivery Guest'} ({newPhone.trim() || 'No Phone'})
                    </p>
                    <p className="text-[#4A5D54]">{newAddress.trim() || 'Summerstrand, Gqeberha'}</p>
                    <div className="border-t border-[#EFE8DA] pt-2 flex justify-between font-bold text-[#0B3D2E]">
                      <span>
                        {parsedNewQty}x {selectedNewProduct.name}
                      </span>
                      <span className="font-mono">
                        {formatRandComma(selectedNewProduct.price * parsedNewQty)}
                      </span>
                    </div>
                    {(newItemQuickChoices.length > 0 || newItemNote.trim()) && (
                      <p className="text-[11px] font-semibold text-[#9F7C17]">
                        • {formatOptionsLabel(newItemQuickChoices, newItemNote)}
                      </p>
                    )}
                    {(newOrderQuickChoices.length > 0 || newOrderNote.trim()) && (
                      <p className="text-[11px] text-[#4A5D54]">
                        Order Notes: {formatOptionsLabel(newOrderQuickChoices, newOrderNote)}
                      </p>
                    )}
                  </div>

                  <div className="bg-[#0B3D2E] text-[#F5EEDD] rounded-xl p-3 flex items-center justify-between">
                    <span className="font-bold text-[#C9A227]">Est. Ready &amp; Delivery</span>
                    <span className="font-mono font-extrabold">~{effectiveNewEta} mins</span>
                  </div>

                  {(() => {
                    const zone = DELIVERY_ZONES.find((z) => z.id === newZoneId) ?? DELIVERY_ZONES[1];
                    const isOwn = newSource === 'Own Delivery';
                    const fee = isOwn ? zone.fee : Math.max(0, parseFloat(newAppFee) || 0);
                    const sub = selectedNewProduct.price * parsedNewQty;
                    const tot = sub + fee;
                    return (
                      <div className="bg-white border border-[#D4C8AA] rounded-xl p-3 space-y-1">
                        <div className="flex justify-between text-[#4A5D54]">
                          <span>Subtotal</span>
                          <span className="font-mono">{formatRandComma(sub)}</span>
                        </div>
                        <div className="flex justify-between text-[#4A5D54]">
                          <span>Delivery Fee</span>
                          <span className="font-mono">{formatRandComma(fee)}</span>
                        </div>
                        <div className="flex justify-between text-[#4A5D54]">
                          <span>VAT 15% Included</span>
                          <span className="font-mono">{formatRandComma(computeInclusiveVat(tot))}</span>
                        </div>
                        <div className="flex justify-between font-extrabold text-sm text-[#0B3D2E] pt-1 border-t border-[#EFE8DA]">
                          <span>Total ({newPayment})</span>
                          <span className="font-mono">{formatRandComma(tot)}</span>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setNewReviewMode(false)}
                      className="min-h-[42px] rounded-xl border border-[#D4C8AA] bg-white text-[#0B3D2E] font-bold"
                    >
                      Change Order (Back)
                    </button>
                    <button
                      type="submit"
                      className="min-h-[42px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold"
                    >
                      Approve &amp; Send
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Own Delivery', 'Uber Eats', 'Bolt Food', 'Mr D'] as const).map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => {
                          setNewSource(src);
                          setNewPayment(src === 'Own Delivery' ? 'Card' : 'Already Paid Online');
                        }}
                        className={`min-h-[38px] rounded-xl font-bold border ${
                          newSource === src
                            ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                            : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                        }`}
                      >
                        {src}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Customer Name"
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                  />
                  <input
                    type="tel"
                    required
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="Customer Phone"
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                  />
                  <input
                    type="text"
                    required
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    placeholder="Delivery Address"
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                  />

                  <div className="flex gap-2">
                    <select
                      value={newProductId}
                      onChange={(e) => {
                        setNewProductId(e.target.value);
                        setNewItemQuickChoices([]);
                      }}
                      className="flex-1 min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatRandComma(p.price)})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      max="25"
                      value={newQty}
                      onChange={(e) => setNewQty(e.target.value)}
                      className="w-16 min-h-[38px] px-2 rounded-xl bg-white border border-[#D4C8AA] text-center font-mono font-bold"
                      aria-label="Quantity"
                    />
                  </div>

                  {/* Per-item quick choices & note */}
                  <div className="p-2.5 rounded-xl bg-white border border-[#D4C8AA] space-y-2">
                    <p className="font-bold text-[#0B3D2E] text-[11px]">
                      Item Preparation / How Customer Wants It
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {[
                        ...(newItemChoicesConfig.primaryChoices || []),
                        ...(newItemChoicesConfig.secondaryChoices || []),
                      ]
                        .slice(0, 8)
                        .map((ch) => {
                          const active = newItemQuickChoices.includes(ch);
                          return (
                            <button
                              key={ch}
                              type="button"
                              onClick={() =>
                                setNewItemQuickChoices((prev) =>
                                  prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch]
                                )
                              }
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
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
                      value={newItemNote}
                      onChange={(e) => setNewItemNote(e.target.value)}
                      placeholder="Item note (e.g. medium-rare, no ice, sauce on side)..."
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#FAF4E6] border border-[#D4C8AA]"
                    />
                  </div>

                  {/* Order quick choices & note */}
                  <div className="p-2.5 rounded-xl bg-white border border-[#D4C8AA] space-y-2">
                    <p className="font-bold text-[#0B3D2E] text-[11px]">
                      Order Preferences &amp; Delivery Instructions
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {ORDER_QUICK_CHOICES.map((ch) => {
                        const active = newOrderQuickChoices.includes(ch);
                        return (
                          <button
                            key={ch}
                            type="button"
                            onClick={() =>
                              setNewOrderQuickChoices((prev) =>
                                prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch]
                              )
                            }
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                              active
                                ? 'bg-[#C9A227] border-[#C9A227] text-[#0B3D2E]'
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
                      value={newOrderNote}
                      onChange={(e) => setNewOrderNote(e.target.value)}
                      placeholder="Order note (gate code, allergies, cutlery)..."
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#FAF4E6] border border-[#D4C8AA]"
                    />
                  </div>

                  {newSource === 'Own Delivery' ? (
                    <select
                      value={newZoneId}
                      onChange={(e) => setNewZoneId(e.target.value)}
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                    >
                      {DELIVERY_ZONES.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.label} ({formatRandComma(z.fee)})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="number"
                      min="0"
                      value={newAppFee}
                      onChange={(e) => setNewAppFee(e.target.value)}
                      placeholder="App Delivery Fee (R)"
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                    />
                  )}

                  {/* Queue ETA Preview + Adjust */}
                  <div className="p-2.5 rounded-xl bg-white border border-[#D4C8AA] flex items-center justify-between">
                    <span className="font-bold text-[#0B3D2E]">
                      Est. Ready/Delivery: ~{effectiveNewEta} mins
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setNewManualEta(Math.max(5, effectiveNewEta - 5))}
                        className="px-2 py-1 rounded bg-[#FAF4E6] border border-[#D4C8AA] font-bold"
                      >
                        -5m
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewManualEta(Math.min(90, effectiveNewEta + 5))}
                        className="px-2 py-1 rounded bg-[#FAF4E6] border border-[#D4C8AA] font-bold"
                      >
                        +5m
                      </button>
                      {newManualEta !== null && (
                        <button
                          type="button"
                          onClick={() => setNewManualEta(null)}
                          className="px-2 py-1 rounded bg-[#0B3D2E] text-[#C9A227] font-bold"
                        >
                          Auto
                        </button>
                      )}
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold text-sm"
                  >
                    Review Delivery Order
                  </button>
                </>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
