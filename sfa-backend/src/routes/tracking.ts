import { Elysia, t } from 'elysia';
import { mkdirSync } from 'fs';
import { eq, and, desc, asc, sql, inArray, count } from 'drizzle-orm';
import { db, schema, insertReturningId } from '../db';
import { hashPassword, verifyPassword, createToken, hashToken } from '../auth';
import { extractToken, getSessionUser, audit, hasRole, type Role } from '../session';
import { pushToUser } from '../push';
import {
  IS_PROD, DOC_MUTATION_ROLES, PAYMENT_METHODS, APPROVAL_ROLES, APPROVAL_TYPES, ADMIN_ROLES,
  unauthorized, forbidden, publicUser, fmtDurationMs, notify,
} from '../lib/context';
import { insertOrderLines, replaceOrderLines, computeOrderTotals, getDocument, documentOpenAmount } from '../lib/orders';
import { distanceMeters, OUTLET_RADIUS_M, recordLocationPoint, getNameMaps } from '../lib/geo';
import { buildSupervisorDigest, upsertRouteAssignment, generateDailyPlans } from '../lib/callplan';
import { MASTER_ENTITIES, sanitizeMasterValues } from '../lib/master';
import { recordSyncOp } from '../lib/sync';

export const trackingRoutes = new Elysia()
  // ============ Live Tracking (2D map) ============
  .get('/api/tracking', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const regionId = url.searchParams.get('region_id');
    const branchId = url.searchParams.get('branch_id');
    const salesman = url.searchParams.get('salesman');
    const limit = Math.min(Number(url.searchParams.get('limit') || 500), 1000);

    const conditions = [];
    if (regionId) conditions.push(eq(schema.locationPoints.regionId, Number(regionId)));
    if (branchId) conditions.push(eq(schema.locationPoints.branchId, Number(branchId)));
    if (salesman) conditions.push(eq(schema.locationPoints.salesman, salesman));

    const base = db.select().from(schema.locationPoints);
    const filtered = conditions.length > 0 ? base.where(and(...conditions)) : base;
    const points = await filtered.orderBy(desc(schema.locationPoints.id)).limit(limit);

    const { branches: branchNames, regions: regionNames } = await getNameMaps();
    const allOutlets = (await db.select().from(schema.outlets)).filter((o: any) => o.isActive === 1);

    // Bounding box of the returned points, padded — outlets far outside it can
    // never be the plausible nearest for any point on this response.
    // shortcut: 0.1° (~11 km) pad, points >11 km from every outlet resolve no
    // outlet; raise the pad or add a spatial index if data spans denser areas.
    const PAD_DEG = 0.1;
    const MAX_PLAUSIBLE_M = 11_200;
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (const p of points) {
      if (p.latitude < minLat) minLat = p.latitude;
      if (p.latitude > maxLat) maxLat = p.latitude;
      if (p.longitude < minLon) minLon = p.longitude;
      if (p.longitude > maxLon) maxLon = p.longitude;
    }
    const nearPoints = allOutlets.filter((o: any) =>
      o.latitude >= minLat - PAD_DEG && o.latitude <= maxLat + PAD_DEG
      && o.longitude >= minLon - PAD_DEG && o.longitude <= maxLon + PAD_DEG);

    const resolveOutlet = (p: any) => {
      if (allOutlets.length === 0) return null;
      // Explicit link first; otherwise the nearest active outlet near the points
      let outlet = p.outletId != null ? allOutlets.find((o: any) => o.id === Number(p.outletId)) : undefined;
      if (!outlet) {
        outlet = nearPoints.reduce((best: any, o: any) => {
          const d = distanceMeters(p.latitude, p.longitude, o.latitude, o.longitude);
          return !best || d < best.d ? { ...o, d } : best;
        }, null);
        // No outlet inside the padded bbox at all, or the nearest is too far:
        // nothing plausibly nearby, so resolve to null (never deref a null).
        if (!outlet || outlet.d > MAX_PLAUSIBLE_M) return null;
      }
      const distance = distanceMeters(p.latitude, p.longitude, outlet.latitude, outlet.longitude);
      return {
        id: outlet.id,
        name: outlet.name,
        latitude: outlet.latitude,
        longitude: outlet.longitude,
        distanceM: Math.round(distance),
        inRadius: distance <= OUTLET_RADIUS_M,
      };
    };

    return {
      points: points.map((p: any) => {
        const outlet = resolveOutlet(p);
        return {
          id: p.id,
          salesman: p.salesman,
          positionId: p.positionId,
          branchId: p.branchId,
          branchName: branchNames.get(p.branchId) ?? null,
          regionId: p.regionId,
          regionName: regionNames.get(p.regionId) ?? null,
          latitude: p.latitude,
          longitude: p.longitude,
          accuracy: p.accuracy,
          source: p.source,
          label: p.label,
          createdAt: p.createdAt,
          outlet,
          outletRadiusM: OUTLET_RADIUS_M,
        };
      }),
      total: points.length,
    };
  })
  // ============ Time Sessions (geofence stopwatch reporting) ============
  .get('/api/tracking/time-sessions', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const date = url.searchParams.get('date');       // YYYY-MM-DD, optional
    const salesman = url.searchParams.get('salesman');

    const conditions = [];
    if (date) conditions.push(eq(schema.timeSessions.sessionDate, date));
    if (salesman) conditions.push(eq(schema.timeSessions.salesman, salesman));

    const base = db.select().from(schema.timeSessions);
    const filtered = conditions.length > 0 ? base.where(and(...conditions)) : base;
    const sessions = await filtered.orderBy(desc(schema.timeSessions.startedAt)).limit(1000);

    // Aggregate per salesman and per outlet for the requested window
    const bySalesman = new Map<string, { salesman: string; visit: number; travel: number; break: number; sessions: number }>();
    const byOutlet = new Map<string, { outlet: string; visitMs: number; visits: number }>();
    for (const s of sessions as any[]) {
      const key = s.salesman || 'unknown';
      const acc = bySalesman.get(key) ?? { salesman: key, visit: 0, travel: 0, break: 0, sessions: 0 };
      const dur = Number(s.durationMs ?? 0);
      if (s.type === 'visit') acc.visit += dur;
      else if (s.type === 'travel') acc.travel += dur;
      else acc.break += dur;
      acc.sessions += 1;
      bySalesman.set(key, acc);
      if (s.type === 'visit' && s.outletName) {
        const o = byOutlet.get(s.outletName) ?? { outlet: s.outletName, visitMs: 0, visits: 0 };
        o.visitMs += Number(s.durationMs ?? 0);
        o.visits += 1;
        byOutlet.set(s.outletName, o);
      }
    }

    return {
      sessions: sessions.map((s: any) => ({
        id: s.id,
        salesman: s.salesman,
        type: s.type,
        outletId: s.outletId,
        outletName: s.outletName,
        date: s.sessionDate,
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        durationMs: s.durationMs,
      })),
      totals: {
        bySalesman: [...bySalesman.values()].sort((a, b) => b.visit - a.visit),
        byOutlet: [...byOutlet.values()].sort((a, b) => b.visitMs - a.visitMs),
        sessions: sessions.length,
      },
    };
  })
