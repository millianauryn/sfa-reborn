import { describe, expect, test } from 'bun:test';
import { classifyResults } from '../src/services/syncResults';

const batch = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];

describe('classifyResults', () => {
  test('missing result keeps the op queued (never treat as synced)', () => {
    const out = classifyResults(batch, [
      { id: 'a', status: 'synced' },
      // b missing entirely
      { id: 'c', status: 'failed' },
      { id: 'd', status: 'conflict' },
    ]);
    expect(out.remove).toEqual(['a', 'd']);
    expect(out.keep).toEqual(['b', 'c']);
    expect(out.synced).toBe(1);
    expect(out.failed).toBe(2); // missing counts as failed, not synced
    expect(out.conflicts).toBe(1);
  });

  test('empty results keep the whole batch', () => {
    const out = classifyResults(batch, []);
    expect(out.remove).toEqual([]);
    expect(out.keep).toEqual(['a', 'b', 'c', 'd']);
    expect(out.failed).toBe(4);
  });

  test('all synced removes everything', () => {
    const out = classifyResults(batch, batch.map((op) => ({ id: op.id, status: 'synced' as const })));
    expect(out.remove).toEqual(['a', 'b', 'c', 'd']);
    expect(out.keep).toEqual([]);
    expect(out.synced).toBe(4);
  });
});
