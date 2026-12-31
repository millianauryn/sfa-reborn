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

export const usersRoutes = new Elysia()
  // ============ User Management (web account CRUD) ============
  .post('/api/users', async ({ body, set, request }) => {
    const actor = await getSessionUser(request);
    if (!actor) return unauthorized(set);
    if (!hasRole(actor, ADMIN_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    const username = String(input.username ?? '').trim().toLowerCase();
    const password = String(input.password ?? '');
    const role = String(input.role ?? '');
    const VALID_ROLES = ['superadmin', 'admin', 'supervisor', 'direksi', 'sales', 'officer', 'observer'];

    if (!username || !password || !role) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'username, password, dan role wajib diisi' } };
    }
    if (!VALID_ROLES.includes(role)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: `role harus salah satu dari: ${VALID_ROLES.join(', ')}` } };
    }
    if (password.length < 8) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'password minimal 8 karakter' } };
    }

    const existing = await db.select().from(schema.users)
      .where(eq(schema.users.username, username)).limit(1);
    if (existing.length > 0) {
      set.status = 409;
      return { error: { code: 'CONFLICT', message: 'Username sudah terdaftar' } };
    }

    const id = await insertReturningId(schema.users, {
      username,
      fullName: input.fullName ? String(input.fullName).trim() : null,
      passwordHash: hashPassword(password),
      role,
      salesCode: input.salesCode ? String(input.salesCode).trim() : null,
      deviceId: input.deviceId ? String(input.deviceId).trim() : null,
      positionId: input.positionId ? Number(input.positionId) : null,
      active: true,
    });

    await audit(actor.id, 'user.create', 'user', id, null, { username, role });
    set.status = 201;
    const created = await db.select().from(schema.users)
      .where(eq(schema.users.id, id)).limit(1);
    return { user: { ...created[0], passwordHash: undefined } };
  })

  .patch('/api/users/:id', async ({ params, body, set, request }) => {
    const actor = await getSessionUser(request);
    if (!actor) return unauthorized(set);
    if (!hasRole(actor, ADMIN_ROLES)) return forbidden(set);

    const id = Number(params.id);
    const input = body as Record<string, any>;
    const VALID_ROLES = ['superadmin', 'admin', 'supervisor', 'direksi', 'sales', 'officer', 'observer'];

    const rows = await db.select().from(schema.users)
      .where(eq(schema.users.id, id)).limit(1);
    const target = rows[0];
    if (!target) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'User tidak ditemukan' } };
    }
    // Only a superadmin may edit another superadmin
    if (target.role === 'superadmin' && actor.role !== 'superadmin') {
      set.status = 403;
      return { error: { code: 'FORBIDDEN', message: 'Hanya superadmin dapat mengubah akun superadmin' } };
    }
    // Cannot deactivate or demote yourself
    if (target.id === actor.id && (input.active === false || (input.role && input.role !== 'superadmin'))) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'Tidak dapat menonaktifkan/menurunkan role akun sendiri' } };
    }

    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (input.role !== undefined) {
      if (!VALID_ROLES.includes(input.role)) {
        set.status = 422;
        return { error: { code: 'VALIDATION_ERROR', message: `role harus salah satu dari: ${VALID_ROLES.join(', ')}` } };
      }
      updates.role = input.role;
    }
    if (input.active !== undefined) updates.active = Boolean(input.active);
    if (input.fullName !== undefined) updates.fullName = input.fullName ? String(input.fullName).trim() : null;
    if (input.salesCode !== undefined) updates.salesCode = input.salesCode ? String(input.salesCode).trim() : null;
    // Device binding: set to lock the sales account to one phone, null to unlock.
    if (input.deviceId !== undefined) updates.deviceId = input.deviceId ? String(input.deviceId).trim() : null;
    if (input.positionId !== undefined) updates.positionId = input.positionId ? Number(input.positionId) : null;
    if (input.password !== undefined) {
      if (String(input.password).length < 8) {
        set.status = 422;
        return { error: { code: 'VALIDATION_ERROR', message: 'password minimal 8 karakter' } };
      }
      updates.passwordHash = hashPassword(String(input.password));
    }
    // Branch links (user_branches rows): replace wholesale when provided.
    let branchIdsVal: number[] | undefined;
    if (input.branchIds !== undefined) {
      if (!Array.isArray(input.branchIds)) {
        set.status = 422;
        return { error: { code: 'VALIDATION_ERROR', message: 'branchIds harus array' } };
      }
      branchIdsVal = Array.from(new Set(input.branchIds.map((v: any) => Number(v)).filter((n: number) => Number.isFinite(n) && n > 0)));
    }

    await db.update(schema.users).set(updates).where(eq(schema.users.id, id));
    if (branchIdsVal !== undefined) {
      await db.delete(schema.userBranches).where(eq(schema.userBranches.userId, id));
      for (const bid of branchIdsVal) {
        await insertReturningId(schema.userBranches, { userId: id, branchId: bid });
      }
    }
    await audit(actor.id, 'user.update', 'user', id,
      { role: target.role, active: target.active },
      { role: updates.role ?? target.role, active: updates.active ?? target.active, branchIds: branchIdsVal ?? null });

    const updated = await db.select().from(schema.users)
      .where(eq(schema.users.id, id)).limit(1);
    return { user: { ...updated[0], passwordHash: undefined } };
  })

  .get('/api/audit-logs', async ({ set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ADMIN_ROLES)) return forbidden(set);

    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500);
    const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);

    const logs = await db.select().from(schema.auditLogs)
      .orderBy(desc(schema.auditLogs.id))
      .limit(limit).offset(offset);

    const total = await db.select({ count: sql<number>`count(*)` })
      .from(schema.auditLogs);

    return { logs, total: total[0]?.count || 0 };
  })

  .get('/api/sync/queue', async ({ set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ADMIN_ROLES)) return forbidden(set);

    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500);

    const pending = await db.select({ count: sql<number>`count(*)` })
      .from(schema.syncQueue)
      .where(eq(schema.syncQueue.status, 'pending'));

    const rows = await db.select().from(schema.syncQueue)
      .orderBy(desc(schema.syncQueue.id))
      .limit(limit);

    return {
      pending: pending[0]?.count || 0,
      queue: rows.map((row: any) => ({
        ...row,
        payload: JSON.parse(row.payload),
      })),
    };
  })
