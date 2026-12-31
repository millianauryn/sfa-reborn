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

export const reportsRoutes = new Elysia()
  // ============ Supervisor end-of-day digest ============
  .get('/api/reports/supervisor-digest', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);
    const date = new URL(request.url).searchParams.get('date') || new Date().toISOString().slice(0, 10);
    return buildSupervisorDigest(date);
  })

  // Daily sales status for the Orders header cards: ordered / not ordered /
  // not yet attended (no synced activity today) / not yet ended the day
  // (no synced day_close today). Attendance proxy = today's synced
  // time_sessions or location points, the only activity the server receives.
  .get('/api/reports/sales-day-status', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const date = new URL(request.url).searchParams.get('date') || new Date().toISOString().slice(0, 10);

    const salesUsers = (await db.select().from(schema.users))
      .filter((u: any) => u.role === 'sales' && u.active);
    const docs = (await db.select().from(schema.incentiveDocuments))
      .filter((d: any) => String(d.createdAt ?? '').startsWith(date));
    const sessions = (await db.select().from(schema.timeSessions))
      .filter((s: any) => s.sessionDate === date);
    const points = (await db.select().from(schema.locationPoints))
      .filter((p: any) => String(p.createdAt ?? '').startsWith(date));
    const dayCloses = (await db.select().from(schema.syncQueue))
      .filter((q: any) => q.entity === 'day_close' && q.status === 'synced' && String(q.payload ?? '').includes(date));

    const rows = salesUsers.map((u: any) => {
      const myDocs = docs.filter((d: any) => d.salesman === u.username);
      const attended = sessions.some((s: any) => s.salesman === u.username)
        || points.some((p: any) => p.salesman === u.username);
      return {
        salesman: u.username,
        ordered: myDocs.length > 0,
        orderCount: myDocs.length,
        attended,
        endedDay: dayCloses.some((q: any) => q.userId === u.id),
      };
    });
    const count = (fn: (r: (typeof rows)[number]) => boolean) => rows.filter(fn).length;
    return {
      date,
      totalSales: rows.length,
      ordered: count((r) => r.ordered),
      notOrdered: count((r) => !r.ordered),
      attended: count((r) => r.attended),
      notAttended: count((r) => !r.attended),
      endedDay: count((r) => r.endedDay),
      notEndedDay: count((r) => !r.endedDay),
      rows,
    };
  })

  // Order quantities per salesman/outlet/day for the Visits report:
  // qty = sum of line quantities, items = number of order lines.
  .get('/api/reports/visit-order-qty', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const from = url.searchParams.get('from') || url.searchParams.get('date') || new Date().toISOString().slice(0, 10);
    const to = url.searchParams.get('to') || from;
    const docs = (await db.select().from(schema.incentiveDocuments))
      .filter((d: any) => d.docKind === 'sales')
      .filter((d: any) => {
        const day = String(d.createdAt ?? '').slice(0, 10);
        return day >= from && day <= to;
      });
    const docIds = new Set(docs.map((d: any) => d.id));
    const lines = docs.length ? await db.select().from(schema.orderLines) : [];
    const byDoc = new Map<number, { qty: number; items: number }>();
    for (const l of lines as any[]) {
      if (!docIds.has(l.documentId)) continue;
      const acc = byDoc.get(l.documentId) ?? { qty: 0, items: 0 };
      acc.qty += Number(l.qty ?? 0);
      acc.items += 1;
      byDoc.set(l.documentId, acc);
    }
    const rows = docs.map((d: any) => {
      const agg = byDoc.get(d.id) ?? { qty: 0, items: 0 };
      return {
        salesman: d.salesman ?? null,
        outletId: d.outletId ?? null,
        date: String(d.createdAt ?? '').slice(0, 10),
        qty: agg.qty,
        items: agg.items,
      };
    });
    return { from, to, rows };
  })

  // Full order detail for one salesman/outlet/day visit (Visits EC popover):
  // lines with prices, linked payments/tenders, no-order reason and photo.
  .get('/api/reports/visit-order-detail', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const salesman = url.searchParams.get('salesman');
    const outletId = url.searchParams.get('outlet_id');
    const date = url.searchParams.get('date');
    if (!salesman || !outletId) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'salesman dan outlet_id wajib diisi' } };
    }
    // Sales tokens may only read their own order/payment details.
    if (user.role === 'sales' && salesman !== user.username) return forbidden(set);
    const docs = (await db.select().from(schema.incentiveDocuments))
      .filter((d: any) => d.docKind === 'sales' && d.salesman === salesman && d.outletId === Number(outletId))
      .filter((d: any) => !date || String(d.createdAt ?? '').slice(0, 10) === date)
      .sort((a: any, b: any) => a.id - b.id);
    const docIds = new Set(docs.map((d: any) => d.id));
    const lines = (await db.select().from(schema.orderLines))
      .filter((l: any) => docIds.has(l.documentId))
      .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const pays = (await db.select().from(schema.payments))
      .filter((p: any) => p.documentId != null && docIds.has(p.documentId));
    const parseJson = (v: any) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };
    return {
      documents: docs.map((d: any) => ({
        id: d.id,
        status: d.status,
        period: d.period,
        grandTotal: d.grandTotal ?? 0,
        photoUrl: d.photoUrl ?? null,
        kwitansi: parseJson(d.kwitansi),
        lines: lines.filter((l: any) => l.documentId === d.id).map((l: any) => ({
          productName: l.productName ?? `Produk #${l.productId ?? '-'}`,
          uom: l.uom ?? '',
          qty: l.qty ?? 0,
          unitPrice: l.unitPrice ?? 0,
          amount: l.amount ?? 0,
        })),
        payments: pays.filter((p: any) => p.documentId === d.id).map((p: any) => ({
          amount: p.amount ?? 0,
          method: p.method ?? null,
          tenders: parseJson(p.tenders),
          reference: p.reference ?? null,
          proofUrl: p.proofUrl ?? null,
        })),
      })),
    };
  })
  // ============ Manager reports: exceptions, scorecard, AR aging, coverage, forecast, targets ============
  .get('/api/reports/exceptions', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);
    const date = new URL(request.url).searchParams.get('date') || new Date().toISOString().slice(0, 10);
    const isToday = date === new Date().toISOString().slice(0, 10);
    const salesUsers = (await db.select().from(schema.users))
      .filter((u: any) => u.role === 'sales' && u.active);
    const sessions = (await db.select().from(schema.timeSessions))
      .filter((s: any) => s.sessionDate === date);
    const plans = (await db.select().from(schema.callPlans)).filter((p: any) => p.planDate === date);
    const docs = (await db.select().from(schema.incentiveDocuments))
      .filter((d: any) => String(d.createdAt ?? '').startsWith(date));
    const allPays = await db.select().from(schema.payments);
    const paidByDoc = new Map<number, number>();
    for (const p of allPays as any[]) {
      if (p.documentId != null) paidByDoc.set(p.documentId, (paidByDoc.get(p.documentId) ?? 0) + p.amount);
    }
    const alerts: Array<{ type: string; severity: string; salesman: string | null; outletName: string | null; message: string }> = [];

    // No activity yet today (after 10:00) for a salesman with a plan.
    const nowHour = new Date().getHours();
    if (isToday && nowHour >= 10) {
      for (const u of salesUsers) {
        const mine = plans.filter((p: any) => p.salesman === u.username);
        const active = sessions.some((s: any) => s.salesman === u.username);
        if (mine.length > 0 && !active) {
          alerts.push({ type: 'no_activity', severity: 'danger', salesman: u.username, outletName: null, message: `${u.username} belum ada aktivitas GPS hari ini (rencana ${mine.length} outlet).` });
        }
      }
    }
    // Visited but no order.
    let visitedNoOrder = 0;
    for (const p of plans as any[]) {
      if (p.status !== 'visited') continue;
      const hasDoc = docs.some((d: any) => d.salesman === p.salesman && d.outletId === p.outletId && (d.grandTotal ?? 0) > 0);
      if (!hasDoc && visitedNoOrder < 20) {
        visitedNoOrder += 1;
        alerts.push({ type: 'visited_no_order', severity: 'warning', salesman: p.salesman, outletName: p.outletName, message: `${p.salesman} visited ${p.outletName ?? 'outlet'} tanpa order.` });
      }
    }
    // Non-PJP spike.
    for (const u of salesUsers) {
      const n = docs.filter((d: any) => d.salesman === u.username && d.nonPjp).length;
      if (n >= 2) {
        alerts.push({ type: 'nonpjp_spike', severity: 'warning', salesman: u.username, outletName: null, message: `${u.username} punya ${n} order Non-PJP hari ini.` });
      }
    }
    // Overdue AR (Final docs past TOP).
    const allDocs = await db.select().from(schema.incentiveDocuments);
    let overdueCount = 0;
    for (const d of allDocs as any[]) {
      if (d.status !== 'Final') continue;
      const open = Math.max(0, (d.grandTotal ?? 0) - (paidByDoc.get(d.id) ?? 0));
      if (open <= 0) continue;
      let topDays = 30;
      try { const kw = d.kwitansi ? JSON.parse(d.kwitansi) : null; if (kw?.topDays) topDays = Number(kw.topDays) || 30; } catch { /* default */ }
      const due = new Date(d.createdAt).getTime() + topDays * 86400000;
      if (due < Date.now() && overdueCount < 20) {
        overdueCount += 1;
        alerts.push({ type: 'ar_overdue', severity: 'danger', salesman: d.salesman, outletName: null, message: `DOC-${d.id} (${d.salesman ?? '-'}) sisa Rp${open.toLocaleString('id-ID')} lewat jatuh tempo.` });
      }
    }
    // Stuck sync.
    const queueRows = (await db.select().from(schema.syncQueue)) as any[];
    const stuckByUser = new Map<number, number>();
    const cutoff = Date.now() - 86400000;
    for (const q of queueRows) {
      if (q.status !== 'synced' && new Date(q.createdAt).getTime() < cutoff) {
        stuckByUser.set(q.userId, (stuckByUser.get(q.userId) ?? 0) + 1);
      }
    }
    for (const [uid, count] of stuckByUser) {
      const u = salesUsers.find((s: any) => s.id === uid);
      alerts.push({ type: 'stuck_sync', severity: 'warning', salesman: u?.username ?? null, outletName: null, message: `${u?.username ?? `user ${uid}`}: ${count} item antrian belum tersinkron > 24 jam.` });
    }

    return { date, alerts, total: alerts.length };
  })

  .get('/api/reports/scorecard', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);
    const period = new URL(request.url).searchParams.get('period') || new Date().toISOString().slice(0, 7);
    const salesUsers = (await db.select().from(schema.users))
      .filter((u: any) => u.role === 'sales' && u.active);
    const plans = (await db.select().from(schema.callPlans))
      .filter((p: any) => String(p.planDate ?? '').startsWith(period));
    const docs = (await db.select().from(schema.incentiveDocuments))
      .filter((d: any) => d.period === period || String(d.createdAt ?? '').startsWith(period));
    const pays = (await db.select().from(schema.payments))
      .filter((p: any) => String(p.createdAt ?? '').startsWith(period));
    const sessions = (await db.select().from(schema.timeSessions))
      .filter((s: any) => String(s.sessionDate ?? '').startsWith(period));
    const rows = salesUsers.map((u: any) => {
      const myPlans = plans.filter((p: any) => p.salesman === u.username);
      const visitedPjp = myPlans.filter((p: any) => p.isPjp && p.status === 'visited');
      const myDocs = docs.filter((d: any) => d.salesman === u.username);
      const ecOutlets = new Set(
        visitedPjp
          .filter((p: any) => myDocs.some((d: any) => d.outletId === p.outletId && (d.grandTotal ?? 0) > 0))
          .map((p: any) => p.outletId),
      );
      const finalDocs = myDocs.filter((d: any) => d.status === 'Final');
      const pjpTotal = myPlans.filter((p: any) => p.isPjp).length;
      return {
        salesman: u.username,
        planned: myPlans.length,
        visited: myPlans.filter((p: any) => p.status === 'visited').length,
        pjp: pjpTotal,
        ec: ecOutlets.size,
        ecPct: pjpTotal > 0 ? Math.round((ecOutlets.size / pjpTotal) * 1000) / 10 : 0,
        documents: myDocs.length,
        final: finalDocs.length,
        salesValue: finalDocs.reduce((s: number, d: any) => s + (d.grandTotal ?? 0), 0),
        dropSize: finalDocs.length ? Math.round(finalDocs.reduce((s: number, d: any) => s + (d.grandTotal ?? 0), 0) / finalDocs.length) : 0,
        collection: pays.filter((p: any) => p.createdById === u.id).reduce((s: number, p: any) => s + p.amount, 0),
        nonPjpOrders: myDocs.filter((d: any) => d.nonPjp).length,
        activeDays: new Set(sessions.filter((s: any) => s.salesman === u.username).map((s: any) => s.sessionDate)).size,
      };
    });
    return { period, rows };
  })

  .get('/api/reports/ar-aging', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);
    const docs = (await db.select().from(schema.incentiveDocuments))
      .filter((d: any) => d.status === 'Final');
    const pays = await db.select().from(schema.payments);
    const outlets = await db.select().from(schema.outlets);
    const outletById = new Map((outlets as any[]).map((o: any) => [o.id, o]));
    const paidByDoc = new Map<number, number>();
    for (const p of pays as any[]) {
      if (p.documentId != null) paidByDoc.set(p.documentId, (paidByDoc.get(p.documentId) ?? 0) + p.amount);
    }
    const buckets = { current: 0, d1_7: 0, d8_30: 0, over30: 0 };
    const rows: any[] = [];
    for (const d of docs) {
      const open = Math.max(0, (d.grandTotal ?? 0) - (paidByDoc.get(d.id) ?? 0));
      if (open <= 0) continue;
      let topDays = 30;
      try { const kw = d.kwitansi ? JSON.parse(d.kwitansi) : null; if (kw?.topDays) topDays = Number(kw.topDays) || 30; } catch { /* default */ }
      const dueMs = new Date(d.createdAt).getTime() + topDays * 86400000;
      const overdueDays = Math.floor((Date.now() - dueMs) / 86400000);
      const bucket = overdueDays <= 0 ? 'current' : overdueDays <= 7 ? 'd1_7' : overdueDays <= 30 ? 'd8_30' : 'over30';
      buckets[bucket as keyof typeof buckets] += open;
      const outlet = d.outletId != null ? outletById.get(d.outletId) : null;
      rows.push({
        documentId: d.id,
        faktur: `DOC-${String(d.id).padStart(4, '0')}`,
        salesman: d.salesman,
        outletId: d.outletId,
        outletName: outlet?.name ?? null,
        phone: outlet?.phone ?? null,
        open,
        dueDate: new Date(dueMs).toISOString().slice(0, 10),
        overdueDays,
        bucket,
      });
    }
    rows.sort((a, b) => b.overdueDays - a.overdueDays);
    return { buckets, rows, totalOpen: rows.reduce((s: number, r: any) => s + r.open, 0) };
  })

  .get('/api/reports/coverage', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);
    const days = Math.min(Math.max(Number(new URL(request.url).searchParams.get('days') || 30), 1), 365);
    const cutoff = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const outlets = (await db.select().from(schema.outlets)).filter((o: any) => o.isActive);
    const plans = (await db.select().from(schema.callPlans))
      .filter((p: any) => p.status === 'visited' && String(p.planDate ?? '') >= cutoff);
    const visitedOutletIds = new Set(plans.map((p: any) => p.outletId).filter((v: any) => v != null));
    const routes = (await db.select().from(schema.routeAssignments)).filter((r: any) => r.active);
    const routedIds = new Set(routes.map((r: any) => r.outletId));
    const workloadMap = new Map<string, number>();
    for (const r of routes as any[]) workloadMap.set(r.salesman, (workloadMap.get(r.salesman) ?? 0) + 1);
    return {
      days,
      neverVisited: outlets.filter((o: any) => !visitedOutletIds.has(o.id)).map((o: any) => ({ id: o.id, name: o.name, city: o.city ?? null, routed: routedIds.has(o.id) })),
      unrouted: outlets.filter((o: any) => !routedIds.has(o.id)).map((o: any) => ({ id: o.id, name: o.name, city: o.city ?? null })),
      workload: Array.from(workloadMap.entries()).map(([salesman, outletsCount]) => ({ salesman, outlets: outletsCount })).sort((a, b) => b.outlets - a.outlets),
      totalOutlets: outlets.length,
      visitedOutlets: outlets.filter((o: any) => visitedOutletIds.has(o.id)).length,
    };
  })

  .get('/api/reports/forecast', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);
    const period = new URL(request.url).searchParams.get('period') || new Date().toISOString().slice(0, 7);
    const [yearS, monthS] = period.split('-');
    const year = Number(yearS); const month = Number(monthS);
    const daysInMonth = new Date(year, month, 0).getDate();
    const now = new Date();
    const isCurrent = now.getFullYear() === year && now.getMonth() + 1 === month;
    const dayOfMonth = isCurrent ? Math.max(1, now.getDate()) : daysInMonth;
    const docs = (await db.select().from(schema.incentiveDocuments))
      .filter((d: any) => d.status === 'Final' && (d.period === period || String(d.createdAt ?? '').startsWith(period)));
    const targets = (await db.select().from(schema.monthlyTargets)).filter((t: any) => t.period === period);
    const salesUsers = (await db.select().from(schema.users)).filter((u: any) => u.role === 'sales' && u.active);
    const rows = salesUsers.map((u: any) => {
      const achievement = docs.filter((d: any) => d.salesman === u.username).reduce((s: number, d: any) => s + (d.grandTotal ?? 0), 0);
      const projected = Math.round((achievement * daysInMonth) / dayOfMonth);
      const target = targets.filter((t: any) => t.salesman === u.username).reduce((s: number, t: any) => s + t.targetAmount, 0);
      return {
        salesman: u.username, achievement, projected, target: target || null,
        projectedPct: target > 0 ? Math.round((projected / target) * 1000) / 10 : null,
      };
    });
    return { period, daysInMonth, dayOfMonth, rows };
  })

  .get('/api/reports/target-achievement', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const period = url.searchParams.get('period') || new Date().toISOString().slice(0, 7);
    const salesman = url.searchParams.get('salesman') || user.username;
    if (user.role === 'sales' && salesman !== user.username) return forbidden(set);
    const docs = (await db.select().from(schema.incentiveDocuments))
      .filter((d: any) => d.status === 'Final' && d.salesman === salesman && (d.period === period || String(d.createdAt ?? '').startsWith(period)));
    const achievement = docs.reduce((s: number, d: any) => s + (d.grandTotal ?? 0), 0);
    const targets = (await db.select().from(schema.monthlyTargets))
      .filter((t: any) => t.period === period && t.salesman === salesman);
    const target = targets.reduce((s: number, t: any) => s + t.targetAmount, 0);
    return { period, salesman, target, achievement, pct: target > 0 ? (achievement / target) * 100 : null };
  })

  .get('/api/targets', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const period = new URL(request.url).searchParams.get('period');
    const rows = (await db.select().from(schema.monthlyTargets)).filter((t: any) => !period || t.period === period);
    const visible = user.role === 'sales' ? rows.filter((t: any) => t.salesman === user.username || t.salesman === '') : rows;
    return { targets: visible };
  })

  .post('/api/targets', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    if (!input.period || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(input.period))) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'period wajib format YYYY-MM' } };
    }
    const amount = Number(input.targetAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'targetAmount harus > 0' } };
    }
    const salesman = typeof input.salesman === 'string' ? input.salesman : '';
    const branchId = input.branchId != null ? Number(input.branchId) : 0;
    const existing = await db.select().from(schema.monthlyTargets)
      .where(and(
        eq(schema.monthlyTargets.period, String(input.period)),
        eq(schema.monthlyTargets.salesman, salesman),
        eq(schema.monthlyTargets.branchId, branchId),
      )).limit(1);
    let id: number;
    if (existing[0]) {
      id = existing[0].id;
      await db.update(schema.monthlyTargets)
        .set({ targetAmount: amount, principalId: input.principalId != null ? Number(input.principalId) : null, updatedAt: new Date().toISOString() })
        .where(eq(schema.monthlyTargets.id, id));
    } else {
      id = await insertReturningId(schema.monthlyTargets, {
        period: String(input.period),
        salesman,
        branchId,
        principalId: input.principalId != null ? Number(input.principalId) : null,
        targetAmount: amount,
        createdById: user.id,
      });
    }
    await audit(user.id, 'target.upsert', 'monthly_target', id, null, { period: input.period, salesman, targetAmount: amount });
    const row = await db.select().from(schema.monthlyTargets).where(eq(schema.monthlyTargets.id, id)).limit(1);
    set.status = 201;
    return { target: row[0] };
  })

  .delete('/api/targets/:id', async ({ params, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);
    const id = Number(params.id);
    const existing = await db.select().from(schema.monthlyTargets).where(eq(schema.monthlyTargets.id, id)).limit(1);
    if (!existing[0]) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Target not found' } };
    }
    await db.delete(schema.monthlyTargets).where(eq(schema.monthlyTargets.id, id));
    await audit(user.id, 'target.delete', 'monthly_target', id, { period: existing[0].period }, null);
    return { ok: true };
  })
  // ============ P1: Summary report (PJP/EC, sales, collection, target) ============
  .get('/api/reports/p1', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const period = url.searchParams.get('period'); // YYYY-MM, optional
    const date = url.searchParams.get('date');     // YYYY-MM-DD for call plan, optional
    const inPeriod = (value: string | null | undefined) => !period || String(value ?? '').startsWith(period);

    const docs = (await db.select().from(schema.incentiveDocuments))
      .filter((d: any) => inPeriod(d.period));
    const finalDocs = docs.filter((d: any) => d.status === 'Final');
    const pays = (await db.select().from(schema.payments))
      .filter((p: any) => inPeriod(String(p.createdAt ?? '').slice(0, 7)));
    const plans = (await db.select().from(schema.callPlans))
      .filter((p: any) => !date || p.planDate === date);

    const byMethod: Record<string, number> = {};
    for (const p of pays as any[]) {
      const key = p.method ?? 'Tunai';
      byMethod[key] = (byMethod[key] ?? 0) + p.amount;
    }

    return {
      sales: {
        documents: docs.length,
        final: finalDocs.length,
        draft: docs.length - finalDocs.length,
        totalValue: docs.reduce((s: number, d: any) => s + (d.grandTotal ?? 0), 0),
      },
      collection: {
        payments: pays.length,
        total: pays.reduce((s: number, p: any) => s + p.amount, 0),
        byMethod,
      },
      callPlan: {
        planned: plans.length,
        visited: plans.filter((p: any) => p.status === 'visited').length,
        pjp: plans.filter((p: any) => p.isPjp).length,
        nonPjp: plans.filter((p: any) => !p.isPjp).length,
      },
    };
  })
