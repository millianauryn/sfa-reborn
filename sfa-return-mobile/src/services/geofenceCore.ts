// Pure geofence helpers (no React Native imports) so they run under bun test.
export type SessionMode = 'visit' | 'travel' | 'break';

export interface SessionRowLike {
  type: string;
  outlet_id: number | null;
  outlet_name: string | null;
  started_at: number;
  duration_ms: number;
}

export interface RebuiltTotals {
  todayTotals: Record<SessionMode, number>;
  perOutletToday: Record<number, { name: string; ms: number }>;
}

export function dayStartMs(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Rebuild today's stopwatch totals from persisted time_sessions rows.
 * Only rows that STARTED today count (a session crossing midnight stays on
 * the day it began, matching how it is dated when persisted).
 */
export function sumTodayTotals(rows: SessionRowLike[], dayStart: number): RebuiltTotals {
  const todayTotals: Record<SessionMode, number> = { visit: 0, travel: 0, break: 0 };
  const perOutletToday: Record<number, { name: string; ms: number }> = {};
  for (const r of rows) {
    if (r.started_at < dayStart) continue;
    const type = r.type as SessionMode;
    if (type !== 'visit' && type !== 'travel' && type !== 'break') continue;
    const ms = Math.max(0, r.duration_ms);
    todayTotals[type] += ms;
    if (type === 'visit' && r.outlet_id != null) {
      const cur = perOutletToday[r.outlet_id];
      perOutletToday[r.outlet_id] = {
        name: r.outlet_name ?? cur?.name ?? `Outlet ${r.outlet_id}`,
        ms: (cur?.ms ?? 0) + ms,
      };
    }
  }
  return { todayTotals, perOutletToday };
}
