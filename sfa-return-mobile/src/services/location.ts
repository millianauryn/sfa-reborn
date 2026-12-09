// SFA Return — location service (expo-location).
// Check-in log is persisted in on-device SQLite (src/db/local.ts).
import * as Location from 'expo-location';
import { getLocalDb } from '../db/local';

export interface GpsFix {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  timestamp: number;
}

export async function requestLocationPermission(): Promise<boolean> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

/** Get a single high-accuracy fix. Returns null when permission is denied or the fix fails. */
export async function getCurrentLocation(): Promise<GpsFix | null> {
  const granted = await requestLocationPermission();
  if (!granted) return null;
  try {
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? null,
      timestamp: pos.timestamp,
    };
  } catch {
    return null;
  }
}

/** "GPS Locked • 8m" / "GPS Locked" / "GPS Off" */
export function gpsStatusLabel(fix: GpsFix | null): string {
  if (!fix) return 'GPS Off';
  if (fix.accuracy != null) return `GPS Locked • ${Math.round(fix.accuracy)}m`;
  return 'GPS Locked';
}

/** Local check-in log (persisted on device until a backend visit endpoint exists). */
export interface CheckIn {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  at: number;
}

interface CheckInRow {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  at: number;
}

export async function saveCheckIn(fix: GpsFix, label: string): Promise<CheckIn> {
  const checkIn: CheckIn = {
    id: `ci-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label,
    latitude: fix.latitude,
    longitude: fix.longitude,
    accuracy: fix.accuracy,
    at: Date.now(),
  };
  getLocalDb().runSync(
    'INSERT INTO check_ins (id, label, latitude, longitude, accuracy, at) VALUES (?, ?, ?, ?, ?, ?)',
    [checkIn.id, checkIn.label, checkIn.latitude, checkIn.longitude, checkIn.accuracy, checkIn.at],
  );
  return checkIn;
}

export async function getCheckIns(): Promise<CheckIn[]> {
  const rows = getLocalDb().getAllSync<CheckInRow>(
    'SELECT * FROM check_ins ORDER BY at DESC LIMIT 100',
  );
  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    latitude: row.latitude,
    longitude: row.longitude,
    accuracy: row.accuracy,
    at: row.at,
  }));
}

export function checkInMapsUrl(checkIn: CheckIn): string {
  return `https://maps.google.com/?q=${checkIn.latitude},${checkIn.longitude}`;
}
