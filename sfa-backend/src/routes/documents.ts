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

    return { documents: docs, total };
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
    // Sales may only order at outlets on their own route.
    if (user.role === 'sales' && input.outletId != null) {
      const salesmanName = String(input.salesman ?? user.username);
      if (!(await isOutletOnRoute(salesmanName, Number(input.outletId)))) {
        set.status = 422;
        return { error: { code: 'OUTLET_NOT_ON_ROUTE', message: 'Outlet bukan rute Anda dan tidak bisa diorder' } };
      }
    }

    const lineInput = Array.isArray(input.orderLines) ? input.orderLines : [];
    const totals = lineInput.length
      ? computeOrderTotals(lineInput, input.discountTotal, input.taxRate)
      : null;
    if (totals?.exceedsSubtotal) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'Diskon melebihi subtotal order' } };
    }

    const docId = await insertReturningId(schema.incentiveDocuments, {
      ownerId: input.ownerId || user.id,
      formatId: input.formatId,
      divisionId: input.divisionId ?? null,
      salesman: input.salesman ?? null,
      product: input.product ?? null,
      period: input.period,
      periodEnd: input.periodEnd ?? null,
      docKind: input.docKind || 'sales',
      nonPjp: input.nonPjp ? 1 : 0,
      positionId: input.positionId ?? null,
      outletId: input.outletId != null ? Number(input.outletId) : null,
      status: 'Draft',
      wilayah: input.wilayah ?? null,
      subtotal: totals?.subtotal ?? null,
      discountTotal: totals?.discountTotal ?? null,
      taxRate: totals?.taxRate ?? null,
      taxTotal: totals?.taxTotal ?? null,
      grandTotal: totals?.grandTotal ?? null,
      photoUrl: input.photoUrl ?? null,
      kwitansi: input.kwitansi ? JSON.stringify(input.kwitansi) : null,
      divisi: input.divisi ?? null,
    });

    await insertOrderLines(docId, input.orderLines);

    await audit(user.id, 'document.create', 'document', docId, null, { period: input.period, status: 'Draft' });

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
    if (existing.status === 'Final' && input.status !== 'Draft') {
      set.status = 409;
      return { error: { code: 'DOCUMENT_LOCKED', message: 'Final documents cannot be edited' } };
    }

    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    for (const field of ['salesman', 'product', 'period', 'periodEnd', 'wilayah', 'divisi', 'status']) {
      if (input[field] !== undefined) updates[field] = input[field];
    }
    if (input.nonPjp !== undefined) updates.nonPjp = input.nonPjp ? 1 : 0;
    if (input.photoUrl !== undefined) updates.photoUrl = input.photoUrl;
    if (input.kwitansi !== undefined) updates.kwitansi = JSON.stringify(input.kwitansi);

    // Recompute totals when lines, discount or tax change.
    if (input.orderLines !== undefined || input.discountTotal !== undefined || input.taxRate !== undefined) {
      const lines = input.orderLines !== undefined
        ? (Array.isArray(input.orderLines) ? input.orderLines : [])
        : await db.select().from(schema.orderLines).where(eq(schema.orderLines.documentId, id));
      if (lines.length > 0) {
        const totals = computeOrderTotals(
          lines as any[],
          input.discountTotal ?? existing.discountTotal,
          input.taxRate ?? existing.taxRate,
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
    await replaceOrderLines(id, input.orderLines);

    await audit(user.id, 'document.update', 'document', id,
      { status: existing.status, salesman: existing.salesman },
      { status: updates.status ?? existing.status, salesman: updates.salesman ?? existing.salesman });

    return { document: await getDocument(id) };
  })

  .post('/api/documents/:id/finalize', async ({ params, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const id = Number(params.id);
    const doc = await getDocument(id);
    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }
    if (doc.status === 'Final') {
      set.status = 409;
      return { error: { code: 'DOCUMENT_LOCKED', message: 'Already Final' } };
    }

    await db.update(schema.incentiveDocuments)
      .set({ status: 'Final', updatedAt: new Date().toISOString() })
      .where(eq(schema.incentiveDocuments.id, id));

    await audit(user.id, 'document.finalize', 'document', id, { status: 'Draft' }, { status: 'Final' });

    // Finalizing makes the document a collectible invoice: ping the salesman
    // it is billed through, so the AR task lands in his inbox/push.
    const salesmanUsers = doc.salesman
      ? await db.select().from(schema.users).where(eq(schema.users.username, doc.salesman)).limit(1)
      : [];
    const salesmanUserId = salesmanUsers[0]?.id ?? null;
    if (salesmanUserId && salesmanUserId !== user.id) {
      const outlet = doc.outletId
        ? (await db.select().from(schema.outlets).where(eq(schema.outlets.id, doc.outletId)).limit(1))[0]
        : null;
      await notify(
        salesmanUserId,
        'billing',
        'Tagihan baru',
        `DOC-${id} • Rp ${(doc.grandTotal ?? 0).toLocaleString('id-ID')}${outlet?.name ? ` • ${outlet.name}` : ''}`,
        'ArCollection',
      );
    }

    if (doc.ownerId && doc.ownerId !== user.id && doc.ownerId !== salesmanUserId) {
      await notify(doc.ownerId, 'order', 'Faktur difinalisasi', `DOC-${id}`, 'Orders');
    }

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
    if (doc.status !== 'Draft') {
      set.status = 409;
      return { error: { code: 'DOCUMENT_LOCKED', message: 'Only Draft can be deleted' } };
    }

    await db.delete(schema.incentiveDocuments).where(eq(schema.incentiveDocuments.id, id));

    await audit(user.id, 'document.delete', 'document', id, { period: doc.period, status: doc.status });

    return { success: true };
  })
