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

const validHour = (v: unknown): boolean => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export const outletsRoutes = new Elysia()
  // ============ Outlets (fixed locations for the visit map) ============
  .get('/api/outlets', async ({ request }) => {
    await getSessionUser(request); // auth-only
    const url = new URL(request.url);
    const branchId = url.searchParams.get('branch_id');
    const salesmanParam = url.searchParams.get('salesman');
    const q = (url.searchParams.get('q') ?? '').trim();
    const city = url.searchParams.get('city');
    const conditions = [eq(schema.outlets.isActive, 1)];
    if (branchId) conditions.push(eq(schema.outlets.branchId, Number(branchId)));
    // Salesman-scoped list (mobile geofence/picker): only outlets in the
    // branches linked to this salesman (direct user-branch links, position
    // branch, or branches of their routed outlets). No links -> unfiltered,
    // so legacy accounts keep working until they are linked.
    if (salesmanParam) {
      const [su] = await db.select().from(schema.users).where(eq(schema.users.username, salesmanParam)).limit(1);
      if (su) {
        const branchSet = new Set<number>();
        const ubs = await db.select().from(schema.userBranches).where(eq(schema.userBranches.userId, su.id));
        for (const r of ubs as any[]) branchSet.add(Number(r.branchId));
        if ((su as any).positionId != null) {
          const pos = await db.select().from(schema.positions).where(eq(schema.positions.id, (su as any).positionId)).limit(1);
          if ((pos[0] as any)?.branchId != null) branchSet.add(Number((pos[0] as any).branchId));
        }
        const routed = await db.select({ branchId: schema.outlets.branchId })
          .from(schema.routeAssignments)
          .innerJoin(schema.outlets, eq(schema.routeAssignments.outletId, schema.outlets.id))
          .where(and(eq(schema.routeAssignments.salesman, salesmanParam), eq(schema.routeAssignments.active, 1)));
        for (const r of routed as any[]) if (r.branchId != null) branchSet.add(Number(r.branchId));
        if (branchSet.size > 0) conditions.push(inArray(schema.outlets.branchId, Array.from(branchSet)));
      }
    }
    if (city) conditions.push(eq(schema.outlets.city, city));
    if (q) {
      const like = `%${q}%`;
      conditions.push(sql`(${schema.outlets.name} LIKE ${like} OR ${schema.outlets.address} LIKE ${like} OR ${schema.outlets.externalCode} LIKE ${like})`);
    }
    const hasLimit = url.searchParams.has('limit');
    const limit = Math.min(Number(url.searchParams.get('limit') || 500), 2000);
    const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);
    // ?fields=map trims each row to what map pages render (no creditLimit,
    // owner, timestamps) — same rows, noticeably fewer bytes per load.
    const fields = url.searchParams.get('fields');
    const mapFields = {
      id: schema.outlets.id, name: schema.outlets.name, city: schema.outlets.city,
      address: schema.outlets.address, phone: schema.outlets.phone, branchId: schema.outlets.branchId,
      latitude: schema.outlets.latitude, longitude: schema.outlets.longitude, radiusM: schema.outlets.radiusM,
      openHour: schema.outlets.openHour, closeHour: schema.outlets.closeHour,
    };
    const pointFields = {
      id: schema.outlets.id, name: schema.outlets.name, city: schema.outlets.city,
      latitude: schema.outlets.latitude, longitude: schema.outlets.longitude,
      openHour: schema.outlets.openHour, closeHour: schema.outlets.closeHour,
    };
    const base = (fields === 'map' ? db.select(mapFields) : fields === 'points' ? db.select(pointFields) : db.select())
      .from(schema.outlets).where(and(...conditions));
    const countBase = db.select({ count: sql<number>`count(*)` }).from(schema.outlets).where(and(...conditions));
    const totalRows = await countBase;
    const rows = hasLimit
      ? await base.orderBy(asc(schema.outlets.name)).limit(limit).offset(offset)
      : await base.orderBy(asc(schema.outlets.name));
    return { outlets: rows, total: totalRows[0]?.count || 0 };
  })

  // Distinct outlet areas (city values) with counts, for classification filters.
  // Names come from the areas master (filled manually by superadmin); the
  // raw area code is the fallback label until a name is recorded.
  .get('/api/outlets/areas', async ({ request }) => {
    await getSessionUser(request); // auth-only
    const rows = await db.select().from(schema.outlets);
    const counts = new Map<string, number>();
    for (const o of rows as any[]) {
      if (o.isActive !== 1) continue;
      const area = (o.city ?? '').trim() || '(tanpa area)';
      counts.set(area, (counts.get(area) ?? 0) + 1);
    }
    const areaRows = await db.select().from(schema.areas);
    const byCode = new Map((areaRows as any[]).map((a: any) => [a.code, a]));
    const areas = Array.from(counts.entries())
      .map(([area, count]) => ({
        area,
        name: byCode.get(area)?.name ?? area,
        named: !!byCode.get(area),
        id: byCode.get(area)?.id ?? null,
        outlets: count,
      }))
      .sort((a, b) => b.outlets - a.outlets);
    return { areas, total: areas.length };
  })

  // Upsert an area display name by code (superadmin input).
  .post('/api/outlets/areas', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ADMIN_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    const code = typeof input.code === 'string' ? input.code.trim() : '';
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!code || !name) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'code dan name wajib diisi' } };
    }
    const existing = await db.select().from(schema.areas).where(eq(schema.areas.code, code)).limit(1);
    let areaRow: any;
    if (existing[0]) {
      await db.update(schema.areas)
        .set({ name, branchId: input.branchId != null ? Number(input.branchId) : existing[0].branchId })
        .where(eq(schema.areas.id, existing[0].id));
      areaRow = (await db.select().from(schema.areas).where(eq(schema.areas.id, existing[0].id)).limit(1))[0];
    } else {
      const id = await insertReturningId(schema.areas, {
        code, name, branchId: input.branchId != null ? Number(input.branchId) : null, isActive: 1,
      });
      areaRow = (await db.select().from(schema.areas).where(eq(schema.areas.id, id)).limit(1))[0];
    }
    await audit(user.id, 'area.upsert', 'area', areaRow.id, null, { code, name });
    set.status = 201;
    return { area: areaRow };
  })

  .post('/api/outlets', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    if (!input.name || typeof input.latitude !== 'number' || typeof input.longitude !== 'number') {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'name, latitude, longitude wajib' } };
    }

    const outletId = await insertReturningId(schema.outlets, {
      name: String(input.name).trim(),
      ownerName: input.ownerName ?? null,
      phone: input.phone ?? null,
      address: input.address ?? null,
      city: input.city ?? null,
      branchId: input.branchId ?? null,
      creditLimit: input.creditLimit ?? null,
      externalCode: input.externalCode != null ? String(input.externalCode) : null,
      openHour: validHour(input.openHour) ? String(input.openHour) : null,
      closeHour: validHour(input.closeHour) ? String(input.closeHour) : null,
      latitude: input.latitude,
      longitude: input.longitude,
      radiusM: input.radiusM != null ? Number(input.radiusM) : null,
      isActive: 1,
    });

    await audit(user.id, 'outlet.create', 'outlet', outletId, null, { name: input.name });
    const rows = await db.select().from(schema.outlets)
      .where(eq(schema.outlets.id, outletId)).limit(1);
    set.status = 201;
    return { outlet: rows[0] };
  })

  .patch('/api/outlets/:id', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ADMIN_ROLES)) return forbidden(set);
    const id = Number(params.id);
    const input = body as Record<string, any>;
    const existing = await db.select().from(schema.outlets).where(eq(schema.outlets.id, id)).limit(1);
    if (!existing[0]) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Outlet tidak ditemukan' } };
    }
    const updates: Record<string, any> = {};
    for (const f of ['name', 'ownerName', 'phone', 'address', 'city', 'externalCode'] as const) {
      if (input[f] !== undefined) updates[f] = input[f] == null ? null : String(input[f]);
    }
    for (const f of ['openHour', 'closeHour'] as const) {
      if (input[f] !== undefined) updates[f] = input[f] == null || input[f] === '' ? null : String(input[f]);
    }
    for (const f of ['branchId', 'creditLimit', 'latitude', 'longitude', 'isActive'] as const) {
      if (input[f] !== undefined) updates[f] = input[f] == null ? null : Number(input[f]);
    }
    if (input.radiusM !== undefined) {
      if (input.radiusM == null || input.radiusM === '') {
        updates.radiusM = null;
      } else {
        const r = Number(input.radiusM);
        if (!Number.isFinite(r) || r < 10 || r > 5000) {
          set.status = 422;
          return { error: { code: 'VALIDATION_ERROR', message: 'radiusM harus antara 10 dan 5000 meter (atau kosong untuk default)' } };
        }
        updates.radiusM = Math.round(r);
      }
    }
    if (Object.keys(updates).length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'Tidak ada field yang diubah' } };
    }
    await db.update(schema.outlets).set(updates).where(eq(schema.outlets.id, id));
    await audit(user.id, 'outlet.update', 'outlet', id, null, updates);
    const rows = await db.select().from(schema.outlets).where(eq(schema.outlets.id, id)).limit(1);
    return { outlet: rows[0] };
  })
