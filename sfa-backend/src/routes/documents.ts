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
import { insertOrderLines, replaceOrderLines, computeOrderTotals, resolveLinePrices, effectiveTaxRate, periodAllowedForSales, getDocument, documentOpenAmount } from '../lib/orders';
import { distanceMeters, OUTLET_RADIUS_M, recordLocationPoint, getNameMaps } from '../lib/geo';
import { buildSupervisorDigest, upsertRouteAssignment, generateDailyPlans, isOutletOnRoute } from '../lib/callplan';
import { MASTER_ENTITIES, sanitizeMasterValues } from '../lib/master';
import { recordSyncOp } from '../lib/sync';

export const documentsRoutes = new Elysia()
  // ============ Documents ============
  .get('/api/documents', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get('limit') || 500), 500);
    const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);
    const outletIdParam = url.searchParams.get('outlet_id');
    const salesmanParam = url.searchParams.get('salesman');
    const docConditions = [];
    if (outletIdParam) docConditions.push(eq(schema.incentiveDocuments.outletId, Number(outletIdParam)));
    if (salesmanParam) docConditions.push(eq(schema.incentiveDocuments.salesman, salesmanParam));

    const base = db.select().from(schema.incentiveDocuments);
    const docs = await (docConditions.length ? base.where(and(...docConditions)) : base)
      .orderBy(desc(schema.incentiveDocuments.updatedAt))
      .limit(limit).offset(offset);

    const countBase = db.select({ count: sql<number>`count(*)` }).from(schema.incentiveDocuments);
    const totalRows = await (docConditions.length ? countBase.where(and(...docConditions)) : countBase);
    const total = totalRows[0]?.count || 0;

    // Total ordered qty per document (excluding Bonus lines) for list tables.
    const qtyByDoc = new Map<number, number>();
    if (docs.length > 0) {
      const lines = await db.select({
        documentId: schema.orderLines.documentId,
        qty: schema.orderLines.qty,
        uom: schema.orderLines.uom,
      }).from(schema.orderLines)
        .where(inArray(schema.orderLines.documentId, docs.map((d: any) => d.id)));
      for (const l of lines as any[]) {
        if (l.uom === 'Bonus') continue;
        qtyByDoc.set(l.documentId, (qtyByDoc.get(l.documentId) ?? 0) + (Number(l.qty) || 0));
      }
    }

    return { documents: docs.map((d: any) => ({ ...d, totalQty: qtyByDoc.get(d.id) ?? 0 })), total };
  })

  .get('/api/documents/:id', async ({ params, set }) => {
    const doc = await getDocument(Number(params.id));
    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }

    const orderLines = await db.select().from(schema.orderLines)
      .where(eq(schema.orderLines.documentId, doc.id))
      .orderBy(asc(schema.orderLines.sortOrder));

    return {
      document: {
        ...doc,
        kwitansi: doc.kwitansi ? JSON.parse(doc.kwitansi) : null,
        orderLines,
      },
    };
  })

  .post('/api/documents', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    if (!input.period || !input.formatId) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'period dan format_id wajib' } };
    }
    // Sales attribution is forced from the session — a payload salesman
    // would let one salesman book orders (and route access) as another.
    const isSales = user.role === 'sales';
    const salesmanName = isSales ? user.username : (input.salesman ?? null);
    const ownerIdEffective = isSales ? user.id : (input.ownerId || user.id);
    // Idempotent create: a retried submit carrying the same
    // clientRequestId returns the original document instead of a duplicate.
    const clientRequestId = typeof input.clientRequestId === 'string' && input.clientRequestId ? input.clientRequestId : null;
    if (clientRequestId) {
      const mine = await db.select().from(schema.incentiveDocuments)
        .where(eq(schema.incentiveDocuments.ownerId, ownerIdEffective));
      const existing = (mine as any[]).find((d) => {
        try { return JSON.parse(d.kwitansi ?? '{}')?.clientRequestId === clientRequestId; } catch { return false; }
      });
      if (existing) return { document: existing, deduped: true };
    }
    if (isSales && !periodAllowedForSales(input.period)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'Periode order harus bulan berjalan' } };
    }
    // Sales may only order at outlets on their own route.
    if (isSales && input.outletId != null) {
      if (!(await isOutletOnRoute(user.username, Number(input.outletId)))) {
        set.status = 422;
        return { error: { code: 'OUTLET_NOT_ON_ROUTE', message: 'Outlet bukan rute Anda dan tidak bisa diorder' } };
      }
    }

    const lineInput = await resolveLinePrices(Array.isArray(input.orderLines) ? input.orderLines : [], isSales);
    const totals = lineInput.length
      ? computeOrderTotals(lineInput, input.discountTotal, effectiveTaxRate(user, input.taxRate))
      : null;
    if (totals?.exceedsSubtotal) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'Diskon melebihi subtotal order' } };
    }

    const docId = await insertReturningId(schema.incentiveDocuments, {
      ownerId: ownerIdEffective,
      formatId: input.formatId,
      divisionId: input.divisionId ?? null,
      salesman: salesmanName,
      product: input.product ?? null,
      period: input.period,
      periodEnd: input.periodEnd ?? null,
      docKind: input.docKind || 'sales',
      nonPjp: input.nonPjp ? 1 : 0,
      positionId: input.positionId ?? null,
      outletId: input.outletId != null ? Number(input.outletId) : null,
      // No Draft stage: every order is live (Final) from creation, counted in
      // reports and payable immediately. Status is display-only now.
      status: 'Final',
      wilayah: input.wilayah ?? null,
      subtotal: totals?.subtotal ?? null,
      discountTotal: totals?.discountTotal ?? null,
      taxRate: totals?.taxRate ?? null,
      taxTotal: totals?.taxTotal ?? null,
      grandTotal: totals?.grandTotal ?? null,
      photoUrl: input.photoUrl ?? null,
      kwitansi: (input.kwitansi || clientRequestId)
        ? JSON.stringify({ ...(input.kwitansi ?? {}), ...(clientRequestId ? { clientRequestId } : {}) })
        : null,
      divisi: input.divisi ?? null,
    });

    await insertOrderLines(docId, lineInput, isSales);

    await audit(user.id, 'document.create', 'document', docId, null, { period: input.period, status: 'Final' });

    // A new order is a collectible invoice right away: ping the salesman it
    // is billed through so the AR task lands in his inbox/push.
    const billedSalesman = salesmanName
      ? (await db.select().from(schema.users).where(eq(schema.users.username, String(salesmanName))).limit(1))[0]
      : undefined;
    if (billedSalesman && billedSalesman.id !== user.id) {
      const outlet = input.outletId != null
        ? (await db.select().from(schema.outlets).where(eq(schema.outlets.id, Number(input.outletId))).limit(1))[0]
        : null;
      await notify(
        billedSalesman.id,
        'billing',
        'Tagihan baru',
        `DOC-${docId} • Rp ${(totals?.grandTotal ?? 0).toLocaleString('id-ID')}${outlet?.name ? ` • ${outlet.name}` : ''}`,
        'ArCollection',
      );
    }

    const doc = await getDocument(docId);
    set.status = 201;
    return { document: doc };
  })

  .patch('/api/documents/:id', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const id = Number(params.id);
    const input = body as Record<string, any>;

    const existing = await getDocument(id);
    if (!existing) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }
    if (user.role === 'sales' && existing.salesman !== user.username && existing.ownerId !== user.id) {
      set.status = 403;
      return { error: { code: 'FORBIDDEN', message: 'Dokumen milik salesman lain' } };
    }
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    for (const field of ['salesman', 'product', 'period', 'periodEnd', 'wilayah', 'divisi'] as const) {
      if (input[field] === undefined) continue;
      // Sales attribution and booking period are immutable for sales.
      if (user.role === 'sales' && (field === 'salesman' || field === 'period' || field === 'periodEnd')) continue;
      updates[field] = input[field];
    }
    if (input.nonPjp !== undefined) updates.nonPjp = input.nonPjp ? 1 : 0;
    if (input.photoUrl !== undefined) updates.photoUrl = input.photoUrl;
    if (input.kwitansi !== undefined) updates.kwitansi = JSON.stringify(input.kwitansi);

    // Recompute totals when lines, discount or tax change.
    if (input.orderLines !== undefined || input.discountTotal !== undefined || input.taxRate !== undefined) {
      const rawLines = input.orderLines !== undefined
        ? (Array.isArray(input.orderLines) ? input.orderLines : [])
        : await db.select().from(schema.orderLines).where(eq(schema.orderLines.documentId, id));
      const lines = await resolveLinePrices(rawLines, user.role === 'sales');
      if (lines.length > 0) {
        const totals = computeOrderTotals(
          lines as any[],
          input.discountTotal ?? existing.discountTotal,
          effectiveTaxRate(user, input.taxRate ?? existing.taxRate),
        );
        if (totals.exceedsSubtotal) {
          set.status = 422;
          return { error: { code: 'VALIDATION_ERROR', message: 'Diskon melebihi subtotal order' } };
        }
        updates.subtotal = totals.subtotal;
        updates.discountTotal = totals.discountTotal;
        updates.taxRate = totals.taxRate;
        updates.taxTotal = totals.taxTotal;
        updates.grandTotal = totals.grandTotal;
      }
    }

    await db.update(schema.incentiveDocuments).set(updates)
      .where(eq(schema.incentiveDocuments.id, id));

    // Replace child rows wholesale when provided
    await replaceOrderLines(id, input.orderLines, user.role === 'sales');

    await audit(user.id, 'document.update', 'document', id,
      { status: existing.status, salesman: existing.salesman },
      { status: updates.status ?? existing.status, salesman: updates.salesman ?? existing.salesman });

    return { document: await getDocument(id) };
  })

  .delete('/api/documents/:id', async ({ params, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const id = Number(params.id);
    const doc = await getDocument(id);
    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }
    if (user.role === 'sales' && doc.salesman !== user.username && doc.ownerId !== user.id) {
      set.status = 403;
      return { error: { code: 'FORBIDDEN', message: 'Dokumen milik salesman lain' } };
    }
    await db.delete(schema.incentiveDocuments).where(eq(schema.incentiveDocuments.id, id));

    await audit(user.id, 'document.delete', 'document', id, { period: doc.period, status: doc.status });

    return { success: true };
  })
