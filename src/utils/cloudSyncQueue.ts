import {
  deleteDoc,
  doc,
  Firestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { OfflineQueueItem } from '../types/pos';
import { persistKeyEverywhere } from './offlineDb';

export const OFFLINE_QUEUE_STORAGE_KEY = 'nps_summerbreeze_offline_queue_v1';
const MAX_QUEUE_SIZE = 200;

export function readOfflineQueue(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

export function writeOfflineQueue(items: OfflineQueueItem[]): void {
  const trimmed = items.slice(-MAX_QUEUE_SIZE);
  persistKeyEverywhere(OFFLINE_QUEUE_STORAGE_KEY, trimmed);
}

export function enqueueOfflineWrite(
  item: Omit<OfflineQueueItem, 'id' | 'createdAtIso' | 'attempts'>
): OfflineQueueItem[] {
  const existing = readOfflineQueue();
  // Deduplicate replaceable state updates targeting the same doc/op (never dedupe append-only auditLogs)
  const canReplace =
    item.op !== 'delete' &&
    item.collection !== 'auditLogs' &&
    item.collection !== 'lockedDays';
  const filtered = canReplace
    ? existing.filter(
        (e) =>
          !(
            e.collection === item.collection &&
            e.docId === item.docId &&
            e.op === item.op
          )
      )
    : existing;

  const nextItem: OfflineQueueItem = {
    ...item,
    id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    createdAtIso: new Date().toISOString(),
    attempts: 0,
  };
  const next = [...filtered, nextItem];
  writeOfflineQueue(next);
  return next;
}

export function clearOfflineQueue(): void {
  writeOfflineQueue([]);
}

export interface FlushResult {
  flushedCount: number;
  remainingCount: number;
  failedCount: number;
}

function hydrateTimestamps(
  payload: Record<string, unknown>,
  op: 'set' | 'update'
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...payload };
  if (op === 'set') {
    next.createdAt = serverTimestamp();
    next.updatedAt = serverTimestamp();
  } else {
    next.updatedAt = serverTimestamp();
  }
  return next;
}

export async function flushOfflineQueue(
  db: Firestore,
  userId: string
): Promise<FlushResult> {
  const queue = readOfflineQueue();
  if (queue.length === 0) {
    return { flushedCount: 0, remainingCount: 0, failedCount: 0 };
  }

  let flushedCount = 0;
  let failedCount = 0;
  const remaining: OfflineQueueItem[] = [];

  for (const item of queue) {
    try {
      const ref = doc(db, 'workspaces', userId, item.collection, item.docId);
      if (item.op === 'delete') {
        await deleteDoc(ref);
      } else {
        const parsed = JSON.parse(item.dataJson) as Record<string, unknown>;
        const payload = hydrateTimestamps(
          { ...parsed, ownerId: userId },
          item.op
        );
        if (item.op === 'set') {
          await setDoc(ref, payload, { merge: false });
        } else {
          await updateDoc(ref, payload);
        }
      }
      flushedCount += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const isPermanentRuleOrNotFound =
        message.includes('already-exists') ||
        message.includes('Missing or insufficient permissions') ||
        message.includes('No document to update');
      const nextAttempts = (item.attempts ?? 0) + 1;

      if (isPermanentRuleOrNotFound && nextAttempts >= 3) {
        // Drop poison-pill entries after repeated permanent errors to keep queue flowing
        failedCount += 1;
      } else if (nextAttempts >= 10) {
        failedCount += 1;
      } else {
        failedCount += 1;
        remaining.push({ ...item, attempts: nextAttempts });
      }
    }
  }

  writeOfflineQueue(remaining);
  return {
    flushedCount,
    remainingCount: remaining.length,
    failedCount,
  };
}
