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
): Promise<boolean> {
  const existing = await db.select().from(schema.routeAssignments)
    .where(and(eq(schema.routeAssignments.salesman, salesman), eq(schema.routeAssignments.outletId, outletId)))
    .limit(1);
  if (!existing[0]) {
    await insertReturningId(schema.routeAssignments, {
      salesman, outletId, outletName, isPjp, sortOrder: 0, active: 1, createdById,
    });
    return true;
  }
  if (existing[0].isPjp !== isPjp || !existing[0].active) {
    await db.update(schema.routeAssignments)
      .set({ isPjp, outletName: outletName ?? existing[0].outletName, active: 1 })
      .where(eq(schema.routeAssignments.id, existing[0].id));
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
  const assignments = await db.select().from(schema.routeAssignments).where(and(...conds));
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
