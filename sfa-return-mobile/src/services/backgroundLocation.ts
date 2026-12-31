// Background GPS tracking (expo-location + expo-task-manager).
// Points are written to the offline queue as 'checkin' ops, so the normal
// batch sync uploads them and the server records location points.
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { enqueue } from './offlineQueue';

export const BACKGROUND_LOCATION_TASK = 'sfa-background-location';
const LAST_POINT_KEY = 'sfa_last_bg_point';
// OS updates can arrive far more often than the requested interval (GPS
// jitter indoors). Keep at most one queued point per minute.
const MIN_INTERVAL_MS = 60_000;

if (!TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)) {
  TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
    if (error) return;
    const locations = (data as any)?.locations as Location.LocationObject[] | undefined;
    if (!locations?.length) return;
    const latest = locations[locations.length - 1];
    // Geofence transitions keep running while backgrounded/killed: timers
    // (minute-per-outlet, travel) stay correct without the app open.
    // Runs before the recording-window guard because it is what opens the
    // window (office exit / first outlet stamps) in the first place.
    try {
      const { processBackgroundFix } = await import('./geofence');
      await processBackgroundFix({
        latitude: latest.coords.latitude,
        longitude: latest.coords.longitude,
        accuracy: latest.coords.accuracy ?? null,
      });
    } catch { /* geofence state machine is best-effort in headless context */ }
    // Window guard (mirrors the foreground watch): record only after today's
    // office exit (first travel) or Start Visit (first outlet), whichever
    // came first, until Back to Office / End of Day.
    // Keys mirror geofence.ts (kept local here to avoid import cycles).
    try {
      const today = new Date().toDateString();
      const isTodayStamp = (n: number) => !Number.isNaN(n) && new Date(n).toDateString() === today;
      const sv = Number(await AsyncStorage.getItem('sfa_start_visit'));
      const ts = Number(await AsyncStorage.getItem('sfa_travel_start'));
      if (!isTodayStamp(sv) && !isTodayStamp(ts)) return;
      const fd = Number(await AsyncStorage.getItem('sfa_full_day'));
      if (isTodayStamp(fd)) return;
      const bto = Number(await AsyncStorage.getItem('sfa_back_to_office'));
      if (isTodayStamp(bto)) return;
    } catch { return; }
    const now = Date.now();
    const last = Number(await AsyncStorage.getItem(LAST_POINT_KEY)) || 0;
    if (now - last < MIN_INTERVAL_MS) return;
    await AsyncStorage.setItem(LAST_POINT_KEY, String(now));
    await enqueue({
      entity: 'checkin',
      operation: 'create',
      payload: {
        latitude: latest.coords.latitude,
        longitude: latest.coords.longitude,
        accuracy: latest.coords.accuracy ?? null,
        at: latest.timestamp ?? Date.now(),
        label: 'Background tracking',
      },
      label: 'Lokasi background',
    });
  });
}

/** Start OS-level location updates. Returns false when permission is missing. */
export async function startBackgroundTracking(): Promise<boolean> {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== 'granted') return false;
    const bg = await Location.requestBackgroundPermissionsAsync();
    if (bg.status !== 'granted') return false;
    if (await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)) return true;
    await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
      // Battery-aware: one fix per minute, or every 50 m while moving.
      timeInterval: 60_000,
      distanceInterval: 50,
      pausesUpdatesAutomatically: false,
      foregroundService: {
        notificationTitle: 'SFA Return aktif',
        notificationBody: 'Merekam lokasi kunjungan di background',
        notificationColor: '#111827',
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function stopBackgroundTracking(): Promise<void> {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }
  } catch { /* nothing to stop */ }
}
