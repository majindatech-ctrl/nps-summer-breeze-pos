import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Megaphone,
  Pause,
  Play,
  Sparkles,
  Star,
  Utensils,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CustomerFeedback,
  MenuSpecial,
  Product,
  UniversalDisplayConfig,
  UniversalDisplaySyncBundle,
} from '../types/pos';
import {
  pushCustomerDisplayInteraction,
  readDisplayBundleLocal,
  UNIVERSAL_DISPLAY_CHANNEL,
  UNIVERSAL_DISPLAY_STORAGE_KEY,
} from '../utils/displaySync';
import { isDrinkCategory, isDrinkProduct } from '../utils/menuClassification';
import {
  formatOptionsLabel,
  formatRoomServiceSummary,
  hasRoomServiceDetails,
} from '../utils/orderPreferences';
import { formatRandComma } from '../utils/rand';
import { getAutoSpecialBanner } from '../utils/settlementUtils';
import { ProductVisual } from './ProductVisual';

interface UniversalDisplayViewProps {
  displaySlug: string;
  initialBundle: UniversalDisplaySyncBundle;
  isStaffPreview?: boolean;
  onExitPreview?: () => void;
  onCustomerTipPaymentChoice?: (tipPercent: number, paymentChoice: 'Card' | 'Cash') => void;
  onSubmitCustomerFeedback?: (fb: Omit<CustomerFeedback, 'id' | 'createdAtIso'>) => void;
}

const TIP_CARDS: Array<{ percent: number; label: string; caption: string; badge: string }> = [
  { percent: 0, label: 'No Tip', caption: 'Standard', badge: '—' },
  { percent: 5, label: '5%', caption: 'Warm Thanks', badge: '☕' },
  { percent: 10, label: '10%', caption: 'Great Service', badge: '😊' },
  { percent: 15, label: '15%', caption: 'Awesome', badge: '⭐' },
  { percent: 20, label: '20%', caption: 'Five-Star', badge: '🏆' },
];

export const UniversalDisplayView: React.FC<UniversalDisplayViewProps> = ({
  displaySlug,
  initialBundle,
  isStaffPreview = false,
  onExitPreview,
  onCustomerTipPaymentChoice,
  onSubmitCustomerFeedback,
}) => {
  const [bundle, setBundle] = useState<UniversalDisplaySyncBundle>(() => {
    const cached = readDisplayBundleLocal();
    if (cached && cached.version >= initialBundle.version) {
      return cached;
    }
    return initialBundle;
  });

  // Live clock & WiFi connection health for auto-reconnect
  const [now, setNow] = useState<Date>(() => new Date());
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [streamConnected, setStreamConnected] = useState<boolean>(true);
  const [reconnecting, setReconnecting] = useState<boolean>(false);

  // TV auto-scroll controls
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [scrollPaused, setScrollPaused] = useState(false);

  // Customer Display interactive read-only modals / payment tip / rating states
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [guestPayChoice, setGuestPayChoice] = useState<'Card' | 'Cash'>(
    initialBundle.liveTill.selectedPaymentChoice || 'Card'
  );
  const [guestTipPercent, setGuestTipPercent] = useState<number>(
    initialBundle.liveTill.selectedTipPercent || 0
  );
  const [fbServiceRating, setFbServiceRating] = useState(5);
  const [fbFoodRating, setFbFoodRating] = useState(5);
  const [fbComment, setFbComment] = useState('');
  const [fbSubmittedOrderId, setFbSubmittedOrderId] = useState<string | null>(null);

  // Keep local state in sync with initialBundle updates when opened inside staff session
  useEffect(() => {
    setBundle((prev) => {
      if (isStaffPreview || initialBundle.updatedAtIso >= prev.updatedAtIso) {
        return initialBundle;
      }
      return prev;
    });
  }, [initialBundle, isStaffPreview]);

  useEffect(() => {
    setGuestTipPercent(bundle.liveTill.selectedTipPercent);
    setGuestPayChoice(bundle.liveTill.selectedPaymentChoice);
  }, [bundle.liveTill.selectedTipPercent, bundle.liveTill.selectedPaymentChoice]);

  // 1-second clock tick + day/moment banner
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Multi-transport Universal Sync: BroadcastChannel + Storage Event + Server SSE + Auto Reconnect
  useEffect(() => {
    const handleIncomingBundle = (next: UniversalDisplaySyncBundle | null | undefined) => {
      if (!next || !Array.isArray(next.products)) return;
      setBundle((prev) => {
        if (next.updatedAtIso >= prev.updatedAtIso || next.version > prev.version) {
          return next;
        }
        return prev;
      });
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === UNIVERSAL_DISPLAY_STORAGE_KEY && e.newValue) {
        try {
          handleIncomingBundle(JSON.parse(e.newValue) as UniversalDisplaySyncBundle);
        } catch {
          // ignore malformed sync
        }
      }
    };
    window.addEventListener('storage', onStorage);

    let bc: BroadcastChannel | undefined;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(UNIVERSAL_DISPLAY_CHANNEL);
      bc.onmessage = (event) => {
        if (event.data?.kind === 'bundle' && event.data.bundle) {
          handleIncomingBundle(event.data.bundle as UniversalDisplaySyncBundle);
        }
      };
    }

    // Server-Sent Events with auto-reconnect if WiFi drops
    let es: EventSource | null = null;
    let reconnectTimer: number | undefined;
    let closed = false;

    const fetchStateSnapshot = async () => {
      try {
        const res = await fetch('/api/displays/state');
        if (res.ok) {
          const data = (await res.json()) as {
            bundle?: UniversalDisplaySyncBundle | null;
          };
          if (data?.bundle) handleIncomingBundle(data.bundle);
          setStreamConnected(true);
          setReconnecting(false);
        }
      } catch {
        setStreamConnected(false);
      }
    };

    const connectSse = () => {
      if (closed || typeof EventSource === 'undefined') return;
      try {
        es?.close();
        es = new EventSource('/api/displays/stream');
        es.onopen = () => {
          setStreamConnected(true);
          setReconnecting(false);
        };
        es.addEventListener('display_sync', (ev) => {
          try {
            const parsed = JSON.parse((ev as MessageEvent).data) as {
              bundle?: UniversalDisplaySyncBundle;
            };
            if (parsed?.bundle) handleIncomingBundle(parsed.bundle);
            setStreamConnected(true);
            setReconnecting(false);
          } catch {
            // ignore
          }
        });
        es.onerror = () => {
          setStreamConnected(false);
          setReconnecting(true);
          es?.close();
          if (!closed) {
            window.clearTimeout(reconnectTimer);
            reconnectTimer = window.setTimeout(() => {
              void fetchStateSnapshot();
              connectSse();
            }, 3000);
          }
        };
      } catch {
        setStreamConnected(false);
      }
    };

    void fetchStateSnapshot();
    connectSse();

    const handleOnline = () => {
      setIsOnline(true);
      setReconnecting(true);
      void fetchStateSnapshot();
      connectSse();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setStreamConnected(false);
      setReconnecting(true);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const pollInterval = window.setInterval(() => {
      if (!streamConnected) {
        void fetchStateSnapshot();
      }
    }, 10000);

    return () => {
      closed = true;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearTimeout(reconnectTimer);
      window.clearInterval(pollInterval);
      bc?.close();
      es?.close();
    };
  }, [streamConnected]);

  const activeDisplay: UniversalDisplayConfig = useMemo(() => {
    const clean = displaySlug.trim().toLowerCase();
    const matched = bundle.displays.find((d) => d.slug.toLowerCase() === clean);
    if (matched) return matched;
    return {
      id: `adhoc_${clean}`,
      name: clean.includes('bar')
        ? 'Bar TV'
        : clean.includes('patio')
          ? 'Patio TV'
          : clean.includes('counter')
            ? 'Counter TV'
            : 'Customer Display',
      slug: clean,
      type: clean.startsWith('customer') ? 'customer_display' : 'tv_menu',
      contentMode: clean.includes('bar')
        ? 'bar_menu'
        : clean.includes('patio')
          ? 'specials'
          : clean.startsWith('customer')
            ? 'welcome_logo'
            : 'all_scrolling',
      scrollSpeed: 'medium',
      pushMessage: '',
      pushMessageActive: false,
      enabled: true,
      updatedAtIso: bundle.updatedAtIso,
    };
  }, [bundle.displays, bundle.updatedAtIso, displaySlug]);

  const isCustomerMode = activeDisplay.type === 'customer_display';
  const liveTill = bundle.liveTill;
  const targetMatches =
    liveTill.activeTargetSlug === 'all' ||
    liveTill.activeTargetSlug.toLowerCase() === activeDisplay.slug.toLowerCase();

  const customerScreenActive =
    isCustomerMode &&
    activeDisplay.enabled &&
    liveTill.customerDisplayEnabled &&
    targetMatches;

  const customerStage = !customerScreenActive
    ? 'idle'
    : liveTill.stage === 'thank_you' && liveTill.lastCompletedOrder
      ? 'thank_you'
      : liveTill.cart.length > 0
        ? liveTill.stage === 'paying'
          ? 'paying'
          : 'ordering'
        : 'idle';

  const specialBanner = useMemo(() => getAutoSpecialBanner(now), [now]);
  const activeSpecials = useMemo(
    () => bundle.specials.filter((s) => s.active),
    [bundle.specials]
  );
  const availableProducts = useMemo(
    () => bundle.products.filter((p) => p.available),
    [bundle.products]
  );

  // TV Menu Items & Categories filtered by contentMode
  const tvFilteredCategories = useMemo(() => {
    const mode = activeDisplay.contentMode;
    if (mode === 'bar_menu') {
      return bundle.categories.filter(isDrinkCategory);
    }
    if (mode === 'food_menu') {
      return bundle.categories.filter((c) => !isDrinkCategory(c));
    }
    return bundle.categories;
  }, [activeDisplay.contentMode, bundle.categories]);

  const tvGroupedSections = useMemo(() => {
    const mode = activeDisplay.contentMode;
    if (mode === 'specials' || mode === 'welcome_logo') return [];

    return tvFilteredCategories
      .map((cat) => {
        const items = availableProducts.filter((p) => {
          if (p.category !== cat) return false;
          if (mode === 'bar_menu') return isDrinkProduct(p);
          if (mode === 'food_menu') return !isDrinkProduct(p);
          return true;
        });
        return { category: cat, items };
      })
      .filter((sec) => sec.items.length > 0);
  }, [activeDisplay.contentMode, availableProducts, tvFilteredCategories]);

  // Smooth Hardware-Friendly Auto Scroll for TV Digital Boards
  useEffect(() => {
    if (isCustomerMode) return;
    if (!activeDisplay.enabled || scrollPaused || detailProduct) return;
    if (
      activeDisplay.contentMode === 'welcome_logo' ||
      activeDisplay.contentMode === 'specials'
    ) {
      return;
    }

    const container = scrollContainerRef.current;
    if (!container) return;

    const pxPerSec =
      activeDisplay.scrollSpeed === 'slow'
        ? 22
        : activeDisplay.scrollSpeed === 'fast'
          ? 64
          : 40;

    let rafId = 0;
    let lastTs = performance.now();
    let pauseUntil = 0;

    const tick = (ts: number) => {
      const dt = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;

      if (ts > pauseUntil && container.scrollHeight > container.clientHeight + 24) {
        container.scrollTop += pxPerSec * dt;
        if (container.scrollTop + container.clientHeight >= container.scrollHeight - 2) {
          pauseUntil = ts + 2200;
          window.setTimeout(() => {
            if (scrollContainerRef.current) {
              scrollContainerRef.current.scrollTop = 0;
            }
          }, 1200);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    isCustomerMode,
    activeDisplay.enabled,
    activeDisplay.contentMode,
    activeDisplay.scrollSpeed,
    scrollPaused,
    detailProduct,
    tvGroupedSections.length,
  ]);

  // Recipe ingredients lookup for customer dish modal
  const resolvedIngredients = useMemo(() => {
    if (!detailProduct) return [];
    const recipe = bundle.recipes.find((r) => r.productId === detailProduct.id);
    if (!recipe) return [];
    return recipe.items
      .map((item) => {
        const ing = bundle.ingredients.find((i) => i.id === item.ingredientId);
        return ing ? ing.name : '';
      })
      .filter((name) => Boolean(name));
  }, [detailProduct, bundle.recipes, bundle.ingredients]);

  const qrMenuLink = useMemo(() => {
    if (typeof window === 'undefined') return '/?view=qrmenu';
    return `${window.location.origin}/?view=qrmenu`;
  }, []);

  const handleGuestSelectTip = (pct: number) => {
    setGuestTipPercent(pct);
    onCustomerTipPaymentChoice?.(pct, guestPayChoice);
    void pushCustomerDisplayInteraction({
      type: 'tip_payment',
      displaySlug: activeDisplay.slug,
      tipPercent: pct,
      paymentChoice: guestPayChoice,
    });
  };

  const handleGuestSelectPayment = (choice: 'Card' | 'Cash') => {
    setGuestPayChoice(choice);
    onCustomerTipPaymentChoice?.(guestTipPercent, choice);
    void pushCustomerDisplayInteraction({
      type: 'tip_payment',
      displaySlug: activeDisplay.slug,
      tipPercent: guestTipPercent,
      paymentChoice: choice,
    });
  };

  const handleGuestFeedbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const completed = liveTill.lastCompletedOrder;
    if (!completed) return;
    const payload = {
      orderId: completed.id,
      orderNumber: completed.orderNumber,
      tableOrCustomer: completed.tableOrCustomer,
      staffName: completed.waiterName || completed.cashierName || 'Cashier',
      serviceRating: fbServiceRating,
      foodRating: fbFoodRating,
      comment: fbComment.trim(),
    };
    onSubmitCustomerFeedback?.(payload);
    void pushCustomerDisplayInteraction({
      type: 'feedback',
      displaySlug: activeDisplay.slug,
      feedback: payload,
    });
    setFbSubmittedOrderId(completed.id);
    setFbComment('');
  };

  const tipRand = Number(
    ((liveTill.total * Math.min(bundle.maxTipPercent || 20, guestTipPercent)) / 100).toFixed(2)
  );
  const totalWithTip = Number((liveTill.total + tipRand).toFixed(2));
  const totalItems = liveTill.cart.reduce((s, i) => s + i.quantity, 0);

  return (
    <div className="min-h-screen bg-[#0B3D2E] text-[#F5EEDD] flex flex-col selection:bg-[#C9A227] selection:text-[#0B3D2E]">
      {/* Universal Display Top Header */}
      <header className="bg-[#072A1F] text-[#F5EEDD] border-b-2 border-[#C9A227]/50 px-4 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex flex-col leading-none shrink-0">
            <span className="font-serif-brand text-2xl sm:text-3xl font-bold tracking-wider text-[#C9A227]">
              NPS
            </span>
            <span className="text-[9px] sm:text-[10px] font-semibold tracking-[0.22em] text-[#F5EEDD]/90 uppercase mt-0.5">
              {bundle.restaurantName === 'NPS SUMMERBREEZE'
                ? 'SUMMERBREEZE'
                : bundle.restaurantName}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0B3D2E] border border-[#C9A227]/40 text-xs">
            <Sparkles className="w-3.5 h-3.5 text-[#C9A227]" />
            <span className="font-bold text-[#C9A227]">{specialBanner.title}</span>
            <span className="text-[#F5EEDD]/80 hidden xl:inline">· {specialBanner.subtitle}</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {/* Auto-Reconnect Status Indicator when WiFi drops */}
          {(!isOnline || !streamConnected || reconnecting) && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#9A3412] text-white text-[11px] font-bold animate-pulse">
              <WifiOff className="w-3.5 h-3.5" />
              Reconnecting...
            </span>
          )}

          {!isCustomerMode && activeDisplay.contentMode !== 'welcome_logo' && (
            <button
              type="button"
              onClick={() => setScrollPaused((v) => !v)}
              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#C9A227]/45 bg-[#0B3D2E] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1"
            >
              {scrollPaused ? (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Resume Scroll</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Auto Scrolling</span>
                </>
              )}
            </button>
          )}

          <div className="text-right hidden sm:block leading-tight">
            <p className="font-mono text-sm font-bold text-[#C9A227] tabular-nums">
              {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
            <p className="text-[10px] text-[#F5EEDD]/70">
              {activeDisplay.name}
              {streamConnected && isOnline ? ' · Live Sync' : ''}
            </p>
          </div>

          {isStaffPreview && onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#C9A227] hover:bg-[#DFB93D] text-[#0B3D2E] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to POS
            </button>
          )}
        </div>
      </header>

      {/* Admin Live Push Announcement Banner */}
      {activeDisplay.pushMessageActive && activeDisplay.pushMessage && (
        <div className="bg-[#C9A227] text-[#0B3D2E] px-4 sm:px-8 py-2.5 flex items-center justify-center gap-2.5 text-center border-b border-[#072A1F] shrink-0">
          <Megaphone className="w-4 h-4 sm:w-5 sm:h-5 shrink-0 animate-bounce" />
          <p className="text-xs sm:text-base font-extrabold tracking-wide uppercase">
            {activeDisplay.pushMessage}
          </p>
        </div>
      )}

      {/* MAIN BODY */}
      {!activeDisplay.enabled ? (
        /* Disabled Screen Standby */
        <main className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-3xl p-8 sm:p-14 max-w-xl w-full shadow-2xl space-y-4">
            <h1 className="font-serif-brand text-3xl sm:text-5xl font-bold text-[#0B3D2E]">
              <span className="text-[#C9A227]">NPS</span> SUMMERBREEZE
            </h1>
            <p className="text-sm text-[#4A5D54]">
              This screen ({activeDisplay.name}) is currently on standby.
            </p>
            <p className="text-xs text-[#6D6552]">
              7, 11th Avenue, Summerstrand, Gqeberha
            </p>
          </div>
        </main>
      ) : isCustomerMode ? (
        /* ==================== CUSTOMER DISPLAY MODE ==================== */
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-5 sm:py-8 flex flex-col justify-between gap-5">
          {customerStage === 'idle' && (
            /* IDLE: Full-Screen Welcome Logo + Special Picture + Special Day */
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-3xl p-6 sm:p-12 flex flex-col items-center justify-center text-center shadow-2xl">
                <div className="px-4 py-1.5 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold tracking-widest uppercase mb-4">
                  {specialBanner.title}
                </div>
                <p className="text-sm sm:text-base font-bold tracking-[0.22em] uppercase text-[#9F7C17]">
                  Welcome To
                </p>
                <div className="mt-2 px-8 py-5 rounded-2xl bg-[#0B3D2E] border-2 border-[#C9A227] shadow-lg">
                  <h1 className="font-serif-brand text-4xl sm:text-6xl font-bold text-[#C9A227] tracking-wider">
                    NPS
                  </h1>
                  <p className="text-xs sm:text-sm font-bold tracking-[0.3em] text-[#F5EEDD] mt-1">
                    SUMMERBREEZE
                  </p>
                </div>
                <p className="mt-5 text-sm sm:text-lg text-[#4A5D54] max-w-md font-medium">
                  Your items, live photos, Rand total &amp; tip options appear here automatically as your order is prepared.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-[#0B3D2E]">
                  <span className="px-3 py-1 rounded-lg bg-white border border-[#D4C8AA]">
                    VAT 15% Included
                  </span>
                  <span className="px-3 py-1 rounded-lg bg-white border border-[#D4C8AA]">
                    7, 11th Avenue, Summerstrand, Gqeberha
                  </span>
                </div>
              </div>

              {/* Featured Special Card + Scan QR */}
              <div className="lg:col-span-5 flex flex-col gap-4">
                {activeSpecials[0] && (
                  <div className="flex-1 bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl overflow-hidden shadow-xl flex flex-col text-[#0B3D2E]">
                    <div className="relative">
                      <ProductVisual
                        name={activeSpecials[0].title}
                        category={activeSpecials[0].category}
                        imageUrl={activeSpecials[0].imageUrl}
                        imageKey={activeSpecials[0].imageKey || 'svg_main'}
                        available={true}
                      />
                      <span className="absolute top-3 left-3 px-3 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-xs font-extrabold shadow">
                        {activeSpecials[0].badge}
                      </span>
                    </div>
                    <div className="p-5 flex-1 flex flex-col justify-between bg-white">
                      <div>
                        <h2 className="text-lg sm:text-xl font-extrabold text-[#0B3D2E]">
                          {activeSpecials[0].title}
                        </h2>
                        <p className="text-xs sm:text-sm text-[#4A5D54] mt-1">
                          {activeSpecials[0].subtitle}
                        </p>
                      </div>
                      <div className="mt-4 pt-3 border-t border-[#E2D9C5] flex items-baseline justify-between">
                        <span className="text-xs font-bold uppercase text-[#9F7C17]">
                          Today’s Special Price
                        </span>
                        <div className="flex items-baseline gap-2 font-mono">
                          {activeSpecials[0].originalPrice && (
                            <span className="text-sm line-through text-[#6D6552]">
                              {formatRandComma(activeSpecials[0].originalPrice)}
                            </span>
                          )}
                          <span className="text-2xl font-extrabold text-[#0B3D2E]">
                            {formatRandComma(activeSpecials[0].price)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="bg-[#072A1F] border border-[#C9A227]/50 rounded-2xl p-4 flex items-center gap-4">
                  <div className="bg-white p-1.5 rounded-xl shrink-0">
                    <QRCodeSVG value={qrMenuLink} size={64} bgColor="#FFFFFF" fgColor="#0B3D2E" />
                  </div>
                  <div className="text-xs">
                    <p className="font-bold text-[#C9A227]">Scan Menu on Your Phone</p>
                    <p className="text-[#F5EEDD]/80 mt-0.5">
                      Browse photos, ingredients &amp; Specials right from your table.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {(customerStage === 'ordering' || customerStage === 'paying') && (
            /* ORDERING & PAYING: Live Item Pictures, Names, Qty, Prices, Tap Details, Tip + Card/Cash */
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Order Items with Photos */}
              <div
                className={`${
                  customerStage === 'paying' ? 'lg:col-span-7' : 'lg:col-span-12'
                } bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl overflow-hidden shadow-2xl flex flex-col`}
              >
                <div className="px-5 sm:px-8 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#C9A227]">
                      {liveTill.stationLabel} · {liveTill.staffName}
                    </p>
                    <h1 className="text-lg sm:text-2xl font-extrabold text-[#F5EEDD]">
                      {liveTill.orderType} · {liveTill.tableOrCustomer || 'Walk-In'}
                    </h1>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {liveTill.estimatedMinutes && (
                      <span className="px-3 py-1 rounded-xl bg-[#C9A227] text-[#0B3D2E] font-mono text-sm font-extrabold inline-flex items-center gap-1.5">
                        <Clock className="w-4 h-4" />
                        Est. Ready: ~{liveTill.estimatedMinutes} mins
                      </span>
                    )}
                    <span className="px-3 py-1 rounded-xl bg-[#072A1F] border border-[#C9A227]/45 font-mono text-sm font-bold text-[#C9A227]">
                      {totalItems} {totalItems === 1 ? 'Item' : 'Items'} · Tap photo for details
                    </span>
                  </div>
                </div>

                <div className="flex-1 divide-y divide-[#E2D9C5] bg-white px-4 sm:px-7 py-2 overflow-y-auto max-h-[55vh]">
                  {liveTill.cart.map((item, idx) => {
                    const lookupId = item.baseProductId || item.productId.split('::')[0];
                    const matchedProd = bundle.products.find((p) => p.id === lookupId);
                    const itemOpt =
                      item.optionsLabel || formatOptionsLabel(item.quickChoices, item.itemNote);
                    return (
                      <div
                        key={`${item.productId}-${idx}`}
                        className="py-3.5 flex items-center justify-between gap-3 sm:gap-5"
                      >
                        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                          <button
                            type="button"
                            onClick={() => matchedProd && setDetailProduct(matchedProd)}
                            className="w-16 sm:w-20 shrink-0 rounded-xl overflow-hidden focus:outline-none focus:ring-2 focus:ring-[#C9A227]"
                            title="Tap for dish ingredients & prep time"
                          >
                            <ProductVisual
                              name={item.name}
                              category={item.category}
                              imageUrl={matchedProd?.imageUrl}
                              imageKey={matchedProd?.imageKey || 'svg_main'}
                              available={true}
                            />
                          </button>

                          <span className="min-w-[44px] h-10 sm:h-12 px-2 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-mono text-lg sm:text-2xl font-bold flex items-center justify-center shrink-0">
                            {item.quantity}x
                          </span>

                          <button
                            type="button"
                            onClick={() => matchedProd && setDetailProduct(matchedProd)}
                            className="text-left min-w-0"
                          >
                            <p className="text-base sm:text-xl font-bold text-[#0B3D2E] truncate hover:underline">
                              {item.name}
                            </p>
                            <p className="text-xs sm:text-sm text-[#4A5D54] font-mono tabular-nums">
                              {formatRandComma(item.price)} each
                              {matchedProd ? ` · ~${matchedProd.prepMinutes}m prep` : ''}
                            </p>
                            {itemOpt && (
                              <p className="text-xs sm:text-sm font-bold text-[#9F7C17] mt-0.5">
                                • {itemOpt}
                              </p>
                            )}
                          </button>
                        </div>

                        <span className="font-mono text-lg sm:text-2xl font-extrabold text-[#9F7C17] tabular-nums shrink-0">
                          {formatRandComma(item.price * item.quantity)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {(liveTill.orderQuickChoices?.length ||
                  hasRoomServiceDetails(liveTill.roomServiceDetails) ||
                  liveTill.notes) && (
                  <div className="px-5 sm:px-8 py-2.5 bg-[#FAF4E6] border-t border-[#D4C8AA] text-xs sm:text-sm text-[#0B3D2E] space-y-0.5">
                    {liveTill.orderQuickChoices && liveTill.orderQuickChoices.length > 0 && (
                      <p className="font-bold">
                        Preferences: {liveTill.orderQuickChoices.join(' • ')}
                      </p>
                    )}
                    {hasRoomServiceDetails(liveTill.roomServiceDetails) && (
                      <p className="font-bold text-[#9F7C17]">
                        Room Service: {formatRoomServiceSummary(liveTill.roomServiceDetails)}
                      </p>
                    )}
                    {liveTill.notes && <p className="italic">Note: {liveTill.notes}</p>}
                  </div>
                )}

                {/* Live Rand Summary */}
                <div className="px-5 sm:px-8 py-4 sm:py-5 bg-[#0B3D2E] text-[#F5EEDD] space-y-1.5">
                  <div className="flex justify-between text-sm sm:text-base text-[#F5EEDD]/80">
                    <span>Subtotal</span>
                    <span className="font-mono font-semibold">{formatRandComma(liveTill.subtotal)}</span>
                  </div>
                  {liveTill.discountAmount > 0 && (
                    <div className="flex justify-between text-sm sm:text-base text-[#C9A227]">
                      <span>Discount ({liveTill.discountPercent}%)</span>
                      <span className="font-mono font-semibold">
                        -{formatRandComma(liveTill.discountAmount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm sm:text-base text-[#F5EEDD]/80">
                    <span>VAT Included ({(liveTill.taxRate * 100).toFixed(0)}%)</span>
                    <span className="font-mono font-semibold">{formatRandComma(liveTill.taxAmount)}</span>
                  </div>
                  {tipRand > 0 && (
                    <div className="flex justify-between text-sm sm:text-base text-[#C9A227] font-bold">
                      <span>Selected Server Tip ({guestTipPercent}%)</span>
                      <span className="font-mono">+{formatRandComma(tipRand)}</span>
                    </div>
                  )}
                  <div className="pt-3 mt-1 border-t border-[#F5EEDD]/20 flex items-baseline justify-between gap-4">
                    <span className="font-serif-brand text-2xl sm:text-4xl font-bold text-[#F5EEDD]">
                      Total Due
                    </span>
                    <span className="font-mono text-4xl sm:text-6xl font-extrabold text-[#C9A227] tabular-nums">
                      {formatRandComma(totalWithTip)}
                    </span>
                  </div>
                </div>
              </div>

              {/* PAYING PANEL: Tip 5/10/15/20% + Card/Cash */}
              {customerStage === 'paying' && (
                <div className="lg:col-span-5 bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-5 shadow-2xl">
                  <div className="space-y-4">
                    <div className="text-center">
                      <span className="inline-block px-3 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-xs font-bold uppercase tracking-wider">
                        Ready to Settle Bill
                      </span>
                      <h2 className="text-2xl font-extrabold text-[#0B3D2E] mt-2">
                        Choose Payment &amp; Tip
                      </h2>
                    </div>

                    {/* Card / Cash Selection */}
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#4A5D54]">
                        Preferred Payment Method
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => handleGuestSelectPayment('Card')}
                          className={`min-h-[56px] rounded-2xl border-2 font-bold text-base inline-flex items-center justify-center gap-2 transition-all ${
                            guestPayChoice === 'Card'
                              ? 'bg-[#0B3D2E] border-[#C9A227] text-[#C9A227] shadow-md'
                              : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                          }`}
                        >
                          <CreditCard className="w-5 h-5" />
                          Card
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGuestSelectPayment('Cash')}
                          className={`min-h-[56px] rounded-2xl border-2 font-bold text-base inline-flex items-center justify-center gap-2 transition-all ${
                            guestPayChoice === 'Cash'
                              ? 'bg-[#0B3D2E] border-[#C9A227] text-[#C9A227] shadow-md'
                              : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                          }`}
                        >
                          <Banknote className="w-5 h-5" />
                          Cash
                        </button>
                      </div>
                    </div>

                    {/* Tip Cards 5 / 10 / 15 / 20% */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <p className="font-bold uppercase tracking-wider text-[#4A5D54]">
                          Add a Tip for {liveTill.staffName}
                        </p>
                        {tipRand > 0 && (
                          <span className="font-mono font-extrabold text-[#9F7C17]">
                            +{formatRandComma(tipRand)}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {TIP_CARDS.filter((c) => c.percent <= (bundle.maxTipPercent || 20)).map(
                          (card) => {
                            const active = guestTipPercent === card.percent;
                            const randAmt = ((liveTill.total * card.percent) / 100).toFixed(0);
                            return (
                              <button
                                key={card.percent}
                                type="button"
                                onClick={() => handleGuestSelectTip(card.percent)}
                                className={`p-2 rounded-2xl border-2 text-center transition-all ${
                                  active
                                    ? 'bg-[#C9A227] border-[#0B3D2E] text-[#0B3D2E] shadow'
                                    : 'bg-white border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                                }`}
                              >
                                <div className="text-base leading-none">{card.badge}</div>
                                <div className="text-xs font-extrabold mt-1">{card.label}</div>
                                <div className="text-[10px] font-mono opacity-80">
                                  {card.percent === 0 ? card.caption : `R${randAmt}`}
                                </div>
                              </button>
                            );
                          }
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-white border border-[#D4C8AA] text-center space-y-1">
                    <p className="text-xs text-[#4A5D54]">Total with {guestPayChoice} &amp; Tip</p>
                    <p className="font-mono text-3xl font-extrabold text-[#0B3D2E]">
                      {formatRandComma(totalWithTip)}
                    </p>
                    <p className="text-[11px] font-semibold text-[#9F7C17]">
                      Staff will finalize payment at the till
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {customerStage === 'thank_you' && liveTill.lastCompletedOrder && (
            /* THANK YOU + INTERACTIVE 1-5 STAR GUEST RATING */
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              <div className="lg:col-span-6 bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-3xl p-8 sm:p-12 text-center shadow-2xl">
                <div className="w-16 h-16 rounded-2xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <p className="text-sm font-bold text-[#0B3D2E]">
                  Order #{liveTill.lastCompletedOrder.orderNumber} Confirmed ·{' '}
                  {liveTill.lastCompletedOrder.paymentMethod}
                </p>
                <h1 className="mt-2 font-serif-brand text-3xl sm:text-5xl font-bold text-[#0B3D2E]">
                  Thank You!
                </h1>
                <p className="mt-3 font-mono text-4xl sm:text-5xl font-extrabold text-[#9F7C17]">
                  {formatRandComma(liveTill.lastCompletedOrder.total)}
                </p>
                {(liveTill.lastCompletedOrder.estimatedMinutes ||
                  liveTill.lastCompletedOrder.etaMinutes) && (
                  <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-sm font-extrabold">
                    <Clock className="w-4 h-4" />
                    <span>
                      Est. Ready / Service: ~
                      {liveTill.lastCompletedOrder.estimatedMinutes ??
                        liveTill.lastCompletedOrder.etaMinutes}{' '}
                      mins
                    </span>
                  </div>
                )}
                {liveTill.lastCompletedOrder.paymentMethod === 'Cash' &&
                  liveTill.lastCompletedOrder.cashTendered !== undefined && (
                    <p className="mt-3 font-mono text-lg font-bold text-[#0B3D2E]">
                      Change Due:{' '}
                      {formatRandComma(
                        Math.max(
                          0,
                          liveTill.lastCompletedOrder.cashTendered -
                            liveTill.lastCompletedOrder.total
                        )
                      )}
                    </p>
                  )}
              </div>

              <div className="lg:col-span-6 bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-3xl p-6 sm:p-8 shadow-2xl">
                {fbSubmittedOrderId === liveTill.lastCompletedOrder.id ? (
                  <div className="text-center py-8 space-y-2">
                    <CheckCircle2 className="w-12 h-12 text-[#16A34A] mx-auto" />
                    <h2 className="text-xl font-extrabold text-[#0B3D2E]">
                      Thank You for Your Rating!
                    </h2>
                    <p className="text-xs text-[#4A5D54]">
                      Your feedback helps {liveTill.lastCompletedOrder.waiterName || 'our team'}{' '}
                      and {bundle.restaurantName} improve every visit.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleGuestFeedbackSubmit} className="space-y-4">
                    <div>
                      <h2 className="text-xl font-extrabold text-[#0B3D2E]">
                        Rate Your Experience Today
                      </h2>
                      <p className="text-xs text-[#4A5D54]">
                        Served by{' '}
                        <strong>
                          {liveTill.lastCompletedOrder.waiterName ||
                            liveTill.lastCompletedOrder.cashierName ||
                            'Our Team'}
                        </strong>
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3 rounded-2xl bg-white border border-[#D4C8AA]">
                        <p className="text-xs font-bold text-[#0B3D2E] mb-1.5">Service Rating</p>
                        <div className="flex gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setFbServiceRating(star)}
                              className="p-1"
                            >
                              <Star
                                className={`w-6 h-6 ${
                                  star <= fbServiceRating
                                    ? 'fill-[#C9A227] text-[#C9A227]'
                                    : 'text-[#D4C8AA]'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl bg-white border border-[#D4C8AA]">
                        <p className="text-xs font-bold text-[#0B3D2E] mb-1.5">Food &amp; Drinks</p>
                        <div className="flex gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setFbFoodRating(star)}
                              className="p-1"
                            >
                              <Star
                                className={`w-6 h-6 ${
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

                    <input
                      type="text"
                      value={fbComment}
                      onChange={(e) => setFbComment(e.target.value)}
                      placeholder="Optional compliment or note for our manager..."
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#D4C8AA] text-xs"
                    />

                    <button
                      type="submit"
                      className="w-full min-h-[44px] rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-bold"
                    >
                      Submit Guest Rating
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </main>
      ) : (
        /* ==================== TV DIGITAL MENU BOARD MODE ==================== */
        <main
          ref={scrollContainerRef}
          onMouseEnter={() => setScrollPaused(true)}
          onMouseLeave={() => setScrollPaused(false)}
          className="flex-1 overflow-y-auto px-4 sm:px-8 py-5 space-y-6"
        >
          {/* Special Day & Moment Hero Strip */}
          <section className="bg-gradient-to-r from-[#072A1F] via-[#0B3D2E] to-[#114D3A] border-2 border-[#C9A227] rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-lg">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#C9A227] text-[#0B3D2E] text-[11px] font-extrabold uppercase">
                <Sparkles className="w-3.5 h-3.5" />
                {specialBanner.badge || 'NPS SUMMERBREEZE SPECIAL'}
              </span>
              <h1 className="font-serif-brand text-2xl sm:text-3xl font-bold text-[#F5EEDD]">
                {specialBanner.title}
              </h1>
              <p className="text-xs sm:text-sm text-[#F5EEDD]/85">{specialBanner.subtitle}</p>
            </div>

            <div className="flex items-center gap-3 bg-[#072A1F] border border-[#C9A227]/50 rounded-2xl p-2.5 shrink-0 self-start md:self-auto">
              <div className="bg-white p-1.5 rounded-lg">
                <QRCodeSVG value={qrMenuLink} size={56} bgColor="#FFFFFF" fgColor="#0B3D2E" />
              </div>
              <div className="text-xs pr-2">
                <p className="font-bold text-[#C9A227]">Scan to Order</p>
                <p className="text-[11px] text-[#F5EEDD]/80">Phone Menu &amp; Table Pay</p>
              </div>
            </div>
          </section>

          {activeDisplay.contentMode === 'welcome_logo' ? (
            /* Welcome Logo TV Mode */
            <section className="bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-3xl p-8 sm:p-16 text-center shadow-2xl space-y-6">
              <div className="inline-block px-10 py-6 rounded-2xl bg-[#0B3D2E] border-2 border-[#C9A227]">
                <h2 className="font-serif-brand text-5xl sm:text-7xl font-bold text-[#C9A227]">
                  NPS
                </h2>
                <p className="text-sm sm:text-lg font-bold tracking-[0.35em] text-[#F5EEDD] mt-1">
                  SUMMERBREEZE
                </p>
              </div>
              <p className="text-base sm:text-2xl font-bold text-[#0B3D2E]">
                Fresh Coastal Braai, Wood-Fired Pizza, Craft Cocktails &amp; Guesthouse
              </p>
              {activeSpecials.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-left pt-4">
                  {activeSpecials.map((spc) => (
                    <div
                      key={spc.id}
                      className="bg-white border border-[#C9A227] rounded-2xl overflow-hidden shadow-sm"
                    >
                      <ProductVisual
                        name={spc.title}
                        category={spc.category}
                        imageUrl={spc.imageUrl}
                        imageKey={spc.imageKey || 'svg_main'}
                        available={true}
                      />
                      <div className="p-3">
                        <span className="text-[10px] font-extrabold text-[#9F7C17]">{spc.badge}</span>
                        <h3 className="text-sm font-bold text-[#0B3D2E] truncate">{spc.title}</h3>
                        <p className="font-mono text-base font-extrabold text-[#0B3D2E] mt-1">
                          {formatRandComma(spc.price)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <>
              {/* Featured Specials Grid (Shown on Specials or All Scrolling) */}
              {activeSpecials.length > 0 &&
                (activeDisplay.contentMode === 'specials' ||
                  activeDisplay.contentMode === 'all_scrolling') && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-serif-brand text-xl sm:text-2xl font-bold text-[#C9A227] flex items-center gap-2">
                        <Sparkles className="w-5 h-5" />
                        Today’s Featured Specials
                      </h2>
                      <span className="text-xs text-[#F5EEDD]/75">VAT 15% Included</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {activeSpecials.map((spc: MenuSpecial) => (
                        <article
                          key={spc.id}
                          className="bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-2xl overflow-hidden shadow-lg flex flex-col"
                        >
                          <div className="relative">
                            <ProductVisual
                              name={spc.title}
                              category={spc.category}
                              imageUrl={spc.imageUrl}
                              imageKey={spc.imageKey || 'svg_main'}
                              available={true}
                            />
                            <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[10px] font-extrabold">
                              {spc.badge}
                            </span>
                          </div>
                          <div className="p-3.5 bg-white flex-1 flex flex-col justify-between gap-2">
                            <div>
                              <h3 className="text-base font-extrabold text-[#0B3D2E]">
                                {spc.title}
                              </h3>
                              <p className="text-xs text-[#4A5D54] line-clamp-2 mt-0.5">
                                {spc.subtitle}
                              </p>
                            </div>
                            <div className="flex items-baseline justify-between pt-2 border-t border-[#E2D9C5]">
                              {spc.originalPrice ? (
                                <span className="font-mono text-xs line-through text-[#6D6552]">
                                  Was {formatRandComma(spc.originalPrice)}
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold text-[#9F7C17]">
                                  {spc.category}
                                </span>
                              )}
                              <span className="font-mono text-lg font-extrabold text-[#0B3D2E] bg-[#C9A227] px-2.5 py-0.5 rounded-lg">
                                {formatRandComma(spc.price)}
                              </span>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                )}

              {/* Category Menu Grid */}
              {tvGroupedSections.map((sec) => (
                <section key={sec.category} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-[#C9A227]/40 pb-1.5">
                    <h2 className="font-serif-brand text-xl sm:text-2xl font-bold text-[#C9A227] flex items-center gap-2">
                      <Utensils className="w-5 h-5" />
                      {sec.category}
                    </h2>
                    <span className="text-xs font-mono text-[#F5EEDD]/75">
                      {sec.items.length} items
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {sec.items.map((prod) => (
                      <article
                        key={prod.id}
                        onClick={() => setDetailProduct(prod)}
                        className="bg-[#F5EEDD] text-[#0B3D2E] border border-[#C9A227]/80 rounded-2xl overflow-hidden shadow-md flex flex-col cursor-pointer hover:border-[#C9A227] transition-transform"
                      >
                        <div className="relative">
                          <ProductVisual
                            name={prod.name}
                            category={prod.category}
                            imageUrl={prod.imageUrl}
                            imageKey={prod.imageKey}
                            available={prod.available}
                          />
                          <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-[#0B3D2E]/95 border border-[#C9A227] text-[#C9A227] font-mono text-sm sm:text-base font-extrabold shadow">
                            {formatRandComma(prod.price)}
                          </span>
                        </div>
                        <div className="p-3.5 bg-white flex-1 flex flex-col justify-between gap-1.5">
                          <h3 className="text-sm sm:text-base font-extrabold text-[#0B3D2E]">
                            {prod.name}
                          </h3>
                          <p className="text-xs text-[#4A5D54] line-clamp-2">{prod.description}</p>
                          <div className="flex items-center justify-between text-[11px] text-[#9F7C17] font-semibold pt-1">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              ~{prod.prepMinutes} mins
                            </span>
                            {prod.portionSize && <span>{prod.portionSize}</span>}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </>
          )}
        </main>
      )}

      {/* Footer */}
      <footer className="bg-[#072A1F] border-t border-[#C9A227]/35 px-4 py-2.5 text-center text-[11px] text-[#C9A227] font-medium shrink-0">
        NPS SUMMERBREEZE - 7, 11th Avenue, Summerstrand, Gqeberha
      </footer>

      {/* Read-Only Customer Dish Detail Modal */}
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
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-[#0B3D2E]/90 text-[#F5EEDD] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-[#0B3D2E]/90 text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Prep Time: ~{detailProduct.prepMinutes} mins
              </span>
            </div>

            <div className="p-5 bg-white space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase text-[#9F7C17]">
                    {detailProduct.category}
                  </span>
                  <h2 className="text-lg font-extrabold text-[#0B3D2E]">{detailProduct.name}</h2>
                </div>
                <span className="font-mono text-lg font-extrabold text-[#0B3D2E]">
                  {formatRandComma(detailProduct.price)}
                </span>
              </div>
              <p className="text-[#4A5D54] leading-relaxed">{detailProduct.description}</p>

              <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA]">
                <p className="font-bold text-[#0B3D2E] inline-flex items-center gap-1.5 mb-1">
                  <ChefHat className="w-3.5 h-3.5 text-[#9F7C17]" />
                  Key Ingredients
                </p>
                <p className="text-[#4A5D54]">
                  {resolvedIngredients.length > 0
                    ? resolvedIngredients.join(', ')
                    : detailProduct.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className="w-full min-h-[42px] rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
              >
                Close Details
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
