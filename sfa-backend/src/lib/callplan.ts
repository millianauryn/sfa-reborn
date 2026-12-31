// Call-plan domain: supervisor digest, permanent routes, daily PJP generation.
import { eq, and, gte } from 'drizzle-orm';
import { db, schema, insertReturningId } from '../db';
import { distanceMeters } from './geo';

export async function buildSupervisorDigest(date: string) {
  const salesUsers = (await db.select().from(schema.users))
    .filter((u: any) => u.role === 'sales' && u.active);
  const plans = (await db.select().from(schema.callPlans))
    .filter((p: any) => p.planDate === date);
  const docs = (await db.select().from(schema.incentiveDocuments))
    .filter((d: any) => String(d.createdAt ?? '').startsWith(date));
  const pays = (await db.select().from(schema.payments))
    .filter((p: any) => String(p.createdAt ?? '').startsWith(date));
  const points = (await db.select().from(schema.locationPoints))
    .filter((p: any) => String(p.createdAt ?? '').startsWith(date));
  const rows = salesUsers.map((u: any) => {
    const myPlans = plans.filter((p: any) => p.salesman === u.username);
    const visitedPjp = myPlans.filter((p: any) => p.isPjp && p.status === 'visited');
    const myDocs = docs.filter((d: any) => d.salesman === u.username);
    const ecOutlets = new Set(
      visitedPjp
        .filter((p: any) => myDocs.some((d: any) => d.outletId === p.outletId && (d.grandTotal ?? 0) > 0))
        .map((p: any) => p.outletId),
    );
    const visitedOutlets = new Set(myPlans.filter((p: any) => p.status === 'visited').map((p: any) => p.outletId));
    // No-order = visited outlet whose only document(s) today carry no order
    // value (a no-order visit still saves an empty document).
    const noOrder = [...visitedOutlets].filter((oid) =>
      !myDocs.some((d: any) => d.outletId === oid && (d.grandTotal ?? 0) > 0)).length;
    const dayPoints = points
      .filter((p: any) => p.salesman === u.username)
      .sort((a: any, b: any) => String(a.createdAt).localeCompare(String(b.createdAt)));
    let km = 0;
    for (let i = 1; i < dayPoints.length; i++) {
      km += distanceMeters(Number(dayPoints[i - 1].latitude), Number(dayPoints[i - 1].longitude), Number(dayPoints[i].latitude), Number(dayPoints[i].longitude));
    }
    return {
      salesman: u.username,
      planned: myPlans.length,
      visited: myPlans.filter((p: any) => p.status === 'visited').length,
      pjp: myPlans.filter((p: any) => p.isPjp).length,
      ec: ecOutlets.size,
      noOrder,
      km: Math.round(km / 1000),
      collection: pays.filter((p: any) => p.createdById === u.id).reduce((s: number, p: any) => s + p.amount, 0),
      nonPjpOrders: myDocs.filter((d: any) => d.nonPjp).length,
    };
  });
  return { date, rows };
}

// Permanent route (Call Plan) + daily PJP generation.
// The route assignment never changes day to day; each date's PJP list is
// generated from it lazily on first read and resets to 'planned' daily.
export async function upsertRouteAssignment(
  salesman: string, outletId: number, outletName: string | null, isPjp: number, createdById: number,
  opts?: { visitDays?: string | null; weekCycle?: string | null; principalId?: number | null },
): Promise<boolean> {
  const existing = await db.select().from(schema.routeAssignments)
    .where(and(eq(schema.routeAssignments.salesman, salesman), eq(schema.routeAssignments.outletId, outletId)))
    .limit(1);
  if (!existing[0]) {
    await insertReturningId(schema.routeAssignments, {
      salesman, outletId, outletName, isPjp, sortOrder: 0, active: 1, createdById,
      visitDays: opts?.visitDays ?? null,
      weekCycle: opts?.weekCycle ?? null,
      principalId: opts?.principalId ?? null,
    });
    return true;
  }
  const ex: any = existing[0];
  const visitChanged = opts?.visitDays !== undefined && (opts.visitDays ?? null) !== (ex.visitDays ?? null);
  const weekChanged = opts?.weekCycle !== undefined && (opts.weekCycle ?? null) !== (ex.weekCycle ?? null);
  const principalChanged = opts?.principalId !== undefined && (opts.principalId ?? null) !== (ex.principalId ?? null);
  if (ex.isPjp !== isPjp || !ex.active || visitChanged || weekChanged || principalChanged) {
    const updates: Record<string, unknown> = { isPjp, outletName: outletName ?? ex.outletName, active: 1 };
    if (opts?.visitDays !== undefined) updates.visitDays = opts.visitDays;
    if (opts?.weekCycle !== undefined) updates.weekCycle = opts.weekCycle;
    if (opts?.principalId !== undefined) updates.principalId = opts.principalId;
    await db.update(schema.routeAssignments)
      .set(updates)
      .where(eq(schema.routeAssignments.id, ex.id));
  }
  return false;
}

/** True when the outlet is on the salesman's permanent route. Sales may
 *  only order at routed outlets; off-route orders are rejected server-side. */
export async function isOutletOnRoute(salesman: string, outletId: number): Promise<boolean> {
  const rows = await db.select().from(schema.routeAssignments)
    .where(and(
      eq(schema.routeAssignments.salesman, salesman),
      eq(schema.routeAssignments.outletId, outletId),
      eq(schema.routeAssignments.active, 1),
    ))
    .limit(1);
  return rows.length > 0;
}

export async function generateDailyPlans(date: string, salesman?: string): Promise<void> {
  const conds = [eq(schema.routeAssignments.active, 1)];
  if (salesman) conds.push(eq(schema.routeAssignments.salesman, salesman));
  const allAssignments = await db.select().from(schema.routeAssignments).where(and(...conds));
  // Beat filter: assignments with visitDays only generate on those weekdays
  // (ISO: 1=Mon..7=Sun); empty/null visitDays means every day.
  const jsDay = new Date(`${date}T00:00:00`).getDay();
  const isoDay = jsDay === 0 ? 7 : jsDay;
  const assignments = (allAssignments as any[]).filter((a) => {
    const days = String(a.visitDays ?? '').split(',').map((s) => Number(s.trim())).filter((n) => n >= 1 && n <= 7);
    if (days.length > 0 && !days.includes(isoDay)) return false;
    if (!weekCycleMatches(a.weekCycle, date)) return false;
    return true;
  });
  const bySalesman = new Map<string, any[]>();
  for (const a of assignments as any[]) {
    const list = bySalesman.get(a.salesman) ?? [];
    list.push(a);
    bySalesman.set(a.salesman, list);
  }
  for (const [name, rowsForSalesman] of bySalesman) {
    const existingToday = await db.select().from(schema.callPlans)
      .where(and(eq(schema.callPlans.salesman, name), eq(schema.callPlans.planDate, date))).limit(1);
    if (existingToday[0]) continue; // already generated (or manually assigned) today
    for (const a of rowsForSalesman) {
      await insertReturningId(schema.callPlans, {
        salesman: name,
        planDate: date,
        outletId: a.outletId,
        outletName: a.outletName,
        isPjp: a.isPjp,
        createdById: a.createdById,
      });
    }
  }
}

export function weekCycleMatches(cycle: string | null | undefined, date: string): boolean {
  const c = String(cycle ?? '').trim().toLowerCase();
  if (!c || c === 'all') return true;
  const week = Math.ceil((Number(date.slice(8, 10)) || 1) / 7);
  if (c === 'odd') return week % 2 === 1;
  if (c === 'even') return week % 2 === 0;
  return true;
}

export type GeneratePreset = 'nearest' | 'frequent' | 'dormant' | 'mixed';

export interface GenerateTargetResult {
  salesman: string;
  capacity: number;
  totalCandidates: number;
  selected: Array<{ outletId: number; outletName: string | null; distanceM: number | null; isPjp: number }>;
}

/** Target-limited PJP generation (superadmin): picks up to `target` outlets
 *  from the salesman's permanent route by preset ranking, optionally filtered
 *  to a branch/zone, beat-filtered for the date, and (unless dryRun) replaces
 *  today's still-planned rows with the generated ordered list. Visited or
 *  skipped outlets today are never regenerated or removed. */
/** Historical daily capacity for a salesman: average visited plans per day
 *  over the last 30 days, clamped 5..40; falls back to 20 with no history. */
export async function salesmanCapacity(salesman: string, date: string): Promise<number> {
  const since = new Date(`${date}T00:00:00`);
  since.setDate(since.getDate() - 30);
  const sinceStr = since.toISOString().slice(0, 10);
  const rows = (await db.select().from(schema.callPlans)
    .where(and(eq(schema.callPlans.salesman, salesman), eq(schema.callPlans.status, 'visited')))) as any[];
  const recent = rows.filter((p) => String(p.planDate) >= sinceStr);
  if (recent.length === 0) return 20;
  const byDay = new Map<string, number>();
  for (const p of recent) byDay.set(p.planDate, (byDay.get(p.planDate) ?? 0) + 1);
  const avg = Array.from(byDay.values()).reduce((s, n) => s + n, 0) / byDay.size;
  return Math.max(5, Math.min(40, Math.round(avg)));
}

export async function generateTargetPlans(opts: {
  date: string;
  salesman?: string;
  branchId?: number;
  zone?: string;
  target?: number;
  preset?: GeneratePreset;
  dryRun?: boolean;
  createdById: number;
}): Promise<GenerateTargetResult[]> {
  const date = opts.date;
  const preset: GeneratePreset = opts.preset ?? 'mixed';
  const jsDay = new Date(`${date}T00:00:00`).getDay();
  const isoDay = jsDay === 0 ? 7 : jsDay;

  const conds = [eq(schema.routeAssignments.active, 1)];
  if (opts.salesman) conds.push(eq(schema.routeAssignments.salesman, opts.salesman));
  const assignments = (await db.select().from(schema.routeAssignments).where(and(...conds)) as any[])
    .filter((a) => {
      const days = String(a.visitDays ?? '').split(',').map((s) => Number(s.trim())).filter((n) => n >= 1 && n <= 7);
      if (days.length > 0 && !days.includes(isoDay)) return false;
      return weekCycleMatches(a.weekCycle, date);
    });

  const outletIds = Array.from(new Set(assignments.map((a) => a.outletId)));
  const outletMap = new Map<number, any>();
  if (outletIds.length > 0) {
    const { inArray } = await import('drizzle-orm');
    const outs = await db.select().from(schema.outlets).where(inArray(schema.outlets.id, outletIds));
    for (const o of outs as any[]) outletMap.set(o.id, o);
  }
  const candidates = assignments.filter((a) => {
    const o = outletMap.get(a.outletId);
    if (!o) return false;
    if (opts.branchId != null && Number(o.branchId) !== opts.branchId) return false;
    if (opts.zone && String(o.city ?? '') !== opts.zone) return false;
    return true;
  });

  // 30-day order activity per outlet for frequent/dormant ranking.
  const since = new Date(`${date}T00:00:00`);
  since.setDate(since.getDate() - 30);
  const sinceIso = since.toISOString();
  const recentDocs = (await db.select().from(schema.incentiveDocuments)
    .where(gte(schema.incentiveDocuments.createdAt, sinceIso))) as any[];
  const freqByOutlet = new Map<number, number>();
  const lastByOutlet = new Map<number, string>();
  for (const d of recentDocs) {
    if (d.outletId == null) continue;
    freqByOutlet.set(d.outletId, (freqByOutlet.get(d.outletId) ?? 0) + 1);
    const prev = lastByOutlet.get(d.outletId);
    if (!prev || String(d.createdAt) > prev) lastByOutlet.set(d.outletId, String(d.createdAt));
  }
  const dateMs = new Date(`${date}T00:00:00`).getTime();
  const daysSince = (outletId: number): number => {
    const last = lastByOutlet.get(outletId);
    if (!last) return 999;
    return Math.max(0, Math.floor((dateMs - new Date(last).getTime()) / 86_400_000));
  };

  const bySalesman = new Map<string, any[]>();
  for (const a of candidates) {
    const list = bySalesman.get(a.salesman) ?? [];
    list.push(a);
    bySalesman.set(a.salesman, list);
  }

  const results: GenerateTargetResult[] = [];
  for (const [salesman, rows] of bySalesman) {
    // Outlets already finished today are out of the candidate pool.
    const todays = (await db.select().from(schema.callPlans)
      .where(and(eq(schema.callPlans.salesman, salesman), eq(schema.callPlans.planDate, date)))) as any[];
    const finished = new Set(todays.filter((p) => p.status === 'visited' || p.status === 'skipped').map((p) => p.outletId));
    const pool = rows.filter((a) => !finished.has(a.outletId));
    const capacity = await salesmanCapacity(salesman, date);
    const target = opts.target != null ? Math.max(1, Math.min(Number(opts.target) || 20, 200)) : capacity;
    if (pool.length === 0) {
      results.push({ salesman, capacity, totalCandidates: 0, selected: [] });
      continue;
    }
    const firstOutlet = outletMap.get(pool[0].outletId);
    let start = firstOutlet && firstOutlet.latitude != null && firstOutlet.longitude != null
      ? { lat: Number(firstOutlet.latitude), lng: Number(firstOutlet.longitude) }
      : { lat: -3.3186, lng: 114.5944 };
    if (opts.branchId != null) {
      const [br] = await db.select().from(schema.branches).where(eq(schema.branches.id, opts.branchId)).limit(1);
      if (br && (br as any).latitude != null && (br as any).longitude != null) {
        start = { lat: Number((br as any).latitude), lng: Number((br as any).longitude) };
      }
    }
    const enriched = pool.map((a) => {
      const o = outletMap.get(a.outletId);
      const hasCoords = o && o.latitude != null && o.longitude != null && Math.abs(Number(o.latitude)) > 0.0001;
      return {
        assignment: a,
        outlet: o,
        distanceM: hasCoords ? Math.round(distanceMeters(start.lat, start.lng, Number(o.latitude), Number(o.longitude))) : null,
        freq: freqByOutlet.get(a.outletId) ?? 0,
        dormant: daysSince(a.outletId),
      };
    });
    const distOf = (e: (typeof enriched)[number]) => e.distanceM ?? Number.MAX_SAFE_INTEGER;
    let picked: typeof enriched;
    const nnOrder = (items: typeof enriched) => {
      const remaining = [...items];
      const ordered: typeof enriched = [];
      let cur = start;
      while (remaining.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < remaining.length; i++) {
          const cand = remaining[i];
          if (!cand) continue;
          const o = cand.outlet;
          if (!o || o.latitude == null || o.longitude == null) continue;
          const d = distanceMeters(cur.lat, cur.lng, Number(o.latitude), Number(o.longitude));
          if (d < bestDist) { bestDist = d; bestIdx = i; }
        }
        const next = remaining.splice(bestIdx, 1)[0] as (typeof enriched)[number];
        if (!next) break;
        ordered.push(next);
        if (next.outlet?.latitude != null && next.outlet?.longitude != null) {
          cur = { lat: Number(next.outlet.latitude), lng: Number(next.outlet.longitude) };
        }
      }
      return ordered;
    };
    if (preset === 'nearest') {
      picked = nnOrder(enriched).slice(0, target);
    } else if (preset === 'frequent') {
      picked = nnOrder([...enriched].sort((a, b) => b.freq - a.freq || distOf(a) - distOf(b)).slice(0, target));
    } else if (preset === 'dormant') {
      picked = nnOrder([...enriched].sort((a, b) => b.dormant - a.dormant || distOf(a) - distOf(b)).slice(0, target));
    } else {
      const score = (e: (typeof enriched)[number]) =>
        Math.min(e.dormant, 90) * 2 + Math.min(e.freq, 20) * 3 - (e.distanceM ?? 50000) / 1000 * 2;
      picked = nnOrder([...enriched].sort((a, b) => score(b) - score(a)).slice(0, target));
    }
    const selected = picked.map((e) => ({
      outletId: e.assignment.outletId,
      outletName: e.outlet?.name ?? e.assignment.outletName ?? null,
      distanceM: e.distanceM,
      isPjp: e.assignment.isPjp,
    }));
    results.push({ salesman, capacity, totalCandidates: pool.length, selected });

    if (!opts.dryRun) {
      await db.delete(schema.callPlans).where(and(
        eq(schema.callPlans.salesman, salesman),
        eq(schema.callPlans.planDate, date),
        eq(schema.callPlans.status, 'planned'),
      ));
      for (const s of selected) {
        await insertReturningId(schema.callPlans, {
          salesman,
          planDate: date,
          outletId: s.outletId,
          outletName: s.outletName,
          isPjp: s.isPjp,
          createdById: opts.createdById,
        });
      }
    }
  }
  return results.sort((a, b) => a.salesman.localeCompare(b.salesman));
}
