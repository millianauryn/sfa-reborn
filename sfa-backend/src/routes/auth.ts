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

// Login rate limit: 5 failed attempts per username per 60s window, then 429.
const LOGIN_WINDOW_MS = 60_000;
const MAX_LOGIN_FAILURES = 5;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export const authRoutes = new Elysia()
  // ============ Auth ============
  .post('/api/auth/login', async ({ body, set }) => {
    const { username, password, deviceId } = body as { username: string; password: string; deviceId?: string };
    if (!username || !password) {
      set.status = 400;
      return { error: { code: 'VALIDATION_ERROR', message: 'Username dan password wajib diisi' } };
    }

    // Trim: MariaDB PAD SPACE collation authenticates 'admin ' as 'admin', so
    // an untrimmed key would give every trailing-space variant a fresh bucket.
    const attemptKey = username.trim().toLowerCase();
    const now = Date.now();
    // Drop expired buckets so the map cannot grow with abandoned usernames.
    if (loginAttempts.size > 1000) {
      for (const [key, entry] of loginAttempts) {
        if (entry.resetAt <= now) loginAttempts.delete(key);
      }
    }
    const attempt = loginAttempts.get(attemptKey);
    if (attempt && attempt.resetAt > now && attempt.count >= MAX_LOGIN_FAILURES) {
      set.status = 429;
      return { error: { code: 'RATE_LIMITED', message: 'Terlalu banyak percobaan login, coba lagi nanti' } };
    }

    const users = await db.select().from(schema.users)
      .where(eq(schema.users.username, attemptKey)).limit(1);
    const user = users[0];

    if (!user || !user.active || !verifyPassword(password, user.passwordHash)) {
      const current = loginAttempts.get(attemptKey);
      if (!current || current.resetAt <= now) {
        loginAttempts.set(attemptKey, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
      } else {
        current.count += 1;
      }
      await audit(0, 'auth.login.failed', 'user', attemptKey);
      set.status = 401;
      return { error: { code: 'AUTH_INVALID', message: 'Invalid credentials' } };
    }

    loginAttempts.delete(attemptKey);

    // Device binding: a sales account locked to one phone cannot log in from
    // another. The binding is assigned by an admin in the web dashboard.
    if (user.role === 'sales' && user.deviceId && String(deviceId ?? '') !== user.deviceId) {
      await audit(user.id, 'auth.login.device_mismatch', 'user', user.id);
      set.status = 403;
      return {
        error: {
          code: 'DEVICE_MISMATCH',
          message: 'Akun ini terkunci ke HP lain. Hubungi super admin untuk memindahkan perangkat.',
        },
      };
    }

    const { token, tokenHash, expiresAt } = createToken();
    await db.insert(schema.sessions).values({ tokenHash, userId: user.id, expiresAt });

    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    set.headers['Set-Cookie'] = `session_token=${token}; HttpOnly; Path=/; Max-Age=86400; SameSite=Lax${secure}`;
    await audit(user.id, 'auth.login', 'user', user.id);
    // Token is also returned in the body so non-browser clients (mobile) can use Bearer auth.
    return { user: await publicUser(user), token };
  })

  // Self-service password change: any logged-in user, current password required.
  .post('/api/auth/change-password', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const rows = await db.select().from(schema.users)
      .where(eq(schema.users.id, user.id)).limit(1);
    if (!rows[0]) return unauthorized(set);

    const { currentPassword, newPassword } = (body ?? {}) as Record<string, string>;
    if (!currentPassword || !newPassword) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'Password lama dan baru wajib diisi' } };
    }
    if (String(newPassword).length < 8) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'Password baru minimal 8 karakter' } };
    }
    if (!verifyPassword(String(currentPassword), rows[0].passwordHash)) {
      set.status = 401;
      return { error: { code: 'AUTH_INVALID', message: 'Password lama salah' } };
    }
    await db.update(schema.users).set({
      passwordHash: hashPassword(String(newPassword)),
      updatedAt: new Date().toISOString(),
    }).where(eq(schema.users.id, user.id));
    await audit(user.id, 'auth.password.change', 'user', user.id);
    return { success: true };
  })

  .post('/api/auth/logout', async ({ set, request }) => {
    const token = extractToken(request);
    if (token) {
      const tokenHash = hashToken(token);
      const sessions = await db.select().from(schema.sessions)
        .where(eq(schema.sessions.tokenHash, tokenHash)).limit(1);
      const session = sessions[0];
      if (session) {
        await db.delete(schema.sessions).where(eq(schema.sessions.id, session.id));
        await audit(session.userId, 'auth.logout', 'user', session.userId);
      }
    }
    set.headers['Set-Cookie'] = 'session_token=; HttpOnly; Path=/; Max-Age=0';
    return { success: true };
  })

  .get('/api/auth/me', async ({ set, request }) => {
    const sessionUser = await getSessionUser(request);
    if (!sessionUser) return unauthorized(set);

    const users = await db.select().from(schema.users)
      .where(eq(schema.users.id, sessionUser.id)).limit(1);
    const user = users[0];
    if (!user) return unauthorized(set);

    return { user: await publicUser(user) };
  })
