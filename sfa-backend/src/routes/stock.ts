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

export const stockRoutes = new Elysia()
  // ============ P1: Outlet stock (opname) ============
  .get('/api/outlet-stocks', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const outletId = url.searchParams.get('outlet_id');
    const base = db.select().from(schema.outletStocks);
    const rows = await (outletId ? base.where(eq(schema.outletStocks.outletId, Number(outletId))) : base)
      .orderBy(asc(schema.outletStocks.id));
    return { stocks: rows };
  })

  .put('/api/outlet-stocks', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    if (input.outletId == null || input.productId == null || !Number.isFinite(Number(input.qty))) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'outletId, productId, qty wajib' } };
    }
    const outletId = Number(input.outletId);
    const productId = Number(input.productId);
    const qty = Math.max(0, Math.round(Number(input.qty)));
    const now = new Date().toISOString();

    const existing = await db.select().from(schema.outletStocks)
      .where(and(eq(schema.outletStocks.outletId, outletId), eq(schema.outletStocks.productId, productId)))
      .limit(1);
    if (existing[0]) {
      await db.update(schema.outletStocks)
        .set({ qty, productName: input.productName ?? existing[0].productName, updatedById: user.id, updatedAt: now })
        .where(eq(schema.outletStocks.id, existing[0].id));
    } else {
      await insertReturningId(schema.outletStocks, {
        outletId, productId,
        productName: input.productName ?? null,
        qty, updatedById: user.id, updatedAt: now,
      });
    }
    const row = await db.select().from(schema.outletStocks)
      .where(and(eq(schema.outletStocks.outletId, outletId), eq(schema.outletStocks.productId, productId)))
      .limit(1);
    return { stock: row[0] };
  })
  // ============ P1: Warehouse and van stock ============
  .get('/api/location-stocks', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const stockType = url.searchParams.get('type');
    const branchId = url.searchParams.get('branch_id');
    const salesman = url.searchParams.get('salesman');
    const conditions = [];
    if (stockType) conditions.push(eq(schema.locationStocks.stockType, stockType as any));
    if (branchId) conditions.push(eq(schema.locationStocks.branchId, Number(branchId)));
    if (salesman) conditions.push(eq(schema.locationStocks.salesman, salesman));
    const base = db.select().from(schema.locationStocks);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(asc(schema.locationStocks.id));
    return { stocks: rows };
  })

  .put('/api/location-stocks', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    const stockType = input.stockType;
    if (!['warehouse', 'van'].includes(stockType)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: "stockType harus 'warehouse' atau 'van'" } };
    }
    if (input.productId == null || !Number.isFinite(Number(input.qty))) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'productId dan qty wajib' } };
    }
    const branchId = stockType === 'warehouse' ? Number(input.branchId) : null;
    const salesman = stockType === 'van' ? String(input.salesman ?? user.username) : null;
    if (stockType === 'warehouse' && !branchId) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'branchId wajib untuk stock gudang' } };
    }
    const productId = Number(input.productId);
    const qty = Math.max(0, Math.round(Number(input.qty)));
    const now = new Date().toISOString();

    const keyConditions = [
      eq(schema.locationStocks.stockType, stockType as any),
      eq(schema.locationStocks.productId, productId),
      branchId != null ? eq(schema.locationStocks.branchId, branchId) : sql`branch_id IS NULL`,
      salesman != null ? eq(schema.locationStocks.salesman, salesman) : sql`salesman IS NULL`,
    ];
    const existing = await db.select().from(schema.locationStocks)
      .where(and(...keyConditions)).limit(1);
    if (existing[0]) {
      await db.update(schema.locationStocks)
        .set({ qty, productName: input.productName ?? existing[0].productName, updatedById: user.id, updatedAt: now })
        .where(eq(schema.locationStocks.id, existing[0].id));
    } else {
      await insertReturningId(schema.locationStocks, {
        stockType, branchId, salesman, productId,
        productName: input.productName ?? null,
        qty, updatedById: user.id, updatedAt: now,
      });
    }
    const row = await db.select().from(schema.locationStocks)
      .where(and(...keyConditions)).limit(1);
    return { stock: row[0] };
  })
  // ============ P1: Stock van requests and unloading ============
  .post('/api/stock-requests', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    const items = Array.isArray(input.items)
      ? input.items.filter((i: any) => Number(i.qty) > 0)
      : [];
    if (items.length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'items (qty > 0) wajib' } };
    }
    const id = await insertReturningId(schema.stockRequests, {
      requestedById: user.id,
      requestedBy: user.username,
      salesman: input.salesman ?? user.username,
      branchId: input.branchId != null ? Number(input.branchId) : null,
      items: JSON.stringify(items.map((i: any) => ({
        productId: Number(i.productId),
        productName: i.productName ?? null,
        qty: Math.round(Number(i.qty)),
      }))),
      note: input.note ?? null,
    });
    const approvers = await db.select().from(schema.users);
    for (const a of approvers) {
      if (hasRole(a, APPROVAL_ROLES)) await notify(a.id, 'approval', 'Request stock van baru', `Dari ${user.username}`);
    }
    await audit(user.id, 'stock_request.create', 'stock_request', id, null, {});
    const row = await db.select().from(schema.stockRequests)
      .where(eq(schema.stockRequests.id, id)).limit(1);
    set.status = 201;
    return { request: { ...row[0], items: JSON.parse(row[0].items) } };
  })

  .get('/api/stock-requests', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const conditions = [];
    if (status) conditions.push(eq(schema.stockRequests.status, status as any));
    if (!hasRole(user, APPROVAL_ROLES)) conditions.push(eq(schema.stockRequests.requestedById, user.id));
    const base = db.select().from(schema.stockRequests);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(desc(schema.stockRequests.id)).limit(100);
    return { requests: rows.map((r: any) => ({ ...r, items: JSON.parse(r.items) })) };
  })

  .post('/api/stock-requests/:id/decide', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);
    const input = (body ?? {}) as Record<string, any>;
    if (!['approved', 'rejected'].includes(input.status)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: "status harus 'approved' atau 'rejected'" } };
    }
    const rows = await db.select().from(schema.stockRequests)
      .where(eq(schema.stockRequests.id, Number(params.id))).limit(1);
    const req = rows[0];
    if (!req) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Request tidak ditemukan' } };
    }
    if (req.status !== 'pending') {
      set.status = 409;
      return { error: { code: 'ALREADY_DECIDED', message: `Sudah ${req.status}` } };
    }
    if (input.status === 'approved') {
      const items = JSON.parse(req.items) as Array<{ productId: number; productName: string | null; qty: number }>;
      for (const item of items) {
        // van stock increases, warehouse stock decreases
        for (const move of [
          { stockType: 'van', branchId: null, salesman: req.salesman, delta: item.qty },
          { stockType: 'warehouse', branchId: req.branchId, salesman: null, delta: -item.qty },
        ] as const) {
          const conditions = [
            eq(schema.locationStocks.stockType, move.stockType as any),
            eq(schema.locationStocks.productId, item.productId),
            move.branchId != null ? eq(schema.locationStocks.branchId, move.branchId) : sql`branch_id IS NULL`,
            move.salesman != null ? eq(schema.locationStocks.salesman, move.salesman) : sql`salesman IS NULL`,
          ];
          const existing = await db.select().from(schema.locationStocks)
            .where(and(...conditions)).limit(1);
          if (existing[0]) {
            await db.update(schema.locationStocks)
              .set({ qty: Math.max(0, existing[0].qty + move.delta), updatedById: user.id, updatedAt: new Date().toISOString() })
              .where(eq(schema.locationStocks.id, existing[0].id));
          } else if (move.delta > 0) {
            await insertReturningId(schema.locationStocks, {
              stockType: move.stockType, branchId: move.branchId, salesman: move.salesman,
              productId: item.productId, productName: item.productName,
              qty: move.delta, updatedById: user.id, updatedAt: new Date().toISOString(),
            });
          }
        }
      }
    }
    await db.update(schema.stockRequests).set({
      status: input.status,
      decidedById: user.id,
      decidedBy: user.username,
      decidedAt: new Date().toISOString(),
    }).where(eq(schema.stockRequests.id, req.id));
    await notify(req.requestedById, 'approval', `Request stock ${input.status}`, input.note ?? undefined, 'StockLocation');
    await audit(user.id, `stock_request.${input.status}`, 'stock_request', req.id, { status: 'pending' }, { status: input.status });
    const updated = await db.select().from(schema.stockRequests)
      .where(eq(schema.stockRequests.id, req.id)).limit(1);
    return { request: { ...updated[0], items: JSON.parse(updated[0].items) } };
  })

  .post('/api/unloading', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    const items = Array.isArray(input.items)
      ? input.items.filter((i: any) => Number(i.qty) > 0)
      : [];
    if (items.length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'items (qty > 0) wajib' } };
    }
    const salesman = input.salesman ?? user.username;
    const branchId = input.branchId != null ? Number(input.branchId) : null;
    for (const item of items) {
      const qty = Math.round(Number(item.qty));
      // unload: van decreases, warehouse increases
      for (const move of [
        { stockType: 'van', branchId: null, salesman, delta: -qty },
        { stockType: 'warehouse', branchId, salesman: null, delta: qty },
      ] as const) {
        const conditions = [
          eq(schema.locationStocks.stockType, move.stockType as any),
          eq(schema.locationStocks.productId, Number(item.productId)),
          move.branchId != null ? eq(schema.locationStocks.branchId, move.branchId) : sql`branch_id IS NULL`,
          move.salesman != null ? eq(schema.locationStocks.salesman, move.salesman) : sql`salesman IS NULL`,
        ];
        const existing = await db.select().from(schema.locationStocks)
          .where(and(...conditions)).limit(1);
        if (existing[0]) {
          await db.update(schema.locationStocks)
            .set({ qty: Math.max(0, existing[0].qty + move.delta), updatedById: user.id, updatedAt: new Date().toISOString() })
            .where(eq(schema.locationStocks.id, existing[0].id));
        } else if (move.delta > 0) {
          await insertReturningId(schema.locationStocks, {
            stockType: move.stockType, branchId: move.branchId, salesman: move.salesman,
            productId: Number(item.productId), productName: item.productName ?? null,
            qty: move.delta, updatedById: user.id, updatedAt: new Date().toISOString(),
          });
        }
      }
    }
    await audit(user.id, 'stock.unloading', 'stock', salesman, null, { items });
    return { success: true, items: items.length };
  })
