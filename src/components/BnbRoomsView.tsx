import React, { useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  CalendarPlus,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  HeartHandshake,
  Minus,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Sparkles,
  Trash2,
  UserCheck,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  BnbRoom,
  PaymentMethod,
  PosOrder,
  QrMenuSettings,
  SettlementMode,
  SplitBillEntry,
  TipCategory,
} from '../types/pos';
import {
  formatOptionsLabel,
  formatRoomServiceSummary,
  hasRoomServiceDetails,
} from '../utils/orderPreferences';
import { formatRandComma } from '../utils/rand';
import {
  buildEqualSplits,
  summarizeSplits,
  TIP_CATEGORY_OPTIONS,
} from '../utils/settlementUtils';

export interface RoomBookingPayload {
  guestName: string;
  guestPhone: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  guestCount: number;
  depositPaid: number;
  notes?: string;
}

export interface RoomCheckoutSettlement {
  totalBill: number;
  tipAmount: number;
  tipType?: TipCategory;
  tipRecipient?: string;
  paymentMethod: PaymentMethod;
  settlementMode: SettlementMode;
  splitCashAmount?: number;
  splitCardAmount?: number;
  splitEntries?: SplitBillEntry[];
  balanceDue?: number;
  paidAmount?: number;
}

interface BnbRoomsViewProps {
  rooms: BnbRoom[];
  orders?: PosOrder[];
  canManageGuests?: boolean;
  canHousekeeping?: boolean;
  canAdminQr?: boolean;
  staffName?: string;
  maxTipPercent?: number;
  qrSettings?: QrMenuSettings;
  onUpdateQrSettings?: (next: QrMenuSettings) => void;
  onAddRoom?: (room: Omit<BnbRoom, 'id' | 'folioCharges'>) => void;
  onEditRoom?: (roomId: string, updates: Partial<BnbRoom>) => void;
  onDeleteRoom?: (roomId: string) => void;
  onReorderRoom?: (roomId: string, direction: 'left' | 'right') => void;
  onBookRoom?: (roomId: string, data: RoomBookingPayload) => void;
  onCheckInRoom: (
    roomId: string,
    guestName: string,
    guestPhone: string,
    nights: number,
    extra?: Partial<RoomBookingPayload>
  ) => void;
  onCancelRoomBooking?: (roomId: string) => void;
  onAddRoomCharge: (roomId: string, description: string, amount: number) => void;
  onUpdateRoomBill?: (roomId: string, updates: Partial<BnbRoom>) => void;
  onCheckOutRoom: (roomId: string, settlement?: RoomCheckoutSettlement) => void;
  onMarkRoomClean: (roomId: string) => void;
  onStartRoomServiceOrder: (room: BnbRoom, mode?: 'order' | 'open_tab') => void;
  onUpdateHousekeeping?: (roomId: string, updates: Partial<BnbRoom>) => void;
  onUpdateOrderEta?: (orderId: string, etaMinutes: number) => void;
}

const HOUSEKEEPING_SERVICES = [
  'Fresh Towels',
  'Bed Linen Change',
  'Bathroom Sanitized',
  'Refill Coffee & Rooibos',
] as const;

const TIP_PRESETS = [0, 5, 10, 15, 20];

function addDaysIso(startIso: string, nights: number): string {
  const dt = new Date(`${startIso}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return startIso;
  dt.setDate(dt.getDate() + Math.max(1, nights));
  return dt.toISOString().slice(0, 10);
}

function diffDaysIso(startIso: string, endIso: string): number {
  const s = new Date(`${startIso}T12:00:00`).getTime();
  const e = new Date(`${endIso}T12:00:00`).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 1;
  return Math.max(1, Math.round((e - s) / (24 * 60 * 60 * 1000)));
}

function buildRoomGeneralQrUrl(): string {
  if (typeof window === 'undefined') return '?view=qrmenu';
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('view', 'qrmenu');
  return url.toString();
}

function buildDedicatedRoomQrUrl(roomNumber: string): string {
  if (typeof window === 'undefined') {
    return `?view=qrmenu&room=${encodeURIComponent(roomNumber)}`;
  }
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('view', 'qrmenu');
  url.searchParams.set('room', roomNumber);
  return url.toString();
}

async function compressRoomPhoto(file: File): Promise<string> {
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

export const BnbRoomsView: React.FC<BnbRoomsViewProps> = ({
  rooms,
  orders = [],
  canManageGuests = true,
  canHousekeeping = true,
  canAdminQr = false,
  staffName = 'Cleaner',
  maxTipPercent = 20,
  qrSettings,
  onUpdateQrSettings,
  onAddRoom,
  onEditRoom,
  onDeleteRoom,
  onReorderRoom,
  onBookRoom,
  onCheckInRoom,
  onCancelRoomBooking,
  onAddRoomCharge,
  onUpdateRoomBill,
  onCheckOutRoom,
  onMarkRoomClean,
  onStartRoomServiceOrder,
  onUpdateHousekeeping,
  onUpdateOrderEta,
}) => {
  const isHousekeepingOnly = canHousekeeping && !canManageGuests;
  const [viewMode, setViewMode] = useState<'rooms' | 'housekeeping'>(
    isHousekeepingOnly ? 'housekeeping' : 'rooms'
  );

  // Add / Edit / QR Room Modals
  const [addRoomModalOpen, setAddRoomModalOpen] = useState(false);
  const [newRoomNum, setNewRoomNum] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomCapacity, setNewRoomCapacity] = useState('2');
  const [newRoomBeds, setNewRoomBeds] = useState('Queen Bed');
  const [newRoomPrice, setNewRoomPrice] = useState('1450');
  const [newRoomPhotoUrl, setNewRoomPhotoUrl] = useState('');
  const addRoomFileRef = useRef<HTMLInputElement>(null);
  const addRoomCameraRef = useRef<HTMLInputElement>(null);

  const [editRoomTarget, setEditRoomTarget] = useState<BnbRoom | null>(null);
  const [editRoomNum, setEditRoomNum] = useState('');
  const [editRoomName, setEditRoomName] = useState('');
  const [editRoomCapacity, setEditRoomCapacity] = useState('2');
  const [editRoomBeds, setEditRoomBeds] = useState('');
  const [editRoomPrice, setEditRoomPrice] = useState('');
  const [editRoomPhotoUrl, setEditRoomPhotoUrl] = useState('');
  const [confirmDeleteRoomId, setConfirmDeleteRoomId] = useState<string | null>(null);
  const editRoomFileRef = useRef<HTMLInputElement>(null);
  const editRoomCameraRef = useRef<HTMLInputElement>(null);

  const [qrRoomModalTarget, setQrRoomModalTarget] = useState<BnbRoom | 'all' | null>(null);

  const qrEnabled = qrSettings?.qrEnabled !== false;
  const qrDistributionMode = qrSettings?.distributionMode ?? 'per_table';

  const openAddRoomModal = () => {
    const numericNums = rooms
      .map((r) => parseInt(r.roomNumber.replace(/\D/g, ''), 10))
      .filter((n) => Number.isFinite(n));
    const nextNum = numericNums.length > 0 ? Math.max(...numericNums) + 1 : 101;
    setNewRoomNum(String(nextNum));
    setNewRoomName('');
    setNewRoomCapacity('2');
    setNewRoomBeds('Queen Bed');
    setNewRoomPrice('1450');
    setNewRoomPhotoUrl('');
    setAddRoomModalOpen(true);
  };

  const openEditRoomModal = (room: BnbRoom) => {
    setEditRoomTarget(room);
    setEditRoomNum(room.roomNumber);
    setEditRoomName(room.name);
    setEditRoomCapacity(String(room.capacity ?? 2));
    setEditRoomBeds(room.beds || 'Queen Bed');
    setEditRoomPrice(String(room.ratePerNight));
    setEditRoomPhotoUrl(room.photoUrl || '');
    setConfirmDeleteRoomId(null);
  };

  const handleRoomPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressRoomPhoto(file);
      setter(dataUrl);
    } catch {
      // ignore invalid image
    }
  };

  // Booking / Check-in Modal State
  const todayIso = new Date().toISOString().slice(0, 10);
  const [roomActionTarget, setRoomActionTarget] = useState<{
    room: BnbRoom;
    mode: 'book' | 'checkin';
  } | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [checkInDate, setCheckInDate] = useState(todayIso);
  const [checkOutDate, setCheckOutDate] = useState(addDaysIso(todayIso, 2));
  const [nights, setNights] = useState('2');
  const [guestCount, setGuestCount] = useState('2');
  const [depositPaid, setDepositPaid] = useState('500');
  const [bookingNotes, setBookingNotes] = useState('');
  const [recentRoomBooking, setRecentRoomBooking] = useState<BnbRoom | null>(null);
  const [bookingBlockError, setBookingBlockError] = useState('');

  // Extra Charge Modal State
  const [chargeRoom, setChargeRoom] = useState<BnbRoom | null>(null);
  const [chargeDesc, setChargeDesc] = useState('');
  const [chargeAmt, setChargeAmt] = useState('');

  // Room Folio / Settlement Modal State
  const [folioRoom, setFolioRoom] = useState<BnbRoom | null>(null);
  const [settlementMode, setSettlementMode] = useState<SettlementMode>('pay_now');
  const [payMethod, setPayMethod] = useState<'Card' | 'Cash' | 'Split' | 'EFT'>('Card');
  const [splitCash, setSplitCash] = useState('');
  const [splitCard, setSplitCard] = useState('');
  const [splitCount, setSplitCount] = useState(2);
  const [splitEntries, setSplitEntries] = useState<SplitBillEntry[]>([]);
  const [depositAddInput, setDepositAddInput] = useState('0');
  const [tipMode, setTipMode] = useState<'none' | 'percent' | 'custom'>('none');
  const [tipPercent, setTipPercent] = useState(0);
  const [customTip, setCustomTip] = useState('');
  const [tipType, setTipType] = useState<TipCategory>('room');
  const [tipRecipientInput, setTipRecipientInput] = useState(staffName || 'Reception');

  const openRoomModal = (room: BnbRoom, mode: 'book' | 'checkin') => {
    setBookingBlockError('');
    if (room.status === 'Occupied' || room.status === 'Reserved') {
      setBookingBlockError(
        `Room ${room.roomNumber} is already ${room.status} by ${room.guestName || 'Guest'}.`
      );
      return;
    }
    setRoomActionTarget({ room, mode });
    setGuestName(room.guestName || '');
    setGuestPhone(room.guestPhone || '');
    const start = room.checkInDate || todayIso;
    const n = room.nights || 2;
    setCheckInDate(start);
    setCheckOutDate(room.checkOutDate || addDaysIso(start, n));
    setNights(String(n));
    setGuestCount(String(room.guestCount || 2));
    setDepositPaid(mode === 'book' ? '500' : '0');
    setBookingNotes(room.notes || '');
  };

  const openFolioModal = (room: BnbRoom) => {
    const subtotal =
      room.ratePerNight * room.nights +
      room.folioCharges.reduce((s, c) => s + c.amount, 0);
    const dep = room.depositPaid || 0;
    const netBase = Math.max(0, Number((subtotal - dep).toFixed(2)));
    setFolioRoom(room);
    setSettlementMode('pay_now');
    setPayMethod('Card');
    setTipType(room.tipType || 'room');
    setTipRecipientInput(room.tipRecipient || staffName || 'Reception');
    const half = Number((netBase / 2).toFixed(2));
    setSplitCash(half.toFixed(2));
    setSplitCard((netBase - half).toFixed(2));
    setSplitEntries(
      room.splitEntries && room.splitEntries.length > 0
        ? room.splitEntries
        : buildEqualSplits(netBase, Math.max(2, room.guestCount || 2), 0)
    );
    setSplitCount(Math.max(2, room.guestCount || 2));
    setDepositAddInput(String(dep));
    setTipMode('none');
    setTipPercent(0);
    setCustomTip('');
  };

  const handleRoomFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomActionTarget || !guestName.trim()) return;
    const { room, mode } = roomActionTarget;
    if (room.status === 'Occupied' || room.status === 'Reserved') {
      setBookingBlockError(
        `Room ${room.roomNumber} cannot be booked twice (already ${room.status} for ${room.guestName || 'Guest'}).`
      );
      return;
    }

    const parsedNights = Math.max(1, parseInt(nights, 10) || 1);
    const payload: RoomBookingPayload = {
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim() || '082 000 0000',
      checkInDate,
      checkOutDate: checkOutDate || addDaysIso(checkInDate, parsedNights),
      nights: parsedNights,
      guestCount: Math.max(1, parseInt(guestCount, 10) || 1),
      depositPaid: Math.max(0, parseFloat(depositPaid) || 0),
      notes: bookingNotes.trim() || undefined,
    };

    if (mode === 'book' && onBookRoom) {
      onBookRoom(room.id, payload);
      setRecentRoomBooking({
        ...room,
        status: 'Reserved',
        ...payload,
      });
    } else {
      onCheckInRoom(room.id, payload.guestName, payload.guestPhone, payload.nights, payload);
      setRecentRoomBooking({
        ...room,
        status: 'Occupied',
        ...payload,
      });
    }

    setRoomActionTarget(null);
    setGuestName('');
    setGuestPhone('');
    setBookingNotes('');
  };

  const handleChargeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chargeRoom || !chargeDesc.trim()) return;
    const amt = parseFloat(chargeAmt);
    if (Number.isNaN(amt) || amt <= 0) return;
    onAddRoomCharge(chargeRoom.id, chargeDesc.trim(), Number(amt.toFixed(2)));
    setChargeRoom(null);
    setChargeDesc('');
    setChargeAmt('');
  };

  const toggleServiceItem = (room: BnbRoom, service: string) => {
    if (!onUpdateHousekeeping) return;
    const current = room.servicesRequested || [];
    const next = current.includes(service)
      ? current.filter((s) => s !== service)
      : [...current, service];
    onUpdateHousekeeping(room.id, { servicesRequested: next });
  };

  const adjustTowels = (
    room: BnbRoom,
    field: 'towelsFresh' | 'towelsUsed',
    delta: number
  ) => {
    if (!onUpdateHousekeeping) return;
    const curr = room[field] ?? (field === 'towelsFresh' ? 4 : 0);
    onUpdateHousekeeping(room.id, { [field]: Math.max(0, curr + delta) });
  };

  const occupiedCount = rooms.filter((r) => r.status === 'Occupied').length;
  const reservedCount = rooms.filter((r) => r.status === 'Reserved').length;
  const cleaningCount = rooms.filter((r) => r.status === 'Cleaning').length;
  const totalOpenFolios = rooms
    .filter((r) => r.status === 'Occupied' || r.status === 'Reserved')
    .reduce(
      (sum, r) =>
        sum +
        r.ratePerNight * r.nights +
        r.folioCharges.reduce((cSum, c) => cSum + c.amount, 0),
      0
    );

  const showHousekeeping = isHousekeepingOnly || viewMode === 'housekeeping';

  // Folio Settlement Computations
  const folioSubtotal = folioRoom
    ? folioRoom.ratePerNight * folioRoom.nights +
      folioRoom.folioCharges.reduce((s, c) => s + c.amount, 0)
    : 0;
  const activeDeposit = folioRoom
    ? settlementMode === 'deposit_balance'
      ? Math.min(folioSubtotal, Math.max(0, parseFloat(depositAddInput) || 0))
      : Math.min(folioSubtotal, folioRoom.depositPaid || 0)
    : 0;
  const folioNetBeforeTip = Math.max(0, Number((folioSubtotal - activeDeposit).toFixed(2)));
  const maxTipRand = Number(((folioNetBeforeTip * maxTipPercent) / 100).toFixed(2));
  const folioTipAmount = useMemo(() => {
    if (!folioRoom || tipMode === 'none') return 0;
    if (tipMode === 'percent') {
      return Number(
        ((folioNetBeforeTip * Math.min(tipPercent, maxTipPercent)) / 100).toFixed(2)
      );
    }
    return Number(Math.min(Math.max(0, parseFloat(customTip) || 0), maxTipRand).toFixed(2));
  }, [folioRoom, tipMode, tipPercent, maxTipPercent, folioNetBeforeTip, customTip, maxTipRand]);
  const folioTotalDue = Number((folioNetBeforeTip + folioTipAmount).toFixed(2));
  const splitSummary = useMemo(
    () => summarizeSplits(splitEntries, folioTotalDue),
    [splitEntries, folioTotalDue]
  );

  const toggleSplitMethod = (idx: number, method: SplitBillEntry['method']) => {
    setSplitEntries((prev) =>
      prev.map((sp, i) =>
        i === idx
          ? {
              ...sp,
              method,
              paid: method !== 'Pending',
              paidAtIso: method !== 'Pending' ? new Date().toISOString() : undefined,
            }
          : sp
      )
    );
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Header */}
      <div className="bg-[#F5EEDD] border border-[#C9A227]/60 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shrink-0">
            {showHousekeeping ? (
              <Sparkles className="w-5 h-5" />
            ) : (
              <BedDouble className="w-5 h-5" />
            )}
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#0B3D2E]">
              {isHousekeepingOnly
                ? 'Housekeeping · Rooms Cleaning, Towels & Services'
                : 'BNB Guest Rooms · Bookings, Open Tabs & Folios'}
            </h1>
            <p className="text-xs text-[#4A5D54]">
              {isHousekeepingOnly
                ? 'Track rooms needing cleaning, issue fresh towels, and complete room service checklists.'
                : 'Book or check guests in, start Food & Drink orders/tabs linked to rooms, split bills, and settle in Rand.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!showHousekeeping && canManageGuests && (
            <div className="flex flex-wrap items-center gap-2">
              {onAddRoom && (
                <button
                  type="button"
                  onClick={openAddRoomModal}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] border border-[#C9A227]/60 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Room</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setQrRoomModalTarget('all')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4C8AA] bg-white hover:border-[#C9A227] text-[#0B3D2E] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <QrCode className="w-4 h-4" />
                <span>Room QRs</span>
              </button>
            </div>
          )}

          {canManageGuests && canHousekeeping && (
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-[#D4C8AA]">
              <button
                type="button"
                onClick={() => setViewMode('rooms')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                  !showHousekeeping
                    ? 'bg-[#0B3D2E] text-[#C9A227]'
                    : 'text-[#0B3D2E] hover:bg-[#FAF4E6]'
                }`}
              >
                Rooms &amp; Bookings
              </button>
              <button
                type="button"
                onClick={() => setViewMode('housekeeping')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                  showHousekeeping
                    ? 'bg-[#0B3D2E] text-[#C9A227]'
                    : 'text-[#0B3D2E] hover:bg-[#FAF4E6]'
                }`}
              >
                Housekeeping
              </button>
            </div>
          )}

          <div className="flex items-center gap-6">
            <div>
              <p className="text-xs text-[#4A5D54]">
                {showHousekeeping ? 'Needs Cleaning' : 'Occupied / Reserved'}
              </p>
              <p className="font-mono text-2xl font-extrabold text-[#0B3D2E] tabular-nums">
                {showHousekeeping
                  ? `${cleaningCount}/${rooms.length}`
                  : `${occupiedCount} Occ · ${reservedCount} Res`}
              </p>
            </div>
            {!isHousekeepingOnly && (
              <>
                <div className="h-9 w-px bg-[#D4C8AA]" aria-hidden="true" />
                <div>
                  <p className="text-xs text-[#4A5D54]">Open Folios Total</p>
                  <p className="font-mono text-xl font-extrabold text-[#9F7C17] tabular-nums">
                    {formatRandComma(totalOpenFolios)}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {bookingBlockError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-800 text-xs font-bold flex items-center justify-between">
          <span>{bookingBlockError}</span>
          <button type="button" onClick={() => setBookingBlockError('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Post-Booking Instant Start Order / Open Tab Banner */}
      {recentRoomBooking && !showHousekeeping && (
        <div className="p-4 rounded-2xl bg-[#0B3D2E] border-2 border-[#C9A227] text-[#F5EEDD] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
          <div>
            <p className="text-sm font-bold text-[#C9A227]">
              Room {recentRoomBooking.roomNumber} ({recentRoomBooking.status}) Saved for{' '}
              {recentRoomBooking.guestName}!
            </p>
            <p className="text-xs text-[#F5EEDD]/85">
              {recentRoomBooking.nights} night(s) · {recentRoomBooking.guestCount || 1} guest(s)
              {recentRoomBooking.depositPaid
                ? ` · Deposit ${formatRandComma(recentRoomBooking.depositPaid)}`
                : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onStartRoomServiceOrder(recentRoomBooking, 'order')}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <UtensilsCrossed className="w-3.5 h-3.5" />
              Start Order
            </button>
            <button
              type="button"
              onClick={() => onStartRoomServiceOrder(recentRoomBooking, 'open_tab')}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#072A1F] hover:bg-[#0B3D2E] text-white border border-[#C9A227] text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Receipt className="w-3.5 h-3.5 text-[#C9A227]" />
              Open Tab
            </button>
            <button
              type="button"
              onClick={() => setRecentRoomBooking(null)}
              className="p-1.5 rounded-lg text-[#F5EEDD]/70 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* HOUSEKEEPING MODE */}
      {showHousekeeping ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {rooms.map((rm) => {
            const fresh = rm.towelsFresh ?? 4;
            const used = rm.towelsUsed ?? 0;
            const completedServices = rm.servicesRequested || [];
            const statusStyle =
              rm.status === 'Occupied'
                ? 'bg-[#DC2626] text-white'
                : rm.status === 'Reserved'
                  ? 'bg-[#EA580C] text-white'
                  : rm.status === 'Cleaning'
                    ? 'bg-[#64748B] text-white'
                    : 'bg-[#16A34A] text-white';

            return (
              <article
                key={rm.id}
                className="bg-[#F5EEDD] border border-[#D4C8AA] rounded-2xl overflow-hidden flex flex-col shadow-sm"
              >
                <div className="px-4 py-3 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-[#C9A227]">
                      Room {rm.roomNumber}
                    </span>
                    <h2 className="text-base font-bold">{rm.name}</h2>
                  </div>
                  <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${statusStyle}`}>
                    {rm.status}
                  </span>
                </div>

                <div className="p-4 bg-white flex-1 space-y-3.5 text-xs">
                  <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-2">
                    <p className="font-bold text-[#0B3D2E]">Towels Count</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-white rounded-lg border border-[#D4C8AA] p-2 flex items-center justify-between">
                        <span className="font-semibold text-[#0B3D2E]">Fresh</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => adjustTowels(rm, 'towelsFresh', -1)}
                            className="w-6 h-6 rounded bg-[#F5EEDD] flex items-center justify-center text-[#0B3D2E]"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono font-bold text-[#0B3D2E] w-4 text-center">
                            {fresh}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustTowels(rm, 'towelsFresh', 1)}
                            className="w-6 h-6 rounded bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="bg-white rounded-lg border border-[#D4C8AA] p-2 flex items-center justify-between">
                        <span className="font-semibold text-[#4A5D54]">Used</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => adjustTowels(rm, 'towelsUsed', -1)}
                            className="w-6 h-6 rounded bg-[#F5EEDD] flex items-center justify-center text-[#0B3D2E]"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono font-bold text-[#0B3D2E] w-4 text-center">
                            {used}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustTowels(rm, 'towelsUsed', 1)}
                            className="w-6 h-6 rounded bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="font-bold text-[#0B3D2E] flex items-center gap-1.5">
                      <ClipboardCheck className="w-3.5 h-3.5 text-[#9F7C17]" />
                      Room Services Checklist
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {HOUSEKEEPING_SERVICES.map((srv) => {
                        const done = completedServices.includes(srv);
                        return (
                          <button
                            key={srv}
                            type="button"
                            onClick={() => toggleServiceItem(rm, srv)}
                            className={`px-2.5 py-2 rounded-lg border text-left text-[11px] font-semibold transition-colors ${
                              done
                                ? 'bg-[#E7EFE9] border-[#16A34A] text-[#0B3D2E]'
                                : 'bg-white border-[#D4C8AA] text-[#4A5D54] hover:border-[#0B3D2E]'
                            }`}
                          >
                            {done ? '✓ ' : ''}
                            {srv}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {rm.lastCleanedIso && (
                    <p className="text-[11px] text-[#15803D] font-medium">
                      Last cleaned{' '}
                      {new Date(rm.lastCleanedIso).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {rm.cleanedBy ? ` by ${rm.cleanedBy}` : ''}
                    </p>
                  )}
                </div>

                <div className="p-3 bg-[#F5EEDD] border-t border-[#D4C8AA] flex items-center gap-2">
                  {rm.status !== 'Cleaning' && onUpdateHousekeeping && (
                    <button
                      type="button"
                      onClick={() => onUpdateHousekeeping(rm.id, { status: 'Cleaning' })}
                      className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#D4C8AA] text-[#0B3D2E] text-xs font-bold"
                    >
                      Set Needs Cleaning
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onMarkRoomClean(rm.id);
                      if (onUpdateHousekeeping) {
                        onUpdateHousekeeping(rm.id, {
                          lastCleanedIso: new Date().toISOString(),
                          cleanedBy: staffName,
                          towelsUsed: 0,
                        });
                      }
                    }}
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Mark Clean
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* GUEST ROOMS, BOOKINGS & FOLIO ORDERS */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {rooms.map((rm) => {
            const roomTotal = rm.ratePerNight * rm.nights;
            const extrasTotal = rm.folioCharges.reduce((s, c) => s + c.amount, 0);
            const deposit = rm.depositPaid || 0;
            const folioBalance = Math.max(0, roomTotal + extrasTotal - deposit);

            const statusStyle =
              rm.status === 'Occupied'
                ? 'bg-[#DC2626] text-white'
                : rm.status === 'Reserved'
                  ? 'bg-[#EA580C] text-white'
                  : rm.status === 'Cleaning'
                    ? 'bg-[#64748B] text-white'
                    : 'bg-[#16A34A] text-white';

            return (
              <article
                key={rm.id}
                className="bg-[#F5EEDD] border border-[#D4C8AA] rounded-2xl overflow-hidden flex flex-col shadow-sm"
              >
                <div className="px-4 py-3 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-xs font-bold text-[#C9A227]">
                      Room {rm.roomNumber}
                    </span>
                    {onEditRoom ? (
                      <button
                        type="button"
                        onClick={() => openEditRoomModal(rm)}
                        title="Tap to rename or edit room"
                        className="group flex items-center gap-1.5 text-left w-full"
                      >
                        <h2 className="text-base font-bold truncate group-hover:text-[#C9A227] transition-colors">
                          {rm.name}
                        </h2>
                        <Pencil className="w-3.5 h-3.5 text-[#C9A227]/80 shrink-0" />
                      </button>
                    ) : (
                      <h2 className="text-base font-bold truncate">{rm.name}</h2>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setQrRoomModalTarget(rm)}
                      title={`Room ${rm.roomNumber} QR`}
                      aria-label={`Room ${rm.roomNumber} QR`}
                      className="p-1.5 rounded-lg bg-[#072A1F] hover:bg-[#114D3A] text-[#C9A227] border border-[#C9A227]/40"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                    </button>
                    <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${statusStyle}`}>
                      {rm.status}
                    </span>
                  </div>
                </div>

                {rm.photoUrl && (
                  <div className="relative w-full h-36 bg-[#EFE8DA] border-b border-[#D4C8AA]">
                    <img
                      src={rm.photoUrl}
                      alt={`Room ${rm.roomNumber} - ${rm.name}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="p-4 bg-white flex-1 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[#4A5D54] block">Nightly Rate</span>
                      <span className="text-[11px] text-[#4A5D54]">
                        {rm.capacity ?? 2} guests · {rm.beds || 'Standard Bed'}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-[#0B3D2E] tabular-nums">
                      {formatRandComma(rm.ratePerNight)} / night
                    </span>
                  </div>

                  {rm.status === 'Occupied' || rm.status === 'Reserved' ? (
                    <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-[#0B3D2E] text-sm">{rm.guestName}</p>
                        {rm.guestCount && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-[#D4C8AA] text-[10px] font-bold text-[#0B3D2E]">
                            {rm.guestCount} guests
                          </span>
                        )}
                      </div>
                      <p className="text-[#4A5D54] font-mono">
                        {rm.guestPhone} · {rm.nights} {rm.nights === 1 ? 'night' : 'nights'}
                        {rm.checkInDate ? ` (${rm.checkInDate}` : ''}
                        {rm.checkOutDate ? ` → ${rm.checkOutDate})` : rm.checkInDate ? ')' : ''}
                      </p>
                      {rm.notes && (
                        <p className="text-[11px] italic text-[#4A5D54]">Note: {rm.notes}</p>
                      )}
                      <div className="pt-1.5 border-t border-[#E7DEC7] flex justify-between font-semibold">
                        <span>Room Charges ({rm.nights}n)</span>
                        <span className="font-mono tabular-nums">{formatRandComma(roomTotal)}</span>
                      </div>
                      <div className="flex justify-between font-semibold">
                        <span>Food, Drinks &amp; Extras ({rm.folioCharges.length})</span>
                        <span className="font-mono tabular-nums">{formatRandComma(extrasTotal)}</span>
                      </div>
                      {deposit > 0 && (
                        <div className="flex justify-between font-semibold text-[#15803D]">
                          <span>Deposit Paid</span>
                          <span className="font-mono tabular-nums">-{formatRandComma(deposit)}</span>
                        </div>
                      )}
                      <div className="pt-1 border-t border-[#D4C8AA] flex justify-between text-sm font-extrabold text-[#0B3D2E]">
                        <span>Balance Due</span>
                        <span className="font-mono tabular-nums">{formatRandComma(folioBalance)}</span>
                      </div>
                      {rm.splitEntries && rm.splitEntries.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {rm.splitEntries.map((sp) => (
                            <span
                              key={sp.id}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                sp.paid ? 'bg-[#16A34A] text-white' : 'bg-[#EA580C] text-white'
                              }`}
                            >
                              {sp.label}: {sp.paid ? 'Paid' : `Owes ${formatRandComma(sp.amount)}`}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Active Room Service Orders, Notes, Sent Status & Live ETA */}
                      {(() => {
                        const roomNumLower = rm.roomNumber.trim().toLowerCase();
                        const activeRoomOrders = orders.filter((o) => {
                          if (o.status === 'Voided' || o.status === 'Completed') return false;
                          return (
                            o.roomId === rm.id ||
                            (o.roomNumber && o.roomNumber.trim().toLowerCase() === roomNumLower) ||
                            o.tableOrCustomer.toLowerCase().includes(`room ${roomNumLower}`)
                          );
                        });
                        if (activeRoomOrders.length === 0) return null;
                        return (
                          <div className="pt-2 mt-2 border-t border-[#D4C8AA] space-y-2">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#9F7C17]">
                              Active Room Orders ({activeRoomOrders.length})
                            </p>
                            {activeRoomOrders.slice(0, 3).map((ord) => {
                              const eta = ord.estimatedMinutes ?? ord.etaMinutes ?? 20;
                              const rsSummary = hasRoomServiceDetails(ord.roomServiceDetails)
                                ? formatRoomServiceSummary(ord.roomServiceDetails)
                                : '';
                              return (
                                <div
                                  key={ord.id}
                                  className="p-2 rounded-lg bg-white border border-[#D4C8AA] space-y-1 text-[11px]"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-1">
                                    <span className="font-mono font-extrabold text-[#0B3D2E]">
                                      #{ord.orderNumber} · {ord.kitchenStage || ord.status}
                                    </span>
                                    <div className="flex flex-wrap items-center gap-1">
                                      {ord.sentToKitchen && (
                                        <span className="px-1.5 py-0.5 rounded bg-[#E7EFE9] text-[#15803D] text-[9px] font-bold">
                                          Kitchen ✓
                                        </span>
                                      )}
                                      {ord.sentToBar && (
                                        <span className="px-1.5 py-0.5 rounded bg-[#E7EFE9] text-[#15803D] text-[9px] font-bold">
                                          Bar ✓
                                        </span>
                                      )}
                                      {ord.sentToRoomService && (
                                        <span className="px-1.5 py-0.5 rounded bg-[#E7EFE9] text-[#15803D] text-[9px] font-bold">
                                          Room ✓
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="space-y-0.5">
                                    {ord.items.map((it, idx) => {
                                      const opt =
                                        it.optionsLabel ||
                                        formatOptionsLabel(it.quickChoices, it.itemNote);
                                      return (
                                        <div key={`${ord.id}-${it.productId}-${idx}`}>
                                          <p className="font-semibold text-[#0B3D2E]">
                                            {it.quantity}x {it.name}
                                          </p>
                                          {opt && (
                                            <p className="text-[10px] text-[#9F7C17] pl-3">
                                              • {opt}
                                            </p>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>

                                  {rsSummary && (
                                    <p className="text-[10px] font-bold text-[#0B3D2E] bg-[#FAF4E6] px-1.5 py-1 rounded">
                                      Room Req: {rsSummary}
                                    </p>
                                  )}
                                  {(ord.orderQuickChoices?.length || ord.notes) && (
                                    <p className="text-[10px] text-[#4A5D54] italic">
                                      {ord.orderQuickChoices?.join(' • ')}
                                      {ord.orderQuickChoices?.length && ord.notes ? ' — ' : ''}
                                      {ord.notes}
                                    </p>
                                  )}

                                  <div className="flex items-center justify-between pt-1 border-t border-[#EFE8DA]">
                                    <span className="inline-flex items-center gap-1 font-bold text-[#0B3D2E]">
                                      <Clock className="w-3 h-3 text-[#9F7C17]" />
                                      Ready ~{eta}m
                                    </span>
                                    {onUpdateOrderEta && (
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onUpdateOrderEta(ord.id, Math.max(5, eta - 5))
                                          }
                                          className="px-1.5 py-0.5 rounded bg-[#FAF4E6] border border-[#D4C8AA] text-[10px] font-bold text-[#0B3D2E]"
                                        >
                                          -5m
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onUpdateOrderEta(ord.id, Math.min(90, eta + 5))
                                          }
                                          className="px-1.5 py-0.5 rounded bg-[#FAF4E6] border border-[#D4C8AA] text-[10px] font-bold text-[#0B3D2E]"
                                        >
                                          +5m
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-[#FAF4E6] border border-dashed border-[#D4C8AA] text-center text-[#4A5D54]">
                      {rm.status === 'Cleaning'
                        ? 'Housekeeping turnover in progress.'
                        : 'Ready for advance room booking or walk-in guest check-in.'}
                    </div>
                  )}
                </div>

                <div className="p-3 bg-[#F5EEDD] border-t border-[#D4C8AA] flex flex-wrap gap-1.5">
                  {rm.status === 'Vacant' && (
                    <>
                      <button
                        type="button"
                        onClick={() => openRoomModal(rm, 'book')}
                        className="flex-1 min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold inline-flex items-center justify-center gap-1"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        Book Room
                      </button>
                      <button
                        type="button"
                        onClick={() => openRoomModal(rm, 'checkin')}
                        className="flex-1 min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-bold inline-flex items-center justify-center gap-1"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Check In
                      </button>
                    </>
                  )}

                  {rm.status === 'Reserved' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onCheckInRoom(
                            rm.id,
                            rm.guestName || 'Guest',
                            rm.guestPhone || '',
                            rm.nights,
                            {
                              checkInDate: rm.checkInDate || todayIso,
                              checkOutDate: rm.checkOutDate,
                              guestCount: rm.guestCount,
                              depositPaid: rm.depositPaid,
                              notes: rm.notes,
                            }
                          )
                        }
                        className="flex-1 min-h-[36px] px-2.5 py-1 rounded-xl bg-[#16A34A] text-white text-[11px] font-bold"
                      >
                        Guest Arrived (Check In)
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartRoomServiceOrder(rm, 'order')}
                        className="min-h-[36px] px-2.5 py-1 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-[11px] font-bold"
                      >
                        Start Order
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartRoomServiceOrder(rm, 'open_tab')}
                        className="min-h-[36px] px-2.5 py-1 rounded-xl bg-[#072A1F] text-white border border-[#C9A227]/70 text-[11px] font-bold"
                      >
                        Open Tab
                      </button>
                      {onCancelRoomBooking && (
                        <button
                          type="button"
                          onClick={() => onCancelRoomBooking(rm.id)}
                          className="min-h-[36px] px-2.5 py-1 rounded-xl bg-white border border-red-300 text-red-700 text-[11px] font-bold"
                        >
                          Cancel
                        </button>
                      )}
                    </>
                  )}

                  {rm.status === 'Cleaning' && (
                    <button
                      type="button"
                      onClick={() => onMarkRoomClean(rm.id)}
                      className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#16A34A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Mark Clean &amp; Vacant
                    </button>
                  )}

                  {rm.status === 'Occupied' && (
                    <>
                      <button
                        type="button"
                        onClick={() => onStartRoomServiceOrder(rm, 'order')}
                        className="flex-1 min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-[11px] font-bold whitespace-nowrap inline-flex items-center justify-center gap-1"
                      >
                        <UtensilsCrossed className="w-3 h-3" />
                        Start Order
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartRoomServiceOrder(rm, 'open_tab')}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#072A1F] text-white border border-[#C9A227]/70 text-[11px] font-bold whitespace-nowrap"
                      >
                        Open Tab
                      </button>
                      <button
                        type="button"
                        onClick={() => setChargeRoom(rm)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white border border-[#D4C8AA] text-[#0B3D2E] text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        Extra
                      </button>
                      <button
                        type="button"
                        onClick={() => openFolioModal(rm)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#C9A227] text-[#0B3D2E] text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Receipt className="w-3 h-3" />
                        Room Bill / Pay
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Book Room / Check-In Modal */}
      {roomActionTarget && canManageGuests && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#C9A227]">
                {roomActionTarget.mode === 'book' ? 'Book Room' : 'Check In'} · Room{' '}
                {roomActionTarget.room.roomNumber} ({roomActionTarget.room.name})
              </h2>
              <button type="button" onClick={() => setRoomActionTarget(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRoomFormSubmit} className="p-5 space-y-3 text-xs text-[#0B3D2E]">
              <input
                type="text"
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Guest Full Name *"
                className="w-full min-h-[40px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="tel"
                  required
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="Phone Number *"
                  className="min-h-[40px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                />
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={guestCount}
                  onChange={(e) => setGuestCount(e.target.value)}
                  placeholder="Guests"
                  className="min-h-[40px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Check-In Date</label>
                  <input
                    type="date"
                    value={checkInDate}
                    onChange={(e) => {
                      setCheckInDate(e.target.value);
                      setNights(String(diffDaysIso(e.target.value, checkOutDate)));
                    }}
                    className="w-full min-h-[38px] px-2.5 rounded-xl bg-white border border-[#D4C8AA]"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Check-Out Date</label>
                  <input
                    type="date"
                    value={checkOutDate}
                    min={checkInDate}
                    onChange={(e) => {
                      setCheckOutDate(e.target.value);
                      setNights(String(diffDaysIso(checkInDate, e.target.value)));
                    }}
                    className="w-full min-h-[38px] px-2.5 rounded-xl bg-white border border-[#D4C8AA]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Nights</label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={nights}
                    onChange={(e) => {
                      setNights(e.target.value);
                      setCheckOutDate(
                        addDaysIso(checkInDate, Math.max(1, parseInt(e.target.value, 10) || 1))
                      );
                    }}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Deposit Paid (R)</label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={depositPaid}
                    onChange={(e) => setDepositPaid(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-mono"
                  />
                </div>
              </div>
              <input
                type="text"
                value={bookingNotes}
                onChange={(e) => setBookingNotes(e.target.value)}
                placeholder="Notes (early arrival, airport shuttle, twin beds...)"
                className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold text-sm"
              >
                {roomActionTarget.mode === 'book'
                  ? 'Save Booking & Ready Order/Tab'
                  : 'Confirm Check-In & Ready Order/Tab'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Extra Room Charge Modal */}
      {chargeRoom && canManageGuests && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#C9A227]">
                Add Charge · Room {chargeRoom.roomNumber}
              </h2>
              <button type="button" onClick={() => setChargeRoom(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleChargeSubmit} className="p-5 space-y-3 text-xs">
              <input
                type="text"
                required
                value={chargeDesc}
                onChange={(e) => setChargeDesc(e.target.value)}
                placeholder="Description (e.g. Laundry / Minibar / Shuttle)"
                className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
              />
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={chargeAmt}
                onChange={(e) => setChargeAmt(e.target.value)}
                placeholder="Amount (R)"
                className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-mono"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold text-sm"
              >
                Post to Room Folio
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Full Room Bill, Split, Deposit, Tip & Check-Out Modal */}
      {folioRoom && canManageGuests && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-lg w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl text-[#0B3D2E]">
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#C9A227]">
                  Room {folioRoom.roomNumber} · {folioRoom.guestName}
                </h2>
                <p className="text-[11px] text-[#F5EEDD]/80">
                  {folioRoom.nights} nights · {folioRoom.guestCount || 1} guest(s)
                </p>
              </div>
              <button type="button" onClick={() => setFolioRoom(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3.5 bg-white text-xs">
              {/* Itemized Room & Folio Charges */}
              <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-1.5">
                <div className="flex justify-between font-bold text-[#0B3D2E]">
                  <span>
                    Accommodation ({folioRoom.nights}x {formatRandComma(folioRoom.ratePerNight)})
                  </span>
                  <span className="font-mono">
                    {formatRandComma(folioRoom.nights * folioRoom.ratePerNight)}
                  </span>
                </div>
                {folioRoom.folioCharges.map((c) => (
                  <div key={c.id} className="flex justify-between text-[#4A5D54]">
                    <span>{c.description}</span>
                    <span className="font-mono">{formatRandComma(c.amount)}</span>
                  </div>
                ))}
                {activeDeposit > 0 && (
                  <div className="flex justify-between font-bold text-[#15803D]">
                    <span>Deposit Deducted</span>
                    <span className="font-mono">-{formatRandComma(activeDeposit)}</span>
                  </div>
                )}
              </div>

              {/* Settlement Mode Buttons */}
              <div className="space-y-1">
                <p className="font-bold text-[#0B3D2E]">Room Bill / Tab Option</p>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'pay_now', label: 'Pay Now' },
                      { id: 'open_tab', label: 'Open Tab (Pay Checkout)' },
                      { id: 'split_equal', label: 'Split Equal / Guests' },
                      { id: 'deposit_balance', label: 'Deposit + Balance' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSettlementMode(opt.id);
                        if (opt.id === 'split_equal') {
                          setSplitEntries(buildEqualSplits(folioTotalDue, splitCount, 0));
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${
                        settlementMode === opt.id
                          ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                          : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Deposit + Balance Input */}
              {settlementMode === 'deposit_balance' && (
                <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#C9A227] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">Deposit Paid (R):</span>
                    <input
                      type="number"
                      min="0"
                      max={folioSubtotal}
                      step="50"
                      value={depositAddInput}
                      onChange={(e) => setDepositAddInput(e.target.value)}
                      className="w-28 min-h-[32px] px-2 rounded-lg border border-[#D4C8AA] bg-white font-mono text-right font-bold"
                    />
                  </div>
                  <p className="font-bold text-[#9A3412]">
                    Balance Due at Checkout: {formatRandComma(folioTotalDue)}
                  </p>
                </div>
              )}

              {/* Split Guests Who Paid / Who Owes */}
              {settlementMode === 'split_equal' && (
                <div className="p-3 rounded-xl border border-[#C9A227] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0B3D2E]">Split Among Guests</span>
                    <div className="flex items-center gap-1">
                      {[2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            setSplitCount(n);
                            setSplitEntries(buildEqualSplits(folioTotalDue, n, 0));
                          }}
                          className={`w-6 h-6 rounded font-mono text-[10px] font-bold ${
                            splitCount === n
                              ? 'bg-[#0B3D2E] text-[#C9A227]'
                              : 'bg-[#FAF4E6]'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                  {splitEntries.map((sp, idx) => (
                    <div
                      key={sp.id}
                      className="flex items-center justify-between gap-2 bg-[#FAF4E6] px-2.5 py-1.5 rounded-lg"
                    >
                      <span className="font-bold">
                        {sp.label} · {formatRandComma(sp.amount)}
                      </span>
                      <div className="flex items-center gap-1">
                        {(['Card', 'Cash', 'Card+Cash', 'Pending'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => toggleSplitMethod(idx, m)}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              sp.method === m
                                ? m === 'Pending'
                                  ? 'bg-[#EA580C] text-white'
                                  : 'bg-[#16A34A] text-white'
                                : 'bg-white border border-[#D4C8AA]'
                            }`}
                          >
                            {m === 'Pending' ? 'Owes' : m}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  <div className="flex justify-between font-bold text-[11px] pt-1 border-t border-[#EFE8DA]">
                    <span className="text-[#16A34A]">
                      Paid: {formatRandComma(splitSummary.paidTotal)}
                    </span>
                    <span className="text-[#EA580C]">
                      Still Owes: {formatRandComma(splitSummary.owesTotal)}
                    </span>
                  </div>
                </div>
              )}

              {/* Tip for Staff (Max 20% default) */}
              <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold flex items-center gap-1">
                    <HeartHandshake className="w-3.5 h-3.5 text-[#9F7C17]" />
                    Tip (Max {maxTipPercent}%)
                  </span>
                  <span className="font-mono font-bold text-[#9F7C17]">
                    +{formatRandComma(folioTipAmount)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {TIP_PRESETS.filter((p) => p <= maxTipPercent).map((pct) => (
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
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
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
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                      tipMode === 'custom'
                        ? 'bg-[#0B3D2E] text-[#C9A227]'
                        : 'bg-white border border-[#D4C8AA]'
                    }`}
                  >
                    Custom R
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] font-bold text-[#4A5D54] mr-0.5">Type:</span>
                    {TIP_CATEGORY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTipType(opt.id)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          tipType === opt.id
                            ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                            : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    maxLength={40}
                    value={tipRecipientInput}
                    onChange={(e) => setTipRecipientInput(e.target.value)}
                    placeholder="Allocate staff"
                    className="w-28 min-h-[26px] px-2 rounded border border-[#D4C8AA] bg-white text-[10px] font-semibold text-[#0B3D2E]"
                  />
                </div>

                {tipMode === 'custom' && (
                  <input
                    type="number"
                    min="0"
                    max={maxTipRand}
                    value={customTip}
                    onChange={(e) => setCustomTip(e.target.value)}
                    placeholder={`Max ${formatRandComma(maxTipRand)}`}
                    className="w-full min-h-[34px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-mono"
                  />
                )}
              </div>

              {/* Payment Method */}
              {settlementMode === 'pay_now' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['Card', 'Cash', 'EFT', 'Split'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPayMethod(m)}
                        className={`min-h-[36px] rounded-xl border font-bold ${
                          payMethod === m
                            ? 'bg-[#C9A227] border-[#C9A227] text-[#0B3D2E]'
                            : 'bg-white border-[#D4C8AA]'
                        }`}
                      >
                        {m === 'Split' ? 'Card+Cash' : m}
                      </button>
                    ))}
                  </div>
                  {payMethod === 'Split' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        value={splitCash}
                        onChange={(e) => setSplitCash(e.target.value)}
                        placeholder="Cash R"
                        className="min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] font-mono"
                      />
                      <input
                        type="number"
                        value={splitCard}
                        onChange={(e) => setSplitCard(e.target.value)}
                        placeholder="Card R"
                        className="min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] font-mono"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-[#D4C8AA] flex justify-between text-base font-extrabold text-[#0B3D2E]">
                <span>Total Room Bill Due</span>
                <span className="font-mono">{formatRandComma(folioTotalDue)}</span>
              </div>
            </div>

            <div className="p-4 bg-[#F5EEDD] border-t border-[#D4C8AA] flex items-center gap-2">
              {onUpdateRoomBill &&
                (settlementMode === 'open_tab' ||
                  settlementMode === 'deposit_balance' ||
                  (settlementMode === 'split_equal' && splitSummary.owesTotal > 0)) && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateRoomBill(folioRoom.id, {
                        depositPaid: activeDeposit,
                        tipAmount: folioTipAmount,
                        tipType: folioTipAmount > 0 ? tipType : folioRoom.tipType,
                        tipRecipient: tipRecipientInput.trim() || staffName,
                        splitEntries:
                          settlementMode === 'split_equal' ? splitEntries : folioRoom.splitEntries,
                      });
                      setFolioRoom(null);
                    }}
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#0B3D2E] bg-white text-[#0B3D2E] text-xs font-bold"
                  >
                    Save Tab (Pay Later)
                  </button>
                )}
              <button
                type="button"
                onClick={() => {
                  onCheckOutRoom(folioRoom.id, {
                    totalBill: folioTotalDue,
                    tipAmount: folioTipAmount,
                    tipType: folioTipAmount > 0 ? tipType : undefined,
                    tipRecipient: folioTipAmount > 0 ? tipRecipientInput.trim() || staffName : undefined,
                    paymentMethod: payMethod,
                    settlementMode,
                    splitCashAmount:
                      payMethod === 'Split' ? parseFloat(splitCash) || 0 : undefined,
                    splitCardAmount:
                      payMethod === 'Split' ? parseFloat(splitCard) || 0 : undefined,
                    splitEntries:
                      settlementMode === 'split_equal' ? splitEntries : undefined,
                    balanceDue: 0,
                    paidAmount: folioTotalDue,
                  });
                  setFolioRoom(null);
                }}
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold text-xs inline-flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                Settle Room Bill &amp; Check Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* + Add Room Modal */}
      {addRoomModalOpen && canManageGuests && onAddRoom && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add New BNB Room"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newRoomNum.trim() || !newRoomName.trim()) return;
              onAddRoom({
                roomNumber: newRoomNum.trim(),
                name: newRoomName.trim(),
                ratePerNight: Math.max(100, parseFloat(newRoomPrice) || 1450),
                capacity: Math.max(1, parseInt(newRoomCapacity, 10) || 2),
                beds: newRoomBeds.trim() || 'Queen Bed',
                photoUrl: newRoomPhotoUrl || undefined,
                status: 'Vacant',
                nights: 1,
                towelsFresh: 4,
                towelsUsed: 0,
              });
              setAddRoomModalOpen(false);
            }}
            className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl text-[#0B3D2E]"
          >
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#C9A227]">+ Add New BNB Room</h2>
              <button type="button" onClick={() => setAddRoomModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs max-h-[82vh] overflow-y-auto bg-white">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-bold block mb-1">Room # *</label>
                  <input
                    type="text"
                    required
                    maxLength={12}
                    value={newRoomNum}
                    onChange={(e) => setNewRoomNum(e.target.value)}
                    placeholder="106"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] font-mono font-bold"
                  />
                </div>
                <div className="col-span-2">
                  <label className="font-bold block mb-1">Room Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={48}
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="e.g. Coral Garden Suite"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-bold block mb-1">Guests / Cap *</label>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={newRoomCapacity}
                    onChange={(e) => setNewRoomCapacity(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Beds</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={newRoomBeds}
                    onChange={(e) => setNewRoomBeds(e.target.value)}
                    placeholder="King / 2 Twins"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Rate / Night (R) *</label>
                  <input
                    type="number"
                    min="100"
                    step="50"
                    required
                    value={newRoomPrice}
                    onChange={(e) => setNewRoomPrice(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] font-mono font-bold"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold block">Room Photo (optional)</label>
                <input
                  ref={addRoomFileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleRoomPhotoUpload(e, setNewRoomPhotoUrl)}
                  className="hidden"
                />
                <input
                  ref={addRoomCameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleRoomPhotoUpload(e, setNewRoomPhotoUrl)}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => addRoomFileRef.current?.click()}
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{newRoomPhotoUrl ? 'Photo Added ✓' : 'Upload Photo'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addRoomCameraRef.current?.click()}
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#C9A227] bg-white font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Camera className="w-4 h-4 text-[#9F7C17]" />
                    <span>Take Photo</span>
                  </button>
                  {newRoomPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setNewRoomPhotoUrl('')}
                      className="min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] font-semibold"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {newRoomPhotoUrl && (
                  <img
                    src={newRoomPhotoUrl}
                    alt="Room preview"
                    className="w-full h-32 object-cover rounded-xl border border-[#D4C8AA]"
                  />
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddRoomModalOpen(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-[#D4C8AA] font-semibold text-[#4A5D54]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold"
                >
                  Save New Room
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Edit / Rename / Reorder / Remove Room Modal */}
      {editRoomTarget && canManageGuests && onEditRoom && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit BNB Room"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editRoomNum.trim() || !editRoomName.trim()) return;
              onEditRoom(editRoomTarget.id, {
                roomNumber: editRoomNum.trim(),
                name: editRoomName.trim(),
                capacity: Math.max(1, parseInt(editRoomCapacity, 10) || 2),
                beds: editRoomBeds.trim() || 'Queen Bed',
                ratePerNight: Math.max(100, parseFloat(editRoomPrice) || editRoomTarget.ratePerNight),
                photoUrl: editRoomPhotoUrl || undefined,
              });
              setEditRoomTarget(null);
            }}
            className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl text-[#0B3D2E]"
          >
            <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#C9A227]">
                Edit Room {editRoomTarget.roomNumber}
              </h2>
              <button type="button" onClick={() => setEditRoomTarget(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs max-h-[82vh] overflow-y-auto bg-white">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-bold block mb-1">Room # *</label>
                  <input
                    type="text"
                    required
                    maxLength={12}
                    value={editRoomNum}
                    onChange={(e) => setEditRoomNum(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] font-mono font-bold"
                  />
                </div>
                <div className="col-span-2">
                  <label className="font-bold block mb-1">Room Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={48}
                    value={editRoomName}
                    onChange={(e) => setEditRoomName(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-bold block mb-1">Guests / Cap *</label>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={editRoomCapacity}
                    onChange={(e) => setEditRoomCapacity(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Beds</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={editRoomBeds}
                    onChange={(e) => setEditRoomBeds(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Rate / Night (R) *</label>
                  <input
                    type="number"
                    min="100"
                    step="50"
                    required
                    value={editRoomPrice}
                    onChange={(e) => setEditRoomPrice(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] font-mono font-bold"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold block">Room Photo</label>
                <input
                  ref={editRoomFileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleRoomPhotoUpload(e, setEditRoomPhotoUrl)}
                  className="hidden"
                />
                <input
                  ref={editRoomCameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleRoomPhotoUpload(e, setEditRoomPhotoUrl)}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => editRoomFileRef.current?.click()}
                    className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Upload Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => editRoomCameraRef.current?.click()}
                    className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#C9A227] bg-white font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#9F7C17]" />
                    <span>Take Photo</span>
                  </button>
                  {editRoomPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setEditRoomPhotoUrl('')}
                      className="min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] font-semibold"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {editRoomPhotoUrl && (
                  <img
                    src={editRoomPhotoUrl}
                    alt={`Room ${editRoomNum}`}
                    className="w-full h-32 object-cover rounded-xl border border-[#D4C8AA]"
                  />
                )}
              </div>

              {onReorderRoom && rooms.length > 1 && (
                <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wide block">
                    Move / Reorder Room Position
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={rooms.findIndex((r) => r.id === editRoomTarget.id) <= 0}
                      onClick={() => onReorderRoom(editRoomTarget.id, 'left')}
                      className="min-h-[36px] px-3 rounded-lg border border-[#D4C8AA] bg-white hover:bg-[#EFE8DA] disabled:opacity-40 font-bold inline-flex items-center justify-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Move Earlier</span>
                    </button>
                    <button
                      type="button"
                      disabled={
                        rooms.findIndex((r) => r.id === editRoomTarget.id) === rooms.length - 1
                      }
                      onClick={() => onReorderRoom(editRoomTarget.id, 'right')}
                      className="min-h-[36px] px-3 rounded-lg border border-[#D4C8AA] bg-white hover:bg-[#EFE8DA] disabled:opacity-40 font-bold inline-flex items-center justify-center gap-1"
                    >
                      <span>Move Later</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE8DA]">
                {onDeleteRoom ? (
                  confirmDeleteRoomId === editRoomTarget.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteRoom(editRoomTarget.id);
                          setConfirmDeleteRoomId(null);
                          setEditRoomTarget(null);
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-red-600 text-white font-bold"
                      >
                        Confirm Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRoomId(null)}
                        className="min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteRoomId(editRoomTarget.id)}
                      className="min-h-[38px] px-3 rounded-xl border border-red-200 text-red-700 font-bold inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove Room</span>
                    </button>
                  )
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditRoomTarget(null)}
                    className="min-h-[40px] px-4 rounded-xl border border-[#D4C8AA] font-semibold text-[#4A5D54]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold"
                  >
                    Save Room
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Room QRs & Admin QR Mode Modal (Syncs across Rooms & Tables) */}
      {qrRoomModalTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Room QR Codes"
        >
          <div className="bg-white border border-[#D4C8AA] rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl text-[#0B3D2E]">
            <div className="px-5 py-4 bg-[#0B3D2E] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-[#C9A227]">
                  {qrRoomModalTarget === 'all'
                    ? 'BNB Room QR Codes'
                    : `Room ${qrRoomModalTarget.roomNumber} · ${qrRoomModalTarget.name} QR`}
                </h3>
                <p className="text-xs text-white/80">
                  {qrEnabled
                    ? qrDistributionMode === 'single_qr'
                      ? 'Option 1 Active: General QR (guest enters room/table number + details)'
                      : 'Option 2 Active: Dedicated QR per Room & Table (locked to room/table)'
                    : 'QR Codes are currently OFF for all rooms & tables'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {qrEnabled && (
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#C9A227] text-[#0B3D2E] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setQrRoomModalTarget(null)}
                  className="p-1.5 rounded-lg text-white/80 hover:bg-[#072A1F]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {canAdminQr && qrSettings && onUpdateQrSettings && (
              <div className="px-5 py-3 bg-[#F5EEDD] border-b border-[#D4C8AA] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold">Admin QR Access:</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateQrSettings({ ...qrSettings, qrEnabled: !qrEnabled })
                    }
                    className={`min-h-[32px] px-3 rounded-lg font-extrabold border ${
                      qrEnabled
                        ? 'bg-[#16A34A] border-[#15803D] text-white'
                        : 'bg-[#DC2626] border-[#991B1B] text-white'
                    }`}
                  >
                    {qrEnabled ? 'QR ON' : 'QR OFF'}
                  </button>
                </div>

                <div className="inline-flex p-1 rounded-xl bg-white border border-[#D4C8AA]">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateQrSettings({ ...qrSettings, distributionMode: 'single_qr' })
                    }
                    className={`px-3 py-1 rounded-lg font-bold ${
                      qrDistributionMode === 'single_qr'
                        ? 'bg-[#0B3D2E] text-[#C9A227]'
                        : 'text-[#0B3D2E]'
                    }`}
                  >
                    Option 1: General QR (All)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateQrSettings({ ...qrSettings, distributionMode: 'per_table' })
                    }
                    className={`px-3 py-1 rounded-lg font-bold ${
                      qrDistributionMode === 'per_table'
                        ? 'bg-[#0B3D2E] text-[#C9A227]'
                        : 'text-[#0B3D2E]'
                    }`}
                  >
                    Option 2: Dedicated QR (Per Room/Table)
                  </button>
                </div>
              </div>
            )}

            <div className="p-6 overflow-y-auto">
              {!qrEnabled ? (
                <div className="p-8 text-center rounded-2xl bg-[#FAF4E6] border border-[#D4C8AA] space-y-2">
                  <p className="text-base font-extrabold text-[#0B3D2E]">
                    QR Ordering is Turned OFF
                  </p>
                  <p className="text-xs text-[#4A5D54]">
                    Admin can activate QR ON at any time to enable General or Dedicated QRs for all rooms and tables.
                  </p>
                </div>
              ) : qrDistributionMode === 'single_qr' ? (
                <div className="max-w-sm mx-auto p-6 rounded-2xl border-2 border-[#C9A227] bg-[#FAF4E6] text-center space-y-3">
                  <p className="text-xs font-extrabold uppercase tracking-widest text-[#9F7C17]">
                    Option 1 · General QR (All Rooms &amp; Tables)
                  </p>
                  <div className="inline-block p-4 bg-white rounded-2xl border-2 border-[#0B3D2E]">
                    <QRCodeSVG
                      value={buildRoomGeneralQrUrl()}
                      size={200}
                      fgColor="#0B3D2E"
                      bgColor="#FFFFFF"
                    />
                  </div>
                  <p className="text-xs font-semibold text-[#4A5D54]">
                    One QR for all rooms &amp; tables — guest scans, then enters their room number or table number plus their details.
                  </p>
                </div>
              ) : qrRoomModalTarget === 'all' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {rooms.map((rm) => (
                    <div
                      key={rm.id}
                      className="p-4 rounded-xl border border-[#C9A227]/60 bg-[#FAF4E6] flex flex-col items-center text-center gap-2"
                    >
                      <p className="font-mono text-sm font-extrabold text-[#0B3D2E]">
                        Room {rm.roomNumber}
                      </p>
                      <div className="p-2 bg-white rounded-lg border border-[#D4C8AA]">
                        <QRCodeSVG
                          value={buildDedicatedRoomQrUrl(rm.roomNumber)}
                          size={112}
                          fgColor="#0B3D2E"
                          bgColor="#FFFFFF"
                        />
                      </div>
                      <p className="text-[11px] font-bold text-[#0B3D2E] truncate max-w-full">
                        {rm.name}
                      </p>
                      <p className="text-[10px] text-[#4A5D54]">
                        Locked to Room {rm.roomNumber}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="max-w-sm mx-auto p-6 rounded-2xl border-2 border-[#C9A227] bg-[#FAF4E6] text-center space-y-3">
                  <p className="text-xs font-extrabold uppercase tracking-widest text-[#9F7C17]">
                    Option 2 · Dedicated Room QR
                  </p>
                  <div className="inline-block p-4 bg-white rounded-2xl border-2 border-[#0B3D2E]">
                    <QRCodeSVG
                      value={buildDedicatedRoomQrUrl(qrRoomModalTarget.roomNumber)}
                      size={200}
                      fgColor="#0B3D2E"
                      bgColor="#FFFFFF"
                    />
                  </div>
                  <p className="text-sm font-extrabold text-[#0B3D2E]">
                    Room {qrRoomModalTarget.roomNumber} · {qrRoomModalTarget.name}
                  </p>
                  <p className="text-xs font-semibold text-[#4A5D54]">
                    Works only for Room {qrRoomModalTarget.roomNumber}. Guest cannot change room number.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
