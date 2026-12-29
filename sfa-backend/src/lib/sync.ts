// Offline sync bookkeeping: one row per client operation in sync_queue.
import { db, schema } from '../db';

export async function recordSyncOp(
  deviceId: string, userId: number, operation: 'create' | 'update' | 'delete', entity: string,
  payload: unknown, status: 'synced' | 'failed',
  opId?: string, serverId?: number,
): Promise<void> {
  await db.insert(schema.syncQueue).values({
    deviceId,
    userId,
    operation,
    entity,
    payload: JSON.stringify(payload ?? {}),
    status,
    syncedAt: new Date().toISOString(),
    // Only synced ops carry the client op id: it is the unique replay key.
    opId: status === 'synced' && opId ? opId : null,
    serverId: status === 'synced' && serverId != null ? serverId : null,
  });
}
