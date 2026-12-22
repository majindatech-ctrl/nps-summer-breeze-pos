import {
  BookingStatus,
  ReservationPolicyConfig,
  RestaurantTable,
  TableBooking,
} from '../types/pos';

export type CanonicalBookingStatus =
  | 'Pending Payment'
  | 'Reserved'
  | 'Arrived'
  | 'Completed'
  | 'Cancelled'
  | 'No-show';

export function normalizeBookingStatus(status: BookingStatus): CanonicalBookingStatus {
  if (status === 'Pending Payment') return 'Pending Payment';
  if (status === 'Confirmed' || status === 'Reserved') return 'Reserved';
  if (status === 'Seated' || status === 'Arrived') return 'Arrived';
  if (status === 'Completed') return 'Completed';
  if (status === 'No-show') return 'No-show';
  return 'Cancelled';
}

export function isBookingReserved(status: BookingStatus): boolean {
  const norm = normalizeBookingStatus(status);
  return norm === 'Reserved';
}

export function isBookingActiveHold(booking: TableBooking, nowMs = Date.now()): boolean {
  if (booking.status !== 'Pending Payment') return false;
  if (!booking.holdExpiresAtIso) return true;
  const expiresMs = new Date(booking.holdExpiresAtIso).getTime();
  return !Number.isFinite(expiresMs) || nowMs <= expiresMs;
}

export function isBookingBlocking(status: BookingStatus): boolean {
  const norm = normalizeBookingStatus(status);
  return norm === 'Pending Payment' || norm === 'Reserved' || norm === 'Arrived';
}

export function getTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseTimeToMinutes(timeStr: string): number | null {
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

export function doTimesOverlap(
  timeA: string,
  timeB: string,
  durationA = 120,
  durationB = 120,
  bufferMinutes = 0
): boolean {
  const minsA = parseTimeToMinutes(timeA);
  const minsB = parseTimeToMinutes(timeB);
  if (minsA === null || minsB === null) {
    return timeA.trim() === timeB.trim();
  }
  const endA = minsA + Math.max(15, durationA) + Math.max(0, bufferMinutes);
  const endB = minsB + Math.max(15, durationB) + Math.max(0, bufferMinutes);
  return minsA < endB && minsB < endA;
}

export interface BookingConflictResult {
  hasConflict: boolean;
  reason?: string;
  conflictingBooking?: TableBooking;
}

export function checkTableDoubleBooking(params: {
  table: RestaurantTable;
  date: string;
  time: string;
  bookings: TableBooking[];
  excludeBookingId?: string;
  partySize?: number;
  policy?: Pick<
    ReservationPolicyConfig,
    'bookingDurationMinutes' | 'cleaningBufferMinutes' | 'openingTime' | 'closingTime'
  >;
}): BookingConflictResult {
  const { table, date, time, bookings, excludeBookingId, partySize, policy } = params;
  const targetDate = (date || getTodayDateString()).trim();
  const targetTime = (time || '18:30').trim();
  const today = getTodayDateString();
  const duration = policy?.bookingDurationMinutes ?? 120;
  const buffer = policy?.cleaningBufferMinutes ?? 15;
  const nowMs = Date.now();

  if (table.status === 'Out of Service') {
    return {
      hasConflict: true,
      reason: `Table ${table.tableNumber} is currently Out of Service and cannot be booked.`,
    };
  }

  if (partySize !== undefined && partySize > table.seats) {
    return {
      hasConflict: true,
      reason: `Table ${table.tableNumber} seats ${table.seats} guests and is too small for a party of ${partySize}.`,
    };
  }

  if (policy) {
    const reqMins = parseTimeToMinutes(targetTime);
    const openMins = parseTimeToMinutes(policy.openingTime);
    const closeMins = parseTimeToMinutes(policy.closingTime);
    if (reqMins !== null && openMins !== null && closeMins !== null) {
      if (reqMins < openMins || reqMins >= closeMins) {
        return {
          hasConflict: true,
          reason: `Requested time ${targetTime} is outside opening hours (${policy.openingTime} - ${policy.closingTime}).`,
        };
      }
    }
  }

  // 1. Check overlapping active reservations, arrivals, and unexpired pending-payment holds
  const conflictingBooking = bookings.find((b) => {
    if (excludeBookingId && b.id === excludeBookingId) return false;
    if (b.tableId !== table.id) return false;
    if (!isBookingBlocking(b.status)) return false;
    if (b.status === 'Pending Payment' && !isBookingActiveHold(b, nowMs)) return false;
    if (b.date.trim() !== targetDate) return false;
    const bDuration = b.durationMinutes ?? duration;
    const bBuffer = b.bufferMinutes ?? buffer;
    return doTimesOverlap(b.time, targetTime, bDuration, duration, Math.max(buffer, bBuffer));
  });

  if (conflictingBooking) {
    const label =
      conflictingBooking.status === 'Pending Payment'
        ? 'temporarily held (awaiting deposit payment)'
        : `already reserved by ${conflictingBooking.customerName}`;
    return {
      hasConflict: true,
      conflictingBooking,
      reason: `Table ${table.tableNumber} is ${label} at ${conflictingBooking.time} (incl. ${duration}m seating + ${buffer}m prep buffer).`,
    };
  }

  // 2. If table is currently Occupied or Pending Payment and booking is for today
  if (
    targetDate === today &&
    (table.status === 'Occupied' || table.status === 'Pending Payment')
  ) {
    const activeArrived = bookings.find(
      (b) =>
        b.id !== excludeBookingId &&
        b.tableId === table.id &&
        b.date.trim() === today &&
        normalizeBookingStatus(b.status) === 'Arrived'
    );
    if (activeArrived) {
      return {
        hasConflict: true,
        conflictingBooking: activeArrived,
        reason: `Table already seated by ${activeArrived.customerName} at ${activeArrived.time} for ${activeArrived.partySize} guests.`,
      };
    }
    return {
      hasConflict: true,
      reason: `Table ${table.tableNumber} is currently Occupied${
        table.waiterName ? ` (Waiter: ${table.waiterName})` : ''
      }. Double booking is blocked.`,
    };
  }

  return { hasConflict: false };
}

export function getSuitableAvailableTables(params: {
  tables: RestaurantTable[];
  bookings: TableBooking[];
  date: string;
  time: string;
  partySize: number;
  policy?: ReservationPolicyConfig;
  excludeBookingId?: string;
}): Array<{ table: RestaurantTable; available: boolean; reason?: string }> {
  const { tables, bookings, date, time, partySize, policy, excludeBookingId } = params;
  return tables
    .filter((t) => t.status !== 'Out of Service' && t.seats >= partySize)
    .sort((a, b) => a.seats - b.seats || a.tableNumber.localeCompare(b.tableNumber))
    .map((table) => {
      const check = checkTableDoubleBooking({
        table,
        date,
        time,
        bookings,
        partySize,
        policy,
        excludeBookingId,
      });
      return {
        table,
        available: !check.hasConflict,
        reason: check.reason,
      };
    });
}
