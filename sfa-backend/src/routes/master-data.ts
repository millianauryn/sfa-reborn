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

// Web page keys (route paths without the leading slash) whose access is
// assigned per jabatan. Defaults mirror the access before this existed:
// superadmin/admin full, supervisor/officer operational, direksi read-only,
// sales has no web pages. 'none' hides the page from nav and the router.
const PAGE_KEYS = [
  'dashboard', 'live-map', 'orders', 'visits', 'call-plan', 'payments', 'approvals',
  'invoice-verifications', 'returns', 'outlet-stocks', 'location-stocks', 'coverage-map',
  'outlets', 'sales', 'products', 'principals', 'territories', 'trade-promo',
  'sales-reports', 'scorecard', 'ar-aging', 'targets', 'report-builder', 'reports-p1',
  'territory-reports', 'export-center', 'users-rbac', 'radius-settings', 'audit-logs',
];
const ADMIN_ONLY_PAGES = ['users-rbac', 'radius-settings', 'audit-logs'];
function defaultPagePermissions(): Record<string, Record<string, string>> {
  const all = (level: string) => Object.fromEntries(PAGE_KEYS.map((p) => [p, level]));
  const sup = all('read');
  for (const p of ['orders', 'call-plan', 'payments', 'approvals', 'invoice-verifications', 'returns', 'outlet-stocks', 'location-stocks', 'trade-promo']) sup[p] = 'full';
  for (const p of ADMIN_ONLY_PAGES) sup[p] = 'none';
  const readOnly = all('read');
  for (const p of ADMIN_ONLY_PAGES) readOnly[p] = 'none';
  const admin = all('full');
  for (const p of ADMIN_ONLY_PAGES) admin[p] = 'none';
  return {
    superadmin: all('full'),
    admin,
    supervisor: { ...sup },
    officer: { ...sup },
    direksi: { ...readOnly },
    observer: { ...readOnly },
    sales: { ...Object.fromEntries(PAGE_KEYS.map((p) => [p, p === 'dashboard' ? 'read' : 'none'])) },
  };
}
async function loadPagePermissions(): Promise<Record<string, Record<string, string>>> {
  const merged = defaultPagePermissions();
  const rows = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, 'page_permissions'));
  if (rows[0]) {
    try {
      const saved = JSON.parse(rows[0].value) as Record<string, Record<string, string>>;
      for (const role of Object.keys(merged)) {
        for (const page of PAGE_KEYS) {
          const lvl = saved?.[role]?.[page];
          const target = merged[role];
          if (target && (lvl === 'full' || lvl === 'read' || lvl === 'none')) target[page] = lvl;
        }
      }
    } catch { /* corrupt stored JSON falls back to defaults */ }
  }
  merged.superadmin = Object.fromEntries(PAGE_KEYS.map((p) => [p, 'full']));
  return merged;
}

export const masterDataRoutes = new Elysia()
  // ============ Master Data ============
  .get('/api/master-data', async ({ request }) => {
    const url = new URL(request.url);
    const principalId = url.searchParams.get('principal_id');
    const q = (url.searchParams.get('q') ?? '').trim();
    const divisions = await db.select().from(schema.divisions).orderBy(asc(schema.divisions.name));
    const principals = await db.select().from(schema.principals).orderBy(asc(schema.principals.name));
    const brandConds = [];
    if (principalId) brandConds.push(eq(schema.brands.principalId, Number(principalId)));
    if (q) {
      const like = `%${q}%`;
      brandConds.push(sql`(${schema.brands.name} LIKE ${like} OR ${schema.brands.barcode} LIKE ${like} OR ${schema.brands.externalCode} LIKE ${like})`);
    }
    const brandBase = db.select().from(schema.brands);
    const brands = await (brandConds.length ? brandBase.where(and(...brandConds)) : brandBase)
      .orderBy(asc(schema.brands.name));
    const regions = await db.select().from(schema.regions).orderBy(asc(schema.regions.name));
    const branches = await db.select().from(schema.branches).orderBy(asc(schema.branches.name));
    return { divisions, principals, brands, regions, branches, brandsTotal: brands.length };
  })

  .post('/api/master-data/:entity', async ({ params, body, set, request }) => {
    const actor = await getSessionUser(request);
    if (!actor) return unauthorized(set);
    if (!hasRole(actor, ADMIN_ROLES)) return forbidden(set);

    const entity = MASTER_ENTITIES[String(params.entity)];
    if (!entity) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Entity master data tidak dikenal' } };
    }

    const values = sanitizeMasterValues(entity, body as Record<string, any>, { requireName: true });
    if (typeof values === 'string') {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: values } };
    }

    try {
      const id = await insertReturningId(entity.table, values);
      await audit(actor.id, `master.create.${String(params.entity)}`, String(params.entity), id, null, values);
      set.status = 201;
      return { id };
    } catch (err: any) {
      const message = err?.message ?? String(err);
      set.status = message.match(/UNIQUE|Duplicate/i) ? 409 : 500;
      return { error: { code: set.status === 409 ? 'CONFLICT' : 'INTERNAL', message: message.match(/UNIQUE|Duplicate/i) ? 'Nama sudah digunakan' : message } };
    }
  })

  .patch('/api/master-data/:entity/:id', async ({ params, body, set, request }) => {
    const actor = await getSessionUser(request);
    if (!actor) return unauthorized(set);
    if (!hasRole(actor, ADMIN_ROLES)) return forbidden(set);

    const entity = MASTER_ENTITIES[String(params.entity)];
    if (!entity) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Entity master data tidak dikenal' } };
    }
    const id = Number(params.id);

    const values = sanitizeMasterValues(entity, body as Record<string, any>, { requireName: false });
    if (typeof values === 'string') {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: values } };
    }
    if (Object.keys(values).length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'Tidak ada field yang dikirim' } };
    }

    try {
      await db.update(entity.table).set(values)
        .where(eq(entity.table.id, id));
      await audit(actor.id, `master.update.${String(params.entity)}`, String(params.entity), id, null, values);
      return { success: true };
    } catch (err: any) {
      const message = err?.message ?? String(err);
      set.status = message.match(/UNIQUE|Duplicate/i) ? 409 : 500;
      return { error: { code: set.status === 409 ? 'CONFLICT' : 'INTERNAL', message: message.match(/UNIQUE|Duplicate/i) ? 'Nama sudah digunakan' : message } };
    }
  })

  .delete('/api/master-data/:entity/:id', async ({ params, set, request }) => {
    const actor = await getSessionUser(request);
    if (!actor) return unauthorized(set);
    if (!hasRole(actor, ADMIN_ROLES)) return forbidden(set);

    const entityName = String(params.entity);
    const entity = MASTER_ENTITIES[entityName];
    if (!entity) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Entity master data tidak dikenal' } };
    }
    const id = Number(params.id);

    if (entity.childCheck) {
      const children = await db.select({ count: sql<number>`count(*)` })
        .from(entity.childCheck.table)
        .where(eq(entity.childCheck.table[entity.childCheck.column], id));
      if ((children[0] as any)?.count > 0) {
        set.status = 409;
        return { error: { code: 'CONFLICT', message: entity.childCheck.message } };
      }
    }

    await db.delete(entity.table).where(eq(entity.table.id, id));
    await audit(actor.id, `master.delete.${entityName}`, entityName, id);
    return { success: true };
  })

  .get('/api/positions', async () => {
    const positions = await db.select().from(schema.positions).orderBy(asc(schema.positions.name));
    return { positions };
  })

  // Active sales usernames for filter dropdowns (sessions/documents key on
  // username, not position name). Any signed-in user may read the list.
  .get('/api/sales-users', async ({ set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const rows = (await db.select().from(schema.users))
      .filter((u: any) => u.role === 'sales' && u.active)
      .sort((a: any, b: any) => a.username.localeCompare(b.username))
      .map((u: any) => ({ username: u.username, positionId: u.positionId ?? null, salesCode: u.salesCode ?? null }));
    return { salesUsers: rows, total: rows.length };
  })

  .get('/api/users', async ({ set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ADMIN_ROLES)) return forbidden(set);

    const url = new URL(request.url);
    const role = url.searchParams.get('role');
    const q = (url.searchParams.get('q') ?? '').trim();
    const conditions = [];
    if (role) conditions.push(eq(schema.users.role, role as any));
    if (q) {
      const like = `%${q}%`;
      conditions.push(sql`(${schema.users.username} LIKE ${like} OR ${schema.users.salesCode} LIKE ${like})`);
    }
    const base = db.select().from(schema.users);
    const users = await (conditions.length ? base.where(and(...conditions)) : base);
    return { users: users.map((u: any) => ({ ...u, passwordHash: undefined })), total: users.length };
  })

  // Geofence radius defaults (superadmin-configurable from the web page).
  // GET is open to any signed-in user (mobile needs the effective values);
  // POST is superadmin-only.
  .get('/api/settings', async ({ set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const rows = await db.select().from(schema.appSettings);
    const get = (key: string, fallback: number) => {
      const v = Number(rows.find((r: any) => r.key === key)?.value);
      return Number.isFinite(v) && v > 0 ? v : fallback;
    };
    return {
      outletRadiusDefault: get('outlet_radius_default', 100),
      officeRadiusDefault: get('office_radius_default', 200),
    };
  })

  // Page access per jabatan (role), edited from the matrix dropdowns on the
  // Users & RBAC page. Stored as JSON in app_settings; GET merges the saved
  // values over the defaults below so a fresh install behaves as before.
  // Superadmin is always 'full' (nobody can lock themselves out).
  .get('/api/permissions', async ({ set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    return { permissions: await loadPagePermissions() };
  })

  .put('/api/permissions', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ['superadmin'] as Role[])) return forbidden(set);
    const input = body as Record<string, any>;
    const role = String(input.role ?? '');
    const page = String(input.page ?? '');
    const level = String(input.level ?? '');
    const VALID_PAGE_ROLES = ['admin', 'supervisor', 'direksi', 'sales', 'officer', 'observer'];
    if (!VALID_PAGE_ROLES.includes(role) || !PAGE_KEYS.includes(page) || !['full', 'read', 'none'].includes(level)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'role, page, atau level tidak valid' } };
    }
    const current = await loadPagePermissions();
    current[role] = { ...(current[role] ?? {}), [page]: level };
    current.superadmin = Object.fromEntries(PAGE_KEYS.map((p) => [p, 'full']));
    const json = JSON.stringify(current);
    const existing = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, 'page_permissions')).limit(1);
    if (existing[0]) {
      await db.update(schema.appSettings).set({ value: json }).where(eq(schema.appSettings.key, 'page_permissions'));
    } else {
      await db.insert(schema.appSettings).values({ key: 'page_permissions', value: json });
    }
    await audit(user.id, 'permissions.update', 'role_page', page, null, { role, page, level });
    return { permissions: current };
  })

  .post('/api/settings', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ['superadmin'] as Role[])) return forbidden(set);
    const input = body as Record<string, any>;
    const updates: Array<{ key: string; value: number }> = [];
    for (const [field, key] of [
      ['outletRadiusDefault', 'outlet_radius_default'],
      ['officeRadiusDefault', 'office_radius_default'],
    ] as const) {
      if (input[field] === undefined) continue;
      const v = Number(input[field]);
      if (!Number.isFinite(v) || v < 10 || v > 5000) {
        set.status = 422;
        return { error: { code: 'VALIDATION_ERROR', message: `${field} harus antara 10 dan 5000 meter` } };
      }
      updates.push({ key, value: Math.round(v) });
    }
    if (updates.length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'Tidak ada setting yang diubah' } };
    }
    for (const u of updates) {
      const existing = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, u.key)).limit(1);
      if (existing[0]) {
        await db.update(schema.appSettings).set({ value: String(u.value) }).where(eq(schema.appSettings.key, u.key));
      } else {
        await db.insert(schema.appSettings).values({ key: u.key, value: String(u.value) });
      }
    }
    await audit(user.id, 'settings.update', 'settings', 'radius', null, Object.fromEntries(updates.map((u) => [u.key, u.value])));
    const rows = await db.select().from(schema.appSettings);
    const get = (key: string, fallback: number) => {
      const v = Number(rows.find((r: any) => r.key === key)?.value);
      return Number.isFinite(v) && v > 0 ? v : fallback;
    };
    return {
      outletRadiusDefault: get('outlet_radius_default', 100),
      officeRadiusDefault: get('office_radius_default', 200),
    };
  })
