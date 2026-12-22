import {
  CashUpAmounts,
  CashUpDepartment,
  PosOrder,
  StaffMember,
  StaffRole,
} from '../types/pos';
import { getOrderSalesExclTip } from './settlementUtils';

export type ShiftPresetId = 'morning' | 'afternoon' | 'night' | 'custom';

export const SHIFT_PRESETS: Array<{
  id: ShiftPresetId;
  label: string;
  startTime: string;
  endTime: string;
}> = [
  { id: 'morning', label: 'Morning Shift', startTime: '06:00', endTime: '14:00' },
  { id: 'afternoon', label: 'Afternoon Shift', startTime: '14:00', endTime: '22:00' },
  { id: 'night', label: 'Night / Close Shift', startTime: '22:00', endTime: '06:00' },
  { id: 'custom', label: 'Custom Time', startTime: '08:00', endTime: '17:00' },
];

export const CASH_UP_DEPT_META: Record<
  CashUpDepartment,
  {
    id: CashUpDepartment;
    label: string;
    departmentName: string;
    role: StaffRole;
    keywords: string[];
  }
> = {
  cashier: {
    id: 'cashier',
    label: 'Cashier Till',
    departmentName: 'Cashier',
    role: 'Cashier',
    keywords: ['cashier', 'till', 'front'],
  },
  waiter: {
    id: 'waiter',
    label: 'Waiter Station',
    departmentName: 'Waiter',
    role: 'Waiter',
    keywords: ['waiter', 'floor', 'dining', 'table'],
  },
  barman: {
    id: 'barman',
    label: 'Barman Counter',
    departmentName: 'Barman',
    role: 'Barman',
    keywords: ['bar', 'barman', 'drink'],
  },
  rooms: {
    id: 'rooms',
    label: 'Reception & BNB Rooms',
    departmentName: 'Reception',
    role: 'Reception',
    keywords: ['reception', 'room', 'bnb', 'front desk'],
  },
  gate: {
    id: 'gate',
    label: 'Gate & Entrance',
    departmentName: 'Gate',
    role: 'Gate',
    keywords: ['gate', 'entrance', 'security', 'door'],
  },
};

export const ADD_STAFF_ROLES: StaffRole[] = [
  'Manager',
  'Supervisor',
  'Cashier',
  'Waiter',
  'Barman',
  'Reception',
  'Gate',
  'Kitchen',
];

export const DEPARTMENT_OPTIONS = [
  'Cashier',
  'Waiter',
  'Barman',
  'Reception',
  'Gate',
  'Kitchen',
  'Management',
  'Supervision',
];

export function defaultDepartmentForRole(role: StaffRole): string {
  switch (role) {
    case 'Manager':
    case 'Admin':
      return 'Management';
    case 'Supervisor':
      return 'Supervision';
    case 'Reception':
      return 'Reception';
    case 'Gate':
      return 'Gate';
    case 'Barman':
      return 'Barman';
    case 'Waiter':
      return 'Waiter';
    case 'Kitchen':
    case 'Chef':
      return 'Kitchen';
    default:
      return 'Cashier';
  }
}

export function toLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isOrderOnDate(order: PosOrder, businessDate: string): boolean {
  if (!businessDate) return true;
  const d = new Date(order.createdAtIso);
  if (!Number.isFinite(d.getTime())) return false;
  return toLocalDateKey(d) === businessDate;
}

export function parseTimeToMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!match) return 0;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

export function isTimeWithinRange(
  date: Date,
  startHHMM: string,
  endHHMM: string
): boolean {
  const startMin = parseTimeToMinutes(startHHMM);
  const endMin = parseTimeToMinutes(endHHMM);
  if (startMin === 0 && endMin >= 23 * 60 + 59) return true;
  if (startMin === endMin) return true;
  const curMin = date.getHours() * 60 + date.getMinutes();
  if (startMin < endMin) {
    return curMin >= startMin && curMin <= endMin;
  }
  // Overnight shift (e.g. 22:00 – 06:00)
  return curMin >= startMin || curMin <= endMin;
}

export function filterStaffForDepartment(
  staffList: StaffMember[],
  dept: CashUpDepartment,
  includeInactive = false
): StaffMember[] {
  const meta = CASH_UP_DEPT_META[dept];
  return staffList.filter((s) => {
    if (!includeInactive && !s.active) return false;
    if (s.role === meta.role) return true;
    const deptText = (s.department || '').trim().toLowerCase();
    if (deptText && meta.keywords.some((k) => deptText.includes(k))) {
      return s.role !== 'Admin' && s.role !== 'Manager' && s.role !== 'Supervisor';
    }
    return false;
  });
}

export function filterSupervisors(staffList: StaffMember[]): StaffMember[] {
  return staffList.filter((s) => s.active && s.role === 'Supervisor');
}

export function filterManagers(staffList: StaffMember[]): StaffMember[] {
  return staffList.filter((s) => s.active && s.role === 'Manager');
}

export function computeExpectedFromOrders(orders: PosOrder[]): CashUpAmounts {
  let cash = 0;
  let card = 0;
  let eft = 0;
  let room = 0;
  let tips = 0;

  for (const ord of orders) {
    if (ord.status === 'Voided') continue;
    const tipAmt = Math.max(0, ord.tipAmount || 0);
    tips += tipAmt;

    // For open unpaid tabs, don't double-count as collected tender yet
    if (ord.isOpenTab && !ord.tabSettled) {
      continue;
    }

    const salesAmt = getOrderSalesExclTip(ord);
    if (ord.paymentMethod === 'Cash') {
      cash += salesAmt;
    } else if (ord.paymentMethod === 'Card') {
      card += salesAmt;
    } else if (ord.paymentMethod === 'EFT' || ord.paymentMethod === 'SnapScan') {
      eft += salesAmt;
    } else if (ord.paymentMethod === 'Room Folio') {
      room += salesAmt;
    } else if (ord.paymentMethod === 'Split') {
      if (ord.splitEntries && ord.splitEntries.length > 0) {
        ord.splitEntries.forEach((sp) => {
          if (!sp.paid) return;
          const spAmt = Math.max(0, sp.amount || 0);
          if (sp.method === 'Cash') cash += spAmt;
          else if (sp.method === 'Card') card += spAmt;
          else if (sp.method === 'EFT') eft += spAmt;
          else if (sp.method === 'Room Folio') room += spAmt;
          else if (sp.method === 'Card+Cash') {
            cash += spAmt / 2;
            card += spAmt / 2;
          } else if (sp.method === 'Deposit') {
            eft += spAmt;
          }
        });
      } else {
        const cashPart = Math.max(0, ord.splitCashAmount ?? salesAmt / 2);
        const cardPart = Math.max(0, ord.splitCardAmount ?? Math.max(0, salesAmt - cashPart));
        cash += cashPart;
        card += cardPart;
      }
    } else if (ord.paymentMethod === 'Tab') {
      // Settled tab without explicit tender defaults to Card unless split recorded
      const cashPart = Math.max(0, ord.splitCashAmount || 0);
      const cardPart = Math.max(0, ord.splitCardAmount || 0);
      if (cashPart > 0 || cardPart > 0) {
        cash += cashPart;
        card += cardPart;
      } else {
        card += salesAmt;
      }
    }
  }

  return {
    cash: Number(cash.toFixed(2)),
    card: Number(card.toFixed(2)),
    eft: Number(eft.toFixed(2)),
    room: Number(room.toFixed(2)),
    tips: Number(tips.toFixed(2)),
  };
}

export function computeDifferences(
  expected: CashUpAmounts,
  counted: CashUpAmounts,
  payouts = 0
): CashUpAmounts & { total: number } {
  // Cash expected drawer accounts for payouts taken from drawer
  const expectedNetCash = Number((expected.cash - payouts).toFixed(2));
  const cash = Number((counted.cash - expectedNetCash).toFixed(2));
  const card = Number((counted.card - expected.card).toFixed(2));
  const eft = Number((counted.eft - expected.eft).toFixed(2));
  const room = Number((counted.room - expected.room).toFixed(2));
  const tips = Number((counted.tips - expected.tips).toFixed(2));
  const total = Number((cash + card + eft + room + tips).toFixed(2));
  return { cash, card, eft, room, tips, total };
}

export function orderMatchesStaffName(order: PosOrder, staffName: string): boolean {
  const target = staffName.trim().toLowerCase();
  if (!target) return false;
  const candidates = [order.waiterName, order.cashierName, order.tipRecipient]
    .filter(Boolean)
    .map((v) => String(v).trim().toLowerCase());
  return candidates.some((c) => c === target || c.includes(target) || target.includes(c));
}

export function inferOrderDepartment(
  order: PosOrder,
  staffList: StaffMember[]
): CashUpDepartment {
  // 1. Explicit Room Service / Room Folio always belongs to Reception & Rooms
  if (order.orderType === 'Room Service' || order.paymentMethod === 'Room Folio') {
    return 'rooms';
  }

  // 2. Match order staff name against real staffList role/department
  const nameCandidates = [order.waiterName, order.cashierName, order.tipRecipient]
    .filter(Boolean)
    .map((v) => String(v).trim().toLowerCase());

  for (const cand of nameCandidates) {
    const matched = staffList.find((s) => s.name.trim().toLowerCase() === cand);
    if (matched) {
      if (matched.role === 'Barman') return 'barman';
      if (matched.role === 'Waiter') return 'waiter';
      if (matched.role === 'Reception') return 'rooms';
      if (matched.role === 'Gate') return 'gate';
      if (matched.role === 'Cashier') return 'cashier';
      const d = (matched.department || '').toLowerCase();
      if (d.includes('bar')) return 'barman';
      if (d.includes('waiter') || d.includes('floor')) return 'waiter';
      if (d.includes('recep') || d.includes('room') || d.includes('bnb')) return 'rooms';
      if (d.includes('gate') || d.includes('entrance')) return 'gate';
    }
  }

  // 3. Fallback by order channel / source
  if (order.orderType === 'Dine-In' || order.orderType === 'Patio') {
    if (order.waiterName && !order.cashierName) return 'waiter';
    if (order.waiterName) return 'waiter';
  }
  return 'cashier';
}

export function formatDiffLabel(diff: number): {
  text: string;
  colorClass: string;
  status: 'Balanced' | 'Over' | 'Short';
} {
  if (Math.abs(diff) < 0.01) {
    return { text: 'Balanced (R0.00)', colorClass: 'text-[#16A34A]', status: 'Balanced' };
  }
  if (diff > 0) {
    return {
      text: `Over +R${diff.toFixed(2)}`,
      colorClass: 'text-blue-700',
      status: 'Over',
    };
  }
  return {
    text: `Short -R${Math.abs(diff).toFixed(2)}`,
    colorClass: 'text-red-700',
    status: 'Short',
  };
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCsvFile(filename: string, rows: Array<Array<string | number>>) {
  const csv = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
