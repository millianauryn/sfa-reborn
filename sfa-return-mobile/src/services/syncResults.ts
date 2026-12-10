// Pure classification of /sync/batch results against the ops we sent.
// Missing result = unknown outcome: keep the op queued (a lost result must
// never delete unsynced work).
export interface SyncResultLike {
  id: string;
  status: 'synced' | 'failed' | 'conflict';
}

export interface ClassifiedResults {
  remove: string[]; // safe to delete from the local queue
  keep: string[];   // must stay queued for retry
  synced: number;
  failed: number;
  conflicts: number;
}

export function classifyResults(
  batch: { id: string }[],
  results: SyncResultLike[],
): ClassifiedResults {
  const byId = new Map(results.map((r) => [r.id, r]));
  const out: ClassifiedResults = { remove: [], keep: [], synced: 0, failed: 0, conflicts: 0 };
  for (const op of batch) {
    const result = byId.get(op.id);
    if (!result) {
      out.failed += 1; // unknown outcome: retry, never drop
      out.keep.push(op.id);
    } else if (result.status === 'synced') {
      out.synced += 1;
      out.remove.push(op.id);
    } else if (result.status === 'conflict') {
      out.conflicts += 1;
      out.remove.push(op.id); // server refused permanently: retrying cannot help
    } else {
      out.failed += 1;
      out.keep.push(op.id);
    }
  }
  return out;
}
