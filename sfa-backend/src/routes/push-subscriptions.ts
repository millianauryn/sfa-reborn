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

export const pushSubscriptionsRoutes = new Elysia()
  // ============ Push subscriptions (Expo mobile tokens + Web Push/VAPID) ============
  .post('/api/devices/push-token', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const input = body as Record<string, any>;
    const token = typeof input.token === 'string' ? input.token.trim() : '';
    if (!token) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'token wajib diisi' } };
    }
    const platform = typeof input.platform === 'string' && input.platform ? input.platform.slice(0, 16) : 'android';
    const existing = await db.select().from(schema.deviceTokens)
      .where(eq(schema.deviceTokens.token, token)).limit(1);
    if (existing[0]) {
      await db.update(schema.deviceTokens)
        .set({ userId: user.id, platform, updatedAt: new Date().toISOString() })
        .where(eq(schema.deviceTokens.token, token));
    } else {
      await db.insert(schema.deviceTokens).values({ userId: user.id, token, platform });
    }
    return { ok: true };
  })

  .delete('/api/devices/push-token', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const token = new URL(request.url).searchParams.get('token') ?? '';
    if (token) {
      await db.delete(schema.deviceTokens)
        .where(and(eq(schema.deviceTokens.token, token), eq(schema.deviceTokens.userId, user.id)));
    }
    return { ok: true };
  })

  .get('/api/push/vapid-public-key', async () => ({
    publicKey: process.env.WEB_PUSH_PUBLIC_KEY || null,
  }))

  .post('/api/web-subscriptions', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const sub = (body as Record<string, any>)?.subscription;
    const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint : '';
    const keys = sub?.keys;
    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'subscription endpoint dan keys wajib diisi' } };
    }
    const existing = await db.select().from(schema.webSubscriptions)
      .where(eq(schema.webSubscriptions.endpoint, endpoint)).limit(1);
    if (existing[0]) {
      await db.update(schema.webSubscriptions)
        .set({ userId: user.id, keys: JSON.stringify(keys) })
        .where(eq(schema.webSubscriptions.endpoint, endpoint));
    } else {
      await db.insert(schema.webSubscriptions)
        .values({ userId: user.id, endpoint, keys: JSON.stringify(keys) });
    }
    return { ok: true };
  })

  .delete('/api/web-subscriptions', async ({ body, request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const endpoint = typeof (body as Record<string, any>)?.endpoint === 'string'
      ? (body as Record<string, any>).endpoint : '';
    if (endpoint) {
      await db.delete(schema.webSubscriptions)
        .where(and(eq(schema.webSubscriptions.endpoint, endpoint), eq(schema.webSubscriptions.userId, user.id)));
    }
    return { ok: true };
  })
