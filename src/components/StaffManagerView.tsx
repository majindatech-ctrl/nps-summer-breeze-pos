import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  Banknote,
  CalendarClock,
  CalendarDays,
  Check,
  Clock,
  FileText,
  HeartHandshake,
  KeyRound,
  LogIn,
  LogOut,
  MessageSquareWarning,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  Star,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  CustomerFeedback,
  DepartmentPermission,
  PayrollRecord,
  PinResetRequest,
  PosOrder,
  StaffClockEntry,
  StaffContract,
  StaffGrievance,
  StaffLeaveRequest,
  StaffMember,
  StaffRole,
  StaffRosterShift,
  StaffWarning,
  WarningLevel,
} from '../types/pos';
import {
  ALL_PERMISSIONS,
  getEffectivePermissions,
  ROLE_DEFAULT_PERMISSIONS,
} from '../utils/permissions';
import { hashStaffPin } from '../utils/pinHash';
import { formatRandComma as formatRand } from '../utils/rand';
import {
  summarizeSalesAndTips,
  TIP_CATEGORY_OPTIONS,
} from '../utils/settlementUtils';

type StaffSubTab =
  | 'roster'
  | 'contracts'
  | 'leave'
  | 'grievances'
  | 'warnings'
  | 'feedback'
  | 'payroll';

interface StaffManagerViewProps {
  staffList: StaffMember[];
  currentStaffId: string;
  currentStaffName?: string;
  canManageUsers: boolean;
  canEmployStaff?: boolean;
  clockEntries: StaffClockEntry[];
  rosterShifts?: StaffRosterShift[];
  contracts: StaffContract[];
  leaveRequests: StaffLeaveRequest[];
  grievances?: StaffGrievance[];
  warnings?: StaffWarning[];
  payrollRecords: PayrollRecord[];
  orders?: PosOrder[];
  feedbackEntries?: CustomerFeedback[];
  pinResetRequests?: PinResetRequest[];
  onResolvePinReset?: (requestId: string, staffId: string, newPinHash: string) => void;
  onDismissPinReset?: (requestId: string) => void;
  onClockToggle: (staff: StaffMember) => void;
  onRecordClockOvertime?: (clockEntryId: string, overtimeHours: number) => void;
  onAddRosterShift?: (shift: Omit<StaffRosterShift, 'id'>) => void;
  onDeleteRosterShift?: (id: string) => void;
  onAddStaff: (member: Omit<StaffMember, 'id'>) => void;
  onUpdateStaff: (
    staffId: string,
    updates: {
      name: string;
      title?: string;
      role: StaffRole;
      permissions: DepartmentPermission[];
      pinHash: string;
      active: boolean;
    }
  ) => void;
  onDeleteStaff: (staffId: string) => void;
  onResetDemoUsers?: () => void;
  onSaveContract: (contract: StaffContract) => void;
  onDeleteContract: (id: string) => void;
  onAddLeaveRequest: (req: Omit<StaffLeaveRequest, 'id' | 'createdAtIso'>) => void;
  onUpdateLeaveStatus: (id: string, status: StaffLeaveRequest['status']) => void;
  onAddGrievance?: (g: Omit<StaffGrievance, 'id' | 'status' | 'createdAtIso'>) => void;
  onUpdateGrievance?: (
    id: string,
    status: StaffGrievance['status'],
    resolutionNotes?: string
  ) => void;
  onAddWarning?: (w: Omit<StaffWarning, 'id' | 'status' | 'createdAtIso'>) => void;
  onUpdateWarningStatus?: (id: string, status: StaffWarning['status']) => void;
  onSavePayroll: (record: PayrollRecord) => void;
  onMarkPayrollPaid: (id: string) => void;
}

const ROLES: StaffRole[] = [
  'Manager',
  'Supervisor',
  'Cashier',
  'Waiter',
  'Barman',
  'Reception',
  'Gate',
  'Kitchen',
  'Chef',
  'HR',
  'Buyer',
  'Cleaner',
  'Driver',
  'Receiving',
  'Admin',
];

function formatDuration(startIso: string, endIso?: string): string {
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  const diffMin = Math.max(0, Math.round((end - start) / 60000));
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

function getStaffHours(staffId: string, clockEntries: StaffClockEntry[]): number {
  const totalMin = clockEntries
    .filter((c) => c.staffId === staffId)
    .reduce((sum, c) => {
      const start = new Date(c.clockInIso).getTime();
      const end = c.clockOutIso ? new Date(c.clockOutIso).getTime() : Date.now();
      return sum + Math.max(0, (end - start) / 60000);
    }, 0);
  return Math.round((totalMin / 60) * 10) / 10;
}

function getStaffOvertimeHours(
  staffId: string,
  clockEntries: StaffClockEntry[],
  rosterShifts: StaffRosterShift[]
): number {
  const fromClock = clockEntries
    .filter((c) => c.staffId === staffId)
    .reduce((sum, c) => sum + (c.overtimeHours || 0), 0);
  const fromShifts = rosterShifts
    .filter((s) => s.staffId === staffId)
    .reduce((sum, s) => sum + (s.overtimeHours || 0), 0);
  return Math.round((fromClock + fromShifts) * 10) / 10;
}

export const StaffManagerView: React.FC<StaffManagerViewProps> = ({
  staffList,
  currentStaffId,
  currentStaffName = 'HR',
  canManageUsers,
  canEmployStaff = canManageUsers,
  clockEntries,
  rosterShifts = [],
  contracts,
  leaveRequests,
  grievances = [],
  warnings = [],
  payrollRecords,
  orders = [],
  feedbackEntries = [],
  pinResetRequests = [],
  onResolvePinReset,
  onDismissPinReset,
  onClockToggle,
  onRecordClockOvertime,
  onAddRosterShift,
  onDeleteRosterShift,
  onAddStaff,
  onUpdateStaff,
  onDeleteStaff,
  onResetDemoUsers,
  onSaveContract,
  onDeleteContract,
  onAddLeaveRequest,
  onUpdateLeaveStatus,
  onAddGrievance,
  onUpdateGrievance,
  onAddWarning,
  onUpdateWarningStatus,
  onSavePayroll,
  onMarkPayrollPaid,
}) => {
  const [subTab, setSubTab] = useState<StaffSubTab>('roster');

  // Add user state (Admin only)
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [role, setRole] = useState<StaffRole>('Cashier');
  const [pin, setPin] = useState('');
  const [permissions, setPermissions] = useState<DepartmentPermission[]>(
    ROLE_DEFAULT_PERMISSIONS.Cashier
  );
  const [formError, setFormError] = useState('');

  // Edit user modal state (Admin only)
  const [editingMember, setEditingMember] = useState<StaffMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editRole, setEditRole] = useState<StaffRole>('Cashier');
  const [editPin, setEditPin] = useState('');
  const [editPermissions, setEditPermissions] = useState<DepartmentPermission[]>([]);
  const [editError, setEditError] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmResetDemo, setConfirmResetDemo] = useState(false);
  const [resetPinDrafts, setResetPinDrafts] = useState<Record<string, string>>({});
  const [resetError, setResetError] = useState('');

  // HR Contracts form state
  const [contractStaffId, setContractStaffId] = useState(staffList[0]?.id || '');
  const [contractType, setContractType] = useState<StaffContract['contractType']>('Full-Time');
  const [contractHourlyRate, setContractHourlyRate] = useState('65');
  const [contractMonthlySalary, setContractMonthlySalary] = useState('11500');
  const [contractWeeklyHours, setContractWeeklyHours] = useState('45');
  const [contractStartDate, setContractStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [contractStatus, setContractStatus] = useState<StaffContract['status']>('Active');

  // HR Leave form state
  const [leaveStaffId, setLeaveStaffId] = useState(staffList[0]?.id || '');
  const [leaveType, setLeaveType] = useState<StaffLeaveRequest['leaveType']>('Annual');
  const [leaveStartDate, setLeaveStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [leaveEndDate, setLeaveEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [leaveDays, setLeaveDays] = useState('1');
  const [leaveReason, setLeaveReason] = useState('');

  // HR Payroll form state
  const [payrollPeriod, setPayrollPeriod] = useState(
    new Date().toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' })
  );
  const [payrollStaffId, setPayrollStaffId] = useState(staffList[0]?.id || '');
  const [payrollHours, setPayrollHours] = useState('160');
  const [payrollOvertimeHours, setPayrollOvertimeHours] = useState('0');
  const [payrollRate, setPayrollRate] = useState('65');
  const [payrollDeductions, setPayrollDeductions] = useState('0');

  // HR Roster Shift & Overtime form state
  const [shiftStaffId, setShiftStaffId] = useState(staffList[0]?.id || '');
  const [shiftDate, setShiftDate] = useState(new Date().toISOString().slice(0, 10));
  const [shiftStartTime, setShiftStartTime] = useState('08:00');
  const [shiftEndTime, setShiftEndTime] = useState('17:00');
  const [shiftStation, setShiftStation] = useState('Main Floor');
  const [shiftScheduledHours, setShiftScheduledHours] = useState('8');
  const [shiftOvertimeHours, setShiftOvertimeHours] = useState('0');
  const [shiftNotes, setShiftNotes] = useState('');
  const [clockOvertimeDrafts, setClockOvertimeDrafts] = useState<Record<string, string>>({});

  // HR Grievances / Complaints state
  const [grievStaffId, setGrievStaffId] = useState(staffList[0]?.id || '');
  const [grievCategory, setGrievCategory] =
    useState<StaffGrievance['category']>('Workplace Conduct');
  const [grievPriority, setGrievPriority] = useState<StaffGrievance['priority']>('Standard');
  const [grievDesc, setGrievDesc] = useState('');
  const [grievResolutionDrafts, setGrievResolutionDrafts] = useState<Record<string, string>>({});

  // HR Warnings state
  const [warnStaffId, setWarnStaffId] = useState(staffList[0]?.id || '');
  const [warnLevel, setWarnLevel] = useState<WarningLevel>('Verbal');
  const [warnReason, setWarnReason] = useState('');
  const [warnActionPlan, setWarnActionPlan] = useState('');
  const [warnDate, setWarnDate] = useState(new Date().toISOString().slice(0, 10));
  const [warnExpiryDate, setWarnExpiryDate] = useState('');

  const handleRoleChangeOnAdd = (nextRole: StaffRole) => {
    setRole(nextRole);
    setPermissions([...ROLE_DEFAULT_PERMISSIONS[nextRole]]);
  };

  const togglePermission = (
    list: DepartmentPermission[],
    setter: React.Dispatch<React.SetStateAction<DepartmentPermission[]>>,
    perm: DepartmentPermission
  ) => {
    setter(list.includes(perm) ? list.filter((p) => p !== perm) : [...list, perm]);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers && !canEmployStaff) return;
    const cleanName = name.trim().slice(0, 60);
    const cleanPin = pin.trim();

    if (!cleanName) {
      setFormError('Enter a username.');
      return;
    }
    if (
      staffList.some(
        (s) => s.name.trim().toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      setFormError(`Username "${cleanName}" already exists.`);
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setFormError('PIN must be exactly 4 digits.');
      return;
    }
    const assignedRole: StaffRole = role === 'Admin' ? 'Cashier' : role;
    const assignedPermissions = [...ROLE_DEFAULT_PERMISSIONS[assignedRole]];
    if (assignedPermissions.length === 0) {
      setFormError('Tick at least one department permission.');
      return;
    }

    const pinHash = hashStaffPin(cleanPin);
    setFormError('');
    onAddStaff({
      name: cleanName,
      title: title.trim() || undefined,
      role: assignedRole,
      permissions: assignedPermissions,
      pinHash,
      active: true,
      clockedIn: false,
    });

    setName('');
    setTitle('');
    setPin('');
    setRole('Cashier');
    setPermissions([...ROLE_DEFAULT_PERMISSIONS.Cashier]);
  };

  const openEdit = (member: StaffMember) => {
    setEditingMember(member);
    setEditName(member.name);
    setEditTitle(member.title || '');
    setEditRole(member.role);
    setEditPermissions(getEffectivePermissions(member));
    setEditPin('');
    setEditError('');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember || !canManageUsers) return;
    const cleanName = editName.trim().slice(0, 60);
    if (!cleanName) {
      setEditError('Username cannot be empty.');
      return;
    }
    if (
      staffList.some(
        (s) =>
          s.id !== editingMember.id &&
          s.name.trim().toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      setEditError(`Username "${cleanName}" already exists.`);
      return;
    }
    if (editPermissions.length === 0) {
      setEditError('Tick at least one department permission.');
      return;
    }

    let nextPinHash = editingMember.pinHash;
    if (editPin.trim().length > 0) {
      if (!/^\d{4}$/.test(editPin.trim())) {
        setEditError('New PIN must be exactly 4 digits.');
        return;
      }
      nextPinHash = hashStaffPin(editPin.trim());
    }

    if (editingMember.role === 'Admin' || editingMember.id === currentStaffId) {
      setEditError('Only Developer can edit Admin accounts or change permissions.');
      return;
    }
    onUpdateStaff(editingMember.id, {
      name: cleanName,
      title: editTitle.trim() || undefined,
      role: editRole === 'Admin' ? editingMember.role : editRole,
      permissions: getEffectivePermissions(editingMember),
      pinHash: nextPinHash,
      active: editingMember.active,
    });
    setEditingMember(null);
  };

  const activeAdminCount = staffList.filter(
    (s) => s.active && s.role === 'Admin'
  ).length;
  const clockedInCount = staffList.filter((s) => s.clockedIn).length;
  const pendingLeaveCount = leaveRequests.filter((l) => l.status === 'Pending').length;
  const openGrievanceCount = grievances.filter((g) => g.status !== 'Resolved').length;
  const activeWarningCount = warnings.filter((w) => w.status === 'Active').length;
  const totalPayrollNet = useMemo(
    () => payrollRecords.reduce((sum, p) => sum + p.netPay, 0),
    [payrollRecords]
  );

  const handleContractSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const staff = staffList.find((s) => s.id === contractStaffId) || staffList[0];
    if (!staff) return;
    onSaveContract({
      id: `cnt_${staff.id}_${Date.now()}`,
      staffId: staff.id,
      staffName: staff.name,
      role: staff.role,
      contractType,
      hourlyRate: Math.max(0, Number(contractHourlyRate) || 0),
      monthlySalary: Math.max(0, Number(contractMonthlySalary) || 0),
      weeklyHours: Math.max(0, Number(contractWeeklyHours) || 0),
      startDate: contractStartDate,
      status: contractStatus,
    });
  };

  const handleLeaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const staff = staffList.find((s) => s.id === leaveStaffId) || staffList[0];
    if (!staff) return;
    onAddLeaveRequest({
      staffId: staff.id,
      staffName: staff.name,
      leaveType,
      startDate: leaveStartDate,
      endDate: leaveEndDate,
      days: Math.max(1, Number(leaveDays) || 1),
      reason: leaveReason.trim() || `${leaveType} Leave`,
      status: 'Pending',
    });
    setLeaveReason('');
  };

  const handlePayrollSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const staff = staffList.find((s) => s.id === payrollStaffId) || staffList[0];
    if (!staff) return;
    const hoursWorked = Math.max(0, Number(payrollHours) || 0);
    const overtimeHrs = Math.max(0, Number(payrollOvertimeHours) || 0);
    const hourlyRate = Math.max(0, Number(payrollRate) || 0);
    const grossPay = Math.round((hoursWorked * hourlyRate + overtimeHrs * hourlyRate * 1.5) * 100) / 100;
    const deductions = Math.max(0, Number(payrollDeductions) || 0);
    const netPay = Math.max(0, Math.round((grossPay - deductions) * 100) / 100);
    onSavePayroll({
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      staffId: staff.id,
      staffName: staff.name,
      role: staff.role,
      periodLabel: payrollPeriod.trim() || 'Current Period',
      hoursWorked,
      overtimeHours: overtimeHrs,
      hourlyRate,
      grossPay,
      deductions,
      netPay,
      status: 'Draft',
    });
  };

  const permissionGroups = useMemo(() => {
    const groups: Record<string, typeof ALL_PERMISSIONS> = {};
    ALL_PERMISSIONS.forEach((p) => {
      if (!groups[p.group]) groups[p.group] = [];
      groups[p.group].push(p);
    });
    return Object.entries(groups);
  }, []);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0B3D2E]">
            {canManageUsers
              ? 'Staff, Users, Permissions & HR'
              : 'HR Management · Employ, Roster, Warnings & Payroll'}
          </h1>
          <p className="text-xs sm:text-sm text-[#4A5D54] mt-0.5">
            {canManageUsers
              ? 'Load/edit/delete users, tick department permissions, clock shifts In/Out, and manage HR contracts, leave, grievances, warnings & payroll.'
              : 'Employ new staff, manage contracts, schedule roster hours & overtime, handle employee grievances, issue warnings, and run payroll summaries in Rand. (No Buyer or Till access.)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-[#C9A227] text-xs font-bold text-[#0B3D2E]">
            <Clock className="w-4 h-4 text-[#9F7C17]" />
            <span>{clockedInCount} on shift</span>
          </div>

          {canManageUsers && onResetDemoUsers && (
            <>
              {confirmResetDemo ? (
                <div className="flex items-center gap-1.5 bg-white border border-red-300 rounded-xl px-2.5 py-1.5">
                  <span className="text-xs font-semibold text-red-700">
                    Reset all 10 demo users?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onResetDemoUsers();
                      setConfirmResetDemo(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-bold"
                  >
                    Yes, Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetDemo(false)}
                    className="px-2 py-1 rounded-lg border border-[#D4C8AA] text-xs font-semibold text-[#4A5D54]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetDemo(true)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Demo Users
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[#E8DEC5] p-1.5 rounded-2xl border border-[#D4C8AA] w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'roster', label: 'Staff & Roster Hours', icon: Users },
            { id: 'contracts', label: `Contracts (${contracts.length})`, icon: FileText },
            {
              id: 'leave',
              label: `Leave${pendingLeaveCount > 0 ? ` (${pendingLeaveCount})` : ''}`,
              icon: CalendarDays,
            },
            {
              id: 'grievances',
              label: `Complaints${openGrievanceCount > 0 ? ` (${openGrievanceCount})` : ''}`,
              icon: MessageSquareWarning,
            },
            {
              id: 'warnings',
              label: `Warnings${activeWarningCount > 0 ? ` (${activeWarningCount})` : ''}`,
              icon: AlertOctagon,
            },
            {
              id: 'feedback',
              label: `Ratings & Tips${feedbackEntries.length > 0 ? ` (${feedbackEntries.length})` : ''}`,
              icon: Star,
            },
            { id: 'payroll', label: `Payroll (${formatRand(totalPayrollNet)})`, icon: Banknote },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#0B3D2E] text-[#C9A227] shadow-xs'
                  : 'text-[#0B3D2E] hover:bg-[#F5EEDD]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Pending Forgot-PIN Reset Requests */}
      {pinResetRequests.some((r) => r.status === 'Pending') && (
        <section className="bg-[#FAF4E6] border-2 border-[#C9A227] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0B3D2E]" />
              <h2 className="text-sm font-bold text-[#0B3D2E]">
                Pending Staff PIN Reset Requests (
                {pinResetRequests.filter((r) => r.status === 'Pending').length})
              </h2>
            </div>
            {resetError && (
              <span className="text-xs font-semibold text-red-700">{resetError}</span>
            )}
          </div>
          <div className="space-y-2">
            {pinResetRequests
              .filter((r) => r.status === 'Pending')
              .map((req) => {
                const matchedStaff = staffList.find(
                  (s) =>
                    s.name.trim().toLowerCase() === req.username.trim().toLowerCase()
                );
                const draftPin = resetPinDrafts[req.id] || '';
                return (
                  <div
                    key={req.id}
                    className="p-3 rounded-xl bg-white border border-[#D4C8AA] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 text-xs">
                      <p className="font-bold text-[#0B3D2E]">
                        {req.username}{' '}
                        {matchedStaff ? (
                          <span className="text-[#4A5D54] font-medium">
                            ({matchedStaff.role})
                          </span>
                        ) : (
                          <span className="text-red-700 font-semibold">
                            (Username not found in roster)
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#4A5D54]">
                        {req.note ? `${req.note} · ` : ''}
                        Requested{' '}
                        {new Date(req.createdAtIso).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {matchedStaff && onResolvePinReset && canManageUsers && (
                        <>
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                            value={draftPin}
                            onChange={(e) => {
                              setResetError('');
                              setResetPinDrafts((prev) => ({
                                ...prev,
                                [req.id]: e.target.value.replace(/\D/g, '').slice(0, 4),
                              }));
                            }}
                            placeholder="New 4-digit PIN"
                            className="w-32 min-h-[36px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] font-mono text-xs text-[#0B3D2E]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!/^\d{4}$/.test(draftPin)) {
                                setResetError('Enter a 4-digit new PIN to reset.');
                                return;
                              }
                              onResolvePinReset(
                                req.id,
                                matchedStaff.id,
                                hashStaffPin(draftPin)
                              );
                            }}
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
                          >
                            Set New PIN
                          </button>
                        </>
                      )}
                      {onDismissPinReset && (
                        <button
                          type="button"
                          onClick={() => onDismissPinReset(req.id)}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] text-xs font-semibold text-[#4A5D54]"
                        >
                          Dismiss
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      {/* SUB-TAB 1: STAFF, EMPLOY, ROSTER HOURS & OVERTIME */}
      {subTab === 'roster' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Employ Staff (HR) or Admin Add/Load User + Tick Permissions */}
          {(canManageUsers || canEmployStaff) && (
            <section className="lg:col-span-5 bg-white border border-[#D4C8AA] rounded-2xl p-5">
              <div className="flex items-center gap-2">
                {canManageUsers ? (
                  <ShieldCheck className="w-5 h-5 text-[#0B3D2E]" />
                ) : (
                  <UserPlus className="w-5 h-5 text-[#0B3D2E]" />
                )}
                <h2 className="text-base font-bold text-[#0B3D2E]">
                  {canManageUsers
                    ? 'Load New User & Permissions'
                    : 'Employ New Staff Member'}
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-[#4A5D54]">
                {canManageUsers
                  ? 'Set username, role, 4-digit PIN, and tick department permissions.'
                  : 'Onboard new staff with their department role and 4-digit clock PIN (department permissions stay locked by Admin).'}
              </p>

              <form onSubmit={handleAddSubmit} className="mt-4 space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="staff-name"
                      className="block text-xs font-semibold text-[#0B3D2E] mb-1"
                    >
                      Staff Name / Username *
                    </label>
                    <input
                      id="staff-name"
                      type="text"
                      maxLength={60}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Kalonji"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="staff-title"
                      className="block text-xs font-semibold text-[#0B3D2E] mb-1"
                    >
                      Job Title (optional)
                    </label>
                    <input
                      id="staff-title"
                      type="text"
                      maxLength={60}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Patio Waiter"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="staff-role"
                      className="block text-xs font-semibold text-[#0B3D2E] mb-1"
                    >
                      Department Role
                    </label>
                    <select
                      id="staff-role"
                      value={role}
                      onChange={(e) =>
                        handleRoleChangeOnAdd(e.target.value as StaffRole)
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                    >
                      {ROLES.filter((r) => r !== 'Admin').map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="staff-pin"
                      className="block text-xs font-semibold text-[#0B3D2E] mb-1"
                    >
                      4-Digit Clock PIN *
                    </label>
                    <input
                      id="staff-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={pin}
                      onChange={(e) =>
                        setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder="4 digits"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] font-mono text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                    />
                  </div>
                </div>

                {/* Permissions remain strictly Developer-controlled */}
                {false && canManageUsers && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#0B3D2E]">
                        Tick Permissions ({permissions.length} selected)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPermissions([...ROLE_DEFAULT_PERMISSIONS[role]])
                        }
                        className="text-[11px] font-bold text-[#9F7C17] hover:underline"
                      >
                        Reset to {role} Defaults
                      </button>
                    </div>

                    <div className="max-h-[280px] overflow-y-auto rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] p-3 space-y-3">
                      {permissionGroups.map(([groupName, items]) => (
                        <div key={groupName}>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#4A5D54] mb-1.5">
                            {groupName}
                          </p>
                          <div className="space-y-1">
                            {items.map((perm) => {
                              const checked = permissions.includes(perm.key);
                              return (
                                <label
                                  key={perm.key}
                                  className="flex items-start gap-2 text-xs text-[#0B3D2E] cursor-pointer hover:bg-white/70 rounded-lg px-2 py-1"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      togglePermission(
                                        permissions,
                                        setPermissions,
                                        perm.key
                                      )
                                    }
                                    className="mt-0.5 w-4 h-4 accent-[#0B3D2E] rounded"
                                  />
                                  <span className="leading-tight">
                                    <span className="font-semibold block">
                                      {perm.label}
                                    </span>
                                    <span className="text-[10px] text-[#4A5D54]">
                                      {perm.description}
                                    </span>
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {formError && (
                  <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  {canManageUsers ? 'Load / Save User' : 'Employ Staff Member'}
                </button>
              </form>
            </section>
          )}

          {/* Right: Staff Directory + Time Clock + Roster Shifts & Overtime */}
          <div className={`${canManageUsers || canEmployStaff ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-6`}>
            <section className="bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#D4C8AA] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Users className="w-5 h-5 text-[#0B3D2E]" />
                  <div>
                    <h2 className="text-lg font-bold text-[#0B3D2E]">
                      Staff Directory &amp; Time Clock ({staffList.length})
                    </h2>
                    <p className="text-xs text-[#4A5D54]">
                      {canManageUsers
                        ? 'Clock staff In/Out, edit username/PIN/role, or tick permissions.'
                        : 'Clock staff shifts In/Out and track live hours worked.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[#EFE8DA]">
                {staffList.map((member) => {
                  const isSelf = member.id === currentStaffId;
                  const isLastActiveAdmin =
                    member.active &&
                    member.role === 'Admin' &&
                    activeAdminCount <= 1;
                  const isConfirming = confirmDeleteId === member.id;
                  const effectivePerms = getEffectivePermissions(member);
                  const totalHrs = getStaffHours(member.id, clockEntries);

                  return (
                    <div
                      key={member.id}
                      className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF4E6]"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-[#0B3D2E] truncate">
                            {member.name}
                          </p>
                          <span className="px-2 py-0.5 rounded bg-[#0B3D2E] text-[#C9A227] text-[10px] font-bold">
                            {member.role}
                          </span>
                          {isSelf && (
                            <span className="text-xs font-bold text-[#9F7C17]">
                              · Signed In
                            </span>
                          )}
                          {member.clockedIn && (
                            <span className="px-2 py-0.5 rounded bg-[#16A34A] text-white text-[10px] font-bold">
                              ON SHIFT
                            </span>
                          )}
                          {(() => {
                            const memberFb = feedbackEntries.filter(
                              (f) =>
                                f.staffId === member.id ||
                                f.staffName.trim().toLowerCase() === member.name.trim().toLowerCase()
                            );
                            if (memberFb.length === 0) return null;
                            const avg =
                              memberFb.reduce((s, f) => s + f.serviceRating, 0) / memberFb.length;
                            return (
                              <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#C9A227] text-[#0B3D2E] text-[10px] font-bold">
                                ★ {avg.toFixed(1)} ({memberFb.length})
                              </span>
                            );
                          })()}
                        </div>

                        {member.title && (
                          <p className="text-xs text-[#4A5D54]">{member.title}</p>
                        )}

                        <p className="text-[11px] text-[#4A5D54]">
                          <span
                            className={
                              member.active
                                ? 'text-[#0B3D2E] font-semibold'
                                : 'text-red-700 font-semibold'
                            }
                          >
                            {member.active ? 'Active' : 'Disabled'}
                          </span>
                          {' · '}
                          <span className="font-mono font-semibold text-[#0B3D2E]">
                            {totalHrs.toFixed(1)} hrs logged
                          </span>
                          {' · '}
                          <span>{effectivePerms.length} permissions</span>
                          {member.clockedIn && member.lastClockInIso && (
                            <span className="ml-2 font-mono text-[#15803D]">
                              · Since{' '}
                              {new Date(member.lastClockInIso).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onClockToggle(member)}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                            member.clockedIn
                              ? 'bg-[#EA580C] hover:bg-[#C2410C] text-white'
                              : 'bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227]'
                          }`}
                        >
                          {member.clockedIn ? (
                            <>
                              <LogOut className="w-3.5 h-3.5" />
                              Clock Out
                            </>
                          ) : (
                            <>
                              <LogIn className="w-3.5 h-3.5" />
                              Clock In
                            </>
                          )}
                        </button>

                        {canManageUsers && (
                          <>
                            <button
                              type="button"
                              disabled={isSelf || isLastActiveAdmin}
                              onClick={() =>
                                onUpdateStaff(member.id, {
                                  name: member.name,
                                  title: member.title,
                                  role: member.role,
                                  permissions: effectivePerms,
                                  pinHash: member.pinHash,
                                  active: !member.active,
                                })
                              }
                              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-45 ${
                                member.active
                                  ? 'border-[#0B3D2E]/30 bg-[#E7EFE9] text-[#0B3D2E]'
                                  : 'border-[#C9A227] bg-[#FBF3D5] text-[#785A18]'
                              }`}
                            >
                              {member.active ? 'Enabled' : 'Disabled'}
                            </button>

                            <button
                              type="button"
                              onClick={() => openEdit(member)}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D4C8AA] bg-white hover:bg-[#F5EEDD] text-[#0B3D2E] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>

                            {!isSelf && !isLastActiveAdmin && (
                              <>
                                {isConfirming ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onDeleteStaff(member.id);
                                        setConfirmDeleteId(null);
                                      }}
                                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] text-[#4A5D54] text-xs font-medium"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`Delete ${member.name}`}
                                    onClick={() => setConfirmDeleteId(member.id)}
                                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[#D4C8AA] text-[#8C8577] hover:text-red-700 hover:border-red-300 hover:bg-red-50 transition-colors"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Shift Attendance Log */}
            <section className="bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#D4C8AA]">
                <h2 className="text-base font-bold text-[#0B3D2E]">
                  Recent Shift Clock Log ({clockEntries.length})
                </h2>
                <p className="text-xs text-[#4A5D54]">
                  Live hours worked per staff member
                </p>
              </div>
              {clockEntries.length === 0 ? (
                <p className="p-6 text-xs text-[#4A5D54]">
                  No shift entries logged yet. Tap Clock In next to any staff member above.
                </p>
              ) : (
                <div className="divide-y divide-[#EFE8DA] max-h-[300px] overflow-y-auto">
                  {clockEntries.slice(0, 25).map((entry) => (
                    <div
                      key={entry.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#0B3D2E]">
                          {entry.staffName}{' '}
                          <span className="font-normal text-[#4A5D54]">
                            ({entry.role})
                          </span>
                        </p>
                        <p className="text-[11px] text-[#4A5D54] font-mono tabular-nums">
                          In:{' '}
                          {new Date(entry.clockInIso).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {entry.clockOutIso
                            ? ` · Out: ${new Date(
                                entry.clockOutIso
                              ).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : ' · Currently Active'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {onRecordClockOvertime && (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              max="24"
                              step="0.5"
                              aria-label={`Overtime hours for ${entry.staffName}`}
                              value={
                                clockOvertimeDrafts[entry.id] ??
                                String(entry.overtimeHours ?? 0)
                              }
                              onChange={(e) =>
                                setClockOvertimeDrafts((prev) => ({
                                  ...prev,
                                  [entry.id]: e.target.value,
                                }))
                              }
                              className="w-16 min-h-[30px] px-2 py-0.5 rounded-lg border border-[#D4C8AA] font-mono text-[11px] text-[#0B3D2E]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const ot = Math.max(
                                  0,
                                  parseFloat(
                                    clockOvertimeDrafts[entry.id] ??
                                      String(entry.overtimeHours ?? 0)
                                  ) || 0
                                );
                                onRecordClockOvertime(entry.id, Number(ot.toFixed(1)));
                              }}
                              className="min-h-[30px] px-2 py-0.5 rounded-lg bg-[#FAF4E6] border border-[#C9A227] text-[10px] font-bold text-[#0B3D2E]"
                            >
                              + OT
                            </button>
                          </div>
                        )}
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            entry.clockOutIso ? 'text-[#0B3D2E]' : 'text-[#16A34A]'
                          }`}
                        >
                          {formatDuration(entry.clockInIso, entry.clockOutIso)}
                          {(entry.overtimeHours ?? 0) > 0 && (
                            <span className="ml-1.5 text-[#EA580C]">
                              (+{entry.overtimeHours}h OT)
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Roster Shifts & Scheduled Overtime */}
            <section className="bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#D4C8AA] flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#0B3D2E]" />
                <div>
                  <h2 className="text-base font-bold text-[#0B3D2E]">
                    Roster Shifts &amp; Overtime Schedule ({rosterShifts.length})
                  </h2>
                  <p className="text-xs text-[#4A5D54]">
                    Assign upcoming shift hours, stations, and approved overtime.
                  </p>
                </div>
              </div>

              {onAddRosterShift && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const staff =
                      staffList.find((s) => s.id === shiftStaffId) || staffList[0];
                    if (!staff) return;
                    onAddRosterShift({
                      staffId: staff.id,
                      staffName: staff.name,
                      role: staff.role,
                      shiftDate,
                      startTime: shiftStartTime,
                      endTime: shiftEndTime,
                      station: shiftStation.trim() || 'Main Floor',
                      scheduledHours: Math.max(0, Number(shiftScheduledHours) || 0),
                      overtimeHours: Math.max(0, Number(shiftOvertimeHours) || 0),
                      notes: shiftNotes.trim() || undefined,
                    });
                    setShiftNotes('');
                  }}
                  className="p-4 bg-[#FAF4E6] border-b border-[#E2D9C5] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs"
                >
                  <select
                    value={shiftStaffId}
                    onChange={(e) => setShiftStaffId(e.target.value)}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] bg-white text-[#0B3D2E] font-semibold"
                  >
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.role})
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={shiftDate}
                    onChange={(e) => setShiftDate(e.target.value)}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] bg-white text-[#0B3D2E]"
                  />
                  <div className="flex items-center gap-1">
                    <input
                      type="time"
                      value={shiftStartTime}
                      onChange={(e) => setShiftStartTime(e.target.value)}
                      className="w-full min-h-[38px] px-2 py-1.5 rounded-xl border border-[#D4C8AA] bg-white text-[#0B3D2E]"
                    />
                    <input
                      type="time"
                      value={shiftEndTime}
                      onChange={(e) => setShiftEndTime(e.target.value)}
                      className="w-full min-h-[38px] px-2 py-1.5 rounded-xl border border-[#D4C8AA] bg-white text-[#0B3D2E]"
                    />
                  </div>
                  <input
                    type="text"
                    value={shiftStation}
                    onChange={(e) => setShiftStation(e.target.value)}
                    placeholder="Station (e.g. Patio)"
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] bg-white text-[#0B3D2E]"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={shiftScheduledHours}
                    onChange={(e) => setShiftScheduledHours(e.target.value)}
                    placeholder="Reg Hrs"
                    title="Scheduled Regular Hours"
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] bg-white font-mono text-[#0B3D2E]"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={shiftOvertimeHours}
                    onChange={(e) => setShiftOvertimeHours(e.target.value)}
                    placeholder="Overtime Hrs"
                    title="Overtime Hours"
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] bg-white font-mono text-[#0B3D2E]"
                  />
                  <input
                    type="text"
                    value={shiftNotes}
                    onChange={(e) => setShiftNotes(e.target.value)}
                    placeholder="Notes (optional)"
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] bg-white text-[#0B3D2E]"
                  />
                  <button
                    type="submit"
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] font-bold inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Shift
                  </button>
                </form>
              )}

              {rosterShifts.length === 0 ? (
                <p className="p-5 text-xs text-[#4A5D54]">
                  No roster shifts scheduled yet. Use the form above to schedule staff hours and overtime.
                </p>
              ) : (
                <div className="divide-y divide-[#EFE8DA] max-h-[260px] overflow-y-auto">
                  {rosterShifts.map((sh) => (
                    <div
                      key={sh.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#0B3D2E]">
                          {sh.staffName}{' '}
                          <span className="font-normal text-[#4A5D54]">
                            ({sh.role} · {sh.station})
                          </span>
                        </p>
                        <p className="text-[11px] text-[#4A5D54] font-mono">
                          {sh.shiftDate} · {sh.startTime}–{sh.endTime} ·{' '}
                          {sh.scheduledHours}h reg
                          {sh.overtimeHours > 0 ? ` + ${sh.overtimeHours}h OT` : ''}
                          {sh.notes ? ` · ${sh.notes}` : ''}
                        </p>
                      </div>
                      {onDeleteRosterShift && (
                        <button
                          type="button"
                          onClick={() => onDeleteRosterShift(sh.id)}
                          aria-label="Remove roster shift"
                          className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] text-red-700 hover:bg-red-50 text-[11px] font-semibold"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: HR CONTRACTS */}
      {subTab === 'contracts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-4 bg-white border border-[#D4C8AA] rounded-2xl p-5">
            <h2 className="text-base font-bold text-[#0B3D2E]">
              Add Employment Contract
            </h2>
            <p className="text-xs text-[#4A5D54] mt-0.5">
              Set contract terms, hourly rate, monthly salary &amp; weekly hours in Rand.
            </p>
            <form onSubmit={handleContractSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Staff Member
                </label>
                <select
                  value={contractStaffId}
                  onChange={(e) => setContractStaffId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                >
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Contract Type
                  </label>
                  <select
                    value={contractType}
                    onChange={(e) =>
                      setContractType(e.target.value as StaffContract['contractType'])
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                  >
                    <option value="Full-Time">Full-Time</option>
                    <option value="Part-Time">Part-Time</option>
                    <option value="Casual">Casual</option>
                    <option value="Fixed-Term">Fixed-Term</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Status
                  </label>
                  <select
                    value={contractStatus}
                    onChange={(e) =>
                      setContractStatus(e.target.value as StaffContract['status'])
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                  >
                    <option value="Active">Active</option>
                    <option value="Probation">Probation</option>
                    <option value="Ended">Ended</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0B3D2E] mb-1">
                    Hourly (R)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={contractHourlyRate}
                    onChange={(e) => setContractHourlyRate(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] font-mono text-xs text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0B3D2E] mb-1">
                    Monthly (R)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={contractMonthlySalary}
                    onChange={(e) => setContractMonthlySalary(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] font-mono text-xs text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0B3D2E] mb-1">
                    Hrs / Week
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={contractWeeklyHours}
                    onChange={(e) => setContractWeeklyHours(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] font-mono text-xs text-[#0B3D2E]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={contractStartDate}
                  onChange={(e) => setContractStartDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Save Contract
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D4C8AA]">
              <h2 className="text-base font-bold text-[#0B3D2E]">
                Staff Employment Contracts ({contracts.length})
              </h2>
            </div>
            {contracts.length === 0 ? (
              <p className="p-6 text-xs text-[#4A5D54]">
                No contracts recorded yet. Use the form on the left to add a contract.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE8DA]">
                {contracts.map((c) => (
                  <div
                    key={c.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-[#0B3D2E]">
                          {c.staffName}
                        </p>
                        <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#D4C8AA] font-semibold text-[#0B3D2E]">
                          {c.contractType}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            c.status === 'Active'
                              ? 'bg-[#E7EFE9] text-[#0B3D2E]'
                              : c.status === 'Probation'
                                ? 'bg-[#FBF3D5] text-[#785A18]'
                                : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>
                      <p className="text-[#4A5D54] mt-1 font-mono">
                        {formatRand(c.hourlyRate)}/hr · {formatRand(c.monthlySalary)}/month ·{' '}
                        {c.weeklyHours} hrs/wk · Start {c.startDate}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteContract(c.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D4C8AA] text-red-700 hover:bg-red-50 font-semibold self-start sm:self-center"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 3: HR LEAVE */}
      {subTab === 'leave' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-4 bg-white border border-[#D4C8AA] rounded-2xl p-5">
            <h2 className="text-base font-bold text-[#0B3D2E]">
              Record Leave Request
            </h2>
            <form onSubmit={handleLeaveSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Staff Member
                </label>
                <select
                  value={leaveStaffId}
                  onChange={(e) => setLeaveStaffId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                >
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Leave Type
                  </label>
                  <select
                    value={leaveType}
                    onChange={(e) =>
                      setLeaveType(e.target.value as StaffLeaveRequest['leaveType'])
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                  >
                    <option value="Annual">Annual</option>
                    <option value="Sick">Sick</option>
                    <option value="Family Responsibility">Family</option>
                    <option value="Unpaid">Unpaid</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Days
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={leaveDays}
                    onChange={(e) => setLeaveDays(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] font-mono text-sm text-[#0B3D2E]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={leaveStartDate}
                    onChange={(e) => setLeaveStartDate(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] text-xs text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={leaveEndDate}
                    onChange={(e) => setLeaveEndDate(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] text-xs text-[#0B3D2E]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Reason / Notes
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Optional leave note"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Submit Leave Request
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D4C8AA]">
              <h2 className="text-base font-bold text-[#0B3D2E]">
                Leave Tracker &amp; Approvals ({leaveRequests.length})
              </h2>
            </div>
            {leaveRequests.length === 0 ? (
              <p className="p-6 text-xs text-[#4A5D54]">
                No leave requests recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE8DA]">
                {leaveRequests.map((req) => (
                  <div
                    key={req.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-[#0B3D2E]">
                          {req.staffName}
                        </p>
                        <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#D4C8AA] font-semibold text-[#0B3D2E]">
                          {req.leaveType} · {req.days}d
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            req.status === 'Approved'
                              ? 'bg-[#16A34A] text-white'
                              : req.status === 'Declined'
                                ? 'bg-red-600 text-white'
                                : 'bg-[#C9A227] text-[#0B3D2E]'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                      <p className="text-[#4A5D54] mt-1">
                        {req.startDate} to {req.endDate} · {req.reason}
                      </p>
                    </div>
                    {req.status === 'Pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateLeaveStatus(req.id, 'Approved')}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateLeaveStatus(req.id, 'Declined')}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-red-300 text-red-700 font-semibold"
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 4: HR EMPLOYEE COMPLAINTS & GRIEVANCES */}
      {subTab === 'grievances' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-4 bg-white border border-[#D4C8AA] rounded-2xl p-5">
            <h2 className="text-base font-bold text-[#0B3D2E]">
              Log Employee Complaint / Grievance
            </h2>
            <p className="text-xs text-[#4A5D54] mt-0.5">
              Confidentially record staff complaints, disputes, or pay/roster queries.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const staff =
                  staffList.find((s) => s.id === grievStaffId) || staffList[0];
                if (!staff || !onAddGrievance || !grievDesc.trim()) return;
                onAddGrievance({
                  staffId: staff.id,
                  staffName: staff.name,
                  category: grievCategory,
                  priority: grievPriority,
                  description: grievDesc.trim(),
                  loggedBy: currentStaffName,
                });
                setGrievDesc('');
              }}
              className="mt-4 space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Employee
                </label>
                <select
                  value={grievStaffId}
                  onChange={(e) => setGrievStaffId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                >
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Category
                  </label>
                  <select
                    value={grievCategory}
                    onChange={(e) =>
                      setGrievCategory(e.target.value as StaffGrievance['category'])
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-xs text-[#0B3D2E]"
                  >
                    <option value="Workplace Conduct">Workplace Conduct</option>
                    <option value="Scheduling & Hours">Scheduling &amp; Hours</option>
                    <option value="Pay & Overtime Query">Pay &amp; Overtime Query</option>
                    <option value="Safety & Hygiene">Safety &amp; Hygiene</option>
                    <option value="Dispute / Harassment">Dispute / Harassment</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Priority
                  </label>
                  <select
                    value={grievPriority}
                    onChange={(e) =>
                      setGrievPriority(e.target.value as StaffGrievance['priority'])
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-xs text-[#0B3D2E]"
                  >
                    <option value="Standard">Standard</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Complaint / Grievance Details *
                </label>
                <textarea
                  rows={3}
                  maxLength={320}
                  value={grievDesc}
                  onChange={(e) => setGrievDesc(e.target.value)}
                  placeholder="Describe the issue raised by employee..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>
              <button
                type="submit"
                disabled={!onAddGrievance || !grievDesc.trim()}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] disabled:bg-[#D4C8AA] text-[#C9A227] text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Log Grievance
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D4C8AA]">
              <h2 className="text-base font-bold text-[#0B3D2E]">
                Employee Grievances &amp; Complaints ({grievances.length})
              </h2>
            </div>
            {grievances.length === 0 ? (
              <p className="p-6 text-xs text-[#4A5D54]">
                No employee complaints or grievances logged.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE8DA]">
                {grievances.map((g) => (
                  <div key={g.id} className="px-5 py-4 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-[#0B3D2E]">
                          {g.staffName}
                        </p>
                        <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#D4C8AA] font-semibold">
                          {g.category}
                        </span>
                        {g.priority === 'Urgent' && (
                          <span className="px-2 py-0.5 rounded bg-[#DC2626] text-white font-bold">
                            Urgent
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            g.status === 'Resolved'
                              ? 'bg-[#16A34A] text-white'
                              : g.status === 'Under Review'
                                ? 'bg-[#2563EB] text-white'
                                : 'bg-[#EA580C] text-white'
                          }`}
                        >
                          {g.status}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#4A5D54]">
                        Logged {new Date(g.createdAtIso).toLocaleDateString('en-ZA')} by{' '}
                        {g.loggedBy}
                      </span>
                    </div>
                    <p className="text-[#0B3D2E]">{g.description}</p>
                    {g.resolutionNotes && (
                      <p className="text-[#15803D] bg-[#E7EFE9] px-3 py-1.5 rounded-lg font-medium">
                        Resolution: {g.resolutionNotes}
                      </p>
                    )}
                    {onUpdateGrievance && g.status !== 'Resolved' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={grievResolutionDrafts[g.id] ?? ''}
                          onChange={(e) =>
                            setGrievResolutionDrafts((prev) => ({
                              ...prev,
                              [g.id]: e.target.value,
                            }))
                          }
                          placeholder="Resolution / action note..."
                          className="flex-1 min-w-[180px] min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] text-xs text-[#0B3D2E]"
                        />
                        {g.status === 'Open' && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateGrievance(
                                g.id,
                                'Under Review',
                                grievResolutionDrafts[g.id]
                              )
                            }
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-[#2563EB] text-white font-bold"
                          >
                            Under Review
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateGrievance(
                              g.id,
                              'Resolved',
                              grievResolutionDrafts[g.id] || 'Resolved by HR'
                            )
                          }
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] font-bold"
                        >
                          Mark Resolved
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 5: HR DISCIPLINARY WARNINGS (VERBAL / WRITTEN / FINAL) */}
      {subTab === 'warnings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-4 bg-white border border-[#D4C8AA] rounded-2xl p-5">
            <h2 className="text-base font-bold text-[#0B3D2E]">
              Issue Disciplinary Warning
            </h2>
            <p className="text-xs text-[#4A5D54] mt-0.5">
              Issue Verbal, Written, or Final warnings and record corrective action plan.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const staff =
                  staffList.find((s) => s.id === warnStaffId) || staffList[0];
                if (!staff || !onAddWarning || !warnReason.trim()) return;
                onAddWarning({
                  staffId: staff.id,
                  staffName: staff.name,
                  role: staff.role,
                  level: warnLevel,
                  reason: warnReason.trim(),
                  actionPlan: warnActionPlan.trim() || undefined,
                  issuedDate: warnDate,
                  expiryDate: warnExpiryDate || undefined,
                  issuedBy: currentStaffName,
                });
                setWarnReason('');
                setWarnActionPlan('');
              }}
              className="mt-4 space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Employee
                </label>
                <select
                  value={warnStaffId}
                  onChange={(e) => setWarnStaffId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                >
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Warning Level
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Verbal', 'Written', 'Final'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setWarnLevel(lvl)}
                      className={`min-h-[38px] rounded-xl text-xs font-bold border transition-colors ${
                        warnLevel === lvl
                          ? lvl === 'Final'
                            ? 'bg-[#DC2626] border-[#DC2626] text-white'
                            : lvl === 'Written'
                              ? 'bg-[#EA580C] border-[#EA580C] text-white'
                              : 'bg-[#C9A227] border-[#C9A227] text-[#0B3D2E]'
                          : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Reason / Incident *
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={warnReason}
                  onChange={(e) => setWarnReason(e.target.value)}
                  placeholder="e.g. Repeated late arrival / till variance..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Corrective Action Plan (optional)
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={warnActionPlan}
                  onChange={(e) => setWarnActionPlan(e.target.value)}
                  placeholder="e.g. Clock in 10 mins early for 30 days"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Issued Date
                  </label>
                  <input
                    type="date"
                    value={warnDate}
                    onChange={(e) => setWarnDate(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] text-xs text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Valid Until (optional)
                  </label>
                  <input
                    type="date"
                    value={warnExpiryDate}
                    onChange={(e) => setWarnExpiryDate(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] text-xs text-[#0B3D2E]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={!onAddWarning || !warnReason.trim()}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#B42318] hover:bg-[#991B1B] disabled:bg-[#D4C8AA] text-white text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <AlertOctagon className="w-4 h-4" />
                Issue {warnLevel} Warning
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D4C8AA]">
              <h2 className="text-base font-bold text-[#0B3D2E]">
                Disciplinary Warning Register ({warnings.length})
              </h2>
            </div>
            {warnings.length === 0 ? (
              <p className="p-6 text-xs text-[#4A5D54]">
                No disciplinary warnings issued.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE8DA]">
                {warnings.map((w) => (
                  <div
                    key={w.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-[#0B3D2E]">
                          {w.staffName}
                        </p>
                        <span className="text-[#4A5D54]">({w.role})</span>
                        <span
                          className={`px-2 py-0.5 rounded font-extrabold ${
                            w.level === 'Final'
                              ? 'bg-[#DC2626] text-white'
                              : w.level === 'Written'
                                ? 'bg-[#EA580C] text-white'
                                : 'bg-[#C9A227] text-[#0B3D2E]'
                          }`}
                        >
                          {w.level} Warning
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#D4C8AA] font-semibold">
                          {w.status}
                        </span>
                      </div>
                      <p className="text-[#0B3D2E] font-medium">{w.reason}</p>
                      <p className="text-[11px] text-[#4A5D54]">
                        Issued {w.issuedDate} by {w.issuedBy}
                        {w.expiryDate ? ` · Expires ${w.expiryDate}` : ''}
                        {w.actionPlan ? ` · Action: ${w.actionPlan}` : ''}
                      </p>
                    </div>
                    {onUpdateWarningStatus && w.status === 'Active' && (
                      <button
                        type="button"
                        onClick={() => onUpdateWarningStatus(w.id, 'Acknowledged')}
                        className="min-h-[34px] px-3 py-1 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold shrink-0"
                      >
                        Mark Acknowledged
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 5B: CUSTOMER FEEDBACK & HR EMPLOYEE PROGRESS */}
      {subTab === 'feedback' && (
        <div className="space-y-6">
          <section className="bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D4C8AA] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#0B3D2E] flex items-center gap-2">
                  <Star className="w-4 h-4 fill-[#C9A227] text-[#C9A227]" />
                  Employee Service Progress &amp; Guest Ratings
                </h2>
                <p className="text-xs text-[#4A5D54]">
                  Tracks average 1–5★ Service &amp; Food ratings per staff member. Low ratings can be escalated directly to Warnings or Complaints.
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-[#0B3D2E] bg-[#FAF4E6] border border-[#C9A227] px-3 py-1.5 rounded-xl">
                {feedbackEntries.length} total reviews
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAF4E6] border-b border-[#D4C8AA] text-[11px] font-bold uppercase text-[#4A5D54]">
                    <th className="py-2.5 px-4">Staff Member</th>
                    <th className="py-2.5 px-3 text-right">Reviews</th>
                    <th className="py-2.5 px-3 text-right">Avg Service ★</th>
                    <th className="py-2.5 px-3 text-right">Avg Food ★</th>
                    <th className="py-2.5 px-3 text-right">Compliments (4–5★)</th>
                    <th className="py-2.5 px-3 text-right">Complaints (1–2★)</th>
                    <th className="py-2.5 px-4 text-right">HR Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DA]">
                  {staffList.map((s) => {
                    const matched = feedbackEntries.filter(
                      (f) =>
                        f.staffId === s.id ||
                        f.staffName.trim().toLowerCase() === s.name.trim().toLowerCase()
                    );
                    const count = matched.length;
                    const avgSvc =
                      count > 0
                        ? matched.reduce((sum, f) => sum + f.serviceRating, 0) / count
                        : 0;
                    const avgFood =
                      count > 0
                        ? matched.reduce((sum, f) => sum + f.foodRating, 0) / count
                        : 0;
                    const good = matched.filter(
                      (f) => f.serviceRating >= 4 && f.foodRating >= 4
                    ).length;
                    const low = matched.filter(
                      (f) => f.serviceRating <= 2 || f.foodRating <= 2
                    ).length;

                    return (
                      <tr key={s.id} className="hover:bg-[#FAF4E6]">
                        <td className="py-2.5 px-4 font-bold text-[#0B3D2E]">
                          {s.name}{' '}
                          <span className="font-normal text-[#4A5D54]">({s.role})</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">{count}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#0B3D2E]">
                          {count > 0 ? `${avgSvc.toFixed(1)} ★` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {count > 0 ? `${avgFood.toFixed(1)} ★` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#16A34A]">
                          {good}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#B42318]">
                          {low}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setWarnStaffId(s.id);
                                setWarnReason(
                                  `Guest feedback follow-up (${avgSvc.toFixed(1)}★ service)`
                                );
                                setSubTab('warnings');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#F5EEDD] hover:bg-[#C9A227] border border-[#D4C8AA] text-[#0B3D2E] font-bold"
                            >
                              Issue Warning
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setGrievStaffId(s.id);
                                setGrievDesc(
                                  `HR service review from guest feedback (${count} reviews)`
                                );
                                setSubTab('grievances');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white border border-[#D4C8AA] hover:border-[#0B3D2E] text-[#0B3D2E] font-bold"
                            >
                              Log Complaint
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* HR Staff Tips Report (Separate from Wages & Store Sales) */}
          {(() => {
            const activeOrders = orders.filter((o) => o.status !== 'Voided');
            const todayKey = new Date().toDateString();
            const todayOrders = activeOrders.filter(
              (o) => new Date(o.createdAtIso).toDateString() === todayKey
            );
            const todayTipSummary = summarizeSalesAndTips(todayOrders);
            const totalTipSummary = summarizeSalesAndTips(activeOrders);

            return (
              <section className="bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#D4C8AA] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#0B3D2E] flex items-center gap-2">
                      <HeartHandshake className="w-4 h-4 text-[#C9A227]" />
                      HR Staff Tips Report (Separate from Payroll &amp; Store Sales)
                    </h3>
                    <p className="text-xs text-[#4A5D54]">
                      Daily and cumulative gratuities allocated per server by Cash, Card, QR, Bar, Room &amp; Split
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span className="px-3 py-1 rounded-xl bg-[#FAF4E6] border border-[#C9A227] font-bold text-[#0B3D2E]">
                      Today Tips: {formatRand(todayTipSummary.totalTips)}
                    </span>
                    <span className="px-3 py-1 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold">
                      All Recorded: {formatRand(totalTipSummary.totalTips)}
                    </span>
                  </div>
                </div>

                <div className="p-4 grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs border-b border-[#EFE8DA] bg-[#FAF4E6]">
                  {TIP_CATEGORY_OPTIONS.map((opt) => (
                    <div
                      key={opt.id}
                      className="p-2.5 rounded-xl bg-white border border-[#D4C8AA]"
                    >
                      <span className="text-[10px] font-semibold text-[#4A5D54] block">
                        Today {opt.label}
                      </span>
                      <span className="font-mono font-extrabold text-[#0B3D2E]">
                        {formatRand(todayTipSummary.byCategory[opt.id])}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#FAF4E6] border-b border-[#D4C8AA] text-[11px] font-bold uppercase text-[#4A5D54]">
                        <th className="py-2.5 px-4">Staff Member</th>
                        <th className="py-2.5 px-3 text-right">Today Tips</th>
                        <th className="py-2.5 px-3 text-right">All Tips</th>
                        <th className="py-2.5 px-3 text-right">Cash</th>
                        <th className="py-2.5 px-3 text-right">Card</th>
                        <th className="py-2.5 px-3 text-right">QR</th>
                        <th className="py-2.5 px-4 text-right">Bar / Room / Split</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE8DA]">
                      {staffList.map((s) => {
                        const todayRow = todayTipSummary.byServer.find(
                          (r) => r.serverName.trim().toLowerCase() === s.name.trim().toLowerCase()
                        );
                        const allRow = totalTipSummary.byServer.find(
                          (r) => r.serverName.trim().toLowerCase() === s.name.trim().toLowerCase()
                        );
                        const otherTotal = allRow
                          ? allRow.byCategory.bar + allRow.byCategory.room + allRow.byCategory.split
                          : 0;
                        return (
                          <tr key={`hr-tip-${s.id}`} className="hover:bg-[#FAF4E6]">
                            <td className="py-2.5 px-4 font-bold text-[#0B3D2E]">
                              {s.name} <span className="font-normal text-[#4A5D54]">({s.role})</span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-[#16A34A]">
                              {formatRand(todayRow?.totalTips ?? 0)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-[#0B3D2E]">
                              {formatRand(allRow?.totalTips ?? 0)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">
                              {formatRand(allRow?.byCategory.cash ?? 0)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">
                              {formatRand(allRow?.byCategory.card ?? 0)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">
                              {formatRand(allRow?.byCategory.qr ?? 0)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono">
                              {formatRand(otherTotal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })()}

          <section className="bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D4C8AA]">
              <h3 className="text-sm font-bold text-[#0B3D2E]">
                Customer Feedback &amp; Guest Comments Log
              </h3>
            </div>
            {feedbackEntries.length === 0 ? (
              <p className="p-6 text-xs text-[#4A5D54]">
                No customer ratings recorded yet. Ratings submitted after payment appear here automatically.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE8DA]">
                {feedbackEntries.map((fb) => {
                  const matchedMember = staffList.find(
                    (s) =>
                      s.id === fb.staffId ||
                      s.name.trim().toLowerCase() === fb.staffName.trim().toLowerCase()
                  );
                  return (
                    <div
                      key={fb.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-[#0B3D2E]">
                            #{fb.orderNumber}
                          </span>
                          <span className="font-bold text-[#0B3D2E]">
                            {fb.staffName}
                          </span>
                          <span className="text-[#4A5D54]">· {fb.tableOrCustomer}</span>
                          <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#C9A227] font-mono font-bold">
                            Service {fb.serviceRating}★
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#D4C8AA] font-mono font-bold">
                            Food {fb.foodRating}★
                          </span>
                        </div>
                        <p className="text-[#111A16]">{fb.comment}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (matchedMember) setWarnStaffId(matchedMember.id);
                            setWarnReason(
                              `Order #${fb.orderNumber} (${fb.serviceRating}★ Service): ${fb.comment}`
                            );
                            setSubTab('warnings');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#B42318] text-white font-bold"
                        >
                          Warn Staff
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (matchedMember) setGrievStaffId(matchedMember.id);
                            setGrievDesc(
                              `Guest feedback Order #${fb.orderNumber}: ${fb.comment}`
                            );
                            setSubTab('grievances');
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-[#D4C8AA] bg-[#FAF4E6] text-[#0B3D2E] font-bold"
                        >
                          Log Complaint
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 6: HR PAYROLL & PAYROLL HOURS SUMMARY */}
      {subTab === 'payroll' && (
        <div className="space-y-6">
          {/* Payroll Hours Summary across all staff */}
          <section className="bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D4C8AA] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#0B3D2E]">
                  Payroll Hours Summary (Clock + Roster + Overtime)
                </h2>
                <p className="text-xs text-[#4A5D54]">
                  Load regular and 1.5x overtime hours directly into the payslip calculator below.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAF4E6] border-b border-[#D4C8AA] text-[11px] font-bold uppercase text-[#4A5D54]">
                    <th className="py-2.5 px-4">Staff Member</th>
                    <th className="py-2.5 px-3 text-right">Clock Hrs</th>
                    <th className="py-2.5 px-3 text-right">Roster Hrs</th>
                    <th className="py-2.5 px-3 text-right">Overtime (1.5x)</th>
                    <th className="py-2.5 px-3 text-right">Rate / Hr</th>
                    <th className="py-2.5 px-3 text-right">Est. Gross</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DA]">
                  {staffList.map((s) => {
                    const clkHrs = getStaffHours(s.id, clockEntries);
                    const rosterHrs =
                      Math.round(
                        rosterShifts
                          .filter((sh) => sh.staffId === s.id)
                          .reduce((sum, sh) => sum + sh.scheduledHours, 0) * 10
                      ) / 10;
                    const otHrs = getStaffOvertimeHours(s.id, clockEntries, rosterShifts);
                    const regHrs = Math.max(clkHrs, rosterHrs);
                    const activeContract = contracts.find((c) => c.staffId === s.id);
                    const rate = activeContract?.hourlyRate ?? 65;
                    const estGross = Math.round((regHrs * rate + otHrs * rate * 1.5) * 100) / 100;
                    return (
                      <tr key={s.id} className="hover:bg-[#FAF4E6]">
                        <td className="py-2.5 px-4 font-bold text-[#0B3D2E]">
                          {s.name}{' '}
                          <span className="font-normal text-[#4A5D54]">({s.role})</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">{clkHrs.toFixed(1)}h</td>
                        <td className="py-2.5 px-3 text-right font-mono">{rosterHrs.toFixed(1)}h</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#EA580C]">
                          {otHrs.toFixed(1)}h
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatRand(rate)}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#0B3D2E]">
                          {formatRand(estGross)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setPayrollStaffId(s.id);
                              setPayrollHours(String(regHrs));
                              setPayrollOvertimeHours(String(otHrs));
                              setPayrollRate(String(rate));
                            }}
                            className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-[11px] font-bold"
                          >
                            Load Hours
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-4 bg-white border border-[#D4C8AA] rounded-2xl p-5">
            <h2 className="text-base font-bold text-[#0B3D2E]">
              Calculate Staff Payslip
            </h2>
            <p className="text-xs text-[#4A5D54] mt-0.5">
              Generate payroll in Rand from regular hours, 1.5x overtime &amp; hourly rate.
            </p>
            <form onSubmit={handlePayrollSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Pay Period
                </label>
                <input
                  type="text"
                  value={payrollPeriod}
                  onChange={(e) => setPayrollPeriod(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Staff Member
                </label>
                <select
                  value={payrollStaffId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setPayrollStaffId(id);
                    const c = contracts.find((item) => item.staffId === id);
                    if (c) setPayrollRate(String(c.hourlyRate));
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                >
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0B3D2E] mb-1">
                    Hours
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={payrollHours}
                    onChange={(e) => setPayrollHours(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] font-mono text-xs text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0B3D2E] mb-1">
                    Overtime
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={payrollOvertimeHours}
                    onChange={(e) => setPayrollOvertimeHours(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] font-mono text-xs text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0B3D2E] mb-1">
                    Rate (R)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={payrollRate}
                    onChange={(e) => setPayrollRate(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] font-mono text-xs text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0B3D2E] mb-1">
                    Deductions
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={payrollDeductions}
                    onChange={(e) => setPayrollDeductions(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D4C8AA] font-mono text-xs text-[#0B3D2E]"
                  />
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-xs flex items-center justify-between">
                <span className="font-semibold text-[#4A5D54]">Net Pay Preview:</span>
                <span className="font-mono font-bold text-[#0B3D2E]">
                  {formatRand(
                    Math.max(
                      0,
                      ((Number(payrollHours) || 0) +
                        (Number(payrollOvertimeHours) || 0) * 1.5) *
                        (Number(payrollRate) || 0) -
                        (Number(payrollDeductions) || 0)
                    )
                  )}
                </span>
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Add to Payroll Run
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D4C8AA] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B3D2E]">
                Payroll Register ({payrollRecords.length})
              </h2>
              <span className="font-mono text-sm font-bold text-[#0B3D2E]">
                Total: {formatRand(totalPayrollNet)}
              </span>
            </div>
            {payrollRecords.length === 0 ? (
              <p className="p-6 text-xs text-[#4A5D54]">
                No payroll entries yet. Calculate a staff payslip on the left.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE8DA]">
                {payrollRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-[#0B3D2E]">
                          {rec.staffName}
                        </p>
                        <span className="text-[#4A5D54]">({rec.role})</span>
                        <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#D4C8AA] font-semibold">
                          {rec.periodLabel}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            rec.status === 'Paid'
                              ? 'bg-[#16A34A] text-white'
                              : 'bg-[#FBF3D5] text-[#785A18]'
                          }`}
                        >
                          {rec.status}
                        </span>
                      </div>
                      <p className="text-[#4A5D54] mt-1 font-mono">
                        {rec.hoursWorked}h
                        {(rec.overtimeHours ?? 0) > 0 ? ` + ${rec.overtimeHours}h OT (1.5x)` : ''}{' '}
                        × {formatRand(rec.hourlyRate)} = Gross{' '}
                        {formatRand(rec.grossPay)} − Deductions{' '}
                        {formatRand(rec.deductions)} → Net{' '}
                        <strong className="text-[#0B3D2E]">
                          {formatRand(rec.netPay)}
                        </strong>
                      </p>
                    </div>
                    {rec.status === 'Draft' && (
                      <button
                        type="button"
                        onClick={() => onMarkPayrollPaid(rec.id)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold shrink-0"
                      >
                        Mark Paid
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
          </div>
        </div>
      )}

      {/* Edit Staff & Tick Permissions Modal (Admin Only) */}
      {editingMember && canManageUsers && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-staff-heading"
        >
          <div className="bg-white border border-[#D4C8AA] rounded-2xl max-w-2xl w-full shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 bg-[#0B3D2E] border-b border-[#072A1F] flex items-center justify-between shrink-0">
              <h2
                id="edit-staff-heading"
                className="text-base font-bold text-[#C9A227]"
              >
                Edit User · {editingMember.name}
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setEditingMember(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:bg-[#072A1F]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="edit-staff-name"
                    className="block text-xs font-semibold text-[#0B3D2E] mb-1"
                  >
                    Username *
                  </label>
                  <input
                    id="edit-staff-name"
                    type="text"
                    maxLength={60}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-staff-title"
                    className="block text-xs font-semibold text-[#0B3D2E] mb-1"
                  >
                    Title / Note
                  </label>
                  <input
                    id="edit-staff-title"
                    type="text"
                    maxLength={60}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="edit-staff-role"
                    className="block text-xs font-semibold text-[#0B3D2E] mb-1"
                  >
                    Role
                  </label>
                  <select
                    id="edit-staff-role"
                    value={editRole}
                    disabled={editingMember.id === currentStaffId || editingMember.role === 'Admin'}
                    onChange={(e) => {
                      const nextRole = e.target.value as StaffRole;
                      setEditRole(nextRole);
                      setEditPermissions([...ROLE_DEFAULT_PERMISSIONS[nextRole]]);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E] disabled:bg-[#F5EEDD]"
                  >
                    {ROLES.filter((r) => r !== 'Admin' || editingMember.role === 'Admin').map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-staff-pin"
                    className="block text-xs font-semibold text-[#0B3D2E] mb-1"
                  >
                    Change 4-Digit PIN (optional)
                  </label>
                  <input
                    id="edit-staff-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={editPin}
                    onChange={(e) =>
                      setEditPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="Leave blank to keep PIN"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] font-mono text-sm text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
                  />
                </div>
              </div>

              {/* Permissions locked to Developer Console */}
              <div className="p-3 rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] text-xs text-[#4A5D54]">
                Department permissions can only be changed by the Developer.
              </div>
              {false && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0B3D2E]">
                    Tick Department Permissions ({editPermissions.length} selected)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditPermissions([...ROLE_DEFAULT_PERMISSIONS[editRole]])
                    }
                    className="text-[11px] font-bold text-[#9F7C17] hover:underline"
                  >
                    Apply {editRole} Defaults
                  </button>
                </div>

                <div className="max-h-[260px] overflow-y-auto rounded-xl border border-[#D4C8AA] bg-[#FAF4E6] p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {permissionGroups.map(([groupName, items]) => (
                    <div key={groupName} className="space-y-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#4A5D54]">
                        {groupName}
                      </p>
                      {items.map((perm) => {
                        const checked = editPermissions.includes(perm.key);
                        return (
                          <label
                            key={perm.key}
                            className="flex items-start gap-2 text-xs text-[#0B3D2E] cursor-pointer hover:bg-white/70 rounded-lg px-1.5 py-1"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                togglePermission(
                                  editPermissions,
                                  setEditPermissions,
                                  perm.key
                                )
                              }
                              className="mt-0.5 w-4 h-4 accent-[#0B3D2E] rounded"
                            />
                            <span className="leading-tight font-medium">
                              {perm.label}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
              )}

              {editError && (
                <p className="text-xs font-semibold text-red-700">{editError}</p>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl border border-[#D4C8AA] bg-white hover:bg-[#F5EEDD] text-[#0B3D2E] text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-bold"
                >
                  Save User Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
