import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  DepositCalculationMode,
  DepositRefundability,
  ReservationPolicyConfig,
  ReservationSpecialRule,
} from '../types/pos';
import { formatRandComma } from '../utils/rand';

interface ReservationPolicyPanelProps {
  policy: ReservationPolicyConfig;
  canEdit: boolean;
  actorName: string;
  onSavePolicy: (next: ReservationPolicyConfig) => void;
}

interface PaymentReadiness {
  payfastConfigured: boolean;
  payfastSandbox: boolean;
  hasPassphrase: boolean;
  emailConfigured: boolean;
  whatsappConfigured: boolean;
}

export const ReservationPolicyPanel: React.FC<ReservationPolicyPanelProps> = ({
  policy,
  canEdit,
  actorName,
  onSavePolicy,
}) => {
  const [draft, setDraft] = useState<ReservationPolicyConfig>(policy);
  const [vipKeywordsText, setVipKeywordsText] = useState(
    policy.vipAreaKeywords.join(', ')
  );
  const [savedNotice, setSavedNotice] = useState('');
  const [readiness, setReadiness] = useState<PaymentReadiness | null>(null);

  // New special event rule state
  const [ruleLabel, setRuleLabel] = useState('');
  const [ruleDate, setRuleDate] = useState('');
  const [ruleCategory, setRuleCategory] =
    useState<ReservationSpecialRule['category']>('special_event');
  const [ruleMode, setRuleMode] = useState<DepositCalculationMode>('per_person');
  const [ruleAmount, setRuleAmount] = useState('100');
  const [ruleCompulsory, setRuleCompulsory] = useState(true);
  const [ruleBlockOnline, setRuleBlockOnline] = useState(false);
  const [ruleNotes, setRuleNotes] = useState('');

  useEffect(() => {
    setDraft(policy);
    setVipKeywordsText(policy.vipAreaKeywords.join(', '));
  }, [policy]);

  useEffect(() => {
    let active = true;
    fetch('/api/reservations/payment-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data && typeof data === 'object') {
          setReadiness(data as PaymentReadiness);
        }
      })
      .catch(() => {
        if (active) setReadiness(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = () => {
    if (!canEdit) return;
    const keywords = vipKeywordsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const next: ReservationPolicyConfig = {
      ...draft,
      defaultDepositAmount: Math.max(0, Number(draft.defaultDepositAmount) || 0),
      vipDepositAmount: Math.max(0, Number(draft.vipDepositAmount) || 0),
      partialRefundPercent: Math.max(
        0,
        Math.min(100, Number(draft.partialRefundPercent) || 0)
      ),
      cancellationDeadlineHours: Math.max(
        0,
        Math.min(720, Number(draft.cancellationDeadlineHours) || 0)
      ),
      gracePeriodMinutes: Math.max(
        0,
        Math.min(120, Math.floor(Number(draft.gracePeriodMinutes) || 15))
      ),
      bookingDurationMinutes: Math.max(
        30,
        Math.min(480, Math.floor(Number(draft.bookingDurationMinutes) || 120))
      ),
      cleaningBufferMinutes: Math.max(
        0,
        Math.min(120, Math.floor(Number(draft.cleaningBufferMinutes) || 15))
      ),
      holdTimeoutMinutes: Math.max(
        5,
        Math.min(120, Math.floor(Number(draft.holdTimeoutMinutes) || 15))
      ),
      maxOnlinePartySize: Math.max(
        1,
        Math.min(50, Math.floor(Number(draft.maxOnlinePartySize) || 10))
      ),
      slotIntervalMinutes: Math.max(
        15,
        Math.min(120, Math.floor(Number(draft.slotIntervalMinutes) || 30))
      ),
      reminderHoursBefore: Math.max(
        0,
        Math.min(72, Math.floor(Number(draft.reminderHoursBefore) || 3))
      ),
      vipAreaKeywords: keywords.length > 0 ? keywords : ['vip', 'booth'],
      updatedAtIso: new Date().toISOString(),
      updatedBy: actorName,
    };
    onSavePolicy(next);
    setSavedNotice('Reservation rules & deposit policy saved.');
    window.setTimeout(() => setSavedNotice(''), 3500);
  };

  const handleAddSpecialRule = () => {
    if (!canEdit || !ruleLabel.trim() || !ruleDate.trim()) return;
    const newRule: ReservationSpecialRule = {
      id: `sr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: ruleLabel.trim().slice(0, 80),
      date: ruleDate.trim(),
      category: ruleCategory,
      depositMode: ruleMode,
      depositAmount: Math.max(0, Number(ruleAmount) || 0),
      compulsory: ruleCompulsory,
      blockOnlineBookings: ruleBlockOnline,
      notes: ruleNotes.trim().slice(0, 200) || undefined,
    };
    setDraft((prev) => ({
      ...prev,
      specialRules: [newRule, ...prev.specialRules],
    }));
    setRuleLabel('');
    setRuleDate('');
    setRuleAmount('100');
    setRuleBlockOnline(false);
    setRuleNotes('');
  };

  const handleRemoveSpecialRule = (id: string) => {
    if (!canEdit) return;
    setDraft((prev) => ({
      ...prev,
      specialRules: prev.specialRules.filter((r) => r.id !== id),
    }));
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5 text-[#0B3D2E]">
      <div className="bg-white border border-[#C9A227] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[#0B3D2E]">
              Reservation Rules, Deposits &amp; Policies
            </h2>
            <p className="text-xs text-[#4A5D54]">
              Applies identically to online website bookings and restaurant QR code reservations.
            </p>
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[42px] px-5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-extrabold inline-flex items-center gap-2 shrink-0"
          >
            <Save className="w-4 h-4" />
            Save Policy
          </button>
        )}
      </div>

      {savedNotice && (
        <div className="p-3 rounded-xl bg-[#16A34A] text-white text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Server Integration Readiness */}
      {readiness && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div
            className={`p-3 rounded-xl border flex items-center gap-2 ${
              readiness.payfastConfigured
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            <CreditCard className="w-4 h-4 shrink-0" />
            <div>
              <p className="font-extrabold">
                PayFast: {readiness.payfastConfigured ? (readiness.payfastSandbox ? 'Sandbox Ready' : 'Live Ready') : 'Not Configured'}
              </p>
              <p className="text-[11px] opacity-85">
                {readiness.payfastConfigured
                  ? readiness.hasPassphrase
                    ? 'Server passphrase active for ITN verification.'
                    : 'Set PAYFAST_PASSPHRASE in server secrets.'
                  : 'Set server env credentials to enable online payments.'}
              </p>
            </div>
          </div>

          <div
            className={`p-3 rounded-xl border flex items-center gap-2 ${
              readiness.emailConfigured
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#4A5D54]'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <div>
              <p className="font-extrabold">
                Email Alerts: {readiness.emailConfigured ? 'Configured' : 'Not Configured'}
              </p>
              <p className="text-[11px] opacity-85">
                {readiness.emailConfigured
                  ? 'Webhook connected for booking confirmations.'
                  : 'On-screen confirmations remain active.'}
              </p>
            </div>
          </div>

          <div
            className={`p-3 rounded-xl border flex items-center gap-2 ${
              readiness.whatsappConfigured
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#4A5D54]'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <div>
              <p className="font-extrabold">
                WhatsApp Alerts: {readiness.whatsappConfigured ? 'Configured' : 'Not Configured'}
              </p>
              <p className="text-[11px] opacity-85">
                {readiness.whatsappConfigured
                  ? 'Webhook connected for reminders & updates.'
                  : 'On-screen confirmations remain active.'}
              </p>
            </div>
          </div>
        </div>
      )}

      <fieldset disabled={!canEdit} className={!canEdit ? 'space-y-5 opacity-85' : 'space-y-5'}>
        {/* Standard & VIP Deposits */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="bg-white border border-[#D4C8AA] rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B3D2E]">
              1. Standard Table Deposit Rule
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold block">Calculation Mode</span>
                <select
                  value={draft.defaultDepositMode}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      defaultDepositMode: e.target.value as DepositCalculationMode,
                    }))
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA] bg-[#FAF4E6]"
                >
                  <option value="per_person">Per Person</option>
                  <option value="fixed_per_table">Fixed Per Table</option>
                  <option value="none">No Deposit</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold block">Amount (R)</span>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={draft.defaultDepositAmount}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      defaultDepositAmount: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] font-mono font-bold"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={draft.defaultDepositCompulsory}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    defaultDepositCompulsory: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#0B3D2E]"
              />
              Compulsory online deposit for standard bookings
            </label>
          </section>

          <section className="bg-white border border-[#C9A227] rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B3D2E]">
              2. VIP &amp; Booth Deposit Rule
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold block">Calculation Mode</span>
                <select
                  value={draft.vipDepositMode}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      vipDepositMode: e.target.value as DepositCalculationMode,
                    }))
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA] bg-[#FAF4E6]"
                >
                  <option value="per_person">Per Person</option>
                  <option value="fixed_per_table">Fixed Per Table</option>
                  <option value="none">No Deposit</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold block">Amount (R)</span>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={draft.vipDepositAmount}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      vipDepositAmount: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] font-mono font-bold"
                />
              </label>
            </div>
            <label className="space-y-1 text-xs block">
              <span className="font-bold block">Area / Table Keywords (comma separated)</span>
              <input
                type="text"
                value={vipKeywordsText}
                onChange={(e) => setVipKeywordsText(e.target.value)}
                placeholder="vip, booth, lounge"
                className="w-full min-h-[36px] px-3 rounded-xl border border-[#D4C8AA]"
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={draft.vipDepositCompulsory}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    vipDepositCompulsory: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#0B3D2E]"
              />
              Compulsory online deposit for VIP / Booth tables
            </label>
          </section>
        </div>

        {/* Refund, Cancellation & No-Show Policy */}
        <section className="bg-white border border-[#D4C8AA] rounded-2xl p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-[#0B3D2E]">
            3. Refundability, Cancellation Deadline &amp; No-Show Policy
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-bold block">Deposit Refund Rule</span>
              <select
                value={draft.refundability}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    refundability: e.target.value as DepositRefundability,
                  }))
                }
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA] bg-[#FAF4E6]"
              >
                <option value="refundable">Fully Refundable (before deadline)</option>
                <option value="partially_refundable">Partially Refundable</option>
                <option value="non_refundable">Non-Refundable</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Partial Refund %</span>
              <input
                type="number"
                min={0}
                max={100}
                disabled={draft.refundability !== 'partially_refundable'}
                value={draft.partialRefundPercent}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    partialRefundPercent: Number(e.target.value) || 0,
                  }))
                }
                className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] font-mono font-bold disabled:opacity-50"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Cancellation Deadline (hours before)</span>
              <input
                type="number"
                min={0}
                max={720}
                value={draft.cancellationDeadlineHours}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    cancellationDeadlineHours: Number(e.target.value) || 0,
                  }))
                }
                className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] font-mono font-bold"
              />
            </label>
          </div>
          <label className="space-y-1 text-xs block">
            <span className="font-bold block">What the Deposit Covers (shown before payment)</span>
            <textarea
              rows={2}
              value={draft.depositCoverageText}
              onChange={(e) =>
                setDraft((p) => ({ ...p, depositCoverageText: e.target.value }))
              }
              className="w-full p-2.5 rounded-xl border border-[#D4C8AA]"
            />
          </label>
          <label className="space-y-1 text-xs block">
            <span className="font-bold block">Published No-Show Policy (shown before payment)</span>
            <textarea
              rows={2}
              value={draft.noShowPolicyText}
              onChange={(e) =>
                setDraft((p) => ({ ...p, noShowPolicyText: e.target.value }))
              }
              className="w-full p-2.5 rounded-xl border border-[#D4C8AA]"
            />
          </label>
        </section>

        {/* Timing, Buffers & Group Limits */}
        <section className="bg-white border border-[#D4C8AA] rounded-2xl p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-[#0B3D2E]">
            4. Timing, Opening Hours, Buffers &amp; Online Limits
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-bold block">Opening Time</span>
              <input
                type="time"
                value={draft.openingTime}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, openingTime: e.target.value }))
                }
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Closing Time</span>
              <input
                type="time"
                value={draft.closingTime}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, closingTime: e.target.value }))
                }
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Slot Interval (min)</span>
              <input
                type="number"
                min={15}
                max={120}
                step={15}
                value={draft.slotIntervalMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    slotIntervalMinutes: Number(e.target.value) || 30,
                  }))
                }
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA] font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Seating Duration (min)</span>
              <input
                type="number"
                min={30}
                max={480}
                step={15}
                value={draft.bookingDurationMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    bookingDurationMinutes: Number(e.target.value) || 120,
                  }))
                }
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA] font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Prep / Clean Buffer (min)</span>
              <input
                type="number"
                min={0}
                max={120}
                step={5}
                value={draft.cleaningBufferMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    cleaningBufferMinutes: Number(e.target.value) || 15,
                  }))
                }
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA] font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Arrival Grace Period (min)</span>
              <input
                type="number"
                min={0}
                max={120}
                step={5}
                value={draft.gracePeriodMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    gracePeriodMinutes: Number(e.target.value) || 15,
                  }))
                }
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA] font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Payment Hold Timeout (min)</span>
              <input
                type="number"
                min={5}
                max={120}
                step={5}
                value={draft.holdTimeoutMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    holdTimeoutMinutes: Number(e.target.value) || 15,
                  }))
                }
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA] font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Max Online Party Size</span>
              <input
                type="number"
                min={1}
                max={50}
                value={draft.maxOnlinePartySize}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    maxOnlinePartySize: Number(e.target.value) || 10,
                  }))
                }
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4C8AA] font-mono"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-6 pt-1 text-xs">
            <label className="flex items-center gap-2 font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={draft.allowCustomerTableSelection}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    allowCustomerTableSelection: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#0B3D2E]"
              />
              Allow customers to pick a specific available table
            </label>
            <label className="flex items-center gap-2 font-bold">
              <span>Reminder Timing (hours before):</span>
              <input
                type="number"
                min={0}
                max={72}
                value={draft.reminderHoursBefore}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    reminderHoursBefore: Number(e.target.value) || 3,
                  }))
                }
                className="w-16 min-h-[32px] px-2 rounded-lg border border-[#D4C8AA] font-mono"
              />
            </label>
          </div>
        </section>

        {/* Special Dates / Events / Peak Periods */}
        <section className="bg-white border border-[#D4C8AA] rounded-2xl p-4 space-y-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#0B3D2E]">
              5. Special Dates, Public Holidays, Peak Periods &amp; Private Functions
            </h3>
            <p className="text-[11px] text-[#4A5D54]">
              Override deposit amounts or pause online bookings for specific event dates.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs items-end">
            <label className="sm:col-span-2 space-y-1">
              <span className="font-bold block">Event / Date Label</span>
              <input
                type="text"
                value={ruleLabel}
                onChange={(e) => setRuleLabel(e.target.value)}
                placeholder="e.g. Valentine's Dinner"
                className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Date</span>
              <input
                type="date"
                value={ruleDate}
                onChange={(e) => setRuleDate(e.target.value)}
                className="w-full min-h-[36px] px-2 rounded-lg border border-[#D4C8AA] bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Category</span>
              <select
                value={ruleCategory}
                onChange={(e) =>
                  setRuleCategory(e.target.value as ReservationSpecialRule['category'])
                }
                className="w-full min-h-[36px] px-2 rounded-lg border border-[#D4C8AA] bg-white"
              >
                <option value="special_event">Special Event</option>
                <option value="public_holiday">Public Holiday</option>
                <option value="peak_period">Peak Period</option>
                <option value="private_function">Private Function</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Deposit (R)</span>
              <input
                type="number"
                min={0}
                step={10}
                value={ruleAmount}
                onChange={(e) => setRuleAmount(e.target.value)}
                className="w-full min-h-[36px] px-2 rounded-lg border border-[#D4C8AA] bg-white font-mono"
              />
            </label>
            <button
              type="button"
              onClick={handleAddSpecialRule}
              className="min-h-[36px] px-3 rounded-lg bg-[#0B3D2E] text-[#C9A227] font-extrabold inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Rule
            </button>
            <div className="sm:col-span-6 flex flex-wrap items-center gap-4 pt-1">
              <select
                value={ruleMode}
                onChange={(e) => setRuleMode(e.target.value as DepositCalculationMode)}
                className="min-h-[32px] px-2 rounded-lg border border-[#D4C8AA] bg-white text-[11px] font-bold"
              >
                <option value="per_person">Per Person</option>
                <option value="fixed_per_table">Fixed Per Table</option>
                <option value="none">No Deposit</option>
              </select>
              <label className="flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={ruleCompulsory}
                  onChange={(e) => setRuleCompulsory(e.target.checked)}
                  className="accent-[#0B3D2E]"
                />
                Compulsory
              </label>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-red-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ruleBlockOnline}
                  onChange={(e) => setRuleBlockOnline(e.target.checked)}
                  className="accent-red-700"
                />
                Block Online Bookings (Private Function)
              </label>
              <input
                type="text"
                value={ruleNotes}
                onChange={(e) => setRuleNotes(e.target.value)}
                placeholder="Optional note for guests..."
                className="flex-1 min-w-[160px] min-h-[32px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white text-[11px]"
              />
            </div>
          </div>

          {draft.specialRules.length === 0 ? (
            <p className="text-xs text-[#4A5D54] py-2">
              No special date overrides added yet. Standard and VIP policies apply to all dates.
            </p>
          ) : (
            <div className="space-y-2">
              {draft.specialRules.map((rule) => (
                <div
                  key={rule.id}
                  className="p-3 rounded-xl border border-[#D4C8AA] bg-[#FAF4E6]/50 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-[#0B3D2E]">{rule.label}</span>
                      <span className="px-2 py-0.5 rounded bg-[#0B3D2E] text-[#C9A227] font-mono text-[10px] font-bold">
                        {rule.date}
                      </span>
                      {rule.blockOnlineBookings && (
                        <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          Online Blocked
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#4A5D54] mt-0.5">
                      {rule.depositMode === 'none'
                        ? 'No deposit'
                        : `${formatRandComma(rule.depositAmount)} ${
                            rule.depositMode === 'per_person' ? 'per person' : 'fixed per table'
                          }${rule.compulsory ? ' · Compulsory' : ' · Optional'}`}
                      {rule.notes ? ` · ${rule.notes}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSpecialRule(rule.id)}
                    className="p-1.5 rounded-lg text-red-700 hover:bg-red-50"
                    aria-label={`Delete rule ${rule.label}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </fieldset>

      {policy.updatedAtIso && (
        <p className="text-[11px] text-[#4A5D54]">
          Last updated by <strong>{policy.updatedBy || 'Management'}</strong> at{' '}
          {new Date(policy.updatedAtIso).toLocaleString('en-ZA')}.
        </p>
      )}
    </div>
  );
};
