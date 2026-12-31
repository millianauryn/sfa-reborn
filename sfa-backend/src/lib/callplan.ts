// Call-plan domain: supervisor digest, permanent routes, daily PJP generation.
import { eq, and } from 'drizzle-orm';
import { db, schema, insertReturningId } from '../db';

export async function buildSupervisorDigest(date: string) {
  const salesUsers = (await db.select().from(schema.users))
    .filter((u: any) => u.role === 'sales' && u.active);
  const plans = (await db.select().from(schema.callPlans))
    .filter((p: any) => p.planDate === date);
  const docs = (await db.select().from(schema.incentiveDocuments))
    .filter((d: any) => String(d.createdAt ?? '').startsWith(date));
  const pays = (await db.select().from(schema.payments))
    .filter((p: any) => String(p.createdAt ?? '').startsWith(date));
  const rows = salesUsers.map((u: any) => {
    const myPlans = plans.filter((p: any) => p.salesman === u.username);
    const visitedPjp = myPlans.filter((p: any) => p.isPjp && p.status === 'visited');
    const myDocs = docs.filter((d: any) => d.salesman === u.username);
    const ecOutlets = new Set(
      visitedPjp
        .filter((p: any) => myDocs.some((d: any) => d.outletId === p.outletId))
        .map((p: any) => p.outletId),
    );
    return {
      salesman: u.username,
      planned: myPlans.length,
      visited: myPlans.filter((p: any) => p.status === 'visited').length,
      pjp: myPlans.filter((p: any) => p.isPjp).length,
      ec: ecOutlets.size,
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
  opts?: { visitDays?: string | null; principalId?: number | null },
): Promise<boolean> {
  const existing = await db.select().from(schema.routeAssignments)
    .where(and(eq(schema.routeAssignments.salesman, salesman), eq(schema.routeAssignments.outletId, outletId)))
    .limit(1);
  if (!existing[0]) {
    await insertReturningId(schema.routeAssignments, {
      salesman, outletId, outletName, isPjp, sortOrder: 0, active: 1, createdById,
      visitDays: opts?.visitDays ?? null,
      principalId: opts?.principalId ?? null,
    });
    return true;
  }
  const ex: any = existing[0];
  const visitChanged = opts?.visitDays !== undefined && (opts.visitDays ?? null) !== (ex.visitDays ?? null);
  const principalChanged = opts?.principalId !== undefined && (opts.principalId ?? null) !== (ex.principalId ?? null);
  if (ex.isPjp !== isPjp || !ex.active || visitChanged || principalChanged) {
    const updates: Record<string, unknown> = { isPjp, outletName: outletName ?? ex.outletName, active: 1 };
    if (opts?.visitDays !== undefined) updates.visitDays = opts.visitDays;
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
    return days.length === 0 || days.includes(isoDay);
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
