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

export const invoicesRoutes = new Elysia()
  // ============ P1: Invoice verification ============
  .post('/api/invoice-verifications', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    if (input.documentId == null) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'documentId wajib' } };
    }
    const doc = await getDocument(Number(input.documentId));
    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Dokumen tidak ditemukan' } };
    }
    const existing = await db.select().from(schema.invoiceVerifications)
      .where(and(
        eq(schema.invoiceVerifications.documentId, Number(input.documentId)),
        eq(schema.invoiceVerifications.status, 'pending'),
      )).limit(1);
    if (existing[0]) {
      set.status = 409;
      return { error: { code: 'CONFLICT', message: 'Dokumen sudah menunggu verifikasi' } };
    }
    const id = await insertReturningId(schema.invoiceVerifications, {
      documentId: Number(input.documentId),
      requestedById: user.id,
      requestedBy: user.username,
      note: input.note ?? null,
    });
    const approvers = await db.select().from(schema.users);
    for (const a of approvers) {
      if (hasRole(a, APPROVAL_ROLES)) await notify(a.id, 'approval', 'Verifikasi invoice baru', `Dari ${user.username}`);
    }
    await audit(user.id, 'invoice_verification.create', 'invoice_verification', id, null, { documentId: input.documentId });
    const row = await db.select().from(schema.invoiceVerifications)
      .where(eq(schema.invoiceVerifications.id, id)).limit(1);
    set.status = 201;
    return { verification: row[0] };
  })

  .get('/api/invoice-verifications', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const conditions = [];
    if (status) conditions.push(eq(schema.invoiceVerifications.status, status as any));
    if (!hasRole(user, APPROVAL_ROLES)) {
      conditions.push(eq(schema.invoiceVerifications.requestedById, user.id));
    }
    const base = db.select().from(schema.invoiceVerifications);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(desc(schema.invoiceVerifications.id)).limit(200);
    const docIds = [...new Set(rows.map((r: any) => r.documentId))];
    const docs = docIds.length
      ? await db.select().from(schema.incentiveDocuments).where(inArray(schema.incentiveDocuments.id, docIds))
      : [];
    const byId = new Map(docs.map((d: any) => [d.id, d]));
    return {
      verifications: rows.map((r: any) => {
        const d: any = byId.get(r.documentId);
        return {
          ...r,
          document: d ? {
            id: d.id, salesman: d.salesman, period: d.period,
            grandTotal: d.grandTotal, status: d.status, wilayah: d.wilayah,
          } : null,
        };
      }),
    };
  })

  .post('/api/invoice-verifications/:id/decide', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);

    const input = (body ?? {}) as Record<string, any>;
    if (!['verified', 'rejected'].includes(input.status)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: "status harus 'verified' atau 'rejected'" } };
    }
    const rows = await db.select().from(schema.invoiceVerifications)
      .where(eq(schema.invoiceVerifications.id, Number(params.id))).limit(1);
    const req = rows[0];
    if (!req) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Verifikasi tidak ditemukan' } };
    }
    if (req.status !== 'pending') {
      set.status = 409;
      return { error: { code: 'ALREADY_DECIDED', message: `Sudah ${req.status}` } };
    }
    if (user.role !== 'superadmin' && req.requestedById === user.id) {
      set.status = 403;
      return { error: { code: 'FORBIDDEN', message: 'Tidak dapat memverifikasi pengajuan sendiri' } };
    }
    await db.update(schema.invoiceVerifications).set({
      status: input.status,
      decidedById: user.id,
      decidedBy: user.username,
      decidedAt: new Date().toISOString(),
      note: input.note ?? req.note,
    }).where(eq(schema.invoiceVerifications.id, req.id));
    await notify(req.requestedById, 'approval', `Verifikasi invoice ${input.status}`, input.note ?? undefined);
    await audit(user.id, `invoice_verification.${input.status}`, 'invoice_verification', req.id, { status: 'pending' }, { status: input.status });
    const updated = await db.select().from(schema.invoiceVerifications)
      .where(eq(schema.invoiceVerifications.id, req.id)).limit(1);
    return { verification: updated[0] };
  })
