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

export const callplansRoutes = new Elysia()
  // ============ P1: Daily call plan (PJP) ============
  .get('/api/call-plans', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const date = url.searchParams.get('date');
    const salesman = url.searchParams.get('salesman');
    // First read of a day materializes today's PJP list from permanent routes.
    if (date) await generateDailyPlans(date, salesman ?? undefined);
    const conditions = [];
    if (date) conditions.push(eq(schema.callPlans.planDate, date));
    if (salesman) conditions.push(eq(schema.callPlans.salesman, salesman));
    const base = db.select().from(schema.callPlans);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(asc(schema.callPlans.salesman), asc(schema.callPlans.id));
    const bySalesman: Record<string, { planned: number; visited: number; pjp: number; nonPjp: number }> = {};
    for (const r of rows as any[]) {
      const entry = bySalesman[r.salesman] ?? { planned: 0, visited: 0, pjp: 0, nonPjp: 0 };
      entry.planned += 1;
      if (r.status === 'visited') entry.visited += 1;
      if (r.isPjp) entry.pjp += 1; else entry.nonPjp += 1;
      bySalesman[r.salesman] = entry;
    }
    return { plans: rows, summary: bySalesman };
  })

  .post('/api/call-plans', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    if (!input.salesman || !input.planDate || input.outletId == null) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'salesman, planDate, outletId wajib' } };
    }
    let outletName: string | null = input.outletName ?? null;
    const o = await db.select().from(schema.outlets)
      .where(eq(schema.outlets.id, Number(input.outletId))).limit(1);
    outletName = o[0]?.name ?? outletName;
    const isPjpVal = input.isPjp === false ? 0 : 1;

    // Assigning writes the permanent route; the daily row is its instance.
    const assignmentCreated = await upsertRouteAssignment(
      input.salesman, Number(input.outletId), outletName, isPjpVal, user.id,
    );

    // Idempotent: the same outlet on the same day for the same salesman is one plan row.
    const existing = await db.select().from(schema.callPlans)
      .where(and(
        eq(schema.callPlans.salesman, input.salesman),
        eq(schema.callPlans.planDate, input.planDate),
        eq(schema.callPlans.outletId, Number(input.outletId)),
      )).limit(1);
    if (existing[0]) return { plan: existing[0] };

    const id = await insertReturningId(schema.callPlans, {
      salesman: input.salesman,
      planDate: input.planDate,
      outletId: Number(input.outletId),
      outletName,
      isPjp: isPjpVal,
      createdById: user.id,
    });
    const salesmanUser = await db.select().from(schema.users)
      .where(eq(schema.users.username, input.salesman)).limit(1);
    if (assignmentCreated && salesmanUser[0] && salesmanUser[0].id !== user.id) {
      await notify(
        salesmanUser[0].id,
        'callplan',
        'Rencana kunjungan baru',
        `${outletName ?? 'Outlet'} • ${input.planDate}`,
        'CallPlan',
      );
    }

    const row = await db.select().from(schema.callPlans)
      .where(eq(schema.callPlans.id, id)).limit(1);
    set.status = 201;
    return { plan: row[0] };
  })

  .patch('/api/call-plans/:id', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = (body ?? {}) as Record<string, any>;
    const rows = await db.select().from(schema.callPlans)
      .where(eq(schema.callPlans.id, Number(params.id))).limit(1);
    if (!rows[0]) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Call plan not found' } };
    }

    // Pause / resume a visit without changing the status enum.
    if (input.resume === true) {
      await db.update(schema.callPlans).set({ pauseReason: null, pausedAt: null })
        .where(eq(schema.callPlans.id, Number(params.id)));
    } else if (input.pauseReason !== undefined) {
      const reason = String(input.pauseReason ?? '').trim();
      if (!reason) {
        set.status = 422;
        return { error: { code: 'VALIDATION_ERROR', message: 'Alasan pause wajib diisi' } };
      }
      await db.update(schema.callPlans).set({ pauseReason: reason, pausedAt: new Date().toISOString() })
        .where(eq(schema.callPlans.id, Number(params.id)));
    } else {
      if (!['planned', 'visited', 'skipped'].includes(input.status)) {
        set.status = 422;
        return { error: { code: 'VALIDATION_ERROR', message: 'status harus planned, visited, atau skipped' } };
      }
      await db.update(schema.callPlans).set({
        status: input.status,
        visitedAt: input.status === 'visited' ? new Date().toISOString() : null,
        pauseReason: input.status === 'visited'
          ? null
          : (input.pauseReason !== undefined ? String(input.pauseReason) : rows[0].pauseReason),
        pausedAt: input.status === 'visited' ? null : rows[0].pausedAt,
      }).where(eq(schema.callPlans.id, Number(params.id)));
    }
    const updated = await db.select().from(schema.callPlans)
      .where(eq(schema.callPlans.id, Number(params.id))).limit(1);
    return { plan: updated[0] };
  })
