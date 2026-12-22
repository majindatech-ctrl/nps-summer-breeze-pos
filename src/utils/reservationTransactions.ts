import {
  doc,
  Firestore,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { BookingStatus, TableBooking } from '../types/pos';
import { buildOverlappingSlotLockKeys } from './reservationPolicy';

export interface AtomicBookingCommitResult {
  ok: boolean;
  error?: string;
  slotKey: string;
  slotKeys?: string[];
}

export function serializeBookingMetaJson(
  booking: TableBooking,
  nowIso = new Date().toISOString()
): string {
  return JSON.stringify({
    durationMinutes: booking.durationMinutes,
    bufferMinutes: booking.bufferMinutes,
    depositPolicySnapshot: booking.depositPolicySnapshot,
    paymentProvider: booking.paymentProvider,
    paymentTransactions: booking.paymentTransactions || [],
    refundAudit: booking.refundAudit || [],
    modificationHistory: booking.modificationHistory || [],
    notificationLog: booking.notificationLog || [],
    internalNotes: booking.internalNotes || '',
    graceExtendedMinutes: booking.graceExtendedMinutes || 0,
    actualArrivedAtIso: booking.actualArrivedAtIso,
    noShowDecision: booking.noShowDecision,
    noShowMarkedBy: booking.noShowMarkedBy,
    noShowMarkedAtIso: booking.noShowMarkedAtIso,
    cancelledBy: booking.cancelledBy,
    cancelledAtIso: booking.cancelledAtIso,
    updatedAtIso: nowIso,
  }).slice(0, 32000);
}

/**
 * Uses a Firestore transaction across all overlapping 15-minute table+date+time lock buckets
 * alongside the booking record so concurrent staggered requests cannot double-book the same table.
 */
export async function commitBookingAtomically(params: {
  db: Firestore;
  workspaceOwnerId: string;
  booking: TableBooking;
  firestoreArea: string;
  defaultDurationMinutes?: number;
  defaultBufferMinutes?: number;
}): Promise<AtomicBookingCommitResult> {
  const {
    db,
    workspaceOwnerId,
    booking,
    firestoreArea,
    defaultDurationMinutes = 120,
    defaultBufferMinutes = 15,
  } = params;

  const duration = booking.durationMinutes ?? defaultDurationMinutes;
  const buffer = booking.bufferMinutes ?? defaultBufferMinutes;
  const buckets = buildOverlappingSlotLockKeys(
    booking.tableId,
    booking.date,
    booking.time,
    duration,
    buffer
  );
  const slotKeys = buckets.map((b) => b.key);
  const slotKey = slotKeys[0] || '';
  const holdRefs = buckets.map((b) =>
    doc(db, `workspaces/${workspaceOwnerId}/tableHolds/${b.key}`)
  );
  const bookingRef = doc(db, `workspaces/${workspaceOwnerId}/bookings/${booking.id}`);

  try {
    await runTransaction(db, async (tx) => {
      // Firestore transactions require all reads before any writes
      const holdSnaps = await Promise.all(holdRefs.map((ref) => tx.get(ref)));
      const nowMs = Date.now();

      for (const holdSnap of holdSnaps) {
        if (!holdSnap.exists()) continue;
        const holdData = holdSnap.data();
        const holdStatus = String(holdData.status || '');
        const holdExpiresIso = String(holdData.expiresAtIso || '');
        const holdBookingId = String(holdData.bookingId || '');
        const expiresMs = holdExpiresIso ? new Date(holdExpiresIso).getTime() : 0;
        const stillActive =
          holdStatus === 'active' ||
          (holdStatus === 'pending_payment' && (!expiresMs || nowMs <= expiresMs));
        if (stillActive && holdBookingId !== booking.id) {
          throw new Error(
            `Table ${booking.tableNumber} at ${booking.date} ${booking.time} overlaps an existing reservation or temporary hold. Please choose another table or time.`
          );
        }
      }

      const isPending = booking.status === 'Pending Payment';
      const nowIso = new Date().toISOString();
      const holdExpiresIso =
        booking.holdExpiresAtIso ||
        new Date(nowMs + 15 * 60 * 1000).toISOString();

      holdSnaps.forEach((holdSnap, idx) => {
        const ref = holdRefs[idx];
        const bucket = buckets[idx];
        const nextStatus = isPending ? 'pending_payment' : 'active';
        const nextExpires = isPending ? holdExpiresIso.slice(0, 40) : '';
        if (holdSnap.exists()) {
          // Use tx.update to satisfy firestore.rules immutable ownerId/createdAt and affectedKeys whitelist
          tx.update(ref, {
            bookingId: booking.id.slice(0, 128),
            status: nextStatus,
            expiresAtIso: nextExpires,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(ref, {
            ownerId: workspaceOwnerId,
            bookingId: booking.id.slice(0, 128),
            tableId: booking.tableId.slice(0, 128),
            date: bucket.date.slice(0, 20),
            time: bucket.time.slice(0, 20),
            status: nextStatus,
            expiresAtIso: nextExpires,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });

      const bookingStatus: BookingStatus = booking.status;
      tx.set(bookingRef, {
        ownerId: workspaceOwnerId,
        referenceCode: (booking.referenceCode || booking.id).slice(0, 32),
        channel: booking.channel || 'staff',
        tableId: booking.tableId.slice(0, 128),
        tableNumber: booking.tableNumber.slice(0, 16),
        area: firestoreArea.slice(0, 60),
        customerName: booking.customerName.slice(0, 80),
        phone: booking.phone.slice(0, 32),
        ...(booking.email ? { email: booking.email.slice(0, 120) } : {}),
        date: booking.date.slice(0, 20),
        time: booking.time.slice(0, 20),
        partySize: booking.partySize,
        bookedBy: (booking.bookedBy || 'Customer').slice(0, 80),
        notes: (booking.notes || '').slice(0, 240),
        depositAmount: Number(booking.depositRequired ?? booking.depositAmount ?? 0),
        depositRequired: Number(booking.depositRequired ?? booking.depositAmount ?? 0),
        depositPaid: Number(booking.depositPaid ?? 0),
        depositApplied: Boolean(booking.depositApplied),
        paymentStatus: booking.paymentStatus || 'not_required',
        ...(booking.paymentReference
          ? { paymentReference: booking.paymentReference.slice(0, 64) }
          : {}),
        ...(booking.holdExpiresAtIso
          ? { holdExpiresAtIso: booking.holdExpiresAtIso.slice(0, 40) }
          : {}),
        metaJson: serializeBookingMetaJson(booking, nowIso),
        status: bookingStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    return { ok: true, slotKey, slotKeys };
  } catch (err) {
    return {
      ok: false,
      slotKey,
      slotKeys,
      error: err instanceof Error ? err.message : 'Unable to lock table slot.',
    };
  }
}

export async function confirmTableHolds(params: {
  db: Firestore;
  workspaceOwnerId: string;
  tableId: string;
  date: string;
  time: string;
  bookingId: string;
  durationMinutes?: number;
  bufferMinutes?: number;
}): Promise<void> {
  const {
    db,
    workspaceOwnerId,
    tableId,
    date,
    time,
    bookingId,
    durationMinutes = 120,
    bufferMinutes = 15,
  } = params;
  const buckets = buildOverlappingSlotLockKeys(
    tableId,
    date,
    time,
    durationMinutes,
    bufferMinutes
  );
  const holdRefs = buckets.map((b) =>
    doc(db, `workspaces/${workspaceOwnerId}/tableHolds/${b.key}`)
  );
  try {
    await runTransaction(db, async (tx) => {
      const snaps = await Promise.all(holdRefs.map((ref) => tx.get(ref)));
      snaps.forEach((snap, idx) => {
        if (!snap.exists()) return;
        if (String(snap.data().bookingId || '') !== bookingId) return;
        tx.update(holdRefs[idx], {
          status: 'active',
          expiresAtIso: '',
          updatedAt: serverTimestamp(),
        });
      });
    });
  } catch {
    // Non-fatal if hold was already upgraded or offline
  }
}

export async function releaseTableHold(params: {
  db: Firestore;
  workspaceOwnerId: string;
  tableId: string;
  date: string;
  time: string;
  bookingId: string;
  durationMinutes?: number;
  bufferMinutes?: number;
}): Promise<void> {
  const {
    db,
    workspaceOwnerId,
    tableId,
    date,
    time,
    bookingId,
    durationMinutes = 120,
    bufferMinutes = 15,
  } = params;
  const buckets = buildOverlappingSlotLockKeys(
    tableId,
    date,
    time,
    durationMinutes,
    bufferMinutes
  );
  const holdRefs = buckets.map((b) =>
    doc(db, `workspaces/${workspaceOwnerId}/tableHolds/${b.key}`)
  );
  try {
    await runTransaction(db, async (tx) => {
      const snaps = await Promise.all(holdRefs.map((ref) => tx.get(ref)));
      snaps.forEach((snap, idx) => {
        if (!snap.exists()) return;
        if (String(snap.data().bookingId || '') !== bookingId) return;
        tx.update(holdRefs[idx], {
          status: 'released',
          expiresAtIso: '',
          updatedAt: serverTimestamp(),
        });
      });
    });
  } catch {
    // Non-fatal if hold was already cleaned or offline
  }
}
