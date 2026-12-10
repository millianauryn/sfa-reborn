import { describe, expect, test } from 'bun:test';
import { dayStartMs, sumTodayTotals } from '../src/services/geofenceCore';

// Fixed local reference day: 2026-12-10 00:00 local
const dayStart = new Date(2026, 11, 10, 0, 0, 0, 0).getTime();

function row(partial: { type: 'visit' | 'travel' | 'break'; outlet_id?: number | null; outlet_name?: string | null; started_at: number; duration_ms: number }) {
  return {
    id: `ts-${partial.started_at}`,
    outlet_id: null,
    outlet_name: null,
    ended_at: partial.started_at + partial.duration_ms,
    ...partial,
  };
}

describe('sumTodayTotals', () => {
  test('sums only rows started today, split by mode', () => {
    const rows = [
      row({ type: 'visit', outlet_id: 7, outlet_name: 'Toko A', started_at: dayStart + 60_000, duration_ms: 120_000 }),
      row({ type: 'travel', started_at: dayStart + 200_000, duration_ms: 30_000 }),
      row({ type: 'break', started_at: dayStart + 300_000, duration_ms: 45_000 }),
      row({ type: 'visit', outlet_id: 7, outlet_name: 'Toko A', started_at: dayStart + 400_000, duration_ms: 60_000 }),
      // yesterday: must be ignored
      row({ type: 'visit', outlet_id: 9, outlet_name: 'Toko B', started_at: dayStart - 3_600_000, duration_ms: 999_000 }),
    ];
    const out = sumTodayTotals(rows, dayStart);
    expect(out.todayTotals).toEqual({ visit: 180_000, travel: 30_000, break: 45_000 });
    expect(out.perOutletToday[7]).toEqual({ name: 'Toko A', ms: 180_000 });
    expect(out.perOutletToday[9]).toBeUndefined();
  });

  test('no rows → zeros', () => {
    const out = sumTodayTotals([], dayStart);
    expect(out.todayTotals).toEqual({ visit: 0, travel: 0, break: 0 });
    expect(out.perOutletToday).toEqual({});
  });
});

describe('dayStartMs', () => {
  test('returns local midnight of the given timestamp', () => {
    const noon = new Date(2026, 11, 10, 12, 34, 56).getTime();
    expect(dayStartMs(noon)).toBe(dayStart);
  });
});
