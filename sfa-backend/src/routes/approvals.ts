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

export const approvalsRoutes = new Elysia()
  // ============ P1: Approval queue (outlet, attendance, deposit) ============
  .post('/api/approvals', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const input = body as Record<string, any>;
    if (!APPROVAL_TYPES.includes(input.type)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: `type harus salah satu: ${APPROVAL_TYPES.join(', ')}` } };
    }
    const payload = input.payload;
    if (!payload || typeof payload !== 'object') {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'payload wajib (object)' } };
    }
    if (input.type === 'outlet'
      && (!payload.name || typeof payload.latitude !== 'number' || typeof payload.longitude !== 'number')) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'payload outlet: name, latitude, longitude wajib' } };
    }
    if (input.type === 'deposit' && !(Number(payload.amount) > 0)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'payload deposit: amount (> 0) wajib' } };
    }
    if (input.type === 'attendance' && !['in', 'out'].includes(payload.action)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: "payload attendance: action 'in' atau 'out' wajib" } };
    }

    const id = await insertReturningId(schema.approvalRequests, {
      type: input.type,
      payload: JSON.stringify(payload),
      requestedById: user.id,
      requestedBy: user.username,
      note: input.note ?? null,
    });
    await audit(user.id, 'approval.create', 'approval', id, null, { type: input.type });
    // Approvers get an inbox ping.
    const approvers = await db.select().from(schema.users);
    for (const approver of approvers) {
      if (hasRole(approver, APPROVAL_ROLES)) {
        await notify(approver.id, 'approval', `Pengajuan ${input.type} baru`, `Dari ${user.username}`, 'Approvals');
      }
    }
    const created = await db.select().from(schema.approvalRequests)
      .where(eq(schema.approvalRequests.id, id)).limit(1);
    set.status = 201;
    return { approval: created[0] };
  })

  .get('/api/approvals', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const type = url.searchParams.get('type');
    const status = url.searchParams.get('status');
    const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500);

    const conditions = [];
    if (type) conditions.push(eq(schema.approvalRequests.type, type as any));
    if (status) conditions.push(eq(schema.approvalRequests.status, status as any));
    // Non-approvers only see their own requests.
    if (!hasRole(user, APPROVAL_ROLES)) {
      conditions.push(eq(schema.approvalRequests.requestedById, user.id));
    }

    const base = db.select().from(schema.approvalRequests);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(desc(schema.approvalRequests.id)).limit(limit);
    return {
      approvals: rows.map((r: any) => ({ ...r, payload: JSON.parse(r.payload) })),
      pending: rows.filter((r: any) => r.status === 'pending').length,
    };
  })

  .post('/api/approvals/:id/decide', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);

    const input = (body ?? {}) as Record<string, any>;
    const decision = input.status;
    if (!['approved', 'rejected'].includes(decision)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: "status harus 'approved' atau 'rejected'" } };
    }

    const rows = await db.select().from(schema.approvalRequests)
      .where(eq(schema.approvalRequests.id, Number(params.id))).limit(1);
    const req = rows[0];
    if (!req) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Approval not found' } };
    }
    if (req.status !== 'pending') {
      set.status = 409;
      return { error: { code: 'ALREADY_DECIDED', message: `Sudah ${req.status}` } };
    }

    if (user.role !== 'superadmin' && req.requestedById === user.id) {
      set.status = 403;
      return { error: { code: 'FORBIDDEN', message: 'Tidak dapat menyetujui pengajuan sendiri' } };
    }
    const payload = JSON.parse(req.payload);
    let createdOutletId: number | null = null;
    if (decision === 'approved' && req.type === 'outlet') {
      createdOutletId = await insertReturningId(schema.outlets, {
        name: payload.name,
        ownerName: payload.ownerName ?? null,
        phone: payload.phone ?? null,
        address: payload.address ?? null,
        city: payload.city ?? null,
        branchId: payload.branchId ?? null,
        creditLimit: payload.creditLimit ?? null,
        latitude: payload.latitude,
        longitude: payload.longitude,
        isActive: 1,
      });
    }

    const now = new Date().toISOString();
    await db.update(schema.approvalRequests).set({
      status: decision,
      decidedById: user.id,
      decidedBy: user.username,
      decidedAt: now,
      note: input.note ?? req.note,
    }).where(eq(schema.approvalRequests.id, req.id));

    await notify(
      req.requestedById,
      'approval',
      `Pengajuan ${req.type} ${decision === 'approved' ? 'disetujui' : 'ditolak'}`,
      input.note ?? undefined,
      'Approvals',
    );
    await audit(user.id, `approval.${decision}`, 'approval', req.id, { status: 'pending' }, { status: decision });

    const updated = await db.select().from(schema.approvalRequests)
      .where(eq(schema.approvalRequests.id, req.id)).limit(1);
    return {
      approval: { ...updated[0], payload: JSON.parse(updated[0].payload) },
      ...(createdOutletId ? { outletId: createdOutletId } : {}),
    };
  })
