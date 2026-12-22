import React, { useEffect, useMemo, useState } from 'react';
import {
  BedDouble,
  Building2,
  CheckCircle2,
  Download,
  Lock,
  Printer,
  Send,
  ShieldAlert,
  Store,
  UserPlus,
  Wine,
} from 'lucide-react';
import {
  BnbRoom,
  CashUpDepartment,
  CashUpSubmission,
  EndDayLockRecord,
  PosOrder,
  StaffMember,
  StaffRole,
} from '../types/pos';
import { formatRandComma } from '../utils/rand';
import { hashStaffPin } from '../utils/pinHash';
import {
  CASH_UP_DEPT_META,
  computeDifferences,
  computeExpectedFromOrders,
  downloadCsvFile,
  filterManagers,
  filterStaffForDepartment,
  filterSupervisors,
  formatDiffLabel,
  inferOrderDepartment,
  isOrderOnDate,
  isTimeWithinRange,
  orderMatchesStaffName,
  SHIFT_PRESETS,
  ShiftPresetId,
  toLocalDateKey,
} from '../utils/cashUpHelpers';
import { QuickAddStaffModal } from './QuickAddStaffModal';

interface DepartmentCashUpCenterProps {
  staffList: StaffMember[];
  openTabs: PosOrder[];
  todayOrders: PosOrder[];
  rooms: BnbRoom[];
  onHandoverTabs: (orderIds: string[], toStaffName: string, note?: string) => void;
  onAddStaff?: (member: Omit<StaffMember, 'id'>) => void;
  isAdmin: boolean;
  currentStaffName: string;
  cashUpRecords?: CashUpSubmission[];
  lockedDays?: EndDayLockRecord[];
  onSaveCashUpRecord?: (record: CashUpSubmission) => void;
  onLockDay?: (record: EndDayLockRecord) => void;
}

const DEPT_ICONS: Record<CashUpDepartment, React.ElementType> = {
  cashier: Store,
  waiter: Building2,
  barman: Wine,
  rooms: BedDouble,
  gate: ShieldAlert,
};

export const DepartmentCashUpCenter: React.FC<DepartmentCashUpCenterProps> = ({
  staffList,
  openTabs,
  todayOrders,
  onHandoverTabs,
  onAddStaff,
  isAdmin,
  currentStaffName,
  cashUpRecords = [],
  lockedDays = [],
  onSaveCashUpRecord,
  onLockDay,
}) => {
  const [businessDate, setBusinessDate] = useState<string>(() => toLocalDateKey());
  const [selectedDept, setSelectedDept] = useState<CashUpDepartment>('cashier');
  const [selectedStaffMember, setSelectedStaffMember] = useState<string>('');
  const [selectedSupervisor, setSelectedSupervisor] = useState<string>('');
  const [selectedManager, setSelectedManager] = useState<string>('');

  const [shiftPreset, setShiftPreset] = useState<ShiftPresetId>('morning');
  const [customStartTime, setCustomStartTime] = useState('08:00');
  const [customEndTime, setCustomEndTime] = useState('17:00');
  const [useAllDaySales, setUseAllDaySales] = useState<boolean>(true);

  const [addStaffModal, setAddStaffModal] = useState<{
    open: boolean;
    role: StaffRole;
    department?: string;
    targetField?: 'staff' | 'supervisor' | 'manager';
  }>({ open: false, role: 'Cashier' });

  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Role-filtered dropdown pools (active staff only)
  const staffByDept = useMemo(
    () => filterStaffForDepartment(staffList, selectedDept),
    [staffList, selectedDept]
  );
  const supervisors = useMemo(() => filterSupervisors(staffList), [staffList]);
  const managers = useMemo(() => filterManagers(staffList), [staffList]);

  // Keep selected dropdown values valid when pools or department change
  useEffect(() => {
    if (staffByDept.length === 0) {
      setSelectedStaffMember('');
    } else if (!staffByDept.some((s) => s.name === selectedStaffMember)) {
      const preferred =
        staffByDept.find((s) => s.name === currentStaffName) || staffByDept[0];
      setSelectedStaffMember(preferred.name);
    }
  }, [staffByDept, selectedStaffMember, currentStaffName]);

  useEffect(() => {
    if (supervisors.length === 0) {
      setSelectedSupervisor('');
    } else if (!supervisors.some((s) => s.name === selectedSupervisor)) {
      setSelectedSupervisor(supervisors[0].name);
    }
  }, [supervisors, selectedSupervisor]);

  useEffect(() => {
    if (managers.length === 0) {
      setSelectedManager('');
    } else if (!managers.some((s) => s.name === selectedManager)) {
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

  const lockedDayRecord = useMemo(
    () => lockedDays.find((l) => l.businessDate === businessDate) ?? null,
    [lockedDays, businessDate]
  );
  const isDayLocked = Boolean(lockedDayRecord);

  // All non-voided orders on the selected business date
  const dateOrders = useMemo(
    () =>
      todayOrders.filter(
        (o) => o.status !== 'Voided' && isOrderOnDate(o, businessDate)
      ),
    [todayOrders, businessDate]
  );

  // Orders matching the selected department + staff member + shift time window
  const deptOrders = useMemo(() => {
    const inShift = dateOrders.filter((o) => {
      if (useAllDaySales) return true;
      const d = new Date(o.createdAtIso);
      if (!Number.isFinite(d.getTime())) return true;
      return isTimeWithinRange(d, activeShiftObj.startTime, activeShiftObj.endTime);
    });

    if (selectedStaffMember) {
      const byStaff = inShift.filter((o) => orderMatchesStaffName(o, selectedStaffMember));
      if (byStaff.length > 0) return byStaff;
      // For Reception & BNB Rooms, include Room Service / Room Folio orders even if logged by another name
      if (selectedDept === 'rooms') {
        return inShift.filter(
          (o) => o.orderType === 'Room Service' || o.paymentMethod === 'Room Folio'
        );
      }
      return [];
    }

    // No staff selected yet: show department orders so expected is visible once staff is added/selected
    return inShift.filter((o) => inferOrderDepartment(o, staffList) === selectedDept);
  }, [
    dateOrders,
    useAllDaySales,
    activeShiftObj.startTime,
    activeShiftObj.endTime,
    selectedStaffMember,
    selectedDept,
    staffList,
  ]);

  const expected = useMemo(() => computeExpectedFromOrders(deptOrders), [deptOrders]);

  // Open tabs belonging to selected staff member
  const staffOpenTabs = useMemo(
    () =>
      openTabs.filter((t) => {
        if (t.status === 'Voided') return false;
        if (!selectedStaffMember) return false;
        return orderMatchesStaffName(t, selectedStaffMember);
      }),
    [openTabs, selectedStaffMember]
  );

  const takeoverPool = useMemo(
    () => staffList.filter((s) => s.active && s.name !== selectedStaffMember),
    [staffList, selectedStaffMember]
  );
  const [handoverTarget, setHandoverTarget] = useState('');
  useEffect(() => {
    if (takeoverPool.length === 0) setHandoverTarget('');
    else if (!takeoverPool.some((s) => s.name === handoverTarget)) {
      setHandoverTarget(takeoverPool[0].name);
    }
  }, [takeoverPool, handoverTarget]);

  // Counted inputs — automatically re-sync when expected/selection changes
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
  }, [
    expected.cash,
    expected.card,
    expected.eft,
    expected.room,
    expected.tips,
    selectedDept,
    selectedStaffMember,
    businessDate,
    shiftPreset,
    useAllDaySales,
  ]);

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

  // Manager PIN clearance
  const [managerPin, setManagerPin] = useState('');
  const [managerError, setManagerError] = useState('');
  const [lastClearedText, setLastClearedText] = useState<string | null>(null);

  const verifyManagerOrAdminPin = (rawPin: string): StaffMember | null => {
    const clean = rawPin.trim();
    if (clean.length < 2) return null;
    const hashed = hashStaffPin(clean);
    if (selectedManager) {
      const target = staffList.find((s) => s.active && s.name === selectedManager);
      if (target && target.pinHash === hashed) return target;
    }
    const matchedAny = staffList.find(
      (s) => s.active && (s.role === 'Manager' || s.role === 'Admin') && s.pinHash === hashed
    );
    return matchedAny ?? null;
  };

  const buildSubmission = (
    status: 'Pending' | 'Cleared',
    clearedBy?: string
  ): CashUpSubmission => {
    const staffObj = staffList.find((s) => s.name === selectedStaffMember);
    const nowIso = new Date().toISOString();
    return {
      id: `cu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      businessDate,
      department: selectedDept,
      staffName: selectedStaffMember || `${CASH_UP_DEPT_META[selectedDept].departmentName} Staff`,
      staffRole: staffObj?.role || CASH_UP_DEPT_META[selectedDept].role,
      supervisorName: selectedSupervisor || 'Unassigned',
      managerName: selectedManager || 'Unassigned',
      shiftLabel: activeShiftObj.label,
      shiftStartTime: activeShiftObj.startTime,
      shiftEndTime: activeShiftObj.endTime,
      expected,
      counted,
      differences,
      payouts: parsedPayouts,
      notes: cashUpNotes.trim(),
      status,
      submittedAtIso: nowIso,
      clearedBy,
      clearedAtIso: status === 'Cleared' ? nowIso : undefined,
    };
  };

  const handleSendForReview = () => {
    if (isDayLocked) return;
    if (!selectedStaffMember) {
      setStatusMessage({
        type: 'error',
        text: `Select or add a ${CASH_UP_DEPT_META[selectedDept].role} before sending cash-up.`,
      });
      return;
    }
    const record = buildSubmission('Pending');
    onSaveCashUpRecord?.(record);
    setStatusMessage({
      type: 'success',
      text: `Cash-up sent for ${selectedStaffMember} (${activeShiftObj.label}). Pending clearance from ${selectedManager || selectedSupervisor || 'Manager'}.`,
    });
  };

  const handleManagerClear = () => {
    if (isDayLocked) return;
    if (staffOpenTabs.length > 0) {
      setManagerError(`Transfer or close all ${staffOpenTabs.length} open tab(s) before clearing staff.`);
      return;
    }
    if (!selectedStaffMember) {
      setManagerError('Select or add a staff member first.');
      return;
    }
    const approver = verifyManagerOrAdminPin(managerPin);
    if (!approver) {
      setManagerError('Invalid Manager/Admin PIN. Enter the selected Manager PIN.');
      return;
    }
    const record = buildSubmission('Cleared', approver.name);
    onSaveCashUpRecord?.(record);
    setManagerPin('');
    setManagerError('');
    setLastClearedText(`${selectedStaffMember} cleared by ${approver.name} at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    setStatusMessage({
      type: 'success',
      text: `Received & cleared ${selectedStaffMember} by ${approver.name}. Record saved.`,
    });
  };

  // Daily consolidated report across all departments (for selected businessDate)
  const allDepartmentsTotals = useMemo(() => {
    const grouped: Record<CashUpDepartment, PosOrder[]> = {
      cashier: [],
      waiter: [],
      barman: [],
      rooms: [],
      gate: [],
    };
    dateOrders.forEach((o) => {
      const dept = inferOrderDepartment(o, staffList);
      grouped[dept].push(o);
    });

    const summarize = (ords: PosOrder[]) => {
      const amt = computeExpectedFromOrders(ords);
      const total = Number((amt.cash + amt.card + amt.eft + amt.room).toFixed(2));
      return { ...amt, total, count: ords.length };
    };

    return {
      cashier: summarize(grouped.cashier),
      waiter: summarize(grouped.waiter),
      barman: summarize(grouped.barman),
      rooms: summarize(grouped.rooms),
      gate: summarize(grouped.gate),
      grandTotal: summarize(dateOrders),
    };
  }, [dateOrders, staffList]);

  const recordsForDate = useMemo(
    () =>
      cashUpRecords
        .filter((r) => r.businessDate === businessDate)
        .sort((a, b) => b.submittedAtIso.localeCompare(a.submittedAtIso)),
    [cashUpRecords, businessDate]
  );

  // End Day Lock modal / PIN input
  const [endDayPin, setEndDayPin] = useState('');
  const [endDayError, setEndDayError] = useState('');

  const handleEndDayLock = () => {
    if (isDayLocked) return;
    const approver = verifyManagerOrAdminPin(endDayPin);
    if (!approver) {
      setEndDayError('Enter a valid Manager or Admin PIN to End Day & lock.');
      return;
    }
    const g = allDepartmentsTotals.grandTotal;
    onLockDay?.({
      businessDate,
      lockedBy: approver.name,
      lockedAtIso: new Date().toISOString(),
      grandTotal: {
        cash: g.cash,
        card: g.card,
        eft: g.eft,
        room: g.room,
        tips: g.tips,
        revenue: g.total,
      },
    });
    setEndDayPin('');
    setEndDayError('');
    setStatusMessage({
      type: 'success',
      text: `Business date ${businessDate} ended and locked by ${approver.name}.`,
    });
  };

  const handleExportCsv = () => {
    const rows: Array<Array<string | number>> = [
      ['NPS Summerbreeze — Daily Cash-Up & Department Report'],
      ['Business Date', businessDate, 'Status', isDayLocked ? `Locked by ${lockedDayRecord?.lockedBy}` : 'Open'],
      [],
      ['Department', 'Orders', 'Cash', 'Card', 'EFT', 'Room', 'Tips', 'Revenue Subtotal'],
      ['Cashier Till', allDepartmentsTotals.cashier.count, allDepartmentsTotals.cashier.cash.toFixed(2), allDepartmentsTotals.cashier.card.toFixed(2), allDepartmentsTotals.cashier.eft.toFixed(2), allDepartmentsTotals.cashier.room.toFixed(2), allDepartmentsTotals.cashier.tips.toFixed(2), allDepartmentsTotals.cashier.total.toFixed(2)],
      ['Waiter Station', allDepartmentsTotals.waiter.count, allDepartmentsTotals.waiter.cash.toFixed(2), allDepartmentsTotals.waiter.card.toFixed(2), allDepartmentsTotals.waiter.eft.toFixed(2), allDepartmentsTotals.waiter.room.toFixed(2), allDepartmentsTotals.waiter.tips.toFixed(2), allDepartmentsTotals.waiter.total.toFixed(2)],
      ['Barman Counter', allDepartmentsTotals.barman.count, allDepartmentsTotals.barman.cash.toFixed(2), allDepartmentsTotals.barman.card.toFixed(2), allDepartmentsTotals.barman.eft.toFixed(2), allDepartmentsTotals.barman.room.toFixed(2), allDepartmentsTotals.barman.tips.toFixed(2), allDepartmentsTotals.barman.total.toFixed(2)],
      ['Reception & BNB Rooms', allDepartmentsTotals.rooms.count, allDepartmentsTotals.rooms.cash.toFixed(2), allDepartmentsTotals.rooms.card.toFixed(2), allDepartmentsTotals.rooms.eft.toFixed(2), allDepartmentsTotals.rooms.room.toFixed(2), allDepartmentsTotals.rooms.tips.toFixed(2), allDepartmentsTotals.rooms.total.toFixed(2)],
      ['Gate & Entrance', allDepartmentsTotals.gate.count, allDepartmentsTotals.gate.cash.toFixed(2), allDepartmentsTotals.gate.card.toFixed(2), allDepartmentsTotals.gate.eft.toFixed(2), allDepartmentsTotals.gate.room.toFixed(2), allDepartmentsTotals.gate.tips.toFixed(2), allDepartmentsTotals.gate.total.toFixed(2)],
      ['GRAND TOTAL', allDepartmentsTotals.grandTotal.count, allDepartmentsTotals.grandTotal.cash.toFixed(2), allDepartmentsTotals.grandTotal.card.toFixed(2), allDepartmentsTotals.grandTotal.eft.toFixed(2), allDepartmentsTotals.grandTotal.room.toFixed(2), allDepartmentsTotals.grandTotal.tips.toFixed(2), allDepartmentsTotals.grandTotal.total.toFixed(2)],
      [],
      ['Cash-Up Submissions History'],
      ['Staff', 'Department', 'Shift', 'Supervisor', 'Manager', 'Expected Cash', 'Counted Cash', 'Cash Diff', 'Card Diff', 'EFT Diff', 'Room Diff', 'Tips Diff', 'Total Diff', 'Payouts', 'Status', 'Cleared By', 'Notes'],
      ...recordsForDate.map((r) => [
        r.staffName,
        CASH_UP_DEPT_META[r.department].label,
        `${r.shiftLabel} (${r.shiftStartTime}-${r.shiftEndTime})`,
        r.supervisorName,
        r.managerName,
        r.expected.cash.toFixed(2),
        r.counted.cash.toFixed(2),
        r.differences.cash.toFixed(2),
        r.differences.card.toFixed(2),
        r.differences.eft.toFixed(2),
        r.differences.room.toFixed(2),
        r.differences.tips.toFixed(2),
        r.differences.total.toFixed(2),
        r.payouts.toFixed(2),
        r.status,
        r.clearedBy || '',
        r.notes || '',
      ]),
    ];
    downloadCsvFile(`nps-cashup-${businessDate}.csv`, rows);
  };

  const handleQuickAddSave = (member: Omit<StaffMember, 'id'>) => {
    onAddStaff?.(member);
    if (addStaffModal.targetField === 'supervisor' && member.role === 'Supervisor') {
      setSelectedSupervisor(member.name);
    } else if (addStaffModal.targetField === 'manager' && member.role === 'Manager') {
      setSelectedManager(member.name);
    } else if (addStaffModal.targetField === 'staff') {
      setSelectedStaffMember(member.name);
    }
    setStatusMessage({
      type: 'success',
      text: `Added ${member.name} (${member.role}) to ${member.department || member.role}.`,
    });
  };

  const openAddStaffFor = (
    role: StaffRole,
    department?: string,
    targetField?: 'staff' | 'supervisor' | 'manager'
  ) => {
    setAddStaffModal({ open: true, role, department, targetField });
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1E4636]">
            Department Cash-Up &amp; Shift Reconciliation
          </h1>
          <p className="text-xs sm:text-sm text-[#4A5D54] mt-0.5">
            Cash-up, open tab handovers, tips reconciliation, and manager sign-off across all money departments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-[#E2D9C5] rounded-xl px-2.5 py-1">
            <span className="text-[11px] font-bold text-[#4A5D54]">Date:</span>
            <input
              type="date"
              value={businessDate}
              onChange={(e) => {
                if (e.target.value) setBusinessDate(e.target.value);
              }}
              className="text-xs font-bold text-[#1E4636] bg-transparent outline-none"
            />
          </div>

          {onAddStaff && (
            <button
              type="button"
              onClick={() =>
                openAddStaffFor(
                  CASH_UP_DEPT_META[selectedDept].role,
                  CASH_UP_DEPT_META[selectedDept].departmentName,
                  'staff'
                )
              }
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>+ Add Staff</span>
            </button>
          )}

          {isDayLocked ? (
            <span className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>Locked by {lockedDayRecord?.lockedBy}</span>
            </span>
          ) : (
            <span className="px-3 py-1.5 rounded-xl bg-[#16A34A] text-white text-xs font-extrabold inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Business Day Open</span>
            </span>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-red-50 border-red-300 text-red-800'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-[11px] underline opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Department Selector Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {(['cashier', 'waiter', 'barman', 'rooms', 'gate'] as CashUpDepartment[]).map((dept) => {
          const MetaIcon = DEPT_ICONS[dept];
          const active = selectedDept === dept;
          const deptTotal = allDepartmentsTotals[dept].total;
          return (
            <button
              key={dept}
              type="button"
              onClick={() => setSelectedDept(dept)}
              className={`p-3.5 rounded-2xl border text-left flex items-center gap-3 transition-colors ${
                active
                  ? 'bg-[#1E4636] border-[#1E4636] text-[#E8C33A] shadow-sm'
                  : 'bg-white border-[#E2D9C5] text-[#111A16] hover:border-[#D4AF37]'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  active ? 'bg-[#E8C33A] text-[#1E4636]' : 'bg-[#F5F0E6] text-[#1E4636]'
                }`}
              >
                <MetaIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-bold tracking-wider opacity-80 block">
                  {CASH_UP_DEPT_META[dept].role}
                </span>
                <p className="text-xs font-extrabold truncate">{CASH_UP_DEPT_META[dept].label}</p>
                <p className="text-[10px] font-mono opacity-80 tabular-nums">
                  {formatRandComma(deptTotal)}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Department Cash-Up Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Staff, Supervisor, Manager, Shift & Handover */}
        <div className="lg:col-span-5 bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#1E4636] uppercase tracking-wide">
              Select Staff, Roles &amp; Shift
            </h2>
            <span className="text-[11px] font-semibold text-[#4A5D54]">
              {deptOrders.length} orders matched
            </span>
          </div>

          <div className="space-y-3 text-xs">
            {/* Staff Member Dropdown (filtered by selected department role) */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-[#111A16]">
                  Staff Member ({CASH_UP_DEPT_META[selectedDept].role})
                </label>
                {onAddStaff && (
                  <button
                    type="button"
                    onClick={() =>
                      openAddStaffFor(
                        CASH_UP_DEPT_META[selectedDept].role,
                        CASH_UP_DEPT_META[selectedDept].departmentName,
                        'staff'
                      )
                    }
                    className="text-[11px] font-bold text-[#1E4636] hover:underline"
                  >
                    + Add {CASH_UP_DEPT_META[selectedDept].role}
                  </button>
                )}
              </div>
              {staffByDept.length === 0 ? (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-amber-900">
                    No active {CASH_UP_DEPT_META[selectedDept].role} staff added yet.
                  </span>
                  {onAddStaff && (
                    <button
                      type="button"
                      onClick={() =>
                        openAddStaffFor(
                          CASH_UP_DEPT_META[selectedDept].role,
                          CASH_UP_DEPT_META[selectedDept].departmentName,
                          'staff'
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-[#1E4636] text-[#E8C33A] text-[11px] font-extrabold whitespace-nowrap"
                    >
                      + Add Staff
                    </button>
                  )}
                </div>
              ) : (
                <select
                  value={selectedStaffMember}
                  onChange={(e) => setSelectedStaffMember(e.target.value)}
                  disabled={isDayLocked}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-bold text-[#111A16] disabled:opacity-60"
                >
                  {staffByDept.map((st) => (
                    <option key={st.id} value={st.name}>
                      {st.name} ({st.role}{st.department ? ` · ${st.department}` : ''})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Supervisor Dropdown (Supervisors ONLY) */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-[#111A16]">Supervisor (Supervisors only)</label>
                {onAddStaff && supervisors.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openAddStaffFor('Supervisor', 'Supervision', 'supervisor')}
                    className="text-[11px] font-bold text-[#1E4636] hover:underline"
                  >
                    + Add Supervisor
                  </button>
                )}
              </div>
              {supervisors.length === 0 ? (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-amber-900">
                    No Supervisor added yet.
                  </span>
                  {onAddStaff && (
                    <button
                      type="button"
                      onClick={() => openAddStaffFor('Supervisor', 'Supervision', 'supervisor')}
                      className="px-2.5 py-1 rounded-lg bg-[#1E4636] text-[#E8C33A] text-[11px] font-extrabold whitespace-nowrap"
                    >
                      + Add Staff
                    </button>
                  )}
                </div>
              ) : (
                <select
                  value={selectedSupervisor}
                  onChange={(e) => setSelectedSupervisor(e.target.value)}
                  disabled={isDayLocked}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-bold text-[#111A16] disabled:opacity-60"
                >
                  {supervisors.map((st) => (
                    <option key={st.id} value={st.name}>
                      {st.name} (Supervisor)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Manager on Duty Dropdown (Managers ONLY) */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-[#111A16]">Manager on Duty (Managers only)</label>
                {onAddStaff && managers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openAddStaffFor('Manager', 'Management', 'manager')}
                    className="text-[11px] font-bold text-[#1E4636] hover:underline"
                  >
                    + Add Manager
                  </button>
                )}
              </div>
              {managers.length === 0 ? (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-amber-900">
                    No Manager added yet.
                  </span>
                  {onAddStaff && (
                    <button
                      type="button"
                      onClick={() => openAddStaffFor('Manager', 'Management', 'manager')}
                      className="px-2.5 py-1 rounded-lg bg-[#1E4636] text-[#E8C33A] text-[11px] font-extrabold whitespace-nowrap"
                    >
                      + Add Staff
                    </button>
                  )}
                </div>
              ) : (
                <select
                  value={selectedManager}
                  onChange={(e) => setSelectedManager(e.target.value)}
                  disabled={isDayLocked}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-bold text-[#111A16] disabled:opacity-60"
                >
                  {managers.map((st) => (
                    <option key={st.id} value={st.name}>
                      {st.name} (Manager)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Shift Selector + Custom Time */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <label className="font-bold text-[#111A16]">Shift</label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#4A5D54] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useAllDaySales}
                    onChange={(e) => setUseAllDaySales(e.target.checked)}
                    className="accent-[#1E4636]"
                  />
                  <span>Include full day sales</span>
                </label>
              </div>
              <select
                value={shiftPreset}
                onChange={(e) => setShiftPreset(e.target.value as ShiftPresetId)}
                disabled={isDayLocked}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-bold text-[#111A16] disabled:opacity-60"
              >
                {SHIFT_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === 'custom'
                      ? `Custom Time (${customStartTime}–${customEndTime})`
                      : `${p.label} (${p.startTime}–${p.endTime})`}
                  </option>
                ))}
              </select>

              {shiftPreset === 'custom' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-[#4A5D54] mb-0.5">
                      Start Time
                    </label>
                    <input
                      type="time"
                      value={customStartTime}
                      onChange={(e) => setCustomStartTime(e.target.value)}
                      disabled={isDayLocked}
                      className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#E2D9C5] bg-white font-mono font-bold text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#4A5D54] mb-0.5">
                      End Time
                    </label>
                    <input
                      type="time"
                      value={customEndTime}
                      onChange={(e) => setCustomEndTime(e.target.value)}
                      disabled={isDayLocked}
                      className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#E2D9C5] bg-white font-mono font-bold text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Open Tabs Handover Section */}
            <div className="p-3.5 rounded-2xl bg-[#FAF7F0] border border-[#E2D9C5] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-[#1E4636]">
                  Open Tabs ({staffOpenTabs.length})
                </span>
                <span className="text-[10px] text-[#4A5D54]">Must be closed or handed over</span>
              </div>
              {staffOpenTabs.length > 0 ? (
                <div className="space-y-2">
                  {takeoverPool.length > 0 ? (
                    <>
                      <select
                        value={handoverTarget}
                        onChange={(e) => setHandoverTarget(e.target.value)}
                        disabled={isDayLocked}
                        className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#E2D9C5] bg-white text-xs font-bold"
                      >
                        {takeoverPool.map((st) => (
                          <option key={st.id} value={st.name}>
                            Takeover Staff: {st.name} ({st.role})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={isDayLocked}
                        onClick={() => {
                          const ids = staffOpenTabs.map((t) => t.id);
                          onHandoverTabs(
                            ids,
                            handoverTarget,
                            `Handed over from ${selectedStaffMember}`
                          );
                        }}
                        className="w-full min-h-[36px] px-3 py-1.5 rounded-xl bg-[#1E4636] text-[#E8C33A] font-extrabold text-xs disabled:opacity-50"
                      >
                        Transfer {staffOpenTabs.length} Tab(s) to {handoverTarget}
                      </button>
                    </>
                  ) : (
                    <p className="text-[11px] text-amber-800 font-semibold">
                      Add another staff member to hand over open tabs.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-[#16A34A] font-bold">
                  All open tabs cleared for {selectedStaffMember || CASH_UP_DEPT_META[selectedDept].label} ✓
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right: Expected vs Counted Totals, Differences & Manager Clearance */}
        <div className="lg:col-span-7 bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-[#1E4636] uppercase tracking-wide">
                Reconciliation &amp; Counted Amounts ({selectedStaffMember || CASH_UP_DEPT_META[selectedDept].label})
              </h2>
              <p className="text-[11px] text-[#4A5D54]">
                {useAllDaySales
                  ? `Showing full day sales on ${businessDate}`
                  : `Showing ${activeShiftObj.label} (${activeShiftObj.startTime}–${activeShiftObj.endTime}) on ${businessDate}`}
              </p>
            </div>
            <button
              type="button"
              disabled={isDayLocked}
              onClick={() => {
                setCountCash(expected.cash.toFixed(2));
                setCountCard(expected.card.toFixed(2));
                setCountEft(expected.eft.toFixed(2));
                setCountRoom(expected.room.toFixed(2));
                setCountTips(expected.tips.toFixed(2));
                setPayouts('0');
              }}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#F5F0E6] hover:bg-[#EAE2D0] text-[#1E4636] text-[11px] font-bold disabled:opacity-50"
            >
              Fill Expected
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* System Expected Summary */}
            <div className="p-4 rounded-2xl bg-[#1E4636] text-white space-y-2.5">
              <span className="text-[10px] font-bold uppercase text-[#E8C33A] tracking-wider block">
                System Expected ({deptOrders.length} orders)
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
                  <span>Room Charges</span>
                  <span className="font-mono font-bold">{formatRandComma(expected.room)}</span>
                </div>
                <div className="flex justify-between border-b border-white/10 pb-1 text-[#E8C33A] font-bold">
                  <span>Expected Tips</span>
                  <span className="font-mono">{formatRandComma(expected.tips)}</span>
                </div>
                <div className="flex justify-between pt-1 font-extrabold text-sm">
                  <span>Expected Total</span>
                  <span className="font-mono text-[#E8C33A]">
                    {formatRandComma(
                      expected.cash + expected.card + expected.eft + expected.room + expected.tips
                    )}
                  </span>
                </div>
              </div>
              {parsedPayouts > 0 && (
                <p className="text-[10px] text-white/80 pt-1">
                  Net Cash Drawer after payouts: {formatRandComma(expected.cash - parsedPayouts)}
                </p>
              )}
            </div>

            {/* Counted Form with Difference per Method + Tips */}
            <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E2D9C5] space-y-2.5">
              <span className="text-[10px] font-bold uppercase text-[#9A7412] tracking-wider block">
                Counted / Actual &amp; Differences
              </span>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block font-bold text-[#111A16] mb-0.5">Counted Cash</label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={isDayLocked}
                    value={countCash}
                    onChange={(e) => setCountCash(e.target.value)}
                    className="w-full min-h-[34px] px-2 py-1 rounded-lg bg-white border border-[#E2D9C5] font-mono font-bold text-xs disabled:opacity-60"
                  />
                  <span className={`text-[10px] font-bold block mt-0.5 ${diffCashUi.colorClass}`}>
                    {diffCashUi.text}
                  </span>
                </div>

                <div>
                  <label className="block font-bold text-[#111A16] mb-0.5">Counted Card</label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={isDayLocked}
                    value={countCard}
                    onChange={(e) => setCountCard(e.target.value)}
                    className="w-full min-h-[34px] px-2 py-1 rounded-lg bg-white border border-[#E2D9C5] font-mono font-bold text-xs disabled:opacity-60"
                  />
                  <span className={`text-[10px] font-bold block mt-0.5 ${diffCardUi.colorClass}`}>
                    {diffCardUi.text}
                  </span>
                </div>

                <div>
                  <label className="block font-bold text-[#111A16] mb-0.5">Counted EFT</label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={isDayLocked}
                    value={countEft}
                    onChange={(e) => setCountEft(e.target.value)}
                    className="w-full min-h-[34px] px-2 py-1 rounded-lg bg-white border border-[#E2D9C5] font-mono font-bold text-xs disabled:opacity-60"
                  />
                  <span className={`text-[10px] font-bold block mt-0.5 ${diffEftUi.colorClass}`}>
                    {diffEftUi.text}
                  </span>
                </div>

                <div>
                  <label className="block font-bold text-[#111A16] mb-0.5">Counted Room</label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={isDayLocked}
                    value={countRoom}
                    onChange={(e) => setCountRoom(e.target.value)}
                    className="w-full min-h-[34px] px-2 py-1 rounded-lg bg-white border border-[#E2D9C5] font-mono font-bold text-xs disabled:opacity-60"
                  />
                  <span className={`text-[10px] font-bold block mt-0.5 ${diffRoomUi.colorClass}`}>
                    {diffRoomUi.text}
                  </span>
                </div>

                <div>
                  <label className="block font-bold text-[#111A16] mb-0.5">Counted Tips</label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={isDayLocked}
                    value={countTips}
                    onChange={(e) => setCountTips(e.target.value)}
                    className="w-full min-h-[34px] px-2 py-1 rounded-lg bg-white border border-[#E2D9C5] font-mono font-bold text-xs disabled:opacity-60"
                  />
                  <span className={`text-[10px] font-bold block mt-0.5 ${diffTipsUi.colorClass}`}>
                    {diffTipsUi.text}
                  </span>
                </div>

                <div>
                  <label className="block font-bold text-[#111A16] mb-0.5">Cash Payouts</label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={isDayLocked}
                    value={payouts}
                    onChange={(e) => setPayouts(e.target.value)}
                    className="w-full min-h-[34px] px-2 py-1 rounded-lg bg-white border border-[#E2D9C5] font-mono font-bold text-xs text-red-700 disabled:opacity-60"
                  />
                  <span className="text-[10px] text-[#4A5D54] block mt-0.5">
                    Deducted from Cash
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E2D9C5] flex items-center justify-between text-xs font-extrabold">
                <span className="text-[#1E4636]">Total Difference (All Methods + Tips)</span>
                <span className={`font-mono ${diffTotalUi.colorClass}`}>{diffTotalUi.text}</span>
              </div>
            </div>
          </div>

          {/* Notes + Send Button */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              maxLength={200}
              disabled={isDayLocked}
              value={cashUpNotes}
              onChange={(e) => setCashUpNotes(e.target.value)}
              placeholder="Notes / discrepancy reason (e.g. payout slip #12, float correction)..."
              className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] text-xs disabled:opacity-60"
            />
            <button
              type="button"
              disabled={isDayLocked}
              onClick={handleSendForReview}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send to Supervisor / Manager</span>
            </button>
          </div>

          {/* Manager PIN Clearance Section */}
          <div className="p-4 rounded-2xl bg-[#1E4636] text-white space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#E8C33A] uppercase tracking-wider">
                Manager PIN Authorization · {selectedManager || 'Manager / Admin'}
              </span>
              {lastClearedText ? (
                <span className="px-2.5 py-0.5 rounded-full bg-[#16A34A] text-white text-[10px] font-extrabold">
                  Cleared ✓
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-[#111A16] text-[10px] font-extrabold">
                  Pending Clearance
                </span>
              )}
            </div>

            {lastClearedText && (
              <p className="text-xs text-[#E8C33A] font-bold">{lastClearedText}</p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                maxLength={8}
                disabled={isDayLocked}
                value={managerPin}
                onChange={(e) => setManagerPin(e.target.value)}
                placeholder="Manager / Admin PIN"
                className="w-44 min-h-[38px] px-3 py-1 rounded-xl bg-white text-[#111A16] font-mono text-xs font-bold disabled:opacity-60"
              />
              <button
                type="button"
                disabled={isDayLocked}
                onClick={handleManagerClear}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#E8C33A] text-[#111A16] text-xs font-extrabold disabled:opacity-50"
              >
                Received &amp; Clear Staff
              </button>
            </div>
            {managerError && (
              <p className="text-[11px] font-bold text-red-300">{managerError}</p>
            )}
          </div>
        </div>
      </div>

      {/* Daily Consolidated Report Section */}
      <section className="bg-white border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-[#E2D9C5] pb-4">
          <div>
            <h2 className="text-base font-bold text-[#1E4636]">
              Daily Consolidated Report &amp; History ({businessDate})
            </h2>
            <p className="text-xs text-[#4A5D54] mt-0.5">
              Department subtotals, tender breakdowns, and grand total across all money departments.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F5F0E6] hover:bg-[#EAE2D0] text-[#1E4636] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F5F0E6] hover:bg-[#EAE2D0] text-[#1E4636] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Report</span>
            </button>
            {isAdmin && !isDayLocked && (
              <div className="flex items-center gap-1.5">
                <input
                  type="password"
                  maxLength={8}
                  value={endDayPin}
                  onChange={(e) => setEndDayPin(e.target.value)}
                  placeholder="Manager PIN"
                  className="w-32 min-h-[40px] px-2.5 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-mono text-xs font-bold"
                />
                <button
                  type="button"
                  onClick={handleEndDayLock}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold whitespace-nowrap"
                >
                  End Day &amp; Lock
                </button>
              </div>
            )}
            {isDayLocked && (
              <span className="min-h-[40px] px-4 py-2 rounded-xl bg-red-100 text-red-800 text-xs font-extrabold inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>Day Locked ({lockedDayRecord?.lockedBy})</span>
              </span>
            )}
          </div>
        </div>
        {endDayError && (
          <p className="text-xs font-bold text-red-700">{endDayError}</p>
        )}

        <div className="overflow-x-auto border border-[#E2D9C5] rounded-2xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#1E4636] text-[#E8C33A]">
              <tr>
                <th className="px-4 py-3">Department</th>
                <th className="px-3 py-3 text-right">Orders</th>
                <th className="px-4 py-3 text-right">Cash</th>
                <th className="px-4 py-3 text-right">Card</th>
                <th className="px-4 py-3 text-right">EFT</th>
                <th className="px-4 py-3 text-right">Room</th>
                <th className="px-4 py-3 text-right">Tips</th>
                <th className="px-4 py-3 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DA]">
              {(
                [
                  { name: 'Cashier Till', data: allDepartmentsTotals.cashier },
                  { name: 'Waiter Station', data: allDepartmentsTotals.waiter },
                  { name: 'Barman Counter', data: allDepartmentsTotals.barman },
                  { name: 'Reception & BNB Rooms', data: allDepartmentsTotals.rooms },
                  { name: 'Gate & Entrance', data: allDepartmentsTotals.gate },
                ] as const
              ).map((row) => (
                <tr key={row.name} className="hover:bg-[#FAF7F0]">
                  <td className="px-4 py-3 font-extrabold text-[#111A16]">{row.name}</td>
                  <td className="px-3 py-3 text-right font-mono">{row.data.count}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatRandComma(row.data.cash)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatRandComma(row.data.card)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatRandComma(row.data.eft)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatRandComma(row.data.room)}</td>
                  <td className="px-4 py-3 text-right font-mono text-[#16A34A]">
                    {formatRandComma(row.data.tips)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-extrabold text-[#1E4636]">
                    {formatRandComma(row.data.total)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-[#FAF7F0] font-extrabold text-[#111A16] border-t-2 border-[#1E4636]">
              <tr>
                <td className="px-4 py-3 text-sm">GRAND TOTAL</td>
                <td className="px-3 py-3 text-right font-mono text-sm">
                  {allDepartmentsTotals.grandTotal.count}
                </td>
                <td className="px-4 py-3 text-right font-mono text-sm">
                  {formatRandComma(allDepartmentsTotals.grandTotal.cash)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-sm">
                  {formatRandComma(allDepartmentsTotals.grandTotal.card)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-sm">
                  {formatRandComma(allDepartmentsTotals.grandTotal.eft)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-sm">
                  {formatRandComma(allDepartmentsTotals.grandTotal.room)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-sm text-[#16A34A]">
                  {formatRandComma(allDepartmentsTotals.grandTotal.tips)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-sm text-[#9A7412]">
                  {formatRandComma(allDepartmentsTotals.grandTotal.total)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Saved Cash-Up History */}
        <div className="space-y-2 pt-2">
          <h3 className="text-sm font-bold text-[#1E4636]">
            Staff Cash-Up Records ({recordsForDate.length})
          </h3>
          {recordsForDate.length === 0 ? (
            <p className="text-xs text-[#4A5D54]">
              No cash-up submissions saved for {businessDate} yet.
            </p>
          ) : (
            <div className="overflow-x-auto border border-[#E2D9C5] rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF7F0] text-[#4A5D54] border-b border-[#E2D9C5]">
                  <tr>
                    <th className="px-3 py-2.5">Staff / Dept</th>
                    <th className="px-3 py-2.5">Shift</th>
                    <th className="px-3 py-2.5">Supervisor / Manager</th>
                    <th className="px-3 py-2.5 text-right">Expected</th>
                    <th className="px-3 py-2.5 text-right">Counted</th>
                    <th className="px-3 py-2.5 text-right">Total Diff</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DA]">
                  {recordsForDate.map((rec) => {
                    const expTot =
                      rec.expected.cash +
                      rec.expected.card +
                      rec.expected.eft +
                      rec.expected.room +
                      rec.expected.tips;
                    const cntTot =
                      rec.counted.cash +
                      rec.counted.card +
                      rec.counted.eft +
                      rec.counted.room +
                      rec.counted.tips;
                    const dUi = formatDiffLabel(rec.differences.total);
                    return (
                      <tr key={rec.id} className="hover:bg-[#FAF7F0]">
                        <td className="px-3 py-2.5 font-bold text-[#111A16]">
                          {rec.staffName}
                          <span className="block text-[10px] font-normal text-[#4A5D54]">
                            {CASH_UP_DEPT_META[rec.department].label}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          {rec.shiftLabel}
                          <span className="block text-[10px] text-[#4A5D54] font-mono">
                            {rec.shiftStartTime}–{rec.shiftEndTime}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-[11px]">
                          Sup: {rec.supervisorName}
                          <span className="block text-[#4A5D54]">Mgr: {rec.managerName}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">{formatRandComma(expTot)}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold">{formatRandComma(cntTot)}</td>
                        <td className={`px-3 py-2.5 text-right font-mono font-bold ${dUi.colorClass}`}>
                          {dUi.text}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              rec.status === 'Cleared'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {rec.status}
                          </span>
                          {rec.clearedBy && (
                            <span className="block text-[10px] text-[#4A5D54] mt-0.5">
                              by {rec.clearedBy}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {addStaffModal.open && onAddStaff && (
        <QuickAddStaffModal
          initialRole={addStaffModal.role}
          initialDepartment={addStaffModal.department}
          onSave={handleQuickAddSave}
          onClose={() => setAddStaffModal((prev) => ({ ...prev, open: false }))}
        />
      )}
    </div>
  );
};
