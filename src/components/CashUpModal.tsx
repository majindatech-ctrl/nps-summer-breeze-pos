import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Calculator,
  CheckCircle2,
  Clock,
  Printer,
  Send,
  UserPlus,
  X,
} from 'lucide-react';
import { PosOrder, StaffMember, StaffRole } from '../types/pos';
import { formatRandComma } from '../utils/rand';
import { hashStaffPin } from '../utils/pinHash';
import {
  computeDifferences,
  computeExpectedFromOrders,
  filterManagers,
  filterSupervisors,
  formatDiffLabel,
  isTimeWithinRange,
  orderMatchesStaffName,
  SHIFT_PRESETS,
  ShiftPresetId,
} from '../utils/cashUpHelpers';
import { QuickAddStaffModal } from './QuickAddStaffModal';

interface CashUpModalProps {
  cashierName: string;
  staffList: StaffMember[];
  openTabs: PosOrder[];
  todayOrders: PosOrder[];
  onHandoverTabs: (orderIds: string[], toStaffName: string, note?: string) => void;
  onAddStaff?: (member: Omit<StaffMember, 'id'>) => void;
  onClose: () => void;
  isAdmin: boolean;
}

export const CashUpModal: React.FC<CashUpModalProps> = ({
  cashierName,
  staffList,
  openTabs,
  todayOrders,
  onHandoverTabs,
  onAddStaff,
  onClose,
  isAdmin,
}) => {
  const [step, setStep] = useState<'request' | 'handover' | 'counted' | 'manager_review' | 'manager_daily'>('request');
  const [shiftPreset, setShiftPreset] = useState<ShiftPresetId>('morning');
  const [customStartTime, setCustomStartTime] = useState('08:00');
  const [customEndTime, setCustomEndTime] = useState('17:00');
  const [useAllDaySales, setUseAllDaySales] = useState(true);

  const supervisors = useMemo(() => filterSupervisors(staffList), [staffList]);
  const managers = useMemo(() => filterManagers(staffList), [staffList]);

  const [selectedSupervisor, setSelectedSupervisor] = useState('');
  const [selectedManager, setSelectedManager] = useState('');
  const [addStaffModal, setAddStaffModal] = useState<{
    open: boolean;
    role: StaffRole;
    department?: string;
    targetField?: 'supervisor' | 'manager';
  }>({ open: false, role: 'Supervisor' });

  useEffect(() => {
    if (supervisors.length === 0) setSelectedSupervisor('');
    else if (!supervisors.some((s) => s.name === selectedSupervisor)) {
      setSelectedSupervisor(supervisors[0].name);
    }
  }, [supervisors, selectedSupervisor]);

  useEffect(() => {
    if (managers.length === 0) setSelectedManager('');
    else if (!managers.some((s) => s.name === selectedManager)) {
      setSelectedManager(managers[0].name);
    }
  }, [managers, selectedManager]);

  const activeShiftObj = useMemo(() => {
    const preset = SHIFT_PRESETS.find((p) => p.id === shiftPreset) || SHIFT_PRESETS[0];
    if (shiftPreset === 'custom') {
      return {
        label: 'Custom Shift',
        startTime: customStartTime,
        endTime: customEndTime,
      };
    }
    return {
      label: preset.label,
      startTime: preset.startTime,
      endTime: preset.endTime,
    };
  }, [shiftPreset, customStartTime, customEndTime]);

  const myOpenTabs = useMemo(
    () =>
      openTabs.filter(
        (t) => t.status !== 'Voided' && orderMatchesStaffName(t, cashierName)
      ),
    [openTabs, cashierName]
  );

  const takeoverPool = useMemo(
    () => staffList.filter((s) => s.active && s.name !== cashierName),
    [staffList, cashierName]
  );
  const [handoverTarget, setHandoverTarget] = useState(takeoverPool[0]?.name || '');
  useEffect(() => {
    if (takeoverPool.length === 0) setHandoverTarget('');
    else if (!takeoverPool.some((s) => s.name === handoverTarget)) {
      setHandoverTarget(takeoverPool[0].name);
    }
  }, [takeoverPool, handoverTarget]);

  const myTodayOrders = useMemo(() => {
    return todayOrders.filter((o) => {
      if (o.status === 'Voided') return false;
      if (!orderMatchesStaffName(o, cashierName)) return false;
      if (useAllDaySales) return true;
      const d = new Date(o.createdAtIso);
      if (!Number.isFinite(d.getTime())) return true;
      return isTimeWithinRange(d, activeShiftObj.startTime, activeShiftObj.endTime);
    });
  }, [todayOrders, cashierName, useAllDaySales, activeShiftObj.startTime, activeShiftObj.endTime]);

  const expected = useMemo(() => computeExpectedFromOrders(myTodayOrders), [myTodayOrders]);
  const allExpected = useMemo(() => computeExpectedFromOrders(todayOrders), [todayOrders]);

  const [countCash, setCountCash] = useState(expected.cash.toFixed(2));
  const [countCard, setCountCard] = useState(expected.card.toFixed(2));
  const [countEft, setCountEft] = useState(expected.eft.toFixed(2));
  const [countRoom, setCountRoom] = useState(expected.room.toFixed(2));
  const [countTips, setCountTips] = useState(expected.tips.toFixed(2));
  const [payouts, setPayouts] = useState('0');
  const [cashUpNotes, setCashUpNotes] = useState('');

  useEffect(() => {
    setCountCash(expected.cash.toFixed(2));
    setCountCard(expected.card.toFixed(2));
    setCountEft(expected.eft.toFixed(2));
    setCountRoom(expected.room.toFixed(2));
    setCountTips(expected.tips.toFixed(2));
  }, [expected.cash, expected.card, expected.eft, expected.room, expected.tips, shiftPreset, useAllDaySales]);

  const counted = useMemo(
    () => ({
      cash: Number((parseFloat(countCash) || 0).toFixed(2)),
      card: Number((parseFloat(countCard) || 0).toFixed(2)),
      eft: Number((parseFloat(countEft) || 0).toFixed(2)),
      room: Number((parseFloat(countRoom) || 0).toFixed(2)),
      tips: Number((parseFloat(countTips) || 0).toFixed(2)),
    }),
    [countCash, countCard, countEft, countRoom, countTips]
  );

  const parsedPayouts = Number((parseFloat(payouts) || 0).toFixed(2));
  const differences = useMemo(
    () => computeDifferences(expected, counted, parsedPayouts),
    [expected, counted, parsedPayouts]
  );

  const diffCashUi = formatDiffLabel(differences.cash);
  const diffCardUi = formatDiffLabel(differences.card);
  const diffEftUi = formatDiffLabel(differences.eft);
  const diffRoomUi = formatDiffLabel(differences.room);
  const diffTipsUi = formatDiffLabel(differences.tips);
  const diffTotalUi = formatDiffLabel(differences.total);

  const [managerPin, setManagerPin] = useState('');
  const [managerError, setManagerError] = useState('');
  const [clearedByManager, setClearedByManager] = useState('');
  const [endDayLocked, setEndDayLocked] = useState(false);

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#072A1F]/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl text-[#0B3D2E]">
        <div className="px-5 py-4 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-5 h-5 text-[#C9A227]" />
            <div>
              <h3 className="text-base font-extrabold text-[#C9A227]">
                Cash-Up &amp; Shift Reconciliation — {cashierName}
              </h3>
              <p className="text-[11px] text-[#F5EEDD]/80">
                {activeShiftObj.label} ({activeShiftObj.startTime}–{activeShiftObj.endTime}) · Sup: {selectedSupervisor || 'Unassigned'} · Mgr: {selectedManager || 'Unassigned'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#F5EEDD]/80 hover:bg-[#072A1F]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 bg-white text-xs flex-1">
          <div className="flex items-center gap-1 p-1 bg-[#FAF4E6] rounded-xl border border-[#D4C8AA] overflow-x-auto text-[11px] font-bold">
            {[
              { id: 'request', label: '1. Request Cash-Up' },
              { id: 'handover', label: `2. Tab Handover (${myOpenTabs.length})` },
              { id: 'counted', label: '3. Counted Totals' },
              { id: 'manager_review', label: '4. Manager Clear' },
              ...(isAdmin ? [{ id: 'manager_daily', label: '5. Daily Report' }] : []),
            ].map((s, idx) => (
              <React.Fragment key={s.id}>
                {idx > 0 && <span className="text-[#D4C8AA]">›</span>}
                <span
                  className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${
                    step === s.id
                      ? s.id === 'manager_daily'
                        ? 'bg-[#C9A227] text-[#0B3D2E]'
                        : 'bg-[#0B3D2E] text-[#C9A227]'
                      : 'text-[#4A5D54]'
                  }`}
                >
                  {s.label}
                </span>
              </React.Fragment>
            ))}
          </div>

          {step === 'request' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#FAF4E6] border-2 border-[#C9A227] space-y-3">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B3D2E]">
                  <Clock className="w-4 h-4 text-[#C9A227]" />
                  <span>Select Shift, Supervisor &amp; Manager on Duty</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-[#0B3D2E] mb-1">Shift</label>
                    <select
                      value={shiftPreset}
                      onChange={(e) => setShiftPreset(e.target.value as ShiftPresetId)}
                      className="w-full min-h-[38px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-xs font-bold"
                    >
                      {SHIFT_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.id === 'custom'
                            ? `Custom Time (${customStartTime}–${customEndTime})`
                            : `${p.label} (${p.startTime}–${p.endTime})`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <label className="inline-flex items-center gap-2 min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-white w-full cursor-pointer font-semibold">
                      <input
                        type="checkbox"
                        checked={useAllDaySales}
                        onChange={(e) => setUseAllDaySales(e.target.checked)}
                        className="accent-[#0B3D2E]"
                      />
                      <span>Include full day sales</span>
                    </label>
                  </div>
                </div>

                {shiftPreset === 'custom' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-[#0B3D2E] mb-1">Start Time</label>
                      <input
                        type="time"
                        value={customStartTime}
                        onChange={(e) => setCustomStartTime(e.target.value)}
                        className="w-full min-h-[36px] px-2.5 rounded-xl border border-[#D4C8AA] bg-white font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#0B3D2E] mb-1">End Time</label>
                      <input
                        type="time"
                        value={customEndTime}
                        onChange={(e) => setCustomEndTime(e.target.value)}
                        className="w-full min-h-[36px] px-2.5 rounded-xl border border-[#D4C8AA] bg-white font-mono font-bold"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-[#0B3D2E] mb-1">Supervisor (only)</label>
                    {supervisors.length === 0 ? (
                      <div className="p-2 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-amber-900">No Supervisor</span>
                        {onAddStaff && (
                          <button
                            type="button"
                            onClick={() =>
                              setAddStaffModal({
                                open: true,
                                role: 'Supervisor',
                                department: 'Supervision',
                                targetField: 'supervisor',
                              })
                            }
                            className="px-2 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[10px] font-extrabold inline-flex items-center gap-1"
                          >
                            <UserPlus className="w-3 h-3" />
                            <span>+ Add Staff</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <select
                        value={selectedSupervisor}
                        onChange={(e) => setSelectedSupervisor(e.target.value)}
                        className="w-full min-h-[38px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-xs font-bold"
                      >
                        {supervisors.map((st) => (
                          <option key={st.id} value={st.name}>
                            {st.name} (Supervisor)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block font-bold text-[#0B3D2E] mb-1">Manager on Duty (only)</label>
                    {managers.length === 0 ? (
                      <div className="p-2 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-amber-900">No Manager</span>
                        {onAddStaff && (
                          <button
                            type="button"
                            onClick={() =>
                              setAddStaffModal({
                                open: true,
                                role: 'Manager',
                                department: 'Management',
                                targetField: 'manager',
                              })
                            }
                            className="px-2 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[10px] font-extrabold inline-flex items-center gap-1"
                          >
                            <UserPlus className="w-3 h-3" />
                            <span>+ Add Staff</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <select
                        value={selectedManager}
                        onChange={(e) => setSelectedManager(e.target.value)}
                        className="w-full min-h-[38px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-xs font-bold"
                      >
                        {managers.map((st) => (
                          <option key={st.id} value={st.name}>
                            {st.name} (Manager)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-[#4A5D54]">
                  Open Tabs: <strong className="text-[#0B3D2E]">{myOpenTabs.length}</strong> · Matched orders: <strong className="text-[#0B3D2E]">{myTodayOrders.length}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setStep(myOpenTabs.length > 0 ? 'handover' : 'counted')}
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <span>Proceed</span>
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {step === 'handover' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold">Open Tabs Must Be Handed Over or Closed</p>
                  <p className="text-[11px] text-amber-800">
                    Active open tabs: {myOpenTabs.length}
                  </p>
                </div>
              </div>

              {myOpenTabs.length > 0 && takeoverPool.length > 0 && (
                <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] flex items-center gap-2">
                  <select
                    value={handoverTarget}
                    onChange={(e) => setHandoverTarget(e.target.value)}
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D4C8AA] bg-white text-xs font-bold"
                  >
                    {takeoverPool.map((st) => (
                      <option key={st.id} value={st.name}>
                        {st.name} ({st.role})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      onHandoverTabs(
                        myOpenTabs.map((t) => t.id),
                        handoverTarget,
                        `Handed over by ${cashierName}`
                      );
                    }}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#16A34A] text-white font-extrabold text-xs"
                  >
                    Transfer {myOpenTabs.length} Tab(s)
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep('request')}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D4C8AA] text-xs font-bold text-[#4A5D54]"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep('counted')}
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-extrabold"
                >
                  Proceed to Counted Totals →
                </button>
              </div>
            </div>
          )}

          {step === 'counted' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-[#0B3D2E] text-white space-y-2.5">
                  <span className="text-[10px] font-extrabold uppercase text-[#C9A227] tracking-wider block">
                    System Expected ({myTodayOrders.length} orders)
                  </span>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between border-b border-white/10 pb-1">
                      <span>Cash</span>
                      <span className="font-mono font-bold">{formatRandComma(expected.cash)}</span>
                    </div>
                    <div className="flex justify-between border-b border-white/10 pb-1">
                      <span>Card</span>
                      <span className="font-mono font-bold">{formatRandComma(expected.card)}</span>
                    </div>
                    <div className="flex justify-between border-b border-white/10 pb-1">
                      <span>EFT / SnapScan</span>
                      <span className="font-mono font-bold">{formatRandComma(expected.eft)}</span>
                    </div>
                    <div className="flex justify-between border-b border-white/10 pb-1">
                      <span>Room Folio</span>
                      <span className="font-mono font-bold">{formatRandComma(expected.room)}</span>
                    </div>
                    <div className="flex justify-between pt-1 font-extrabold text-[#C9A227]">
                      <span>Expected Tips</span>
                      <span className="font-mono">{formatRandComma(expected.tips)}</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[#FAF4E6] border-2 border-[#C9A227] space-y-2.5">
                  <span className="text-[10px] font-extrabold uppercase text-[#9F7C17] tracking-wider block">
                    Counted / Actual &amp; Differences
                  </span>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block font-bold mb-0.5">Counted Cash</label>
                      <input type="number" step="0.01" value={countCash} onChange={(e) => setCountCash(e.target.value)} className="w-full min-h-[34px] px-2 rounded-lg bg-white border border-[#D4C8AA] font-mono font-bold" />
                      <span className={`text-[10px] font-bold ${diffCashUi.colorClass}`}>{diffCashUi.text}</span>
                    </div>
                    <div>
                      <label className="block font-bold mb-0.5">Counted Card</label>
                      <input type="number" step="0.01" value={countCard} onChange={(e) => setCountCard(e.target.value)} className="w-full min-h-[34px] px-2 rounded-lg bg-white border border-[#D4C8AA] font-mono font-bold" />
                      <span className={`text-[10px] font-bold ${diffCardUi.colorClass}`}>{diffCardUi.text}</span>
                    </div>
                    <div>
                      <label className="block font-bold mb-0.5">Counted EFT</label>
                      <input type="number" step="0.01" value={countEft} onChange={(e) => setCountEft(e.target.value)} className="w-full min-h-[34px] px-2 rounded-lg bg-white border border-[#D4C8AA] font-mono font-bold" />
                      <span className={`text-[10px] font-bold ${diffEftUi.colorClass}`}>{diffEftUi.text}</span>
                    </div>
                    <div>
                      <label className="block font-bold mb-0.5">Counted Room</label>
                      <input type="number" step="0.01" value={countRoom} onChange={(e) => setCountRoom(e.target.value)} className="w-full min-h-[34px] px-2 rounded-lg bg-white border border-[#D4C8AA] font-mono font-bold" />
                      <span className={`text-[10px] font-bold ${diffRoomUi.colorClass}`}>{diffRoomUi.text}</span>
                    </div>
                    <div>
                      <label className="block font-bold mb-0.5">Counted Tips</label>
                      <input type="number" step="0.01" value={countTips} onChange={(e) => setCountTips(e.target.value)} className="w-full min-h-[34px] px-2 rounded-lg bg-white border border-[#D4C8AA] font-mono font-bold" />
                      <span className={`text-[10px] font-bold ${diffTipsUi.colorClass}`}>{diffTipsUi.text}</span>
                    </div>
                    <div>
                      <label className="block font-bold mb-0.5">Payouts</label>
                      <input type="number" step="0.01" value={payouts} onChange={(e) => setPayouts(e.target.value)} className="w-full min-h-[34px] px-2 rounded-lg bg-white border border-[#D4C8AA] font-mono font-bold text-red-700" />
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[#D4C8AA] flex items-center justify-between font-extrabold">
                    <span>Total Difference</span>
                    <span className={`font-mono ${diffTotalUi.colorClass}`}>{diffTotalUi.text}</span>
                  </div>
                  <input
                    type="text"
                    maxLength={180}
                    value={cashUpNotes}
                    onChange={(e) => setCashUpNotes(e.target.value)}
                    placeholder="Cash-up notes..."
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-white border border-[#D4C8AA] text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep('handover')} className="min-h-[36px] px-3 rounded-lg border border-[#D4C8AA] font-bold text-[#4A5D54]">
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep('manager_review')}
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send to Manager</span>
                </button>
              </div>
            </div>
          )}

          {step === 'manager_review' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#0B3D2E] text-white space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#C9A227] uppercase tracking-wider">
                    Manager PIN Verification · {selectedManager || 'Manager / Admin'}
                  </span>
                </div>

                {clearedByManager ? (
                  <div className="p-3 rounded-xl bg-[#16A34A] text-white font-extrabold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Cleared by {clearedByManager}! {cashierName} signed off.</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      maxLength={8}
                      value={managerPin}
                      onChange={(e) => setManagerPin(e.target.value)}
                      placeholder="Manager / Admin PIN"
                      className="w-44 min-h-[38px] px-3 rounded-xl bg-white text-[#0B3D2E] font-mono text-sm font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const hashed = hashStaffPin(managerPin.trim());
                        const approver = staffList.find(
                          (s) =>
                            s.active &&
                            (s.role === 'Manager' || s.role === 'Admin') &&
                            s.pinHash === hashed
                        );
                        if (approver) {
                          setClearedByManager(approver.name);
                          setManagerError('');
                        } else {
                          setManagerError('Invalid Manager / Admin PIN.');
                        }
                      }}
                      className="min-h-[38px] px-4 rounded-xl bg-[#C9A227] text-[#0B3D2E] text-xs font-extrabold"
                    >
                      Received &amp; Clear Staff
                    </button>
                  </div>
                )}
                {managerError && <p className="text-[11px] font-bold text-red-300">{managerError}</p>}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep('counted')} className="min-h-[36px] px-3 rounded-lg border border-[#D4C8AA] font-bold text-[#4A5D54]">
                  Back
                </button>
                <div className="flex items-center gap-2">
                  {clearedByManager && isAdmin && (
                    <button type="button" onClick={() => setStep('manager_daily')} className="min-h-[40px] px-4 rounded-xl bg-[#C9A227] text-[#0B3D2E] text-xs font-extrabold">
                      Open Daily Report →
                    </button>
                  )}
                  <button type="button" onClick={onClose} className="min-h-[40px] px-5 rounded-xl bg-[#0B3D2E] text-[#C9A227] text-xs font-extrabold">
                    Done &amp; Close
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 'manager_daily' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#0B3D2E] text-white space-y-3">
                <h4 className="text-base font-extrabold text-[#C9A227]">All Staff &amp; Shifts Combined</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 bg-white/10 rounded-xl">
                    <span className="text-[10px] text-[#C9A227]">Cash</span>
                    <p className="font-mono font-bold text-sm">{formatRandComma(allExpected.cash)}</p>
                  </div>
                  <div className="p-2.5 bg-white/10 rounded-xl">
                    <span className="text-[10px] text-[#C9A227]">Card</span>
                    <p className="font-mono font-bold text-sm">{formatRandComma(allExpected.card)}</p>
                  </div>
                  <div className="p-2.5 bg-white/10 rounded-xl">
                    <span className="text-[10px] text-[#C9A227]">EFT</span>
                    <p className="font-mono font-bold text-sm">{formatRandComma(allExpected.eft)}</p>
                  </div>
                  <div className="p-2.5 bg-white/10 rounded-xl">
                    <span className="text-[10px] text-[#C9A227]">Room</span>
                    <p className="font-mono font-bold text-sm">{formatRandComma(allExpected.room)}</p>
                  </div>
                </div>
                <div className="flex justify-between pt-2 border-t border-white/10">
                  <span>Tips: <strong className="text-[#C9A227]">{formatRandComma(allExpected.tips)}</strong></span>
                  <span>Revenue: <strong className="text-[#16A34A]">{formatRandComma(allExpected.cash + allExpected.card + allExpected.eft + allExpected.room)}</strong></span>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <button type="button" onClick={() => window.print()} className="min-h-[38px] px-3.5 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-[#0B3D2E] font-bold inline-flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button type="button" disabled={endDayLocked} onClick={() => setEndDayLocked(true)} className="min-h-[38px] px-4 rounded-xl bg-red-600 text-white font-extrabold disabled:opacity-50">
                  {endDayLocked ? 'Day Locked ✓' : 'End Day & Lock'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {addStaffModal.open && onAddStaff && (
        <QuickAddStaffModal
          initialRole={addStaffModal.role}
          initialDepartment={addStaffModal.department}
          onSave={(member) => {
            onAddStaff(member);
            if (addStaffModal.targetField === 'supervisor' && member.role === 'Supervisor') {
              setSelectedSupervisor(member.name);
            } else if (addStaffModal.targetField === 'manager' && member.role === 'Manager') {
              setSelectedManager(member.name);
            }
          }}
          onClose={() => setAddStaffModal((prev) => ({ ...prev, open: false }))}
        />
      )}
    </div>
  );
};
