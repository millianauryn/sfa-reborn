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
import { insertOrderLines, replaceOrderLines, computeOrderTotals, resolveLinePrices, effectiveTaxRate, periodAllowedForSales, withDocumentPaymentLock, getDocument, documentOpenAmount } from '../lib/orders';
import { distanceMeters, OUTLET_RADIUS_M, recordLocationPoint, getNameMaps } from '../lib/geo';
import { buildSupervisorDigest, upsertRouteAssignment, generateDailyPlans } from '../lib/callplan';
import { MASTER_ENTITIES, sanitizeMasterValues } from '../lib/master';
import { recordSyncOp } from '../lib/sync';

export const paymentsRoutes = new Elysia()
  // ============ AR Collection ============
  .get('/api/ar', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const outletId = url.searchParams.get('outlet_id');
    if (!outletId) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'outlet_id wajib' } };
    }

    const outlets = await db.select().from(schema.outlets)
      .where(eq(schema.outlets.id, Number(outletId))).limit(1);
    const outlet = outlets[0];
    if (!outlet) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Outlet not found' } };
    }

    // Open invoices: Final documents linked to this outlet
    const docs = await db.select().from(schema.incentiveDocuments)
      .where(and(
        eq(schema.incentiveDocuments.outletId, Number(outletId)),
        eq(schema.incentiveDocuments.status, 'Final'),
      ))
      .orderBy(desc(schema.incentiveDocuments.id));

    // Payments recorded against this outlet
    const pays = await db.select().from(schema.payments)
      .where(eq(schema.payments.outletId, Number(outletId)));
    const paidTotal = pays.reduce((sum: number, p: any) => sum + p.amount, 0);

    const orderTotalOf = (d: any) => d.grandTotal ?? 0;
    const invoicedTotal = docs.reduce((sum: number, d: any) => sum + orderTotalOf(d), 0);
    const outstanding = Math.max(0, invoicedTotal - paidTotal);
    const creditLimit = outlet.creditLimit ?? 0;

    return {
      outlet: {
        id: outlet.id,
        name: outlet.name,
        ownerName: outlet.ownerName,
        phone: outlet.phone,
        city: outlet.city,
        creditLimit,
      },
      invoicedTotal,
      paidTotal,
      outstanding,
      utilization: creditLimit > 0 ? Math.min(100, (outstanding / creditLimit) * 100) : 0,
      invoices: docs.map((d: any) => {
        const docPays = pays.filter((p: any) => p.documentId === d.id);
        const docPaid = docPays.reduce((sum: number, p: any) => sum + p.amount, 0);
        return {
          id: d.id,
          faktur: `DOC-${String(d.id).padStart(4, '0')}`,
          salesman: d.salesman,
          period: d.period,
          amount: (d.grandTotal ?? 0),
          paid: docPaid,
          open: Math.max(0, (d.grandTotal ?? 0) - docPaid),
          createdAt: d.createdAt,
        };
      }),
    };
  })

  .get('/api/payments', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const outletId = url.searchParams.get('outlet_id');
    const documentId = url.searchParams.get('document_id');
    const limit = Math.min(Number(url.searchParams.get('limit') || 50), 200);
    const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);

    const conditions = [];
    if (outletId) conditions.push(eq(schema.payments.outletId, Number(outletId)));
    if (documentId) conditions.push(eq(schema.payments.documentId, Number(documentId)));

    const base = db.select().from(schema.payments);
    const filtered = conditions.length ? base.where(and(...conditions)) : base;
    const rows = await filtered
      .orderBy(desc(schema.payments.id)).limit(limit).offset(offset);
    const countBase = db.select({ n: count() }).from(schema.payments);
    const totalRows = await (conditions.length ? countBase.where(and(...conditions)) : countBase);
    const totalRow = totalRows[0];

    const outletIds = [...new Set(rows.map((r: any) => r.outletId).filter(Boolean))] as number[];
    const outletRows = outletIds.length
      ? await db.select().from(schema.outlets).where(inArray(schema.outlets.id, outletIds))
      : [];
    const outletNames = new Map(outletRows.map((o: any) => [o.id, o.name]));

    return {
      payments: rows.map((r: any) => ({
        ...r,
        tenders: r.tenders ? JSON.parse(r.tenders) : null,
        outletName: outletNames.get(r.outletId) ?? null,
      })),
      total: Number(totalRow?.n ?? 0),
    };
  })

  .post('/api/payments', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    const amount = Number(input.amount);
    if (!input.outletId || !Number.isFinite(amount) || amount <= 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'outletId dan amount (> 0) wajib' } };
    }
    if (input.method != null && !PAYMENT_METHODS.includes(input.method)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: `method harus salah satu: ${PAYMENT_METHODS.join(', ')}` } };
    }

    // Multi-tender payment: every tender uses a known method and the tenders
    // must add up to the payment amount.
    let tendersJson: string | null = null;
    let method: string | null = input.method ?? null;
    if (input.tenders !== undefined) {
      if (!Array.isArray(input.tenders) || input.tenders.length === 0) {
        set.status = 422;
        return { error: { code: 'VALIDATION_ERROR', message: 'tenders harus array tidak kosong' } };
      }
      let tenderSum = 0;
      for (const tender of input.tenders) {
        const m = String(tender?.method ?? '');
        const a = Number(tender?.amount);
        if (!PAYMENT_METHODS.includes(m) || !Number.isFinite(a) || a <= 0) {
          set.status = 422;
          return { error: { code: 'VALIDATION_ERROR', message: `tender tidak valid: ${m}` } };
        }
        tenderSum += a;
      }
      if (Math.abs(tenderSum - amount) > 0.5) {
        set.status = 422;
        return { error: { code: 'VALIDATION_ERROR', message: 'Total tender harus sama dengan amount' } };
      }
      const clean = input.tenders.map((t: any) => ({
        method: String(t.method),
        amount: Number(t.amount),
        reference: t.reference ?? null,
      }));
      tendersJson = JSON.stringify(clean);
      method = clean.length > 1 ? 'Multi' : (clean[0]?.method ?? null);
    }

    // Open-amount check + insert serialized per document (in-process
    // mutex): concurrent payments against one invoice cannot both pass.
    const insertPayment = async (): Promise<number | 'EXCEEDS'> => {
      if (input.documentId != null) {
        const open = await documentOpenAmount(Number(input.documentId));
        if (open != null && amount > open) return 'EXCEEDS';
      }
      return insertReturningId(schema.payments, {
        outletId: Number(input.outletId),
        documentId: input.documentId != null ? Number(input.documentId) : null,
        amount,
        method,
        tenders: tendersJson,
        reference: input.reference ?? null,
        dueDate: input.dueDate ?? null,
        materai: input.materai != null ? Number(input.materai) : null,
        proofUrl: input.proofUrl ?? null,
        note: input.note ?? null,
        createdById: user.id,
      });
    };
    const paymentId = input.documentId != null
      ? await withDocumentPaymentLock(Number(input.documentId), insertPayment)
      : await insertPayment();
    if (paymentId === 'EXCEEDS') {
      const open = await documentOpenAmount(Number(input.documentId));
      set.status = 409;
      return { error: { code: 'PAYMENT_EXCEEDS_OPEN', message: `Pembayaran melebihi sisa tagihan (${open})` } };
    }

    await audit(user.id, 'payment.create', 'payment', paymentId, null, {
      outletId: input.outletId, documentId: input.documentId ?? null, amount,
    });

    const rows = await db.select().from(schema.payments)
      .where(eq(schema.payments.id, paymentId)).limit(1);
    set.status = 201;
    return { payment: rows[0] };
  })
