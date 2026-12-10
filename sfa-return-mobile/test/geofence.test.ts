import { describe, expect, test } from 'bun:test';
import { nextGeofenceState, type GeofenceSnapshot } from '../src/services/geofenceCore';

const OUTLET = { id: 7, name: 'Toko A', latitude: -3.3162, longitude: 114.5918 };
const OUTLETS = [OUTLET];
// ~15 m from the outlet
const NEAR = { latitude: OUTLET.latitude + 0.0001, longitude: OUTLET.longitude + 0.0001 };
// ~10 km away
const FAR = { latitude: OUTLET.latitude + 0.09, longitude: OUTLET.longitude };

const T0 = 1_000_000;

function snap(partial: Partial<GeofenceSnapshot>): GeofenceSnapshot {
  return {
    mode: 'travel',
    currentOutlet: null,
    sessionStart: T0,
    istirahat: false,
    todayTotals: { visit: 0, travel: 0, break: 0 },
    perOutletToday: {},
    ...partial,
  };
}

describe('nextGeofenceState', () => {
  test('entering an outlet persists the travel segment and switches to visit', () => {
    const t = nextGeofenceState(snap({ mode: 'travel', sessionStart: T0 }), NEAR, OUTLETS, T0 + 60_000);
    expect(t.persist).toEqual({ type: 'travel', outletId: null, outletName: null, startedAt: T0, endedAt: T0 + 60_000 });
    expect(t.next.mode).toBe('visit');
    expect(t.next.currentOutlet?.id).toBe(OUTLET.id);
    expect(t.next.sessionStart).toBe(T0 + 60_000);
    expect(t.next.todayTotals.travel).toBe(60_000);
  });

  test('leaving an outlet persists the visit and accumulates outlet totals', () => {
    const prev = snap({ mode: 'visit', currentOutlet: OUTLET, sessionStart: T0 });
    const t = nextGeofenceState(prev, FAR, OUTLETS, T0 + 90_000);
    expect(t.persist).toEqual({ type: 'visit', outletId: OUTLET.id, outletName: OUTLET.name, startedAt: T0, endedAt: T0 + 90_000 });
    expect(t.next.mode).toBe('travel');
    expect(t.next.currentOutlet).toBeNull();
    expect(t.next.todayTotals.visit).toBe(90_000);
    expect(t.next.perOutletToday[OUTLET.id]).toEqual({ name: OUTLET.name, ms: 90_000 });
  });

  test('staying in the same outlet persists nothing', () => {
    const prev = snap({ mode: 'visit', currentOutlet: OUTLET, sessionStart: T0 });
    const t = nextGeofenceState(prev, NEAR, OUTLETS, T0 + 5_000);
    expect(t.persist).toBeNull();
    expect(t.next).toEqual(prev);
  });

  test('staying in travel persists nothing', () => {
    const prev = snap({ mode: 'travel', sessionStart: T0 });
    const t = nextGeofenceState(prev, FAR, OUTLETS, T0 + 5_000);
    expect(t.persist).toBeNull();
    expect(t.next).toEqual(prev);
  });

  test('break override pauses the visit and persists it', () => {
    const prev = snap({ mode: 'visit', currentOutlet: OUTLET, sessionStart: T0, istirahat: true });
    const t = nextGeofenceState(prev, NEAR, OUTLETS, T0 + 30_000);
    expect(t.persist).toEqual({ type: 'visit', outletId: OUTLET.id, outletName: OUTLET.name, startedAt: T0, endedAt: T0 + 30_000 });
    expect(t.next.mode).toBe('break');
    expect(t.next.currentOutlet).toBeNull();
    expect(t.next.sessionStart).toBe(T0 + 30_000);
    // break-start in the fix callback does not double-accumulate totals
    expect(t.next.todayTotals.visit).toBe(0);
  });

  test('leaving break resumes travel without persisting the break segment', () => {
    const prev = snap({ mode: 'break', sessionStart: T0, istirahat: false });
    const t = nextGeofenceState(prev, FAR, OUTLETS, T0 + 20_000);
    expect(t.persist).toBeNull();
    expect(t.next.mode).toBe('travel');
    expect(t.next.sessionStart).toBe(T0 + 20_000);
  });
});
