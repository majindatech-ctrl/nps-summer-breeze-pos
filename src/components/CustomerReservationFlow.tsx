import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Mail,
  Phone,
  Search,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  ReservationChannel,
  ReservationPolicyConfig,
  RestaurantTable,
  TableBooking,
} from '../types/pos';
import {
  getSuitableAvailableTables,
  getTodayDateString,
} from '../utils/bookingUtils';
import {
  calculateReservationDeposit,
  computeRefundEligibility,
  describeRefundPolicy,
  generateAvailableTimeSlots,
  generateReservationReference,
} from '../utils/reservationPolicy';
import { formatRandComma } from '../utils/rand';

interface CustomerReservationFlowProps {
  channel: ReservationChannel; // 'online' or 'qr'
  tables: RestaurantTable[];
  bookings: TableBooking[];
  policy: ReservationPolicyConfig;
  initialTableCode?: string | null;
  restaurantName: string;
  supportPhone?: string;
  onCreateReservation: (
    booking: TableBooking
  ) => Promise<{ ok: boolean; error?: string; booking?: TableBooking }>;
  onLookupCancelRequest?: (params: {
    bookingId: string;
    referenceCode: string;
    reason: string;
  }) => Promise<{ ok: boolean; message: string }>;
  onVerifyPaymentConfirmed?: (params: {
    bookingId: string;
    reference: string;
    providerPaymentId?: string;
    amountGross?: number;
  }) => Promise<void> | void;
  onClose: () => void;
}

type FlowStep = 'details' | 'table' | 'review' | 'payment' | 'confirmation';

export const CustomerReservationFlow: React.FC<CustomerReservationFlowProps> = ({
  channel,
  tables,
  bookings,
  policy,
  initialTableCode,
  restaurantName,
  supportPhone,
  onCreateReservation,
  onLookupCancelRequest,
  onVerifyPaymentConfirmed,
  onClose,
}) => {
  const [mode, setMode] = useState<'new' | 'manage'>('new');
  const [step, setStep] = useState<FlowStep>('details');

  // Booking details state
  const [date, setDate] = useState<string>(getTodayDateString());
  const availableSlots = useMemo(() => generateAvailableTimeSlots(policy), [policy]);
  const [time, setTime] = useState<string>(() => availableSlots[0] || '18:00');
  const [partySize, setPartySize] = useState<number>(2);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Payment / confirmation state
  const [createdBooking, setCreatedBooking] = useState<TableBooking | null>(null);
  const [payfastConfigured, setPayfastConfigured] = useState<boolean>(false);
  const [payfastSandbox, setPayfastSandbox] = useState<boolean>(true);
  const [paymentMessage, setPaymentMessage] = useState('');
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [checkoutFields, setCheckoutFields] = useState<{
    processUrl: string;
    fields: Record<string, string>;
  } | null>(null);
  const payfastFormRef = useRef<HTMLFormElement | null>(null);

  // Self-service lookup / cancellation state
  const [lookupRef, setLookupRef] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupResult, setLookupResult] = useState<TableBooking | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [cancelFeedback, setCancelFeedback] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/reservations/payment-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data && typeof data === 'object') {
          setPayfastConfigured(Boolean((data as { payfastConfigured?: boolean }).payfastConfigured));
          setPayfastSandbox(Boolean((data as { payfastSandbox?: boolean }).payfastSandbox));
        }
      })
      .catch(() => {
        if (active) setPayfastConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const suitableTables = useMemo(
    () =>
      getSuitableAvailableTables({
        tables,
        bookings,
        date,
        time,
        partySize,
        policy,
      }),
    [tables, bookings, date, time, partySize, policy]
  );

  // Preselect matching scanned QR table if suitable & available
  useEffect(() => {
    if (!initialTableCode || selectedTableId) return;
    const match = suitableTables.find(
      (item) =>
        item.available &&
        item.table.tableNumber.trim().toLowerCase() === initialTableCode.trim().toLowerCase()
    );
    if (match) {
      setSelectedTableId(match.table.id);
    }
  }, [initialTableCode, selectedTableId, suitableTables]);

  const selectedTable = useMemo(() => {
    if (selectedTableId) {
      return tables.find((t) => t.id === selectedTableId) ?? null;
    }
    const firstAvail = suitableTables.find((x) => x.available);
    return firstAvail?.table ?? null;
  }, [selectedTableId, tables, suitableTables]);

  const depositCalc = useMemo(() => {
    if (!selectedTable) return null;
    return calculateReservationDeposit({
      table: selectedTable,
      date,
      time,
      partySize,
      policy,
    });
  }, [selectedTable, date, time, partySize, policy]);

  const groupExceedsOnlineLimit = partySize > policy.maxOnlinePartySize;

  const handleProceedToTables = () => {
    setFormError('');
    if (groupExceedsOnlineLimit) {
      setFormError(
        `Groups larger than ${policy.maxOnlinePartySize} guests require direct management assistance. Please call ${supportPhone || 'the restaurant'} to arrange your booking.`
      );
      return;
    }
    if (!date || !time) {
      setFormError('Please select a date and available time.');
      return;
    }
    if (fullName.trim().length < 2) {
      setFormError('Please enter your full name.');
      return;
    }
    if (phone.trim().length < 7) {
      setFormError('Please enter a valid mobile number.');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Please enter a valid email address or leave it blank.');
      return;
    }
    if (policy.allowCustomerTableSelection) {
      setStep('table');
    } else {
      const auto = suitableTables.find((t) => t.available);
      if (!auto) {
        setFormError('No suitable tables are available for the selected date, time, and party size.');
        return;
      }
      setSelectedTableId(auto.table.id);
      setStep('review');
    }
  };

  const handleConfirmAndHold = async () => {
    if (!selectedTable || !depositCalc) return;
    if (depositCalc.blockedByEvent) {
      setFormError(depositCalc.blockedReason || 'Bookings are closed for this event date.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    const nowIso = new Date().toISOString();
    const referenceCode = generateReservationReference();
    const requiresDeposit = depositCalc.compulsory && depositCalc.depositRequired > 0;
    const holdExpiresAtIso = requiresDeposit
      ? new Date(Date.now() + policy.holdTimeoutMinutes * 60 * 1000).toISOString()
      : undefined;

    const draftBooking: TableBooking = {
      id: `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      referenceCode,
      channel,
      tableId: selectedTable.id,
      tableNumber: selectedTable.tableNumber,
      area: selectedTable.area,
      customerName: fullName.trim().slice(0, 80),
      phone: phone.trim().slice(0, 32),
      email: email.trim().slice(0, 120) || undefined,
      date,
      time,
      durationMinutes: policy.bookingDurationMinutes,
      bufferMinutes: policy.cleaningBufferMinutes,
      partySize,
      bookedBy: channel === 'qr' ? 'Customer QR Booking' : 'Customer Online Booking',
      notes: notes.trim().slice(0, 240) || undefined,
      depositAmount: depositCalc.depositRequired,
      depositRequired: depositCalc.depositRequired,
      depositPaid: 0,
      depositApplied: false,
      depositPolicySnapshot: depositCalc.snapshot,
      paymentStatus: requiresDeposit ? 'pending' : 'not_required',
      paymentReference: requiresDeposit ? referenceCode : undefined,
      paymentProvider: requiresDeposit ? 'payfast' : 'deposit_waived',
      holdExpiresAtIso,
      paymentTransactions: requiresDeposit
        ? [
            {
              id: `tx_${Date.now()}`,
              provider: 'payfast',
              reference: referenceCode,
              amount: depositCalc.depositRequired,
              currency: 'ZAR',
              status: 'initiated',
              verifiedServerSide: false,
              recordedAtIso: nowIso,
              note: 'Awaiting server-verified payment',
            },
          ]
        : [],
      refundAudit: [],
      modificationHistory: [],
      notificationLog: [
        {
          id: `nt_${Date.now()}`,
          channel: 'screen',
          event: 'confirmation',
          recipient: phone.trim(),
          status: 'shown',
          detail: requiresDeposit
            ? 'Pending deposit hold shown on screen.'
            : 'Booking confirmation shown on screen.',
          createdAtIso: nowIso,
        },
      ],
      status: requiresDeposit ? 'Pending Payment' : 'Confirmed',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };

    const res = await onCreateReservation(draftBooking);
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error || 'Could not complete reservation. Please try another slot.');
      return;
    }

    const saved = res.booking || draftBooking;
    setCreatedBooking(saved);

    // Attempt honest server-side notification hook (never claims sent unless provider confirms)
    if (saved.email || saved.phone) {
      void fetch('/api/reservations/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: saved.email ? 'email' : 'whatsapp',
          recipient: saved.email || saved.phone,
          event: 'confirmation',
          referenceCode: saved.referenceCode,
          message: `${restaurantName} booking ${saved.referenceCode}: ${saved.date} at ${saved.time}, ${saved.partySize} guests, Table ${saved.tableNumber}. Status: ${saved.status}.`,
        }),
      }).catch(() => {});
    }

    if (requiresDeposit) {
      setStep('payment');
      try {
        const pfResp = await fetch('/api/reservations/payfast/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reference: saved.referenceCode || referenceCode,
            bookingId: saved.id,
            amount: depositCalc.depositRequired,
            customerName: saved.customerName,
            customerEmail: saved.email || '',
            itemName: `${restaurantName} Deposit ${saved.referenceCode}`,
          }),
        });
        const pfData = (await pfResp.json()) as {
          ok?: boolean;
          configured?: boolean;
          processUrl?: string;
          fields?: Record<string, string>;
          message?: string;
        };
        if (pfData.ok && pfData.configured && pfData.processUrl && pfData.fields) {
          setCheckoutFields({ processUrl: pfData.processUrl, fields: pfData.fields });
          setPaymentMessage(
            `Temporary table hold created for ${policy.holdTimeoutMinutes} minutes. Proceed to PayFast below to complete and verify your deposit.`
          );
        } else {
          setCheckoutFields(null);
          setPaymentMessage(
            pfData.message ||
              'Online PayFast merchant credentials are not configured yet. Your reservation remains in Pending Payment status until payment is verified.'
          );
        }
      } catch {
        setPaymentMessage(
          'Unable to reach the payment verification server right now. Your reservation stays Pending Payment until verified.'
        );
      }
    } else {
      setStep('confirmation');
    }
  };

  const handleCheckPaymentStatus = async () => {
    const ref = createdBooking?.paymentReference || createdBooking?.referenceCode;
    if (!ref) return;
    setCheckingStatus(true);
    try {
      const resp = await fetch(
        `/api/reservations/payfast/status/${encodeURIComponent(ref)}`
      );
      if (!resp.ok) {
        setPaymentMessage('Payment is still pending verification from PayFast.');
        setCheckingStatus(false);
        return;
      }
      const data = (await resp.json()) as {
        status?: string;
        verifiedServerSide?: boolean;
        providerPaymentId?: string;
        amountGross?: number;
      };
      if (data.verifiedServerSide && data.status === 'verified_paid') {
        await onVerifyPaymentConfirmed?.({
          bookingId: createdBooking.id,
          reference: ref,
          providerPaymentId: data.providerPaymentId,
          amountGross: data.amountGross,
        });
        setCreatedBooking((prev) =>
          prev
            ? {
                ...prev,
                status: 'Confirmed',
                paymentStatus: 'verified_paid',
                depositPaid: data.amountGross ?? prev.depositRequired ?? 0,
              }
            : prev
        );
        setStep('confirmation');
      } else {
        setPaymentMessage(
          `Server status: ${data.status || 'pending'}. This booking will confirm automatically once PayFast verifies payment.`
        );
      }
    } catch {
      setPaymentMessage('Could not reach server to check payment status.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError('');
    setLookupResult(null);
    setCancelFeedback('');
    const refClean = lookupRef.trim().toLowerCase();
    const phoneDigits = lookupPhone.replace(/\D+/g, '');
    if (!refClean || phoneDigits.length < 6) {
      setLookupError('Enter your reservation reference number and mobile number.');
      return;
    }
    const found = bookings.find((b) => {
      const bRef = (b.referenceCode || b.id).toLowerCase();
      const bDigits = b.phone.replace(/\D+/g, '');
      return bRef === refClean && (bDigits === phoneDigits || bDigits.endsWith(phoneDigits.slice(-7)));
    });
    if (!found) {
      setLookupError('No matching reservation found. Please check your reference number and mobile number.');
      return;
    }
    setLookupResult(found);
  };

  const handleRequestCancel = async () => {
    if (!lookupResult || !onLookupCancelRequest) return;
    if (!cancelReason.trim()) {
      setLookupError('Please enter a brief cancellation reason.');
      return;
    }
    const res = await onLookupCancelRequest({
      bookingId: lookupResult.id,
      referenceCode: lookupResult.referenceCode || lookupResult.id,
      reason: cancelReason.trim(),
    });
    setCancelFeedback(res.message);
    if (res.ok) {
      setLookupResult((prev) => (prev ? { ...prev, status: 'Cancelled' } : prev));
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#072A1F]/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Customer Table Reservation"
    >
      <div className="bg-[#FAF4E6] text-[#0B3D2E] border-2 border-[#C9A227] rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <p className="text-[11px] font-bold text-[#C9A227] uppercase tracking-wider">
              {restaurantName} · {channel === 'qr' ? 'QR Table Reservation' : 'Online Reservation'}
            </p>
            <h2 className="text-lg font-extrabold">
              {mode === 'manage' ? 'Manage Existing Reservation' : 'Reserve a Table'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reservation dialog"
            className="p-2 rounded-xl text-white/80 hover:bg-[#072A1F]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch */}
        {step === 'details' && (
          <div className="px-5 pt-3 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`min-h-[36px] px-4 rounded-xl text-xs font-extrabold border ${
                mode === 'new'
                  ? 'bg-[#0B3D2E] text-[#C9A227] border-[#0B3D2E]'
                  : 'bg-white text-[#0B3D2E] border-[#D4C8AA]'
              }`}
            >
              New Reservation
            </button>
            <button
              type="button"
              onClick={() => setMode('manage')}
              className={`min-h-[36px] px-4 rounded-xl text-xs font-extrabold border ${
                mode === 'manage'
                  ? 'bg-[#0B3D2E] text-[#C9A227] border-[#0B3D2E]'
                  : 'bg-white text-[#0B3D2E] border-[#D4C8AA]'
              }`}
            >
              Find / Cancel Booking
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {mode === 'manage' ? (
            <div className="space-y-4">
              <form onSubmit={handleLookup} className="space-y-3 bg-white p-4 rounded-2xl border border-[#D4C8AA]">
                <p className="text-xs text-[#4A5D54]">
                  Enter your unique reservation reference number and the mobile number used when booking.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-bold block">Reference Number</span>
                    <input
                      type="text"
                      value={lookupRef}
                      onChange={(e) => setLookupRef(e.target.value)}
                      placeholder="e.g. NPS-261220-AB12"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA] font-mono uppercase"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold block">Mobile Number</span>
                    <input
                      type="tel"
                      value={lookupPhone}
                      onChange={(e) => setLookupPhone(e.target.value)}
                      placeholder="082 123 4567"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4C8AA]"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Search className="w-3.5 h-3.5" />
                  Find Reservation
                </button>
              </form>

              {lookupError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs font-bold">
                  {lookupError}
                </div>
              )}
              {cancelFeedback && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold">
                  {cancelFeedback}
                </div>
              )}

              {lookupResult && (
                <div className="bg-white p-4 rounded-2xl border border-[#C9A227] space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-mono font-extrabold text-sm text-[#0B3D2E]">
                      {lookupResult.referenceCode || lookupResult.id}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#0B3D2E] text-[#C9A227] font-bold">
                      {lookupResult.status}
                    </span>
                  </div>
                  <p className="font-semibold">
                    {lookupResult.customerName} · {lookupResult.partySize} guests · Table{' '}
                    {lookupResult.tableNumber} ({lookupResult.area})
                  </p>
                  <p className="text-[#4A5D54]">
                    {lookupResult.date} at {lookupResult.time} · Deposit Paid:{' '}
                    <span className="font-mono font-bold text-[#0B3D2E]">
                      {formatRandComma(lookupResult.depositPaid ?? 0)}
                    </span>
                  </p>
                  {(() => {
                    const elig = computeRefundEligibility(lookupResult);
                    return (
                      <div className="p-2.5 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-[11px]">
                        <p className="font-bold">{elig.explanation}</p>
                        {elig.eligibleRefundAmount > 0 && (
                          <p className="mt-0.5">
                            Eligible refund under policy:{' '}
                            <span className="font-mono font-bold">
                              {formatRandComma(elig.eligibleRefundAmount)}
                            </span>
                          </p>
                        )}
                      </div>
                    );
                  })()}
                  {onLookupCancelRequest &&
                    (lookupResult.status === 'Pending Payment' ||
                      lookupResult.status === 'Reserved' ||
                      lookupResult.status === 'Confirmed') && (
                      <div className="space-y-2 pt-2 border-t border-[#EFE8DA]">
                        <input
                          type="text"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Reason for cancellation..."
                          className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRequestCancel()}
                          className="min-h-[38px] px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-extrabold"
                        >
                          Cancel Reservation
                        </button>
                      </div>
                    )}
                </div>
              )}
            </div>
          ) : (
            <>
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs font-bold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* STEP 1: Date, Time, Guests & Contact Details */}
              {step === 'details' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="font-bold flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" /> Date *
                      </span>
                      <input
                        type="date"
                        min={getTodayDateString()}
                        value={date}
                        onChange={(e) => {
                          setDate(e.target.value);
                          setFormError('');
                        }}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> Time Slot *
                      </span>
                      <select
                        value={time}
                        onChange={(e) => {
                          setTime(e.target.value);
                          setFormError('');
                        }}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-mono"
                      >
                        {availableSlots.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" /> Guests *
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={partySize}
                        onChange={(e) => {
                          setPartySize(Math.max(1, Math.floor(Number(e.target.value) || 1)));
                          setFormError('');
                        }}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-mono font-bold"
                      />
                    </label>
                  </div>

                  {groupExceedsOnlineLimit && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold">
                      Large group notice: Online booking supports up to {policy.maxOnlinePartySize} guests. For larger groups, please call management{supportPhone ? ` on ${supportPhone}` : ''}.
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="font-bold flex items-center gap-1">
                        <User className="w-3.5 h-3.5" /> Full Name *
                      </span>
                      <input
                        type="text"
                        maxLength={80}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" /> Mobile Number *
                      </span>
                      <input
                        type="tel"
                        maxLength={32}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="082 123 4567"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="font-bold flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5" /> Email (optional)
                      </span>
                      <input
                        type="email"
                        maxLength={120}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="guest@example.com"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold block">Special Request (optional)</span>
                      <input
                        type="text"
                        maxLength={240}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Birthday, high chair, allergy..."
                        className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#D4C8AA]"
                      />
                    </label>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={handleProceedToTables}
                      className="min-h-[44px] px-6 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-extrabold"
                    >
                      {policy.allowCustomerTableSelection
                        ? 'View Available Tables →'
                        : 'Review Reservation →'}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: Choose Suitable Available Table */}
              {step === 'table' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStep('details')}
                      className="text-xs font-bold inline-flex items-center gap-1 text-[#0B3D2E]"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Back to Details
                    </button>
                    <span className="text-xs text-[#4A5D54] font-semibold">
                      {date} · {time} · {partySize} guests
                    </span>
                  </div>

                  {suitableTables.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-white border border-[#D4C8AA] text-center text-xs text-[#4A5D54]">
                      No tables fit a party of {partySize} right now. Try another time slot or reduce guest count.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {suitableTables.map(({ table, available, reason }) => {
                        const calc = calculateReservationDeposit({
                          table,
                          date,
                          time,
                          partySize,
                          policy,
                        });
                        const isSelected = selectedTable?.id === table.id;
                        return (
                          <button
                            key={table.id}
                            type="button"
                            disabled={!available || calc.blockedByEvent}
                            onClick={() => setSelectedTableId(table.id)}
                            className={`text-left p-3.5 rounded-2xl border-2 transition-all disabled:opacity-50 ${
                              isSelected && available
                                ? 'bg-[#0B3D2E] text-white border-[#C9A227]'
                                : 'bg-white text-[#0B3D2E] border-[#D4C8AA] hover:border-[#C9A227]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-extrabold text-sm">
                                {table.tableNumber} · {table.seats} seats
                              </span>
                              <span
                                className={`text-[10px] font-extrabold px-2 py-0.5 rounded ${
                                  available && !calc.blockedByEvent
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-red-600 text-white'
                                }`}
                              >
                                {calc.blockedByEvent
                                  ? 'Closed'
                                  : available
                                    ? 'Available'
                                    : 'Unavailable'}
                              </span>
                            </div>
                            <p className={`text-xs mt-1 ${isSelected ? 'text-[#F5EEDD]' : 'text-[#4A5D54]'}`}>
                              {table.area}
                              {table.locationNote ? ` · ${table.locationNote}` : ''}
                            </p>
                            <p className={`text-[11px] mt-1 font-bold ${isSelected ? 'text-[#C9A227]' : 'text-[#9F7C17]'}`}>
                              {calc.depositRequired > 0
                                ? `Deposit: ${formatRandComma(calc.depositRequired)}${
                                    calc.compulsory ? ' (Required)' : ' (Optional)'
                                  }`
                                : 'No deposit required'}
                            </p>
                            {!available && reason && (
                              <p className="text-[10px] text-red-700 mt-1">{reason}</p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      disabled={!selectedTable || !suitableTables.some((t) => t.table.id === selectedTable.id && t.available)}
                      onClick={() => setStep('review')}
                      className="min-h-[44px] px-6 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-extrabold disabled:opacity-50"
                    >
                      Review &amp; Policy →
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: Review Details & Deposit Policy Disclosure BEFORE Payment */}
              {step === 'review' && selectedTable && depositCalc && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setStep(policy.allowCustomerTableSelection ? 'table' : 'details')}
                    className="text-xs font-bold inline-flex items-center gap-1 text-[#0B3D2E]"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back
                  </button>

                  <div className="bg-white border border-[#C9A227] rounded-2xl p-4 space-y-2 text-xs">
                    <h3 className="text-sm font-extrabold text-[#0B3D2E]">
                      Reservation Summary
                    </h3>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <span className="text-[#4A5D54] block">Guest</span>
                        <span className="font-bold">{fullName}</span>
                      </div>
                      <div>
                        <span className="text-[#4A5D54] block">Mobile</span>
                        <span className="font-mono font-bold">{phone}</span>
                      </div>
                      <div>
                        <span className="text-[#4A5D54] block">Date &amp; Time</span>
                        <span className="font-mono font-bold">
                          {date} at {time}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#4A5D54] block">Table &amp; Party</span>
                        <span className="font-bold">
                          {selectedTable.tableNumber} ({selectedTable.area}) · {partySize} guests
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Mandatory Pre-Payment Deposit Disclosure */}
                  <div className="bg-white border-2 border-[#0B3D2E] rounded-2xl p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-sm flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#9F7C17]" />
                        Deposit &amp; Booking Conditions
                      </span>
                      <span className="font-mono font-extrabold text-base text-[#0B3D2E]">
                        {formatRandComma(depositCalc.depositRequired)}
                      </span>
                    </div>
                    <p>
                      <strong>Rule Applied:</strong> {depositCalc.snapshot.ruleLabel} (
                      {depositCalc.compulsory ? 'Compulsory online deposit' : 'Optional / Payable on arrival'})
                    </p>
                    <p>
                      <strong>What It Covers:</strong> {depositCalc.snapshot.coverageText}
                    </p>
                    <p>
                      <strong>Refundability &amp; Deadline:</strong>{' '}
                      {describeRefundPolicy(depositCalc.snapshot)}
                    </p>
                    <p>
                      <strong>No-Show &amp; Grace Period:</strong> {depositCalc.snapshot.noShowPolicyText} (Grace period: {depositCalc.snapshot.gracePeriodMinutes} minutes.)
                    </p>
                    <p className="text-[#4A5D54]">
                      <strong>Balance at Restaurant:</strong> Your food &amp; drinks bill minus any verified deposit paid.
                    </p>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={submitting || depositCalc.blockedByEvent}
                      onClick={() => void handleConfirmAndHold()}
                      className="min-h-[46px] px-6 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-extrabold inline-flex items-center gap-2 disabled:opacity-50"
                    >
                      <CreditCard className="w-4 h-4" />
                      {submitting
                        ? 'Reserving Slot...'
                        : depositCalc.compulsory && depositCalc.depositRequired > 0
                          ? `Hold Table & Pay ${formatRandComma(depositCalc.depositRequired)}`
                          : 'Confirm Reservation'}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 4: Pending Payment & Server-Side Verification */}
              {step === 'payment' && createdBooking && (
                <div className="space-y-4 text-xs">
                  <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-400 text-amber-950 space-y-1">
                    <p className="font-extrabold text-sm">
                      Status: Pending Payment (Table Temporarily Held)
                    </p>
                    <p>
                      Reference:{' '}
                      <span className="font-mono font-extrabold">
                        {createdBooking.referenceCode}
                      </span>{' '}
                      · Amount Due:{' '}
                      <span className="font-mono font-extrabold">
                        {formatRandComma(createdBooking.depositRequired ?? 0)}
                      </span>
                    </p>
                    {createdBooking.holdExpiresAtIso && (
                      <p>
                        Hold expires at{' '}
                        <span className="font-mono font-bold">
                          {new Date(createdBooking.holdExpiresAtIso).toLocaleTimeString('en-ZA', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        . If unpaid, the table hold is automatically released.
                      </p>
                    )}
                  </div>

                  {paymentMessage && (
                    <div className="p-3.5 rounded-xl bg-white border border-[#D4C8AA] text-[#0B3D2E]">
                      {paymentMessage}
                    </div>
                  )}

                  {checkoutFields && payfastConfigured && (
                    <form
                      ref={payfastFormRef}
                      action={checkoutFields.processUrl}
                      method="POST"
                      target="_blank"
                      className="space-y-2"
                    >
                      {Object.entries(checkoutFields.fields).map(([k, v]) => (
                        <input key={k} type="hidden" name={k} value={v} />
                      ))}
                      <button
                        type="submit"
                        className="w-full min-h-[46px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-extrabold inline-flex items-center justify-center gap-2"
                      >
                        <CreditCard className="w-4 h-4" />
                        Pay Deposit Securely via PayFast {payfastSandbox ? '(Sandbox)' : ''}
                      </button>
                    </form>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <button
                      type="button"
                      disabled={checkingStatus}
                      onClick={() => void handleCheckPaymentStatus()}
                      className="min-h-[42px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-extrabold disabled:opacity-60"
                    >
                      {checkingStatus ? 'Checking Server...' : 'Verify Payment Status'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep('confirmation')}
                      className="min-h-[42px] px-4 rounded-xl border border-[#D4C8AA] bg-white text-[#0B3D2E] font-bold"
                    >
                      View Pending Reference
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 5: Confirmation Receipt */}
              {step === 'confirmation' && createdBooking && (
                <div className="space-y-4 text-xs">
                  <div
                    className={`p-4 rounded-2xl border-2 space-y-1 ${
                      createdBooking.status === 'Pending Payment'
                        ? 'bg-amber-50 border-amber-400 text-amber-950'
                        : 'bg-emerald-50 border-emerald-500 text-emerald-950'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <h3 className="text-base font-extrabold">
                        {createdBooking.status === 'Pending Payment'
                          ? 'Reservation Held — Awaiting Payment Verification'
                          : 'Reservation Confirmed'}
                      </h3>
                    </div>
                    <p className="font-mono font-extrabold text-sm">
                      Ref: {createdBooking.referenceCode}
                    </p>
                  </div>

                  <div className="bg-white border border-[#D4C8AA] rounded-2xl p-4 grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[#4A5D54] block">Guest Name</span>
                      <span className="font-bold">{createdBooking.customerName}</span>
                    </div>
                    <div>
                      <span className="text-[#4A5D54] block">Table</span>
                      <span className="font-bold">
                        {createdBooking.tableNumber} ({createdBooking.area})
                      </span>
                    </div>
                    <div>
                      <span className="text-[#4A5D54] block">Date &amp; Time</span>
                      <span className="font-mono font-bold">
                        {createdBooking.date} · {createdBooking.time}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#4A5D54] block">Guests</span>
                      <span className="font-bold">{createdBooking.partySize}</span>
                    </div>
                    <div>
                      <span className="text-[#4A5D54] block">Deposit Paid (Verified)</span>
                      <span className="font-mono font-extrabold text-[#16A34A]">
                        {formatRandComma(createdBooking.depositPaid ?? 0)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#4A5D54] block">Outstanding Deposit</span>
                      <span className="font-mono font-extrabold">
                        {formatRandComma(
                          Math.max(
                            0,
                            (createdBooking.depositRequired ?? 0) -
                              (createdBooking.depositPaid ?? 0)
                          )
                        )}
                      </span>
                    </div>
                  </div>

                  {createdBooking.depositPolicySnapshot && (
                    <div className="p-3.5 rounded-xl bg-white border border-[#D4C8AA] text-[11px] space-y-1 text-[#4A5D54]">
                      <p>
                        <strong>Policy:</strong>{' '}
                        {describeRefundPolicy(createdBooking.depositPolicySnapshot)}
                      </p>
                      <p>
                        <strong>No-show:</strong> {createdBooking.depositPolicySnapshot.noShowPolicyText}
                      </p>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[42px] px-6 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-extrabold"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
