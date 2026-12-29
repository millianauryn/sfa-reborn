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

export const merchRoutes = new Elysia()
  // ============ Visit merchandising evidence ============
  .post('/api/visit-merch', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    if (input.outletId == null) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'outletId wajib' } };
    }
    let outletName: string | null = input.outletName ?? null;
    const o = await db.select().from(schema.outlets)
      .where(eq(schema.outlets.id, Number(input.outletId))).limit(1);
    outletName = o[0]?.name ?? outletName;
    const id = await insertReturningId(schema.visitMerch, {
      salesman: input.salesman ?? user.username,
      outletId: Number(input.outletId),
      outletName,
      callPlanId: input.callPlanId != null ? Number(input.callPlanId) : null,
      photoUrl: input.photoUrl ?? null,
      posmInstalled: input.posmInstalled ?? null,
      competitorActivity: input.competitorActivity ?? null,
      competitorNote: input.competitorNote ?? null,
      createdById: user.id,
    });
    await audit(user.id, 'visit_merch.create', 'visit_merch', id, null, { outletId: input.outletId });
    const row = await db.select().from(schema.visitMerch).where(eq(schema.visitMerch.id, id)).limit(1);
    set.status = 201;
    return { merch: row[0] };
  })

  .get('/api/visit-merch', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const outletId = url.searchParams.get('outlet_id');
    const salesman = url.searchParams.get('salesman');
    const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500);
    const conditions = [];
    if (outletId) conditions.push(eq(schema.visitMerch.outletId, Number(outletId)));
    if (salesman) conditions.push(eq(schema.visitMerch.salesman, salesman));
    const base = db.select().from(schema.visitMerch);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(desc(schema.visitMerch.id)).limit(limit);
    return { merch: rows, total: rows.length };
  })
