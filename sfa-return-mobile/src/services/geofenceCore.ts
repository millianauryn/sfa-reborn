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

export const OUTLET_RADIUS_M = 100;

/** Default office (branch) geofence radius in meters. */
export const OFFICE_RADIUS_M = 200;

/** Fixes with reported accuracy worse than this never drive geofence decisions.
 * 100 m matches the default outlet radius; indoor fixes commonly report
 * 65–100 m and must still be usable, or the mode freezes (travel keeps
 * billing while the salesman stands inside a radius). */
export const MAX_FIX_ACCURACY_M = 100;

/** Consecutive fixes that must agree on a new state before transitioning. */
export const GEOFENCE_CONFIRM_FIXES = 3;

export interface HysteresisResult {
  pendingKey: string | null;
  pendingCount: number;
  allow: boolean;
}

/**
 * Debounce for mode transitions: a single jittery fix must not flip
 * visit<->travel. The caller passes the desired candidate key
 * ('outside' or 'outlet:<id>') per fix; only after `threshold` consecutive
 * fixes agree on a candidate different from the current state may the
 * transition proceed. Fixes matching the current state pass immediately.
 */
export function evaluateGeofenceCandidate(args: {
  mode: SessionMode;
  currentOutletId: number | null;
  desiredKey: string;
  pendingKey: string | null;
  pendingCount: number;
  threshold?: number;
}): HysteresisResult {
  const threshold = args.threshold ?? GEOFENCE_CONFIRM_FIXES;
  const matchesCurrent = args.desiredKey === 'outside'
    ? args.mode === 'travel'
    : args.mode === 'visit' && args.currentOutletId === Number(args.desiredKey.split(':')[1]);
  if (matchesCurrent) return { pendingKey: null, pendingCount: 0, allow: true };
  if (args.pendingKey === args.desiredKey) {
    const count = args.pendingCount + 1;
    return count >= threshold
      ? { pendingKey: null, pendingCount: 0, allow: true }
      : { pendingKey: args.desiredKey, pendingCount: count, allow: false };
  }
  return threshold <= 1
    ? { pendingKey: null, pendingCount: 0, allow: true }
    : { pendingKey: args.desiredKey, pendingCount: 1, allow: false };
}

export interface OutletLike {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  /** Per-outlet radius override (meters); null/absent = global default. */
  radiusM?: number | null;
}

/** Effective visit radius for an outlet: its override or the global default. */
export function outletRadiusM(outlet: OutletLike): number {
  const r = outlet.radiusM;
  return r != null && Number.isFinite(r) && r >= 10 ? r : OUTLET_RADIUS_M;
}

export interface FixLike {
  latitude: number;
  longitude: number;
}

export interface GeofenceSnapshot {
  mode: SessionMode;
  currentOutlet: OutletLike | null;
  sessionStart: number;
  istirahat: boolean;
  todayTotals: Record<SessionMode, number>;
  perOutletToday: Record<number, { name: string; ms: number }>;
}

export interface PersistAction {
  type: SessionMode;
  outletId: number | null;
  outletName: string | null;
  startedAt: number;
  endedAt: number;
}

export interface GeofenceTransition {
  persist: PersistAction | null;
  next: GeofenceSnapshot;
}

export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function nearestOutlet(lat: number, lon: number, outlets: OutletLike[]): { outlet: OutletLike; distanceM: number } | null {
  let best: { outlet: OutletLike; distanceM: number } | null = null;
  for (const o of outlets) {
    const d = haversineM(lat, lon, o.latitude, o.longitude);
    if (!best || d < best.distanceM) best = { outlet: o, distanceM: d };
  }
  return best;
}

/**
 * Pure geofence transition: given the current snapshot and a GPS fix, decide
 * whether the running session must be persisted and what the next state is.
 * Extracted verbatim from the watch callback so it is unit-testable.
 */
export function nextGeofenceState(
  prev: GeofenceSnapshot,
  fix: FixLike,
  outlets: OutletLike[],
  now: number,
): GeofenceTransition {
  const sessionOf = (): PersistAction => ({
    type: prev.mode,
    outletId: prev.currentOutlet?.id ?? null,
    outletName: prev.currentOutlet?.name ?? null,
    startedAt: prev.sessionStart,
    endedAt: now,
  });

  const accumulate = (): Pick<GeofenceSnapshot, 'todayTotals' | 'perOutletToday'> => {
    const elapsed = now - prev.sessionStart;
    return {
      todayTotals: { ...prev.todayTotals, [prev.mode]: prev.todayTotals[prev.mode] + elapsed },
      perOutletToday: prev.mode === 'visit' && prev.currentOutlet
        ? {
            ...prev.perOutletToday,
            [prev.currentOutlet.id]: {
              name: prev.currentOutlet.name,
              ms: (prev.perOutletToday[prev.currentOutlet.id]?.ms ?? 0) + elapsed,
            },
          }
        : prev.perOutletToday,
    };
  };

  // Break overrides everything: accumulate break time, ignore transitions.
  if (prev.istirahat) {
    if (prev.mode !== 'break') {
      return {
        persist: sessionOf(),
        next: { ...prev, mode: 'break', currentOutlet: null, sessionStart: now },
      };
    }
    return { persist: null, next: prev };
  }

  // Any outlet within its own radius counts (nearest overall may be a
  // different outlet whose radius the fix is outside of).
  let inOutlet: OutletLike | null = null;
  let inOutletDist = Infinity;
  for (const o of outlets) {
    const d = haversineM(fix.latitude, fix.longitude, o.latitude, o.longitude);
    if (d <= outletRadiusM(o) && d < inOutletDist) {
      inOutlet = o;
      inOutletDist = d;
    }
  }

  if (inOutlet) {
    const same = prev.mode === 'visit' && prev.currentOutlet?.id === inOutlet.id;
    if (same) return { persist: null, next: prev };
    const persist = prev.mode !== 'break' ? sessionOf() : null;
    const totals = prev.mode !== 'break' ? accumulate() : {};
    return {
      persist,
      next: { ...prev, ...totals, mode: 'visit', currentOutlet: inOutlet, sessionStart: now },
    };
  }

  if (prev.mode !== 'travel') {
    const persist = prev.mode !== 'break' ? sessionOf() : null;
    const totals = prev.mode !== 'break' ? accumulate() : {};
    return {
      persist,
      next: { ...prev, ...totals, mode: 'travel', currentOutlet: null, sessionStart: now },
    };
  }
  return { persist: null, next: prev };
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
