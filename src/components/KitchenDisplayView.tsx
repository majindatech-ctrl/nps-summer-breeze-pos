import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Eye,
  Flame,
  Martini,
  Play,
  Utensils,
} from 'lucide-react';
import { KitchenTicketStage, OrderLineItem, PosOrder, Product } from '../types/pos';
import { isDrinkCategory, isDrinkProduct } from '../utils/menuClassification';

import {
  formatRoomServiceSummary,
  hasRoomServiceDetails,
} from '../utils/orderPreferences';

interface KitchenDisplayViewProps {
  orders: PosOrder[];
  products: Product[];
  canKitchen?: boolean;
  canBar?: boolean;
  canOpenTill?: boolean;
  staffName?: string;
  onOrderReady: (orderId: string) => void;
  onUpdateKitchenStage?: (orderId: string, stage: KitchenTicketStage) => void;
  onUpdateOrderEta?: (orderId: string, etaMinutes: number) => void;
  onSwitchToCashier: () => void;
}

function isOrderLineDrink(item: OrderLineItem, products: Product[]): boolean {
  const baseId = item.baseProductId || item.productId.split('::')[0];
  const prod = products.find((p) => p.id === baseId || p.name === item.name);
  if (prod) return isDrinkProduct(prod);
  if (isDrinkCategory(item.name)) return true;
  return /iced tea|flat white|coffee|shandy|juice|beer|wine|coke|soda|espresso|latte|cappuccino|cocktail|mojito|margarita/i.test(
    item.name
  );
}

function computeCountdown(
  order: PosOrder,
  products: Product[],
  nowMs: number
): {
  countdownLabel: string;
  minsLeft: number;
  urgency: 'green' | 'yellow' | 'red';
  targetMinutes: number;
} {
  const prepTimes = order.items.map((item) => {
    const baseId = item.baseProductId || item.productId.split('::')[0];
    const prod = products.find((p) => p.id === baseId || p.name === item.name);
    return prod?.prepMinutes ?? 15;
  });
  const defaultTarget = Math.max(8, ...prepTimes);
  const targetMinutes = order.estimatedMinutes ?? order.etaMinutes ?? defaultTarget;
  const createdMs = new Date(order.createdAtIso).getTime();
  const elapsedSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  const remainingSec = targetMinutes * 60 - elapsedSec;
  const minsLeft = Math.ceil(remainingSec / 60);

  if (remainingSec <= 0) {
    const overdueMins = Math.abs(Math.floor(remainingSec / 60));
    const overdueSecs = Math.abs(remainingSec % 60);
    return {
      countdownLabel: `OVERDUE -${String(overdueMins).padStart(2, '0')}:${String(overdueSecs).padStart(2, '0')}`,
      minsLeft: -overdueMins,
      urgency: 'red',
      targetMinutes,
    };
  }

  const m = Math.floor(remainingSec / 60);
  const s = remainingSec % 60;
  return {
    countdownLabel: `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} left`,
    minsLeft,
    urgency: minsLeft <= 4 ? 'yellow' : 'green',
    targetMinutes,
  };
}

function getEffectiveStage(order: PosOrder): KitchenTicketStage {
  if (order.status === 'Completed') return 'Ready';
  return order.kitchenStage || 'New';
}

export const KitchenDisplayView: React.FC<KitchenDisplayViewProps> = ({
  orders,
  products,
  canKitchen = true,
  canBar = true,
  canOpenTill = true,
  onOrderReady,
  onUpdateKitchenStage,
  onUpdateOrderEta,
  onSwitchToCashier,
}) => {
  const defaultMode: 'all' | 'kitchen' | 'bar' =
    canKitchen && canBar ? 'all' : canBar && !canKitchen ? 'bar' : 'kitchen';
  const [bumperMode, setBumperMode] = useState<'all' | 'kitchen' | 'bar'>(defaultMode);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    setBumperMode(
      canKitchen && canBar ? 'all' : canBar && !canKitchen ? 'bar' : 'kitchen'
    );
  }, [canBar, canKitchen]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const isStrictBarman = canBar && !canKitchen;
  const isStrictChef = canKitchen && !canBar;

  const pendingOrders = useMemo(() => {
    return orders
      .filter((o) => o.status === 'Preparing' && o.deliveryStatus !== 'Rejected')
      .map((order) => {
        if (bumperMode === 'all') {
          return { order, visibleItems: order.items };
        }
        const visibleItems = order.items.filter((item) => {
          const drink = isOrderLineDrink(item, products);
          return bumperMode === 'bar' ? drink : !drink;
        });
        return { order, visibleItems };
      })
      .filter((entry) => entry.visibleItems.length > 0)
      .sort(
        (a, b) =>
          new Date(a.order.createdAtIso).getTime() -
          new Date(b.order.createdAtIso).getTime()
      );
  }, [bumperMode, orders, products]);

  // Read-only Kitchen Food orders for Barman to answer customer questions
  const readOnlyFoodPreparing = useMemo(() => {
    if (!isStrictBarman) return [];
    return orders
      .filter((o) => o.status === 'Preparing' && o.deliveryStatus !== 'Rejected')
      .map((order) => ({
        order,
        foodItems: order.items.filter((item) => !isOrderLineDrink(item, products)),
      }))
      .filter((entry) => entry.foodItems.length > 0)
      .sort(
        (a, b) =>
          new Date(a.order.createdAtIso).getTime() -
          new Date(b.order.createdAtIso).getTime()
      );
  }, [isStrictBarman, orders, products]);

  const readOnlyFoodReady = useMemo(() => {
    return orders
      .filter((o) => o.status === 'Completed')
      .map((order) => ({
        order,
        foodItems: order.items.filter((item) => !isOrderLineDrink(item, products)),
      }))
      .filter((entry) => entry.foodItems.length > 0)
      .slice(0, 8);
  }, [orders, products]);

  const recentlyReady = useMemo(() => {
    return orders
      .filter((o) => o.status === 'Completed')
      .map((order) => {
        const visibleItems =
          bumperMode === 'all'
            ? order.items
            : order.items.filter((item) => {
                const drink = isOrderLineDrink(item, products);
                return bumperMode === 'bar' ? drink : !drink;
              });
        return { order, visibleItems };
      })
      .filter((entry) => entry.visibleItems.length > 0)
      .slice(0, 6);
  }, [bumperMode, orders, products]);

  const isBarMode = bumperMode === 'bar';

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Header */}
      <div className="bg-[#F5EEDD] border border-[#C9A227]/60 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shrink-0">
            {isBarMode ? (
              <Martini className="w-5 h-5" />
            ) : (
              <ChefHat className="w-5 h-5" />
            )}
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#0B3D2E]">
              {isBarMode
                ? 'Bar Bumper Display (Cocktails & Drinks)'
                : isStrictChef
                  ? 'Kitchen Orders Bumper (Food Only)'
                  : 'Kitchen & Bar Bumper Display'}
            </h1>
            <p className="text-xs sm:text-sm text-[#4A5D54]">
              {isBarMode
                ? 'Live drink tickets for the Barman + read-only Kitchen Food Ready tracker for guest enquiries.'
                : isStrictChef
                  ? 'Accept incoming food tickets, mark Preparing, and bump Ready at the pass. (Bar & Till isolated)'
                  : 'Live countdown tickets: Green (>4m) · Yellow (1–4m) · Red (Overdue).'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {canKitchen && canBar && (
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-[#D4C8AA]">
              {(
                [
                  { id: 'all', label: 'All Tickets' },
                  { id: 'kitchen', label: 'Kitchen Food' },
                  { id: 'bar', label: 'Bar Drinks' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setBumperMode(mode.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                    bumperMode === mode.id
                      ? 'bg-[#0B3D2E] text-[#C9A227]'
                      : 'text-[#0B3D2E] hover:bg-[#FAF4E6]'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-6">
            <div>
              <p className="text-xs text-[#4A5D54]">Active Tickets</p>
              <p className="font-mono text-2xl font-extrabold text-[#9F7C17] tabular-nums">
                {pendingOrders.length}
              </p>
            </div>
            <div className="h-9 w-px bg-[#D4C8AA]" aria-hidden="true" />
            <div>
              <p className="text-xs text-[#4A5D54]">Bumped Ready</p>
              <p className="font-mono text-2xl font-extrabold text-[#0B3D2E] tabular-nums">
                {recentlyReady.length}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Bumper Tickets Grid */}
      {pendingOrders.length === 0 ? (
        <div className="bg-[#F5EEDD] border border-[#D4C8AA] rounded-2xl py-14 px-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-white border border-[#C9A227]/60 text-[#0B3D2E] flex items-center justify-center mx-auto mb-3">
            {isBarMode ? <Martini className="w-5 h-5" /> : <Utensils className="w-5 h-5" />}
          </div>
          <h2 className="text-base font-bold text-[#0B3D2E]">
            {isBarMode ? 'Bar Drinks Queue Clear' : 'Kitchen Pass Clear'}
          </h2>
          <p className="mt-1 text-xs text-[#4A5D54] max-w-sm mx-auto">
            {isBarMode
              ? 'New cocktail and drink tickets sent from Bar Till, Tables, or QR Menu appear here for the Barman.'
              : 'New food orders sent from Menu & Till, QR Menu, or Delivery appear here for Accept → Preparing → Ready.'}
          </p>
          {canOpenTill && (
            <button
              type="button"
              onClick={onSwitchToCashier}
              className="mt-4 min-h-[42px] px-5 py-2 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
            >
              {isBarMode ? 'Open Bar Till' : 'Open Menu & Till'}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
          {pendingOrders.map(({ order, visibleItems }) => {
            const countdown = computeCountdown(order, products, nowMs);
            const stage = getEffectiveStage(order);
            const sentTime = new Date(order.createdAtIso).toLocaleTimeString('en-ZA', {
              hour: '2-digit',
              minute: '2-digit',
            });

            const headerStyle =
              countdown.urgency === 'red'
                ? 'bg-[#DC2626] border-[#991B1B] text-white'
                : countdown.urgency === 'yellow'
                  ? 'bg-[#EAB308] border-[#CA8A04] text-[#0B3D2E]'
                  : 'bg-[#16A34A] border-[#15803D] text-white';

            const borderStyle =
              countdown.urgency === 'red'
                ? 'border-[#DC2626]'
                : countdown.urgency === 'yellow'
                  ? 'border-[#EAB308]'
                  : 'border-[#16A34A]';

            return (
              <article
                key={order.id}
                className={`bg-white border-2 ${borderStyle} rounded-2xl overflow-hidden flex flex-col shadow-sm`}
              >
                {/* Green / Yellow / Red Bumper Header */}
                <div className={`px-4 py-3.5 border-b flex items-start justify-between gap-3 ${headerStyle}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-bold opacity-95 flex-wrap">
                      <span className="font-mono">#{order.orderNumber}</span>
                      <span>·</span>
                      <span>{order.orderType}</span>
                      {!isBarMode && (
                        <span className="px-2 py-0.5 rounded bg-black/20 text-[10px] font-extrabold uppercase tracking-wide">
                          {stage}
                        </span>
                      )}
                    </div>
                    <h2 className="mt-0.5 text-lg font-extrabold truncate">
                      {order.tableOrCustomer}
                    </h2>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="inline-flex items-center gap-1 font-mono text-sm font-extrabold tabular-nums">
                      <Clock className="w-4 h-4" />
                      <span>{countdown.countdownLabel}</span>
                    </div>
                    <p className="text-[11px] opacity-85 tabular-nums mt-0.5">
                      Sent {sentTime} · {countdown.targetMinutes}m target
                    </p>
                  </div>
                </div>

                {/* Items */}
                <div className="p-4 flex-1 space-y-2.5 bg-[#FAF4E6]">
                  <ul className="divide-y divide-[#E7DEC7]">
                    {visibleItems.map((item, idx) => {
                      const baseId = item.baseProductId || item.productId.split('::')[0];
                      const prod = products.find((p) => p.id === baseId || p.name === item.name);
                      const noteSummary =
                        item.optionsLabel ||
                        [...(item.quickChoices || []), item.itemNote].filter(Boolean).join(' • ');
                      return (
                        <li
                          key={`${order.id}-${item.productId}-${idx}`}
                          className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="min-w-[34px] h-7 px-1.5 rounded-lg bg-[#0B3D2E] text-[#C9A227] font-mono text-xs font-extrabold flex items-center justify-center tabular-nums shrink-0 mt-0.5">
                              {item.quantity}x
                            </span>
                            <div className="min-w-0">
                              <span className="text-sm font-bold text-[#0B3D2E] truncate block">
                                {item.name}
                              </span>
                              {noteSummary && (
                                <p className="mt-0.5 px-2 py-0.5 rounded bg-[#FFF7ED] border border-[#FDBA74] text-[#9A3412] text-[11px] font-bold">
                                  {noteSummary}
                                </p>
                              )}
                              {item.roundLabel && item.round && item.round > 1 && (
                                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-[#C9A227] text-[#0B3D2E]">
                                  {item.roundLabel}
                                </span>
                              )}
                            </div>
                          </div>
                          {prod?.portionSize && (
                            <span className="text-[11px] font-medium text-[#4A5D54] shrink-0">
                              {prod.portionSize}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  {order.orderQuickChoices && order.orderQuickChoices.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {order.orderQuickChoices.map((ch) => (
                        <span
                          key={ch}
                          className="px-2 py-0.5 rounded-md bg-[#0B3D2E] text-[#C9A227] text-[10px] font-extrabold"
                        >
                          {ch}
                        </span>
                      ))}
                    </div>
                  )}

                  {hasRoomServiceDetails(order.roomServiceDetails) && (
                    <div className="p-2.5 rounded-xl bg-[#EEF2FF] border border-[#818CF8] text-xs text-[#1E1B4B]">
                      <span className="font-extrabold">Room Service:</span>{' '}
                      {formatRoomServiceSummary(order.roomServiceDetails)}
                    </div>
                  )}

                  {order.notes && (
                    <div className="p-2.5 rounded-xl bg-[#FBF3D5] border border-[#C9A227] text-xs text-[#0B3D2E]">
                      <span className="font-bold">
                        {isBarMode ? 'Bar Note:' : 'Chef Note:'}
                      </span>{' '}
                      {order.notes}
                    </div>
                  )}
                </div>

                {/* Bumper Workflow Actions + Live ETA Adjuster */}
                <div className="p-3.5 bg-[#F5EEDD] border-t border-[#D4C8AA] space-y-2">
                  {onUpdateOrderEta && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-[#D4C8AA] text-xs">
                      <span className="font-bold text-[#0B3D2E]">
                        Ready Time: <strong className="font-mono">~{countdown.targetMinutes}m</strong>
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateOrderEta(order.id, Math.max(5, countdown.targetMinutes - 5))
                          }
                          className="min-h-[28px] px-2 rounded-lg bg-[#FAF4E6] border border-[#D4C8AA] hover:border-[#C9A227] font-mono font-bold text-[#0B3D2E]"
                        >
                          -5m
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateOrderEta(order.id, Math.min(120, countdown.targetMinutes + 5))
                          }
                          className="min-h-[28px] px-2 rounded-lg bg-[#FAF4E6] border border-[#D4C8AA] hover:border-[#C9A227] font-mono font-bold text-[#0B3D2E]"
                        >
                          +5m
                        </button>
                      </div>
                    </div>
                  )}

                  {!isBarMode && onUpdateKitchenStage && stage !== 'Preparing' && (
                    <div className="grid grid-cols-2 gap-2">
                      {stage === 'New' ? (
                        <button
                          type="button"
                          onClick={() => onUpdateKitchenStage(order.id, 'Accepted')}
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-[#C9A227] hover:bg-[#B28C1A] text-[#0B3D2E] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Accept Order
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onUpdateKitchenStage(order.id, 'Preparing')}
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Flame className="w-3.5 h-3.5" />
                          Start Preparing
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOrderReady(order.id)}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Ready
                      </button>
                    </div>
                  )}

                  {(isBarMode || !onUpdateKitchenStage || stage === 'Preparing') && (
                    <button
                      type="button"
                      onClick={() => onOrderReady(order.id)}
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {isBarMode ? 'Drink Ready (Bump Bar Ticket)' : 'Order Ready (Bump Ticket)'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Barman Read-Only Kitchen Food Ready View (For Customer Enquiries — NO kitchen actions) */}
      {isStrictBarman && (
        <section className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-[#0B3D2E] text-[#F5EEDD] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#C9A227] shrink-0" />
              <div>
                <h2 className="text-sm font-bold text-[#C9A227]">
                  Kitchen Food Ready View (Read-Only · Customer Enquiries)
                </h2>
                <p className="text-[11px] text-[#F5EEDD]/80">
                  Check when table food orders are cooking or ready at the pass. Kitchen controls are locked for Barman.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-[#072A1F] border border-[#C9A227]/40 text-[11px] font-bold text-[#C9A227] self-start sm:self-auto">
              Read-Only
            </span>
          </div>

          <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4 bg-white">
            {/* Food Ready Now */}
            <div className="rounded-xl border border-[#16A34A]/40 bg-[#F0FDF4] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-[#15803D] uppercase tracking-wide">
                  Food Ready at Kitchen Pass ({readOnlyFoodReady.length})
                </h3>
                <span className="text-[11px] font-bold text-[#15803D]">Collect / Ready</span>
              </div>
              {readOnlyFoodReady.length === 0 ? (
                <p className="text-xs text-[#4A5D54] py-3">
                  No recently bumped food orders yet.
                </p>
              ) : (
                <div className="divide-y divide-[#BBF7D0]">
                  {readOnlyFoodReady.map(({ order, foodItems }) => (
                    <div key={order.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-[#0B3D2E] truncate">
                          #{order.orderNumber} · {order.tableOrCustomer}
                        </p>
                        <p className="text-[11px] text-[#4A5D54] truncate">
                          {foodItems.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-[#16A34A] text-white text-[10px] font-extrabold shrink-0">
                        FOOD READY
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Food Currently Cooking in Kitchen */}
            <div className="rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-[#0B3D2E] uppercase tracking-wide">
                  In Kitchen Now ({readOnlyFoodPreparing.length})
                </h3>
                <span className="text-[11px] font-semibold text-[#9F7C17]">Live ETA</span>
              </div>
              {readOnlyFoodPreparing.length === 0 ? (
                <p className="text-xs text-[#4A5D54] py-3">
                  No food tickets currently cooking in the kitchen.
                </p>
              ) : (
                <div className="divide-y divide-[#E7DEC7]">
                  {readOnlyFoodPreparing.map(({ order, foodItems }) => {
                    const countdown = computeCountdown(order, products, nowMs);
                    const stage = getEffectiveStage(order);
                    return (
                      <div key={order.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-[#0B3D2E] truncate">
                            #{order.orderNumber} · {order.tableOrCustomer}
                          </p>
                          <p className="text-[11px] text-[#4A5D54] truncate">
                            {foodItems.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="px-2 py-0.5 rounded bg-[#0B3D2E] text-[#C9A227] text-[10px] font-bold">
                            {stage}
                          </span>
                          <p className="font-mono text-[10px] font-bold text-[#9F7C17] mt-0.5 tabular-nums">
                            {countdown.countdownLabel}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Recently Bumped Ready */}
      {recentlyReady.length > 0 && !isStrictBarman && (
        <section className="bg-[#F5EEDD] border border-[#D4C8AA] rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D4C8AA] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B3D2E]">
              {isStrictChef ? 'Recently Ready Food Orders' : 'Recently Bumped Ready'}
            </h2>
            <span className="text-xs text-[#4A5D54]">Latest {recentlyReady.length}</span>
          </div>
          <div className="divide-y divide-[#DFD4BC] bg-white">
            {recentlyReady.map(({ order, visibleItems }) => (
              <div
                key={order.id}
                className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
              >
                <div className="flex items-center flex-wrap gap-2">
                  <span className="font-mono font-bold text-[#9F7C17]">#{order.orderNumber}</span>
                  <span className="font-bold text-[#0B3D2E]">{order.tableOrCustomer}</span>
                  <span className="text-[#4A5D54]">
                    · {visibleItems.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                  </span>
                </div>
                <span className="font-bold text-[#16A34A]">Ready</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
