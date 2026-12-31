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
import { buildSupervisorDigest, upsertRouteAssignment, generateDailyPlans, generateTargetPlans, type GeneratePreset } from '../lib/callplan';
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

    if (user.role === 'sales' && rows[0].salesman !== user.username) {
      set.status = 403;
      return { error: { code: 'FORBIDDEN', message: 'Rencana milik salesman lain' } };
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

  // ============ Permanent route assignments (Pembagian Jalur) ============
  .get('/api/route-assignments', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const salesman = url.searchParams.get('salesman');
    const branchId = url.searchParams.get('branch_id');
    const principalId = url.searchParams.get('principal_id');
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const limit = Math.min(Number(url.searchParams.get('limit') || 200), 1000);
    const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);
    const conds = [eq(schema.routeAssignments.active, 1)];
    if (salesman) conds.push(eq(schema.routeAssignments.salesman, salesman));
    if (principalId) conds.push(eq(schema.routeAssignments.principalId, Number(principalId)));
    const rows = await db.select().from(schema.routeAssignments).where(and(...conds));
    // Enrich with current outlet data; branch filter applies through outlets.
    const outletIds = Array.from(new Set((rows as any[]).map((r) => r.outletId)));
    const outletMap = new Map<number, any>();
    if (outletIds.length > 0) {
      const outs = await db.select().from(schema.outlets).where(inArray(schema.outlets.id, outletIds));
      for (const o of outs as any[]) outletMap.set(o.id, o);
    }
    let enriched = (rows as any[]).map((r) => {
      const o = outletMap.get(r.outletId);
      return {
        ...r,
        outletName: o?.name ?? r.outletName,
        outletCity: o?.city ?? null,
        branchId: o?.branchId ?? null,
      };
    });
    if (branchId) enriched = enriched.filter((r) => String(r.branchId) === branchId);
    if (q) enriched = enriched.filter((r) => String(r.outletName ?? '').toLowerCase().includes(q) || String(r.outletId).includes(q));
    const total = enriched.length;
    return { assignments: enriched.slice(offset, offset + limit), total };
  })

  .get('/api/route-assignments/summary', async ({ set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const rows = await db.select().from(schema.routeAssignments)
      .where(eq(schema.routeAssignments.active, 1));
    const bySalesman = new Map<string, { salesman: string; total: number; pjp: number }>();
    for (const r of rows as any[]) {
      const e = bySalesman.get(r.salesman) ?? { salesman: r.salesman, total: 0, pjp: 0 };
      e.total += 1;
      if (r.isPjp) e.pjp += 1;
      bySalesman.set(r.salesman, e);
    }
    // Conflicts: same outlet held by 2+ salesmen on overlapping beat days.
    const parseDays = (v: unknown) => String(v ?? '').split(',').map((s) => Number(s.trim())).filter((n) => n >= 1 && n <= 7);
    const byOutlet = new Map<number, any[]>();
    for (const r of rows as any[]) {
      const list = byOutlet.get(r.outletId) ?? [];
      list.push({ salesman: r.salesman, visitDays: r.visitDays ?? null, weekCycle: r.weekCycle ?? null });
      byOutlet.set(r.outletId, list);
    }
    const conflicts = [...byOutlet.entries()]
      .filter(([, holders]) => new Set(holders.map((h) => h.salesman)).size > 1)
      .filter(([, holders]) => holders.some((a, i) => holders.some((b, j) => {
        if (i >= j || a.salesman === b.salesman) return false;
        const da = parseDays(a.visitDays);
        const db = parseDays(b.visitDays);
        return da.length === 0 || db.length === 0 || da.some((d) => db.includes(d));
      })))
      .map(([outletId, holders]) => ({
        outletId,
        outletName: (rows as any[]).find((r) => r.outletId === outletId)?.outletName ?? null,
        holders,
      }));
    return { summary: Array.from(bySalesman.values()).sort((a, b) => b.total - a.total), conflicts };
  })

  .post('/api/route-assignments/bulk', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ADMIN_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    const salesman = String(input.salesman ?? '').trim();
    const outletIds = Array.isArray(input.outletIds)
      ? Array.from(new Set(input.outletIds.map((v: any) => Number(v)).filter((n: number) => Number.isFinite(n) && n > 0)))
      : [];
    if (!salesman || outletIds.length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'salesman dan outletIds wajib (minimal 1 outlet)' } };
    }
    // Beat: ISO weekdays 1..7 (Mon..Sun); empty = every day.
    const rawDays = Array.isArray(input.visitDays)
      ? input.visitDays
      : String(input.visitDays ?? '').split(',');
    const daySet = Array.from(new Set(rawDays.map((v: any) => Number(v)).filter((n: number) => n >= 1 && n <= 7))).sort();
    const visitDays = daySet.length > 0 ? daySet.join(',') : null;
    const weekCycleRaw = String(input.weekCycle ?? '').trim().toLowerCase();
    const weekCycle = weekCycleRaw === 'odd' || weekCycleRaw === 'even' ? weekCycleRaw : null;
    const principalId = input.principalId != null ? Number(input.principalId) : null;
    const isPjp = input.isPjp === false ? 0 : 1;

    const outs = await db.select().from(schema.outlets).where(inArray(schema.outlets.id, outletIds));
    const nameById = new Map((outs as any[]).map((o) => [o.id, o.name]));
    let created = 0;
    let updated = 0;
    for (const outletId of outletIds) {
      if (!nameById.has(outletId)) continue;
      const wasCreated = await upsertRouteAssignment(salesman, outletId, nameById.get(outletId) ?? null, isPjp, user.id, { visitDays, weekCycle, principalId });
      if (wasCreated) created++; else updated++;
    }
    await audit(user.id, 'route.assign.bulk', 'route_assignment', outletIds.length, null,
      { salesman, outlets: outletIds.length, created, updated, visitDays, weekCycle, principalId, isPjp });
    return { salesman, total: outletIds.length, created, updated, skipped: outletIds.length - created - updated };
  })

  .delete('/api/route-assignments/:id', async ({ params, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ADMIN_ROLES)) return forbidden(set);
    const id = Number(params.id);
    const rows = await db.select().from(schema.routeAssignments)
      .where(eq(schema.routeAssignments.id, id)).limit(1);
    if (!rows[0]) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Route assignment not found' } };
    }
    await db.update(schema.routeAssignments).set({ active: 0 })
      .where(eq(schema.routeAssignments.id, id));
    await audit(user.id, 'route.unassign', 'route_assignment', id, null, { salesman: (rows[0] as any).salesman, outletId: (rows[0] as any).outletId });
    return { success: true };
  })

  // Target-limited PJP generation by preset (superadmin/admin). dryRun=true
  // only previews the ranked list; otherwise today's still-planned rows for
  // the salesman are replaced by the generated ordered list.
  .post('/api/call-plans/generate', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ADMIN_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    const date = String(input.date ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'date wajib format YYYY-MM-DD' } };
    }
    const presetRaw = String(input.preset ?? 'mixed').trim();
    const preset: GeneratePreset = ['nearest', 'frequent', 'dormant', 'mixed'].includes(presetRaw)
      ? (presetRaw as GeneratePreset) : 'mixed';
    const results = await generateTargetPlans({
      date,
      salesman: input.salesman ? String(input.salesman) : undefined,
      branchId: input.branchId != null ? Number(input.branchId) : undefined,
      zone: input.zone ? String(input.zone) : undefined,
      target: input.target != null ? Number(input.target) : undefined,
      preset,
      dryRun: input.dryRun === true,
      createdById: user.id,
    });
    if (input.dryRun !== true) {
      await audit(user.id, 'callplan.generate', 'call_plan', date, null, {
        salesman: input.salesman ?? 'all', preset, target: input.target ?? 20,
        branchId: input.branchId ?? null, zone: input.zone ?? null,
        generated: results.reduce((s, r) => s + r.selected.length, 0),
      });
    }
    return { date, preset, dryRun: input.dryRun === true, results };
  })
