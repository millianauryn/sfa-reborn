// SFA Return — automatic geofence time tracking (no start/stop buttons).
//
// State machine driven by GPS position vs outlet coordinates:
//   IN outlet radius (<=50m)   → 'visit'  stopwatch for that outlet runs
//   OUT of any outlet radius   → 'travel' stopwatch runs (time between stores)
//   Istirahat toggled ON       → 'break'  stopwatch runs; visit/travel paused
// Every transition is persisted to the local time_sessions SQLite table.
import * as Location from 'expo-location';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { getLocalDb } from '../db/local';
import { api } from '../utils/api';
import { enqueue, loadQueue } from './offlineQueue';
import { dayStartMs, sumTodayTotals } from './geofenceCore';

export type GeofenceMode = 'travel' | 'visit' | 'break';

const OUTLET_RADIUS_M = 50;

interface OutletRef {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
}

interface TimeSessionRow {
  id: string;
  type: GeofenceMode;
  outlet_id: number | null;
  outlet_name: string | null;
  started_at: number;
  ended_at: number | null;
  duration_ms: number;
}

export interface GeofenceState {
  mode: GeofenceMode;
  currentOutlet: OutletRef | null;
  sessionStart: number;          // epoch ms when the current session began
  todayTotals: Record<GeofenceMode, number>;  // ms accumulated today per mode
  perOutletToday: Record<number, { name: string; ms: number }>;
  watching: boolean;
  istirahat: boolean;           // user pressed the break button
  lastAccuracy: number | null;

  startWatching: () => Promise<void>;
  stopWatching: () => void;
  toggleIstirahat: () => void;
}

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

let watchSub: Location.LocationSubscription | null = null;
let appStateSub: { remove: () => void } | null = null;
// First GPS fix after start only establishes the mode: the segment between
// startWatching and that fix was a guess (travel), never bill it.
let firstFixPending = false;
let outlets: OutletRef[] = [];
let outletsLoaded = false;

function localDate(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function persistSession(
  type: GeofenceMode,
  outletId: number | null,
  outletName: string | null,
  startedAt: number,
  endedAt: number,
): void {
  const id = `ts-${startedAt}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    getLocalDb().runSync(
      'INSERT INTO time_sessions (id, type, outlet_id, outlet_name, started_at, ended_at, duration_ms, synced) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
      [id, type, outletId, outletName, startedAt, endedAt, endedAt - startedAt],
    );
    // Push to the sync queue: server upserts by this id, so replays are harmless.
    enqueue({
      entity: 'time_session',
      operation: 'create',
      payload: {
        id, type, outletId, outletName, startedAt, endedAt,
        durationMs: endedAt - startedAt,
        date: localDate(startedAt),
      },
      label: `Waktu ${type === 'visit' ? 'kunjungan' : type === 'travel' ? 'perjalanan' : 'istirahat'}${outletName ? ` • ${outletName}` : ''}`,
    }).catch(() => { /* offline: stays queued */ });
  } catch { /* non-critical */ }
}

/** Re-queue local sessions the server has not acknowledged yet (app restarts). */
async function flushUnsyncedSessions(): Promise<void> {
  try {
    const queued = new Set(
      (await loadQueue())
        .filter((o) => o.entity === 'time_session')
        .map((o) => String(o.payload?.id ?? '')),
    );
    const rows = getLocalDb().getAllSync<TimeSessionRow & { synced: number }>(
      'SELECT * FROM time_sessions WHERE synced = 0',
    );
    for (const r of rows) {
      if (queued.has(r.id)) continue;
      await enqueue({
        entity: 'time_session',
        operation: 'create',
        payload: {
          id: r.id, type: r.type, outletId: r.outlet_id, outletName: r.outlet_name,
          startedAt: r.started_at, endedAt: r.ended_at, durationMs: r.duration_ms,
          date: localDate(r.started_at),
        },
        label: `Waktu ${r.type} (belum terkirim)`,
      });
    }
  } catch { /* non-critical */ }
}

async function loadOutlets(): Promise<void> {
  try {
    const res = await api.get<{ outlets: OutletRef[] }>('/outlets');
    outlets = (res.outlets ?? []).map((o: any) => ({
      id: o.id, name: o.name, latitude: o.latitude, longitude: o.longitude,
    }));
    outletsLoaded = true;
  } catch {
    // offline: retry on next position tick
  }
}

function nearestOutlet(lat: number, lon: number): { outlet: OutletRef; distanceM: number } | null {
  let best: { outlet: OutletRef; distanceM: number } | null = null;
  for (const o of outlets) {
    const d = haversineM(lat, lon, o.latitude, o.longitude);
    if (!best || d < best.distanceM) best = { outlet: o, distanceM: d };
  }
  return best;
}

export const useGeofenceStore = create<GeofenceState>((set, get) => ({
  mode: 'travel',
  currentOutlet: null,
  sessionStart: Date.now(),
  todayTotals: { visit: 0, travel: 0, break: 0 },
  perOutletToday: {},
  watching: false,
  istirahat: false,
  lastAccuracy: null,

  startWatching: async () => {
    if (get().watching) return;
    const granted = await Location.requestForegroundPermissionsAsync();
    if (!granted.granted) return;

    if (!outletsLoaded) await loadOutlets();
    await flushUnsyncedSessions();

    // Rebuild today's totals from persisted sessions: the store is memory-only
    // and an app kill would otherwise reset the stopwatches to zero.
    const rebuilt = sumTodayTotals(
      getLocalDb().getAllSync<TimeSessionRow>('SELECT * FROM time_sessions'),
      dayStartMs(Date.now()),
    );

    firstFixPending = true;
    set({
      watching: true,
      sessionStart: Date.now(),
      todayTotals: rebuilt.todayTotals,
      perOutletToday: rebuilt.perOutletToday,
    });

    // Persist the running session when the app goes to background (kill-safe),
    // and do not bill the suspended interval after it comes back.
    if (!appStateSub) {
      appStateSub = AppState.addEventListener('change', (status) => {
        const s = useGeofenceStore.getState();
        if (!s.watching) return;
        if (status === 'background') {
          persistSession(s.mode, s.currentOutlet?.id ?? null, s.currentOutlet?.name ?? null, s.sessionStart, Date.now());
          set({ sessionStart: Date.now() });
        } else if (status === 'active') {
          set({ sessionStart: Date.now() });
        }
      });
    }

    watchSub = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: 5000,
        distanceInterval: 10,
      },
      (pos) => {
        const state = get();
        const now = Date.now();
        const { latitude, longitude, accuracy } = pos.coords;
        state.lastAccuracy = accuracy ?? null;

        // First fix: adopt the real mode, bill nothing for the guessed prefix.
        if (firstFixPending) {
          firstFixPending = false;
          if (!state.istirahat) {
            const near = nearestOutlet(latitude, longitude);
            const inOutlet = near && near.distanceM <= OUTLET_RADIUS_M ? near.outlet : null;
            set({
              mode: inOutlet ? 'visit' : 'travel',
              currentOutlet: inOutlet,
              sessionStart: now,
              lastAccuracy: accuracy ?? null,
            });
            return;
          }
          set({ sessionStart: now, lastAccuracy: accuracy ?? null });
          return;
        }

        // Break overrides everything: accumulate break time, ignore transitions.
        if (state.istirahat) {
          if (state.mode !== 'break') {
            // pause current session and switch into break mode
            persistSession(state.mode, state.currentOutlet?.id ?? null, state.currentOutlet?.name ?? null, state.sessionStart, now);
            set((s) => ({
              mode: 'break',
              currentOutlet: null,
              sessionStart: now,
              todayTotals: { ...s.todayTotals },
            }));
          }
          set({ lastAccuracy: accuracy ?? null });
          return;
        }

        // Leaving break mode: resume from current position semantics below.
        const near = nearestOutlet(latitude, longitude);
        const inOutlet = near && near.distanceM <= OUTLET_RADIUS_M ? near.outlet : null;

        if (inOutlet) {
          // Inside an outlet → visit mode for that outlet
          const same = state.mode === 'visit' && state.currentOutlet?.id === inOutlet.id;
          if (!same) {
            if (state.mode !== 'break') {
              persistSession(state.mode, state.currentOutlet?.id ?? null, state.currentOutlet?.name ?? null, state.sessionStart, now);
              set((s) => ({
                todayTotals: {
                  ...s.todayTotals,
                  [s.mode]: s.todayTotals[s.mode] + (now - s.sessionStart),
                },
                perOutletToday: s.mode === 'visit' && s.currentOutlet
                  ? { ...s.perOutletToday, [s.currentOutlet.id]: { name: s.currentOutlet.name, ms: (s.perOutletToday[s.currentOutlet.id]?.ms ?? 0) + (now - s.sessionStart) } }
                  : s.perOutletToday,
              }));
            }
            set((s) => ({
              mode: 'visit',
              currentOutlet: inOutlet,
              sessionStart: now,
              lastAccuracy: accuracy ?? null,
            }));
          } else {
            set({ lastAccuracy: accuracy ?? null });
          }
        } else {
          // Outside every outlet → travel mode
          if (state.mode !== 'travel') {
            if (state.mode !== 'break') {
              persistSession(state.mode, state.currentOutlet?.id ?? null, state.currentOutlet?.name ?? null, state.sessionStart, now);
              set((s) => ({
                todayTotals: {
                  ...s.todayTotals,
                  [s.mode]: s.todayTotals[s.mode] + (now - s.sessionStart),
                },
                perOutletToday: s.mode === 'visit' && s.currentOutlet
                  ? { ...s.perOutletToday, [s.currentOutlet.id]: { name: s.currentOutlet.name, ms: (s.perOutletToday[s.currentOutlet.id]?.ms ?? 0) + (now - s.sessionStart) } }
                  : s.perOutletToday,
              }));
            }
            set((s) => ({
              mode: 'travel',
              currentOutlet: null,
              sessionStart: now,
              lastAccuracy: accuracy ?? null,
            }));
          } else {
            set({ lastAccuracy: accuracy ?? null });
          }
        }
      },
    );
  },

  stopWatching: () => {
    const s = useGeofenceStore.getState();
    // Close the running session so no time is lost when the app logs out.
    if (s.watching) {
      persistSession(s.mode, s.currentOutlet?.id ?? null, s.currentOutlet?.name ?? null, s.sessionStart, Date.now());
    }
    if (watchSub) {
      watchSub.remove();
      watchSub = null;
    }
    if (appStateSub) {
      appStateSub.remove();
      appStateSub = null;
    }
    set({ watching: false });
  },

  toggleIstirahat: () => {
    const state = get();
    const now = Date.now();
    if (state.istirahat) {
      // Resume: close the break session, restart travel until the next fix
      persistSession('break', null, null, state.sessionStart, now);
      set((s) => ({
        istirahat: false,
        mode: 'travel',
        currentOutlet: null,
        sessionStart: now,
        todayTotals: { ...s.todayTotals, break: s.todayTotals.break + (now - s.sessionStart) },
      }));
    } else {
      // Pause: close whatever is running, start break
      persistSession(state.mode, state.currentOutlet?.id ?? null, state.currentOutlet?.name ?? null, state.sessionStart, now);
      set((s) => ({
        istirahat: true,
        mode: 'break',
        currentOutlet: null,
        sessionStart: now,
        todayTotals: {
          ...s.todayTotals,
          [s.mode]: s.todayTotals[s.mode] + (now - s.sessionStart),
        },
        perOutletToday: s.mode === 'visit' && s.currentOutlet
          ? { ...s.perOutletToday, [s.currentOutlet.id]: { name: s.currentOutlet.name, ms: (s.perOutletToday[s.currentOutlet.id]?.ms ?? 0) + (now - s.sessionStart) } }
          : s.perOutletToday,
      }));
    }
  },
}));

/** Live stopwatch display value for the current session (ms so far, uncommitted). */
export function currentSessionMs(): number {
  const s = useGeofenceStore.getState();
  return Date.now() - s.sessionStart;
}
