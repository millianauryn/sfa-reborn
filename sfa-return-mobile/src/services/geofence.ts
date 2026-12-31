// SFA Return — automatic geofence time tracking (no start/stop buttons).
//
// State machine driven by GPS position vs outlet coordinates:
//   IN outlet radius (default 100m, per-outlet override)  → 'visit' stopwatch
//   OUT of any outlet radius, after exiting the office
//     radius (default 200m)                              → 'travel' runs
//   Istirahat toggled ON       → 'break'  stopwatch runs; visit/travel paused
// Every transition is persisted to the local time_sessions SQLite table.
import * as Location from 'expo-location';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { getLocalDb } from '../db/local';
import { api } from '../utils/api';
import { enqueue, loadQueue } from './offlineQueue';
import { dayStartMs, evaluateGeofenceCandidate, haversineM, MAX_FIX_ACCURACY_M, nextGeofenceState, OFFICE_RADIUS_M, outletRadiusM, sumTodayTotals } from './geofenceCore';

export type GeofenceMode = 'travel' | 'visit' | 'break';

// True when Full Day was pressed today: field inputs are locked until the
// next day's Absen Go.
export function isDayClosed(): boolean {
  const fd = useGeofenceStore.getState().fullDayAt;
  return fd != null && new Date(fd).toDateString() === new Date().toDateString();
}

export const DAY_CLOSED_MESSAGE = 'Hari kerja sudah ditutup. Absen Go lagi besok.';

/** True after Back to Office was pressed today: recording window closed. */
export function isBackToOffice(): boolean {
  const bto = useGeofenceStore.getState().backToOfficeAt;
  return bto != null && new Date(bto).toDateString() === new Date().toDateString();
}

interface OutletRef {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  /** Effective visit radius (meters), resolved at load time. */
  radiusM?: number | null;
}

interface OfficeRef {
  latitude: number;
  longitude: number;
  radiusM: number;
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
  goStarted: boolean;           // work day started (Go pressed or first outlet)
  goAt: number | null;
  atOffice: boolean;            // inside office radius, pre-first-visit: nothing bills
  officeExited: boolean;         // confirmed out of office radius today: recording window open
  startVisitAt: number | null;  // first outlet entry: GPS recording window opens
  backToOfficeAt: number | null;
  fullDayAt: number | null;

  startWatching: () => Promise<void>;
  stopWatching: () => void;
  toggleIstirahat: () => void;
  pressGo: () => void;
  pressBackToOffice: () => void;
  pressFullDay: () => void;
}

let watchSub: Location.LocationSubscription | null = null;
let appStateSub: { remove: () => void } | null = null;
// First GPS fix after start only establishes the mode: the segment between
// startWatching and that fix was a guess (travel), never bill it.
let firstFixPending = false;
// Hysteresis state: candidate mode waiting for confirmatory fixes.
let pendingCandidateKey: string | null = null;
let pendingCandidateCount = 0;
let outlets: OutletRef[] = [];
let outletsLoaded = false;
// Foreground GPS points for the live map: the OS background task only fires
// while backgrounded, so an open app used to move the timers but never the
// map marker. Throttled enqueue from the watch callback closes that gap.
let lastForegroundPointAt = 0;
// Office (branch) anchor for the travel-start gate; null when the branch has
// no valid coordinates configured (travel then bills from Go, fallback).
let officeRef: OfficeRef | null = null;
let officeExited = false;
// Consecutive fixes estimated outside the office radius; exit is only
// confirmed after 2 of them so one drifting indoor fix cannot start billing.
let outsideOfficeCount = 0;

// The work day starts on Go (or at the first outlet) and survives restarts.
const GO_KEY = 'sfa_go_started';
const SV_KEY = 'sfa_start_visit';
const TS_KEY = 'sfa_travel_start';
const BTO_KEY = 'sfa_back_to_office';
const FD_KEY = 'sfa_full_day';
const isToday = (ms: number): boolean => new Date(ms).toDateString() === new Date().toDateString();
async function saveGo(at: number | null): Promise<void> {
  try {
    if (at == null) await AsyncStorage.removeItem(GO_KEY);
    else await AsyncStorage.setItem(GO_KEY, String(at));
  } catch { /* non-critical */ }
}
async function saveStamp(key: string, at: number | null): Promise<void> {
  try {
    if (at == null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, String(at));
  } catch { /* non-critical */ }
}

/**
 * Start Visit opens at the first outlet entry today. The background task
 * also starts recording at office exit (sfa_travel_start), because travel
 * billing now begins there; inside the office radius nothing is billed.
 */
function markStartVisit(now: number): void {
  if (useGeofenceStore.getState().startVisitAt) return;
  useGeofenceStore.setState({ startVisitAt: now });
  void saveStamp(SV_KEY, now);
}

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

let officeLoadInFlight = false;

/** Office anchor: the signed-in user's branch (position -> branch). Retryable:
 *  a transient failure at startup must not disable the office gate all day. */
async function loadOffice(): Promise<void> {
  if (officeRef || officeLoadInFlight) return;
  officeLoadInFlight = true;
  try {
    const { useAuthStore } = await import('../stores');
    const posId = useAuthStore.getState().user?.positionId;
    const [masterRes, posRes, settingsRes] = await Promise.allSettled([
      api.get<{ branches: Array<{ id: number; latitude: number | null; longitude: number | null; radiusM: number | null }> }>('/master-data'),
      posId != null
        ? api.get<{ positions: Array<{ id: number; branchId: number | null }> }>('/positions')
        : Promise.reject(new Error('no position')),
      api.get<{ officeRadiusDefault: number }>('/settings'),
    ]);
    if (masterRes.status !== 'fulfilled') return;
    const officeDefault = settingsRes.status === 'fulfilled'
      ? (settingsRes.value.officeRadiusDefault ?? OFFICE_RADIUS_M)
      : OFFICE_RADIUS_M;
    const positions = posRes.status === 'fulfilled' ? posRes.value.positions : undefined;
    const branchId = positions?.find((p) => Number(p.id) === Number(posId))?.branchId ?? null;
    const branch = branchId != null ? (masterRes.value.branches ?? []).find((b) => Number(b.id) === Number(branchId)) : undefined;
    if (branch && branch.latitude != null && branch.longitude != null
      && Math.abs(branch.latitude) > 0.0001 && Math.abs(branch.longitude) > 0.0001) {
      officeRef = {
        latitude: branch.latitude,
        longitude: branch.longitude,
        radiusM: branch.radiusM ?? officeDefault,
      };
      saveGeoCache();
    }
  } catch { /* office unknown: travel bills from Go (fallback) */ }
  finally { officeLoadInFlight = false; }
}

async function loadOutlets(): Promise<void> {
  try {
    // Salesman-scoped + trimmed fields: phones only carry their own branch's
    // outlets (plus routed ones), not the whole 34k-outlet master.
    const { useAuthStore } = await import('../stores');
    const scopedUser = useAuthStore.getState().user?.username ?? '';
    const outletsPath = scopedUser
      ? `/outlets?fields=points&salesman=${encodeURIComponent(scopedUser)}`
      : '/outlets?fields=points';
    const [res, settingsRes] = await Promise.allSettled([
      api.get<{ outlets: OutletRef[] }>(outletsPath),
      api.get<{ outletRadiusDefault: number; officeRadiusDefault: number }>('/settings'),
    ]);
    const settings = settingsRes.status === 'fulfilled' ? settingsRes.value : null;
    const outletDefault = settings?.outletRadiusDefault ?? 100;
    if (res.status === 'fulfilled') {
      outlets = (res.value.outlets ?? [])
        // Outlets imported without coordinates (0,0) can never be entered;
        // skipping them also keeps the per-fix scan off dead rows.
        .filter((o: any) => o.latitude != null && o.longitude != null
          && Math.abs(o.latitude) > 0.0001 && Math.abs(o.longitude) > 0.0001)
        .map((o: any) => ({
          id: o.id, name: o.name, latitude: o.latitude, longitude: o.longitude,
          radiusM: o.radiusM ?? outletDefault,
        }));
      outletsLoaded = true;
    }
    saveGeoCache();
    void loadOffice();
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

function outletAt(lat: number, lon: number): OutletRef | null {
  let best: OutletRef | null = null;
  let bestDist = Infinity;
  for (const o of outlets) {
    const d = haversineM(lat, lon, o.latitude, o.longitude);
    if (d <= outletRadiusM(o) && d < bestDist) {
      best = o;
      bestDist = d;
    }
  }
  return best;
}

// ---- Background geofence processing -------------------------------------
// The foreground watch only runs while the app is open. The OS background
// location task keeps delivering fixes when backgrounded (and wakes a killed
// app headlessly), so transitions must also run there. A snapshot in
// AsyncStorage is the shared state between the two contexts.
const SNAPSHOT_KEY = 'sfa_geo_snapshot';
const GEO_CACHE_KEY = 'sfa_geo_cache';

interface GeoSnapshot {
  mode: GeofenceMode;
  currentOutlet: OutletRef | null;
  sessionStart: number;
  todayTotals: Record<GeofenceMode, number>;
  perOutletToday: Record<number, { name: string; ms: number }>;
  istirahat: boolean;
  goStarted: boolean;
  startVisitAt: number | null;
  backToOfficeAt: number | null;
  fullDayAt: number | null;
  atOffice: boolean;
  pendingKey: string | null;
  pendingCount: number;
  outsideOfficeCount: number;
  officeExited: boolean;
  savedAt: number;
}

function saveGeoCache(): void {
  void (async () => {
    let salesman = '';
    try {
      const { useAuthStore } = await import('../stores');
      salesman = useAuthStore.getState().user?.username ?? '';
    } catch { /* salesman tag is best-effort */ }
    await AsyncStorage.setItem(GEO_CACHE_KEY, JSON.stringify({ outlets, officeRef, salesman })).catch(() => {});
  })();
}

async function loadGeoCache(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(GEO_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { outlets?: OutletRef[]; officeRef?: OfficeRef | null; salesman?: string };
    // Cache is salesman-scoped: another account's branch outlets must not leak in.
    const { useAuthStore } = await import('../stores');
    const currentUser = useAuthStore.getState().user?.username ?? '';
    if (parsed.salesman && currentUser && parsed.salesman !== currentUser) return;
    if (!outletsLoaded && Array.isArray(parsed.outlets) && parsed.outlets.length > 0) {
      outlets = parsed.outlets;
      outletsLoaded = true;
    }
    if (!officeRef && parsed.officeRef) officeRef = parsed.officeRef;
  } catch { /* cache is best-effort */ }
}

function saveGeoSnapshot(s: GeofenceState): void {
  const snap: GeoSnapshot = {
    mode: s.mode,
    currentOutlet: s.currentOutlet,
    sessionStart: s.sessionStart,
    todayTotals: s.todayTotals,
    perOutletToday: s.perOutletToday,
    istirahat: s.istirahat,
    goStarted: s.goStarted,
    startVisitAt: s.startVisitAt,
    backToOfficeAt: s.backToOfficeAt,
    fullDayAt: s.fullDayAt,
    atOffice: s.atOffice,
    pendingKey: pendingCandidateKey,
    pendingCount: pendingCandidateCount,
    outsideOfficeCount,
    officeExited,
    savedAt: Date.now(),
  };
  void AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snap)).catch(() => {});
}

async function loadGeoSnapshot(): Promise<GeoSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as GeoSnapshot) : null;
  } catch { return null; }
}

async function saveSnapshotRecord(snap: GeoSnapshot): Promise<void> {
  snap.savedAt = Date.now();
  pendingCandidateKey = snap.pendingKey;
  pendingCandidateCount = snap.pendingCount;
  outsideOfficeCount = snap.outsideOfficeCount;
  officeExited = snap.officeExited;
  try { await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snap)); } catch { /* best-effort */ }
}

/**
 * Run one background fix through the same state machine as the foreground
 * watch, so visit/travel transitions and timer segments keep being recorded
 * while the app is backgrounded or killed. No-ops while the app is active
 * (the foreground watch owns the transitions then).
 */
export async function processBackgroundFix(fix: {
  latitude: number; longitude: number; accuracy: number | null;
}): Promise<void> {
  // The foreground watch owns transitions while it runs (same process,
  // foreground or merely backgrounded). This path is for the headless
  // wake-up after the app was killed, where no watch is running — checking
  // AppState instead would misfire in that context.
  if (useGeofenceStore.getState().watching) return;
  const { latitude, longitude, accuracy } = fix;
  if (accuracy != null && accuracy > MAX_FIX_ACCURACY_M) return;
  const snap = await loadGeoSnapshot();
  if (!snap || !snap.goStarted || snap.fullDayAt || snap.backToOfficeAt) return;
  if (!isToday(snap.savedAt)) return;
  if (!outletsLoaded) await loadGeoCache();
  if (!outletsLoaded) await loadOutlets();
  if (!officeRef) void loadOffice();

  const now = Date.now();
  pendingCandidateKey = snap.pendingKey;
  pendingCandidateCount = snap.pendingCount;
  outsideOfficeCount = snap.outsideOfficeCount;
  officeExited = snap.officeExited;

  const inOutlet = outletAt(latitude, longitude);

  // Pre-first-visit: office gate mirrors the foreground watch.
  if (!snap.startVisitAt && snap.mode !== 'visit' && Object.keys(snap.perOutletToday).length === 0) {
    if (inOutlet) {
      snap.startVisitAt = now;
      void saveStamp(SV_KEY, now);
    } else if (!snap.istirahat && officeRef) {
      const dOffice = haversineM(latitude, longitude, officeRef.latitude, officeRef.longitude);
      if (dOffice <= officeRef.radiusM) {
        snap.outsideOfficeCount = 0;
        snap.sessionStart = now;
        snap.atOffice = true;
        await saveSnapshotRecord(snap);
        useGeofenceStore.setState({ atOffice: true, sessionStart: now });
        return;
      }
      snap.outsideOfficeCount += 1;
      if (snap.outsideOfficeCount < 2) {
        snap.sessionStart = now;
        snap.atOffice = false;
        await saveSnapshotRecord(snap);
        return;
      }
      if (!snap.officeExited) {
        snap.officeExited = true;
        void saveStamp(TS_KEY, now);
      }
      snap.atOffice = false;
    }
  }

  if (!snap.istirahat && snap.mode !== 'break') {
    const desiredKey = inOutlet ? `outlet:${inOutlet.id}` : 'outside';
    const verdict = evaluateGeofenceCandidate({
      mode: snap.mode,
      currentOutletId: snap.currentOutlet?.id ?? null,
      desiredKey,
      pendingKey: snap.pendingKey,
      pendingCount: snap.pendingCount,
    });
    snap.pendingKey = verdict.pendingKey;
    snap.pendingCount = verdict.pendingCount;
    if (!verdict.allow) {
      await saveSnapshotRecord(snap);
      return;
    }
  }

  const transition = nextGeofenceState(
    {
      mode: snap.mode,
      currentOutlet: snap.currentOutlet,
      sessionStart: snap.sessionStart,
      istirahat: snap.istirahat,
      todayTotals: snap.todayTotals,
      perOutletToday: snap.perOutletToday,
    },
    { latitude, longitude },
    outlets,
    now,
  );
  if (transition.persist) {
    const p = transition.persist;
    // At the office pre-first-visit nothing bills, so nothing persists.
    if (!(snap.atOffice && !snap.startVisitAt && p.type === 'travel')) {
      persistSession(p.type, p.outletId, p.outletName, p.startedAt, p.endedAt);
    }
  }
  snap.mode = transition.next.mode;
  snap.currentOutlet = transition.next.currentOutlet;
  snap.sessionStart = transition.next.sessionStart;
  snap.todayTotals = transition.next.todayTotals;
  snap.perOutletToday = transition.next.perOutletToday;
  if (snap.mode === 'visit') snap.atOffice = false;
  await saveSnapshotRecord(snap);
  useGeofenceStore.setState({
    mode: snap.mode,
    currentOutlet: snap.currentOutlet,
    sessionStart: snap.sessionStart,
    todayTotals: snap.todayTotals,
    perOutletToday: snap.perOutletToday,
    atOffice: snap.atOffice,
    officeExited: snap.officeExited,
    startVisitAt: snap.startVisitAt,
    lastAccuracy: accuracy ?? null,
  });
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
  goStarted: false,
  goAt: null,
  atOffice: false,
  officeExited: false,
  startVisitAt: null,
  backToOfficeAt: null,
  fullDayAt: null,

  pressGo: () => {
    const s = get();
    // Sequential day: Go only once, never after the day is closed.
    if (s.goStarted || s.fullDayAt) return;
    const now = Date.now();
    set({ goStarted: true, goAt: now, sessionStart: now });
    void saveGo(now);
  },

  pressBackToOffice: () => {
    const s = get();
    const now = Date.now();
    // Only after Go, once, and before End of Day.
    if (!s.goStarted || s.backToOfficeAt || s.fullDayAt) return;
    if (s.watching) {
      persistSession(s.mode, s.currentOutlet?.id ?? null, s.currentOutlet?.name ?? null, s.sessionStart, now);
    }
    const ms = Math.max(0, now - s.sessionStart);
    set({
      backToOfficeAt: now,
      sessionStart: now,
      todayTotals: { ...s.todayTotals, [s.mode]: s.todayTotals[s.mode] + ms },
      perOutletToday: s.mode === 'visit' && s.currentOutlet
        ? {
            ...s.perOutletToday,
            [s.currentOutlet.id]: {
              name: s.currentOutlet.name,
              ms: (s.perOutletToday[s.currentOutlet.id]?.ms ?? 0) + ms,
            },
          }
        : s.perOutletToday,
    });
    void saveStamp(BTO_KEY, now);
  },

  pressFullDay: () => {
    const s = get();
    const now = Date.now();
    // End of Day requires Back to Office first: the day cannot be skipped.
    if (!s.backToOfficeAt || s.fullDayAt) return;
    if (s.watching) {
      persistSession(s.mode, s.currentOutlet?.id ?? null, s.currentOutlet?.name ?? null, s.sessionStart, now);
    }
    const ms = Math.max(0, now - s.sessionStart);
    set({
      fullDayAt: now,
      sessionStart: now,
      todayTotals: { ...s.todayTotals, [s.mode]: s.todayTotals[s.mode] + ms },
    });
    void saveStamp(FD_KEY, now);
    // Queue the supervisor digest ping; it syncs with the rest of the day's
    // data and the server notifies approvers with EC/collection numbers.
    void enqueue({
      entity: 'day_close',
      operation: 'create',
      payload: { date: localDate(now) },
      label: 'Digest akhir hari',
    }).catch(() => { /* digest is best-effort */ });
    // Day closed: stop GPS watching entirely — nothing records or syncs
    // GPS after End of Day until tomorrow's Absen Go.
    get().stopWatching();
  },

  startWatching: async () => {
    if (get().watching) return;
    const granted = await Location.requestForegroundPermissionsAsync();
    if (!granted.granted) return;

    if (!outletsLoaded) await loadGeoCache();
    if (!outletsLoaded) await loadOutlets();
    await flushUnsyncedSessions();

    // Rebuild today's totals from persisted sessions: the store is memory-only
    // and an app kill would otherwise reset the stopwatches to zero.
    const rebuilt = sumTodayTotals(
      getLocalDb().getAllSync<TimeSessionRow>('SELECT * FROM time_sessions'),
      dayStartMs(Date.now()),
    );

    let goAt: number | null = null;
    let svAt: number | null = null;
    let btoAt: number | null = null;
    let fullDayAt: number | null = null;
    try {
      const raw = await AsyncStorage.getItem(GO_KEY);
      const n = Number(raw);
      if (raw && !Number.isNaN(n) && isToday(n)) goAt = n;
      const sv = Number(await AsyncStorage.getItem(SV_KEY));
      if (sv && isToday(sv)) svAt = sv;
      const ts = Number(await AsyncStorage.getItem(TS_KEY));
      officeExited = !!(ts && isToday(ts));
      const b = Number(await AsyncStorage.getItem(BTO_KEY));
      if (b && isToday(b)) btoAt = b;
      const f = Number(await AsyncStorage.getItem(FD_KEY));
      if (f && isToday(f)) fullDayAt = f;
      const snap = await loadGeoSnapshot();
      if (snap && isToday(snap.savedAt)) {
        pendingCandidateKey = snap.pendingKey;
        pendingCandidateCount = snap.pendingCount;
        outsideOfficeCount = snap.outsideOfficeCount;
      }
    } catch { /* non-critical */ }

    firstFixPending = true;
    set({
      watching: fullDayAt == null,
      goStarted: goAt != null,
      goAt,
      startVisitAt: svAt,
      officeExited,
      backToOfficeAt: btoAt,
      fullDayAt,
      sessionStart: Date.now(),
      todayTotals: rebuilt.todayTotals,
      perOutletToday: rebuilt.perOutletToday,
    });

    // Day already closed today: GPS window (Go to End of Day) is over.
    if (fullDayAt) return;

    // Persist the running session when the app goes to background (kill-safe),
    // and do not bill the suspended interval after it comes back.
    if (!appStateSub) {
      appStateSub = AppState.addEventListener('change', (status) => {
        const s = useGeofenceStore.getState();
        if (!s.watching) return;
        if (status === 'background') {
          const now = Date.now();
          // At the office pre-first-visit nothing bills: no segment to close.
          const billable = !(s.atOffice && !s.startVisitAt);
          if (billable) {
            persistSession(s.mode, s.currentOutlet?.id ?? null, s.currentOutlet?.name ?? null, s.sessionStart, now);
          }
          // Add the segment to the in-memory totals too, then reset: otherwise
          // the stopwatches under-count every backgrounded segment until the
          // next app start rebuilds from SQLite.
          set((st) => ({
            sessionStart: now,
            todayTotals: billable
              ? { ...st.todayTotals, [st.mode]: st.todayTotals[st.mode] + (now - st.sessionStart) }
              : st.todayTotals,
            perOutletToday: billable && st.mode === 'visit' && st.currentOutlet
              ? {
                  ...st.perOutletToday,
                  [st.currentOutlet.id]: {
                    name: st.currentOutlet.name,
                    ms: (st.perOutletToday[st.currentOutlet.id]?.ms ?? 0) + (now - st.sessionStart),
                  },
                }
              : st.perOutletToday,
          }));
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

        // Accuracy gate: a fix whose own error radius exceeds the usable
        // limit (100 m, the default outlet radius) cannot reliably place the
        // salesman inside/outside it. Ignore it for decisions; billing
        // continues into the current mode. Indoor fixes at 65–100 m pass.
        if (accuracy != null && accuracy > MAX_FIX_ACCURACY_M) {
          set({ lastAccuracy: accuracy });
          return;
        }

        // Live-map points from the foreground watch. Recording window (same
        // guard on every source): opens at office exit / first outlet
        // (Start Visit), closes at Back to Office — End of Day requires BTO
        // first, so nothing records after the return either. 30 s throttle.
        if (state.goStarted && !state.fullDayAt && !state.backToOfficeAt && (state.startVisitAt != null || officeExited)
          && now - lastForegroundPointAt >= 30_000) {
          lastForegroundPointAt = now;
          void enqueue({
            entity: 'checkin',
            operation: 'create',
            payload: {
              latitude, longitude, accuracy: accuracy ?? null, at: now,
              label: state.mode === 'visit' && state.currentOutlet
                ? `Kunjungan ${state.currentOutlet.name}`
                : 'GPS foreground',
            },
            label: 'Lokasi foreground',
          }).catch(() => { /* offline: stays queued */ });
        }

        // First fix: adopt the real mode, bill nothing for the guessed prefix.
        if (firstFixPending) {
          firstFixPending = false;
          if (!state.istirahat) {
            const inOutlet = outletAt(latitude, longitude);
            if (inOutlet) markStartVisit(now);
            set({
              mode: inOutlet ? 'visit' : 'travel',
              currentOutlet: inOutlet,
              sessionStart: now,
              lastAccuracy: accuracy ?? null,
            });
            return;
          }
          // Break already has its sessionStart from the toggle: keep it, the
          // segment is real time and must not be dropped.
          set({ lastAccuracy: accuracy ?? null });
          return;
        }

        // Work day not started: bill nothing. Go (manual) or reaching the
        // first outlet starts it, matching the ESKA work order.
        if (!state.goStarted) {
          const inOutlet = outletAt(latitude, longitude);
          if (!inOutlet) {
            set({ mode: 'travel', currentOutlet: null, sessionStart: now, lastAccuracy: accuracy ?? null });
            return;
          }
          void saveGo(now);
          markStartVisit(now);
          set({
            goStarted: true, goAt: now,
            mode: 'visit', currentOutlet: inOutlet, sessionStart: now,
            lastAccuracy: accuracy ?? null,
          });
          return;
        }

        // Day closed: bill nothing more until tomorrow.
        if (state.fullDayAt) {
          set({ sessionStart: now });
          return;
        }

        // Back at the office: travel timer and GPS recording both stopped at
        // the BTO press. Keep watching for the accuracy readout; End of Day
        // (which requires BTO first) stops the watch entirely.
        if (state.backToOfficeAt) {
          set({ sessionStart: now, lastAccuracy: accuracy ?? null });
          return;
        }

        // Before the first outlet (Start Visit): reaching the outlet opens
        // the visit, but travel is only billed once the office radius
        // (default 200 m) has been exited — confirmed by 2 consecutive fixes
        // outside it, so one drifting indoor fix cannot start the timer.
        // While inside, atOffice=true and the session clock resets per fix.
        if (!state.startVisitAt && state.mode !== 'visit' && Object.keys(state.perOutletToday).length === 0) {
          if (!officeRef) void loadOffice();
          const inOutlet = outletAt(latitude, longitude);
          if (inOutlet) {
            markStartVisit(now);
            set({
              mode: 'visit',
              currentOutlet: inOutlet,
              sessionStart: now,
              atOffice: false,
              lastAccuracy: accuracy ?? null,
            });
            return;
          }
          if (!state.istirahat && officeRef) {
            const dOffice = haversineM(latitude, longitude, officeRef.latitude, officeRef.longitude);
            if (dOffice <= officeRef.radiusM) {
              outsideOfficeCount = 0;
              set({ sessionStart: now, atOffice: true, lastAccuracy: accuracy ?? null });
              return;
            }
            outsideOfficeCount += 1;
            if (outsideOfficeCount < 2) {
              set({ sessionStart: now, atOffice: false, lastAccuracy: accuracy ?? null });
              return;
            }
            if (!officeExited) {
              officeExited = true;
              void saveStamp(TS_KEY, now);
            }
            set({ atOffice: false, officeExited: true, lastAccuracy: accuracy ?? null });
            // Outside the office: fall through to normal hysteresis/transition
            // below so travel bills from this exit fix onward.
          } else if (!state.istirahat && !officeRef) {
            // No office configured: bill travel from Go (fallback); fall
            // through with the session started at the first fix.
            set({ atOffice: false, lastAccuracy: accuracy ?? null });
          }
        }

        // Hysteresis: require consecutive agreeing fixes before flipping
        // visit<->travel, so one jitter spike cannot split a session.
        // While unconfirmed, time keeps billing into the current mode.
        if (!state.istirahat && state.mode !== 'break') {
          const insideNow = outletAt(latitude, longitude);
          const desiredKey = insideNow ? `outlet:${insideNow.id}` : 'outside';
          const verdict = evaluateGeofenceCandidate({
            mode: state.mode,
            currentOutletId: state.currentOutlet?.id ?? null,
            desiredKey,
            pendingKey: pendingCandidateKey,
            pendingCount: pendingCandidateCount,
          });
          pendingCandidateKey = verdict.pendingKey;
          pendingCandidateCount = verdict.pendingCount;
          if (!verdict.allow) {
            set({ lastAccuracy: accuracy ?? null });
            return;
          }
        }

        // Break overrides everything: accumulate break time, ignore transitions.
        // All transition decisions live in the pure core so they are unit-tested.
        const transition = nextGeofenceState(
          {
            mode: state.mode,
            currentOutlet: state.currentOutlet,
            sessionStart: state.sessionStart,
            istirahat: state.istirahat,
            todayTotals: state.todayTotals,
            perOutletToday: state.perOutletToday,
          },
          { latitude, longitude },
          outlets,
          now,
        );
        if (transition.persist) {
          const p = transition.persist;
          persistSession(p.type, p.outletId, p.outletName, p.startedAt, p.endedAt);
        }
        set({
          mode: transition.next.mode,
          currentOutlet: transition.next.currentOutlet,
          sessionStart: transition.next.sessionStart,
          todayTotals: transition.next.todayTotals,
          perOutletToday: transition.next.perOutletToday,
          lastAccuracy: accuracy ?? null,
        });
      },
    );
  },

  stopWatching: () => {
    const s = useGeofenceStore.getState();
    // Close the running session so no time is lost when the app logs out.
    // Skipped after End of Day: pressFullDay already closed the segment.
    if (s.watching && !s.fullDayAt) {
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
    // Day closed: no timer may run again until tomorrow's Absen Go.
    if (state.fullDayAt) return;
    pendingCandidateKey = null;
    pendingCandidateCount = 0;
    const now = Date.now();
    // `mode` can be 'break' while the flag is out of sync (app restart), so
    // either one means the break is active and the next press resumes work.
    if (state.istirahat || state.mode === 'break') {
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

// Persist every state change so the background task can resume the same
// machine after the app is backgrounded or killed.
useGeofenceStore.subscribe((s) => saveGeoSnapshot(s));

/** Live stopwatch display value for the current session (ms so far, uncommitted). */
export function currentSessionMs(): number {
  const s = useGeofenceStore.getState();
  if (s.fullDayAt) return 0;
  return Date.now() - s.sessionStart;
}
