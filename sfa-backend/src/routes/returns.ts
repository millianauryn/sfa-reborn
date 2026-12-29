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

export const returnsRoutes = new Elysia()
  // ============ P1: Returns with reason ============
  .get('/api/returns', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const outletId = url.searchParams.get('outlet_id');
    const salesman = url.searchParams.get('salesman');
    const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500);
    const conditions = [];
    if (outletId) conditions.push(eq(schema.returnsTable.outletId, Number(outletId)));
    if (salesman) conditions.push(eq(schema.returnsTable.salesman, salesman));
    const base = db.select().from(schema.returnsTable);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(desc(schema.returnsTable.id)).limit(limit);
    const total = rows.length;
    return { returns: rows, total };
  })

  .post('/api/returns', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    if (!input.reason || typeof input.reason !== 'string') {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'reason wajib' } };
    }
    const amount = Number(input.amount ?? 0);
    if (!Number.isFinite(amount) || amount < 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'amount harus angka >= 0' } };
    }
    let outletName: string | null = input.outletName ?? null;
    if (input.outletId != null) {
      const o = await db.select().from(schema.outlets)
        .where(eq(schema.outlets.id, Number(input.outletId))).limit(1);
      outletName = o[0]?.name ?? outletName;
    }
    const id = await insertReturningId(schema.returnsTable, {
      outletId: input.outletId != null ? Number(input.outletId) : null,
      outletName,
      documentId: input.documentId != null ? Number(input.documentId) : null,
      salesman: input.salesman ?? user.username,
      product: input.product ?? null,
      reason: input.reason,
      amount,
      note: input.note ?? null,
      createdById: user.id,
    });
    await audit(user.id, 'return.create', 'return', id, null, { reason: input.reason, amount });

    const approvers = await db.select().from(schema.users);
    for (const approver of approvers) {
      if (hasRole(approver, APPROVAL_ROLES)) {
        await notify(
          approver.id,
          'return',
          'Return baru',
          `Dari ${user.username}${outletName ? ` • ${outletName}` : ''}`,
          'Inbox',
        );
      }
    }
    const row = await db.select().from(schema.returnsTable)
      .where(eq(schema.returnsTable.id, id)).limit(1);
    set.status = 201;
    return { return: row[0] };
  })
