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

export const inboxRoutes = new Elysia()
  // ============ P1: In-app inbox ============
  .get('/api/notifications', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const rows = await db.select().from(schema.notifications)
      .where(eq(schema.notifications.userId, user.id))
      .orderBy(desc(schema.notifications.id)).limit(50);
    return { notifications: rows, unread: rows.filter((r: any) => !r.isRead).length };
  })

  .post('/api/notifications/:id/read', async ({ params, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const rows = await db.select().from(schema.notifications)
      .where(eq(schema.notifications.id, Number(params.id))).limit(1);
    if (!rows[0] || rows[0].userId !== user.id) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Notification not found' } };
    }
    await db.update(schema.notifications).set({ isRead: 1 })
      .where(eq(schema.notifications.id, Number(params.id)));
    return { ok: true };
  })
