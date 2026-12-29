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

export const assetsRoutes = new Elysia()
  // ============ Assets / POSM custody ============
  .post('/api/assets', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    if (!input.name || typeof input.name !== 'string') {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'name wajib' } };
    }
    const id = await insertReturningId(schema.assets, {
      name: input.name,
      type: input.type === 'asset' ? 'asset' : 'posm',
      category: input.category ?? null,
      branchId: input.branchId != null ? Number(input.branchId) : null,
      outletId: input.outletId != null ? Number(input.outletId) : null,
      outletName: input.outletName ?? null,
      salesman: input.salesman ?? null,
      status: input.status ?? 'gudang',
      photoUrl: input.photoUrl ?? null,
      note: input.note ?? null,
      createdById: user.id,
    });
    await audit(user.id, 'asset.create', 'asset', id, null, { name: input.name });
    const row = await db.select().from(schema.assets).where(eq(schema.assets.id, id)).limit(1);
    set.status = 201;
    return { asset: row[0] };
  })

  .get('/api/assets', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const outletId = url.searchParams.get('outlet_id');
    const salesman = url.searchParams.get('salesman');
    const conditions = [];
    if (status) conditions.push(eq(schema.assets.status, status));
    if (outletId) conditions.push(eq(schema.assets.outletId, Number(outletId)));
    if (salesman) conditions.push(eq(schema.assets.salesman, salesman));
    const base = db.select().from(schema.assets);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(asc(schema.assets.id));
    return { assets: rows, total: rows.length };
  })

  .patch('/api/assets/:id', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);
    const id = Number(params.id);
    const existing = await db.select().from(schema.assets).where(eq(schema.assets.id, id)).limit(1);
    if (!existing[0]) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Asset not found' } };
    }
    const input = body as Record<string, any>;
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    for (const field of ['name', 'category', 'outletName', 'salesman', 'status', 'photoUrl', 'note']) {
      if (input[field] !== undefined) updates[field] = input[field];
    }
    if (input.outletId !== undefined) updates.outletId = input.outletId != null ? Number(input.outletId) : null;
    if (input.branchId !== undefined) updates.branchId = input.branchId != null ? Number(input.branchId) : null;
    await db.update(schema.assets).set(updates).where(eq(schema.assets.id, id));
    await audit(user.id, 'asset.update', 'asset', id, { status: existing[0].status }, { status: updates.status ?? existing[0].status });
    const row = await db.select().from(schema.assets).where(eq(schema.assets.id, id)).limit(1);
    return { asset: row[0] };
  })
