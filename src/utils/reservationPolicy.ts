import {
  DepositCalculationMode,
  ReservationPolicyConfig,
  ReservationPolicySnapshot,
  ReservationSpecialRule,
  RestaurantTable,
  TableBooking,
} from '../types/pos';
import { parseTimeToMinutes } from './bookingUtils';
import { persistKeyEverywhere } from './offlineDb';

export const RESERVATION_POLICY_STORAGE_KEY = 'nps_reservation_policy_v1';

export const DEFAULT_RESERVATION_POLICY: ReservationPolicyConfig = {
  defaultDepositMode: 'per_person',
  defaultDepositAmount: 50,
  defaultDepositCompulsory: false,
  vipAreaKeywords: ['vip', 'booth'],
  vipDepositMode: 'fixed_per_table',
  vipDepositAmount: 250,
  vipDepositCompulsory: true,
  depositCoverageText:
    'Your reservation deposit secures your table and is deducted from your final restaurant bill on arrival.',
  refundability: 'partially_refundable',
  partialRefundPercent: 50,
  cancellationDeadlineHours: 24,
  noShowPolicyText:
    'Tables are held for the grace period after your booking time. Late arrivals must contact the restaurant; no-shows forfeit the deposit unless management approves otherwise.',
  gracePeriodMinutes: 15,
  bookingDurationMinutes: 120,
  cleaningBufferMinutes: 15,
  holdTimeoutMinutes: 15,
  openingTime: '09:00',
  closingTime: '22:00',
  slotIntervalMinutes: 30,
  maxOnlinePartySize: 10,
  allowCustomerTableSelection: true,
  reminderHoursBefore: 3,
  specialRules: [],
  updatedAtIso: new Date().toISOString(),
  updatedBy: 'Default Configuration',
};

export function readReservationPolicy(): ReservationPolicyConfig {
  try {
    const raw = localStorage.getItem(RESERVATION_POLICY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RESERVATION_POLICY };
    const parsed = JSON.parse(raw) as Partial<ReservationPolicyConfig>;
    return {
      ...DEFAULT_RESERVATION_POLICY,
      ...parsed,
      vipAreaKeywords: Array.isArray(parsed.vipAreaKeywords)
        ? parsed.vipAreaKeywords.filter((k) => typeof k === 'string' && k.trim())
        : DEFAULT_RESERVATION_POLICY.vipAreaKeywords,
      specialRules: Array.isArray(parsed.specialRules) ? parsed.specialRules : [],
    };
  } catch {
    return { ...DEFAULT_RESERVATION_POLICY };
  }
}

export function saveReservationPolicy(policy: ReservationPolicyConfig): void {
  persistKeyEverywhere(RESERVATION_POLICY_STORAGE_KEY, policy);
}

export function generateReservationReference(): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `NPS-${y}${m}${d}-${rand}`;
}

export function isVipTableByPolicy(
  table: RestaurantTable,
  policy: ReservationPolicyConfig
): boolean {
  const haystack = `${table.area} ${table.tableNumber} ${table.locationNote || ''}`.toLowerCase();
  return policy.vipAreaKeywords.some((kw) => {
    const clean = kw.trim().toLowerCase();
    return clean.length > 0 && haystack.includes(clean);
  });
}

export function findMatchingSpecialRule(
  date: string,
  time: string,
  policy: ReservationPolicyConfig
): ReservationSpecialRule | null {
  const cleanDate = date.trim();
  const targetMins = parseTimeToMinutes(time);
  const matches = policy.specialRules.filter((rule) => {
    if (rule.date.trim() !== cleanDate) return false;
    if (rule.startTime && rule.endTime && targetMins !== null) {
      const start = parseTimeToMinutes(rule.startTime);
      const end = parseTimeToMinutes(rule.endTime);
      if (start !== null && end !== null) {
        return targetMins >= start && targetMins <= end;
      }
    }
    return true;
  });
  return matches[0] ?? null;
}

export interface DepositCalculationResult {
  depositRequired: number;
  compulsory: boolean;
  blockedByEvent: boolean;
  blockedReason?: string;
  snapshot: ReservationPolicySnapshot;
}

function computeRawAmount(
  mode: DepositCalculationMode,
  unitAmount: number,
  partySize: number
): number {
  const safeUnit = Math.max(0, Number(unitAmount) || 0);
  const safeGuests = Math.max(1, Math.floor(Number(partySize) || 1));
  if (mode === 'none') return 0;
  if (mode === 'per_person') return Number((safeUnit * safeGuests).toFixed(2));
  return Number(safeUnit.toFixed(2));
}

export function calculateReservationDeposit(params: {
  table: RestaurantTable;
  date: string;
  time: string;
  partySize: number;
  policy: ReservationPolicyConfig;
}): DepositCalculationResult {
  const { table, date, time, partySize, policy } = params;
  const vip = isVipTableByPolicy(table, policy);
  const special = findMatchingSpecialRule(date, time, policy);

  if (special?.blockOnlineBookings) {
    return {
      depositRequired: 0,
      compulsory: false,
      blockedByEvent: true,
      blockedReason:
        special.notes ||
        `Online bookings are paused for "${special.label}" on ${special.date}. Please contact management.`,
      snapshot: {
        ruleLabel: special.label,
        depositMode: special.depositMode,
        unitAmount: special.depositAmount,
        compulsory: special.compulsory,
        refundability: policy.refundability,
        partialRefundPercent: policy.partialRefundPercent,
        cancellationDeadlineHours: policy.cancellationDeadlineHours,
        noShowPolicyText: policy.noShowPolicyText,
        coverageText: policy.depositCoverageText,
        gracePeriodMinutes: policy.gracePeriodMinutes,
        isVipTable: vip,
      },
    };
  }

  let ruleLabel = 'Standard Table';
  let mode: DepositCalculationMode = policy.defaultDepositMode;
  let unitAmount = policy.defaultDepositAmount;
  let compulsory = policy.defaultDepositCompulsory;

  if (special) {
    ruleLabel = `${special.label} (${special.category.replace('_', ' ')})`;
    mode = special.depositMode;
    unitAmount = special.depositAmount;
    compulsory = special.compulsory;
  } else if (vip) {
    ruleLabel = `VIP / Booth Area (${table.area})`;
    mode = policy.vipDepositMode;
    unitAmount = policy.vipDepositAmount;
    compulsory = policy.vipDepositCompulsory;
  }

  const depositRequired = computeRawAmount(mode, unitAmount, partySize);
  return {
    depositRequired,
    compulsory: compulsory && depositRequired > 0,
    blockedByEvent: false,
    snapshot: {
      ruleLabel,
      depositMode: mode,
      unitAmount,
      compulsory: compulsory && depositRequired > 0,
      refundability: policy.refundability,
      partialRefundPercent: policy.partialRefundPercent,
      cancellationDeadlineHours: policy.cancellationDeadlineHours,
      noShowPolicyText: policy.noShowPolicyText,
      coverageText: policy.depositCoverageText,
      gracePeriodMinutes: policy.gracePeriodMinutes,
      isVipTable: vip,
    },
  };
}

export function generateAvailableTimeSlots(policy: ReservationPolicyConfig): string[] {
  const openMins = parseTimeToMinutes(policy.openingTime) ?? 9 * 60;
  const closeMins = parseTimeToMinutes(policy.closingTime) ?? 22 * 60;
  const interval = Math.max(15, Math.min(120, Math.floor(policy.slotIntervalMinutes || 30)));
  const lastSeating = Math.max(openMins, closeMins - 60);
  const slots: string[] = [];
  for (let m = openMins; m <= lastSeating; m += interval) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    slots.push(`${hh}:${mm}`);
  }
  return slots;
}

export function computeRefundEligibility(booking: TableBooking, now = new Date()): {
  beforeDeadline: boolean;
  eligibleRefundAmount: number;
  decision: 'full_refund' | 'partial_refund' | 'forfeited';
  explanation: string;
} {
  const paid = Math.max(0, Number(booking.depositPaid ?? 0));
  const snap = booking.depositPolicySnapshot;
  if (paid <= 0) {
    return {
      beforeDeadline: true,
      eligibleRefundAmount: 0,
      decision: 'forfeited',
      explanation: 'No deposit paid on this reservation.',
    };
  }
  const refundability = snap?.refundability ?? 'partially_refundable';
  const deadlineHours = snap?.cancellationDeadlineHours ?? 24;
  const partialPct = Math.max(0, Math.min(100, snap?.partialRefundPercent ?? 50));

  const bookingDateTime = new Date(`${booking.date}T${booking.time || '18:00'}:00`);
  const hoursUntil = (bookingDateTime.getTime() - now.getTime()) / (1000 * 60 * 60);
  const beforeDeadline = Number.isFinite(hoursUntil) ? hoursUntil >= deadlineHours : false;

  if (refundability === 'non_refundable') {
    return {
      beforeDeadline,
      eligibleRefundAmount: 0,
      decision: 'forfeited',
      explanation: 'Deposit is non-refundable under the published booking policy.',
    };
  }
  if (!beforeDeadline) {
    return {
      beforeDeadline: false,
      eligibleRefundAmount: 0,
      decision: 'forfeited',
      explanation: `Past the ${deadlineHours}-hour cancellation deadline; deposit forfeited unless authorized by management.`,
    };
  }
  if (refundability === 'refundable') {
    return {
      beforeDeadline: true,
      eligibleRefundAmount: paid,
      decision: 'full_refund',
      explanation: `Within the ${deadlineHours}-hour cancellation deadline; eligible for 100% refund.`,
    };
  }
  const amount = Number(((paid * partialPct) / 100).toFixed(2));
  return {
    beforeDeadline: true,
    eligibleRefundAmount: amount,
    decision: 'partial_refund',
    explanation: `Within the ${deadlineHours}-hour cancellation deadline; eligible for ${partialPct}% partial refund.`,
  };
}

export function isHoldExpired(booking: TableBooking, nowMs = Date.now()): boolean {
  if (booking.status !== 'Pending Payment') return false;
  if (!booking.holdExpiresAtIso) return false;
  const exp = new Date(booking.holdExpiresAtIso).getTime();
  return Number.isFinite(exp) && nowMs > exp;
}

export function isBookingLateForArrival(
  booking: TableBooking,
  policy: ReservationPolicyConfig,
  now = new Date()
): { isLate: boolean; minutesLate: number; deadlineTimeLabel: string } {
  if (booking.status !== 'Reserved' && booking.status !== 'Confirmed') {
    return { isLate: false, minutesLate: 0, deadlineTimeLabel: '' };
  }
  const baseGrace = booking.depositPolicySnapshot?.gracePeriodMinutes ?? policy.gracePeriodMinutes ?? 15;
  const totalGrace = baseGrace + Math.max(0, booking.graceExtendedMinutes ?? 0);
  const start = new Date(`${booking.date}T${booking.time || '18:00'}:00`);
  if (!Number.isFinite(start.getTime())) {
    return { isLate: false, minutesLate: 0, deadlineTimeLabel: '' };
  }
  const graceDeadline = new Date(start.getTime() + totalGrace * 60000);
  const diffMin = Math.floor((now.getTime() - graceDeadline.getTime()) / 60000);
  const hh = String(graceDeadline.getHours()).padStart(2, '0');
  const mm = String(graceDeadline.getMinutes()).padStart(2, '0');
  return {
    isLate: diffMin > 0,
    minutesLate: Math.max(0, diffMin),
    deadlineTimeLabel: `${hh}:${mm}`,
  };
}

export function describeRefundPolicy(snap: ReservationPolicySnapshot): string {
  if (snap.refundability === 'refundable') {
    return `Fully refundable if cancelled at least ${snap.cancellationDeadlineHours}h before arrival.`;
  }
  if (snap.refundability === 'partially_refundable') {
    return `${snap.partialRefundPercent}% refundable if cancelled at least ${snap.cancellationDeadlineHours}h before arrival.`;
  }
  return 'Non-refundable reservation deposit.';
}

export function buildSlotLockKey(tableId: string, date: string, time: string): string {
  const safeTable = tableId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  const safeDate = date.replace(/[^0-9-]/g, '').slice(0, 12);
  const safeTime = time.replace(/[^0-9]/g, '').slice(0, 6);
  return `hold_${safeTable}_${safeDate}_${safeTime}`;
}

export interface SlotLockBucket {
  key: string;
  date: string;
  time: string;
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m || days === 0) return isoDate;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

/**
 * Generates deterministic 15-minute lock buckets spanning [start, start + duration + buffer)
 * so staggered reservations (e.g. 18:00 and 18:30) collide atomically in Firestore transactions.
 */
export function buildOverlappingSlotLockKeys(
  tableId: string,
  date: string,
  time: string,
  durationMinutes = 120,
  bufferMinutes = 15
): SlotLockBucket[] {
  const safeTable = tableId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  const safeDate = date.replace(/[^0-9-]/g, '').slice(0, 12);
  const startMins = parseTimeToMinutes(time);
  if (startMins === null) {
    return [
      {
        key: buildSlotLockKey(tableId, date, time),
        date: safeDate,
        time: time.slice(0, 20),
      },
    ];
  }

  const bucketStep = 15;
  const totalSpan = Math.max(bucketStep, Math.round(durationMinutes) + Math.max(0, Math.round(bufferMinutes)));
  const bucketStart = Math.floor(startMins / bucketStep) * bucketStep;
  const bucketEnd = Math.ceil((startMins + totalSpan) / bucketStep) * bucketStep;
  const maxBuckets = 24;

  const buckets: SlotLockBucket[] = [];
  for (let m = bucketStart; m < bucketEnd && buckets.length < maxBuckets; m += bucketStep) {
    const dayOffset = Math.floor(m / 1440);
    const modMin = ((m % 1440) + 1440) % 1440;
    const hh = String(Math.floor(modMin / 60)).padStart(2, '0');
    const mm = String(modMin % 60).padStart(2, '0');
    const bucketDate = addDaysToIsoDate(safeDate, dayOffset);
    const bucketTime = `${hh}:${mm}`;
    buckets.push({
      key: `hold_${safeTable}_${bucketDate}_${hh}${mm}`,
      date: bucketDate,
      time: bucketTime,
    });
  }
  return buckets;
}

