// SFA Return — offline write queue, persisted in on-device SQLite (src/db/local.ts).
// Drained to POST /api/sync/batch in batches of 10 (size proven by ESKAMOBILE).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../utils/api';
import { getLocalDb } from '../db/local';

const DEVICE_KEY = 'sfa_device_id';
const LAST_SYNC_KEY = 'sfa_last_sync';

export interface QueueOperation {
  id: string; // client-generated op id, echoed back by the server
  entity: 'document' | 'checkin' | 'outlet' | 'payment' | 'time_session';
  operation: 'create' | 'update';
  payload: Record<string, unknown>;
  createdAt: number;
  label: string; // human description for the sync screen
}

export interface SyncResultEntry {
  id: string;
  entity: string;
  operation: string;
  status: 'synced' | 'failed' | 'conflict';
  serverId?: number;
  error?: string;
}

export interface SyncOutcome {
  attempted: number;
  synced: number;
  failed: number;
  conflicts: number;
  results: SyncResultEntry[];
  time: number;
}

export interface StoredSyncRecord {
  time: number;
  outcome: SyncOutcome;
}

interface QueueRow {
  id: string;
  entity: string;
  operation: string;
  payload: string;
  label: string;
  created_at: number;
}

export function makeOpId(): string {
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function loadQueue(): Promise<QueueOperation[]> {
  const rows = getLocalDb().getAllSync<QueueRow>(
    'SELECT * FROM queue ORDER BY created_at ASC',
  );
  return rows.map((row) => ({
    id: row.id,
    entity: row.entity as QueueOperation['entity'],
    operation: row.operation as QueueOperation['operation'],
    payload: JSON.parse(row.payload),
    createdAt: row.created_at,
    label: row.label,
  }));
}

export async function enqueue(op: Omit<QueueOperation, 'id' | 'createdAt'>): Promise<QueueOperation> {
  const full: QueueOperation = { ...op, id: makeOpId(), createdAt: Date.now() };
  getLocalDb().runSync(
    'INSERT INTO queue (id, entity, operation, payload, label, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [full.id, full.entity, full.operation, JSON.stringify(full.payload), full.label, full.createdAt],
  );
  return full;
}

export async function removeOps(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = getLocalDb();
  for (const id of ids) {
    db.runSync('DELETE FROM queue WHERE id = ?', [id]);
  }
}

export async function getDeviceId(): Promise<string> {
  let id = await AsyncStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await AsyncStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export async function storeLastSync(record: StoredSyncRecord): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_SYNC_KEY, JSON.stringify(record));
  } catch { /* non-critical */ }
}

export async function getLastSync(): Promise<StoredSyncRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_SYNC_KEY);
    return raw ? (JSON.parse(raw) as StoredSyncRecord) : null;
  } catch {
    return null;
  }
}

const BATCH_SIZE = 10;

/**
 * Drain the queue: send the next batch to /sync/batch.
 * - synced   → removed from the queue
 * - conflict → removed (server refused; do not retry forever)
 * - failed   → kept for retry
 * Returns the outcome, or null when the queue was empty.
 */
export async function drainQueue(): Promise<SyncOutcome | null> {
  const queue = await loadQueue();
  if (queue.length === 0) return null;

  const batch = queue.slice(0, BATCH_SIZE);
  const deviceId = await getDeviceId();

  const res = await api.post<{ results: SyncResultEntry[]; synced: number }>('/sync/batch', {
    deviceId,
    operations: batch.map((op) => ({
      id: op.id,
      entity: op.entity,
      operation: op.operation,
      payload: op.payload,
    })),
  });

  const byId = new Map((res.results ?? []).map((r) => [r.id, r]));
  const syncedIds: string[] = [];
  let synced = 0;
  let failed = 0;
  let conflicts = 0;

  for (const op of batch) {
    const result = byId.get(op.id);
    if (!result || result.status === 'synced') {
      synced += 1;
      syncedIds.push(op.id);
    } else if (result.status === 'conflict') {
      conflicts += 1;
      syncedIds.push(op.id); // remove conflicts too — they will never succeed
    } else {
      failed += 1; // stays queued for retry
    }
  }

  await removeOps(syncedIds);

  // Time sessions are upserted server-side by id — mark local rows synced so
  // app restarts don't re-queue them.
  for (const op of batch) {
    if (op.entity === 'time_session' && syncedIds.includes(op.id)) {
      try {
        getLocalDb().runSync('UPDATE time_sessions SET synced = 1 WHERE id = ?', [String(op.payload?.id ?? '')]);
      } catch { /* non-critical */ }
    }
  }

  const outcome: SyncOutcome = {
    attempted: batch.length,
    synced,
    failed,
    conflicts,
    results: res.results ?? [],
    time: Date.now(),
  };
  await storeLastSync({ time: outcome.time, outcome });
  return outcome;
}
