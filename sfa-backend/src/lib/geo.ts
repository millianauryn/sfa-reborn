// Geo helpers: distances, location-point persistence, branch/region name maps.
import { eq } from 'drizzle-orm';
import { db, schema } from '../db';

/**
 * Haversine distance in meters between two lat/lng points.
 */
export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Visit-map radius: an input is "in radius" within 50 m of its outlet. */
export const OUTLET_RADIUS_M = 50;

/**
 * Persist a GPS point for the live map, resolving position → branch → region.
 * source: 'order' (captured with a synced document) | 'checkin' (explicit).
 */
export async function recordLocationPoint(gps: { latitude: number; longitude: number; accuracy?: number | null }, meta: {
  salesman?: string | null;
  positionId?: number | null;
  outletId?: number | null;
  source: 'order' | 'checkin';
  label?: string | null;
  /** Client fix time (epoch ms); stored as created_at so offline-queued
   *  points keep their real position in the day, not the sync time. */
  at?: number | null;
}): Promise<void> {
  let branchId: number | null = null;
  let regionId: number | null = null;
  const positionIdNum = meta.positionId != null ? Number(meta.positionId) : null;
  if (positionIdNum && Number.isFinite(positionIdNum)) {
    const positions = await db.select().from(schema.positions)
      .where(eq(schema.positions.id, positionIdNum)).limit(1);
    const position = positions[0];
    if (position?.branchId) {
      branchId = position.branchId;
      const branches = await db.select().from(schema.branches)
        .where(eq(schema.branches.id, position.branchId)).limit(1);
      regionId = branches[0]?.regionId ?? null;
    }
  }
  await db.insert(schema.locationPoints).values({
    salesman: meta.salesman ?? null,
    positionId: positionIdNum,
    branchId,
    regionId,
    outletId: meta.outletId != null ? Number(meta.outletId) : null,
    latitude: gps.latitude,
    longitude: gps.longitude,
    accuracy: gps.accuracy ?? null,
    source: meta.source,
    label: meta.label ?? null,
    ...(meta.at != null && Number.isFinite(meta.at)
      ? { createdAt: new Date(meta.at).toISOString().slice(0, 19).replace('T', ' ') }
      : {}),
  });
}

// Cached branch/region name maps: the live map polls every few seconds and
// these change almost never. 30s TTL bounds staleness for admin renames.
let nameMapsCache: { at: number; branches: Map<number, string>; regions: Map<number, string> } | null = null;
const NAME_MAPS_TTL_MS = 30_000;
export async function getNameMaps() {
  const cached = nameMapsCache;
  if (cached && Date.now() - cached.at < NAME_MAPS_TTL_MS) return cached;
  const branches = new Map<number, string>((await db.select().from(schema.branches)).map((b: any) => [b.id, b.name]));
  const regions = new Map<number, string>((await db.select().from(schema.regions)).map((r: any) => [r.id, r.name]));
  nameMapsCache = { at: Date.now(), branches, regions };
  return nameMapsCache;
}
