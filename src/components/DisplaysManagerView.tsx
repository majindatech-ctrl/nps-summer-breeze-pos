import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  Copy,
  ExternalLink,
  Megaphone,
  Monitor,
  Plus,
  Sparkles,
  Trash2,
  Tv,
  Wifi,
} from 'lucide-react';
import {
  DisplayScrollSpeed,
  MenuCategory,
  MenuSpecial,
  Product,
  UniversalDisplayConfig,
  UniversalDisplayContentMode,
  UniversalDisplayType,
} from '../types/pos';
import { buildDisplayUrl, normalizeDisplaySlug } from '../utils/displaySync';
import { formatRandComma } from '../utils/rand';
import { ProductVisual } from './ProductVisual';

interface DisplaysManagerViewProps {
  displays: UniversalDisplayConfig[];
  specials: MenuSpecial[];
  products: Product[];
  categories: MenuCategory[];
  restaurantName: string;
  onCreateDisplay: (
    display: Omit<UniversalDisplayConfig, 'id' | 'updatedAtIso'>
  ) => void;
  onUpdateDisplay: (
    displayId: string,
    updates: Partial<UniversalDisplayConfig>
  ) => void;
  onDeleteDisplay: (displayId: string) => void;
  onOpenDisplayPreview: (slug: string) => void;
  onAddSpecial: (special: Omit<MenuSpecial, 'id' | 'createdAtIso'>) => void;
  onToggleSpecial: (specialId: string) => void;
  onDeleteSpecial: (specialId: string) => void;
}

const CONTENT_MODE_OPTIONS: Array<{
  id: UniversalDisplayContentMode;
  label: string;
}> = [
  { id: 'food_menu', label: 'Food Menu' },
  { id: 'bar_menu', label: 'Bar Menu' },
  { id: 'specials', label: 'Specials' },
  { id: 'all_scrolling', label: 'All Scrolling' },
  { id: 'welcome_logo', label: 'Welcome Logo' },
];

const SCROLL_SPEED_OPTIONS: Array<{ id: DisplayScrollSpeed; label: string }> = [
  { id: 'slow', label: 'Slow' },
  { id: 'medium', label: 'Medium' },
  { id: 'fast', label: 'Fast' },
];

const PUSH_PRESETS = [
  'HAPPY HOUR 16:00 – 18:00 · 2-for-1 Cocktails & Craft Drafts!',
  'TODAY’S BRAAI SPECIAL · Signature Platter + 2 Drinks R350!',
  'WOOD-FIRED PIZZA OVEN HOT · Fresh Sourdough Pizzas Made to Order!',
  'ASK YOUR WAITER ABOUT CHEF’S KAROO LAMB & HAKE COMBO!',
];

export const DisplaysManagerView: React.FC<DisplaysManagerViewProps> = ({
  displays,
  specials,
  products,
  categories,
  onCreateDisplay,
  onUpdateDisplay,
  onDeleteDisplay,
  onOpenDisplayPreview,
  onAddSpecial,
  onToggleSpecial,
  onDeleteSpecial,
}) => {
  // Create new display form
  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newType, setNewType] = useState<UniversalDisplayType>('tv_menu');
  const [newContentMode, setNewContentMode] =
    useState<UniversalDisplayContentMode>('all_scrolling');
  const [newSpeed, setNewSpeed] = useState<DisplayScrollSpeed>('medium');
  const [newPushMsg, setNewPushMsg] = useState('');
  const [newStation, setNewStation] = useState('');
  const [formError, setFormError] = useState('');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [pushDrafts, setPushDrafts] = useState<Record<string, string>>({});

  // New Special form
  const [spcTitle, setSpcTitle] = useState('');
  const [spcSubtitle, setSpcSubtitle] = useState('');
  const [spcBadge, setSpcBadge] = useState('TODAY’S SPECIAL');
  const [spcPrice, setSpcPrice] = useState('');
  const [spcOrigPrice, setSpcOrigPrice] = useState('');
  const [spcProductId, setSpcProductId] = useState(products[0]?.id || '');
  const [spcCategory, setSpcCategory] = useState(categories[0] || 'Burgers');
  const [spcError, setSpcError] = useState('');

  const handleCopyUrl = async (slug: string) => {
    const fullUrl = buildDisplayUrl(slug);
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedSlug(slug);
      window.setTimeout(() => setCopiedSlug(null), 2000);
    } catch {
      setCopiedSlug(slug);
      window.setTimeout(() => setCopiedSlug(null), 2000);
    }
  };

  const handleAddDisplaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newName.trim();
    if (!trimmedName) {
      setFormError('Enter a display name (e.g. Lounge TV or Bar Screen).');
      return;
    }
    const computedSlug = normalizeDisplaySlug(newSlug.trim() || trimmedName);
    if (displays.some((d) => d.slug.toLowerCase() === computedSlug)) {
      setFormError(`Display link /display/${computedSlug} already exists.`);
      return;
    }

    onCreateDisplay({
      name: trimmedName.slice(0, 50),
      slug: computedSlug,
      type: newType,
      contentMode: newContentMode,
      scrollSpeed: newSpeed,
      pushMessage: newPushMsg.trim().slice(0, 180),
      pushMessageActive: Boolean(newPushMsg.trim()),
      enabled: true,
      activeStation: newStation.trim() || undefined,
    });

    setNewName('');
    setNewSlug('');
    setNewPushMsg('');
    setNewStation('');
    setFormError('');
  };

  const handleCreateSpecialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = parseFloat(spcPrice);
    if (!spcTitle.trim()) {
      setSpcError('Enter a Special title.');
      return;
    }
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setSpcError('Enter a valid Special price in Rand.');
      return;
    }
    const linked = products.find((p) => p.id === spcProductId);
    const parsedOrig = spcOrigPrice ? parseFloat(spcOrigPrice) : undefined;
    onAddSpecial({
      title: spcTitle.trim().slice(0, 80),
      subtitle: spcSubtitle.trim().slice(0, 160) || linked?.description || 'Chef featured special',
      badge: spcBadge.trim().slice(0, 28) || 'SPECIAL',
      productId: linked?.id,
      price: Number(parsedPrice.toFixed(2)),
      originalPrice:
        parsedOrig && !Number.isNaN(parsedOrig) && parsedOrig > parsedPrice
          ? Number(parsedOrig.toFixed(2))
          : undefined,
      imageUrl: linked?.imageUrl,
      imageKey: linked?.imageKey || 'svg_main',
      category: linked?.category || spcCategory,
      active: true,
    });
    setSpcTitle('');
    setSpcSubtitle('');
    setSpcPrice('');
    setSpcOrigPrice('');
    setSpcError('');
  };

  return (
    <div className="space-y-6">
      {/* Live Universal Sync Status Banner */}
      <div className="bg-[#0B3D2E] text-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#C9A227] text-[#0B3D2E] flex items-center justify-center shrink-0">
            <Tv className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#F5EEDD]">
              Universal Displays, TVs &amp; Second Screens
            </h2>
            <p className="text-xs text-[#F5EEDD]/85 mt-0.5">
              Open any link below full-screen with <strong>zero login</strong> on Smart TV browsers,
              Android TV boxes, Chromecast, mini PCs, tablets, phones, or Windows second screens.
              Every menu price, photo, Special &amp; announcement syncs live automatically.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 text-xs font-bold bg-[#072A1F] border border-[#C9A227]/45 px-3 py-2 rounded-xl text-[#C9A227]">
          <Wifi className="w-4 h-4 text-[#16A34A]" />
          <span>{displays.filter((d) => d.enabled).length} Displays Live</span>
        </div>
      </div>

      {/* Create New Display + Add Special */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Create Display Form */}
        <section className="lg:col-span-5 bg-white border border-[#E2D9C5] rounded-2xl p-5">
          <h3 className="text-base font-bold text-[#0B3D2E] flex items-center gap-2">
            <Monitor className="w-4 h-4 text-[#9F7C17]" />
            Create New Display / TV Screen
          </h3>
          <p className="text-xs text-[#4A5D54] mt-0.5 mb-4">
            Generates an instant unique link (<code className="font-mono">/display/...</code>) and scannable QR code.
          </p>

          <form onSubmit={handleAddDisplaySubmit} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-[#0B3D2E] mb-1">Display Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    if (!newSlug) {
                      setFormError('');
                    }
                  }}
                  placeholder="e.g. VIP Lounge TV"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E]"
                />
              </div>
              <div>
                <label className="block font-bold text-[#0B3D2E] mb-1">URL Code Slug</label>
                <input
                  type="text"
                  value={newSlug}
                  onChange={(e) => setNewSlug(e.target.value)}
                  placeholder={newName ? normalizeDisplaySlug(newName) : 'vip-tv'}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E] font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-[#0B3D2E] mb-1">Screen Mode</label>
                <select
                  value={newType}
                  onChange={(e) => {
                    const nextType = e.target.value as UniversalDisplayType;
                    setNewType(nextType);
                    if (nextType === 'customer_display') setNewContentMode('welcome_logo');
                  }}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E] font-semibold"
                >
                  <option value="customer_display">Customer Display (Live Till)</option>
                  <option value="tv_menu">TV Digital Menu Board</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-[#0B3D2E] mb-1">Content Filter</label>
                <select
                  value={newContentMode}
                  onChange={(e) =>
                    setNewContentMode(e.target.value as UniversalDisplayContentMode)
                  }
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E] font-semibold"
                >
                  {CONTENT_MODE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-[#0B3D2E] mb-1">Scroll Speed</label>
                <select
                  value={newSpeed}
                  onChange={(e) => setNewSpeed(e.target.value as DisplayScrollSpeed)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E] font-semibold"
                >
                  {SCROLL_SPEED_OPTIONS.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-[#0B3D2E] mb-1">Location / Station</label>
                <input
                  type="text"
                  value={newStation}
                  onChange={(e) => setNewStation(e.target.value)}
                  placeholder="e.g. Bar Counter"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E]"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-[#0B3D2E] mb-1">
                Admin Push Message (Optional)
              </label>
              <input
                type="text"
                value={newPushMsg}
                onChange={(e) => setNewPushMsg(e.target.value)}
                placeholder="Happy Hour 16:00 - 18:00 · 2-for-1 Cocktails!"
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E]"
              />
            </div>

            {formError && (
              <p className="text-xs font-bold text-[#B42318] bg-[#FEE2E2] px-3 py-2 rounded-lg">
                {formError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Create Display Screen &amp; Link
            </button>
          </form>
        </section>

        {/* Right: Featured Specials Manager (syncs to Till, QR, Customer Display & TVs) */}
        <section className="lg:col-span-7 bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#0B3D2E] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#C9A227]" />
                Featured Store Specials (Auto-Syncs Everywhere)
              </h3>
              <p className="text-xs text-[#4A5D54]">
                Active specials appear automatically on Idle Customer Displays, TV Menu Boards &amp; QR Menu.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-[#FAF4E6] border border-[#C9A227] text-xs font-bold text-[#0B3D2E]">
              {specials.filter((s) => s.active).length} Active
            </span>
          </div>

          <form
            onSubmit={handleCreateSpecialSubmit}
            className="p-3.5 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs"
          >
            <input
              type="text"
              value={spcTitle}
              onChange={(e) => setSpcTitle(e.target.value)}
              placeholder="Special Name (e.g. Friday Braai Platter)"
              className="sm:col-span-5 min-h-[36px] px-3 rounded-lg bg-white border border-[#D4C8AA]"
            />
            <input
              type="text"
              value={spcBadge}
              onChange={(e) => setSpcBadge(e.target.value)}
              placeholder="Badge (HAPPY HOUR)"
              className="sm:col-span-3 min-h-[36px] px-3 rounded-lg bg-white border border-[#D4C8AA]"
            />
            <input
              type="number"
              step="0.01"
              min="0"
              value={spcPrice}
              onChange={(e) => setSpcPrice(e.target.value)}
              placeholder="Special R"
              className="sm:col-span-2 min-h-[36px] px-3 rounded-lg bg-white border border-[#D4C8AA] font-mono"
            />
            <input
              type="number"
              step="0.01"
              min="0"
              value={spcOrigPrice}
              onChange={(e) => setSpcOrigPrice(e.target.value)}
              placeholder="Was R"
              className="sm:col-span-2 min-h-[36px] px-3 rounded-lg bg-white border border-[#D4C8AA] font-mono"
            />

            <select
              value={spcProductId}
              onChange={(e) => {
                const pid = e.target.value;
                setSpcProductId(pid);
                const found = products.find((p) => p.id === pid);
                if (found) setSpcCategory(found.category);
              }}
              className="sm:col-span-5 min-h-[36px] px-3 rounded-lg bg-white border border-[#D4C8AA]"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  Photo: {p.name} ({formatRandComma(p.price)})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={spcSubtitle}
              onChange={(e) => setSpcSubtitle(e.target.value)}
              placeholder="Description / combo note"
              className="sm:col-span-5 min-h-[36px] px-3 rounded-lg bg-white border border-[#D4C8AA]"
            />
            <button
              type="submit"
              className="sm:col-span-2 min-h-[36px] rounded-lg bg-[#C9A227] hover:bg-[#DFB93D] text-[#0B3D2E] font-bold"
            >
              + Add
            </button>
            {spcError && (
              <p className="sm:col-span-12 text-[#B42318] font-bold">{spcError}</p>
            )}
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
            {specials.map((spc) => (
              <div
                key={spc.id}
                className={`p-2.5 rounded-xl border flex items-center gap-3 ${
                  spc.active
                    ? 'bg-white border-[#C9A227]'
                    : 'bg-[#FAF4E6]/60 border-[#E2D9C5] opacity-70'
                }`}
              >
                <div className="w-16 shrink-0">
                  <ProductVisual
                    name={spc.title}
                    category={spc.category}
                    imageUrl={spc.imageUrl}
                    imageKey={spc.imageKey || 'svg_main'}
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
                      {formatRandComma(spc.price)}
                    </span>
                    {spc.originalPrice && (
                      <span className="text-[10px] line-through text-[#6D6552]">
                        {formatRandComma(spc.originalPrice)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleSpecial(spc.id)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold ${
                      spc.active
                        ? 'bg-[#16A34A] text-white'
                        : 'bg-[#E2D9C5] text-[#0B3D2E]'
                    }`}
                  >
                    {spc.active ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSpecial(spc.id)}
                    aria-label={`Delete ${spc.title}`}
                    className="p-1 rounded-lg border border-[#E2D9C5] text-[#B42318] hover:bg-[#FEE2E2]"
                  >
                    <Trash2 className="w-3.5 h-3.5 mx-auto" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Configured Displays & TV Boards Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {displays.map((disp) => {
          const fullUrl = buildDisplayUrl(disp.slug);
          const draftMsg =
            pushDrafts[disp.id] !== undefined ? pushDrafts[disp.id] : disp.pushMessage;

          return (
            <article
              key={disp.id}
              className={`rounded-2xl border-2 p-5 space-y-4 transition-all ${
                disp.enabled
                  ? 'bg-white border-[#C9A227] shadow-sm'
                  : 'bg-[#FAF4E6] border-[#D4C8AA] opacity-80'
              }`}
            >
              {/* Card Header */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      disp.type === 'customer_display'
                        ? 'bg-[#0B3D2E] text-[#C9A227]'
                        : 'bg-[#C9A227] text-[#0B3D2E]'
                    }`}
                  >
                    {disp.type === 'customer_display' ? (
                      <Monitor className="w-5 h-5" />
                    ) : (
                      <Tv className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-[#0B3D2E]">{disp.name}</h3>
                      <span className="px-2 py-0.5 rounded-md bg-[#FAF4E6] border border-[#D4C8AA] text-[10px] font-bold text-[#0B3D2E]">
                        {disp.type === 'customer_display' ? 'Customer Till Screen' : 'TV Digital Menu'}
                      </span>
                      {disp.activeStation && (
                        <span className="text-[11px] font-semibold text-[#4A5D54]">
                          · {disp.activeStation}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xs font-bold text-[#9F7C17] mt-0.5">
                      /display/{disp.slug}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateDisplay(disp.id, { enabled: !disp.enabled })}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold transition-colors ${
                      disp.enabled
                        ? 'bg-[#16A34A] text-white'
                        : 'bg-[#E2D9C5] text-[#0B3D2E]'
                    }`}
                  >
                    {disp.enabled ? 'Screen ON' : 'Screen OFF'}
                  </button>
                  {displays.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteDisplay(disp.id)}
                      aria-label={`Delete ${disp.name}`}
                      className="min-h-[34px] min-w-[34px] rounded-xl border border-[#E2D9C5] text-[#B42318] hover:bg-[#FEE2E2] flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* QR + URL + Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                {/* Scannable QR for Smart TV / Tablet / Phone */}
                <div className="sm:col-span-4 flex flex-col items-center p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA]">
                  <div className="bg-white p-2 rounded-lg border border-[#D4C8AA]">
                    <QRCodeSVG
                      value={fullUrl}
                      size={104}
                      bgColor="#FFFFFF"
                      fgColor="#0B3D2E"
                      level="M"
                    />
                  </div>
                  <p className="text-[10px] font-bold text-[#0B3D2E] mt-2 text-center">
                    Scan on TV / Tablet / Phone
                  </p>
                </div>

                {/* Live Settings */}
                <div className="sm:col-span-8 space-y-2.5 text-xs">
                  {/* Link + Copy + Open */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl(disp.slug)}
                      className="min-h-[34px] px-3 py-1 rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] hover:border-[#C9A227] text-[#0B3D2E] font-bold inline-flex items-center gap-1.5"
                    >
                      {copiedSlug === disp.slug ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                          Link Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#9F7C17]" />
                          Copy Display Link
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenDisplayPreview(disp.slug)}
                      className="min-h-[34px] px-3 py-1 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] font-bold inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Full Screen Preview
                    </button>
                  </div>

                  {/* Content Choice & Speed */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#4A5D54] mb-1">
                        Display Content
                      </label>
                      <select
                        value={disp.contentMode}
                        onChange={(e) =>
                          onUpdateDisplay(disp.id, {
                            contentMode: e.target.value as UniversalDisplayContentMode,
                          })
                        }
                        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E] font-bold"
                      >
                        {CONTENT_MODE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#4A5D54] mb-1">
                        Scroll Speed
                      </label>
                      <div className="grid grid-cols-3 gap-1">
                        {SCROLL_SPEED_OPTIONS.map((sp) => {
                          const active = disp.scrollSpeed === sp.id;
                          return (
                            <button
                              key={sp.id}
                              type="button"
                              onClick={() => onUpdateDisplay(disp.id, { scrollSpeed: sp.id })}
                              className={`min-h-[34px] rounded-lg border font-bold text-[11px] ${
                                active
                                  ? 'bg-[#C9A227] border-[#0B3D2E] text-[#0B3D2E]'
                                  : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                              }`}
                            >
                              {sp.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Admin Push Message Controls */}
              <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0B3D2E] inline-flex items-center gap-1.5">
                    <Megaphone className="w-3.5 h-3.5 text-[#9F7C17]" />
                    Admin Live Push Message
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDisplay(disp.id, {
                        pushMessageActive: !disp.pushMessageActive,
                      })
                    }
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      disp.pushMessageActive
                        ? 'bg-[#C9A227] text-[#0B3D2E]'
                        : 'bg-[#E2D9C5] text-[#4A5D54]'
                    }`}
                  >
                    {disp.pushMessageActive ? 'Banner ON' : 'Banner OFF'}
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draftMsg}
                    onChange={(e) =>
                      setPushDrafts((prev) => ({ ...prev, [disp.id]: e.target.value }))
                    }
                    placeholder="Push announcement (e.g. Happy Hour 16:00 - 18:00...)"
                    className="flex-1 min-h-[36px] px-3 rounded-lg bg-white border border-[#D4C8AA] text-[#0B3D2E]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDisplay(disp.id, {
                        pushMessage: draftMsg.trim(),
                        pushMessageActive: Boolean(draftMsg.trim()),
                      })
                    }
                    className="min-h-[36px] px-3 rounded-lg bg-[#0B3D2E] text-[#C9A227] font-bold whitespace-nowrap"
                  >
                    Push Live
                  </button>
                </div>

                <div className="flex flex-wrap gap-1">
                  {PUSH_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setPushDrafts((prev) => ({ ...prev, [disp.id]: preset }));
                        onUpdateDisplay(disp.id, {
                          pushMessage: preset,
                          pushMessageActive: true,
                        });
                      }}
                      className="px-2 py-0.5 rounded bg-white border border-[#D4C8AA] hover:border-[#C9A227] text-[10px] font-semibold text-[#0B3D2E]"
                    >
                      {preset.split('·')[0].trim()}
                    </button>
                  ))}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
