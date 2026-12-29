// SFA Return — Elysia app (routes only, no listen — see src/server.ts)
// All data access is awaited: identical code runs on the sqlite (dev) and
// mariadb (prod) drivers — see src/db/index.ts.
import Elysia, { t } from 'elysia';
import { cors } from '@elysiajs/cors';
import { mkdirSync } from 'fs';
import { eq, and, desc, asc, sql, inArray, count } from 'drizzle-orm';
import { db, schema, insertReturningId } from './db';
import { hashPassword, verifyPassword, createToken, hashToken } from './auth';
import { extractToken, getSessionUser, audit, hasRole, type Role } from './session';
import { pushToUser } from './push';

const IS_PROD = process.env.NODE_ENV === 'production';

// Login rate limit: 5 failed attempts per username per 60s window, then 429.
// Keyed by username only (tests have no client IP); a locked-out victim waits
// at most one window, so the lockout DoS window stays small.
const LOGIN_WINDOW_MS = 60_000;
const MAX_LOGIN_FAILURES = 5;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

// CORS allowlist: dev web servers plus anything named in CORS_ORIGINS.
const ALLOWED_ORIGINS = new Set(
  (process.env.CORS_ORIGINS || 'http://localhost:5174,http://localhost:5173')
    .split(',').map((s) => s.trim()).filter(Boolean),
);

// Role policy:
//   observer  → read-only
//   officer   → create/update/finalize/delete documents
//   superadmin → everything (users list, production seed)
// Role policy:
//   superadmin / admin → full management (master data CRUD, user accounts, documents)
//   supervisor        → document mutations + mobile sync (web read/edit on docs)
//   sales             → mobile-app user: sync documents + GPS check-ins
//   officer (legacy)  → same as supervisor
//   direksi / observer → read-only
const DOC_MUTATION_ROLES: Role[] = ['superadmin', 'admin', 'supervisor', 'sales', 'officer'];
// Methods a collection can be recorded with. Mirrors the ESKA payment types.
const PAYMENT_METHODS = ['Tunai', 'Transfer', 'Cheq', 'Giro', 'QRIS'];
const APPROVAL_ROLES: Role[] = ['superadmin', 'admin', 'supervisor', 'direksi'];
const APPROVAL_TYPES = ['outlet', 'attendance', 'deposit'];
const ADMIN_ROLES: Role[] = ['superadmin', 'admin'];

async function publicUser(user: typeof schema.users.$inferSelect) {
  const branches = await db.select().from(schema.userBranches)
    .where(eq(schema.userBranches.userId, user.id));
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    salesCode: user.salesCode,
    deviceId: user.deviceId ?? null,
    positionId: user.positionId,
    branchIds: branches.map((b: any) => b.branchId),
  };
}

// Order lines: one row per product x unit (Karton/Box/PCS).
async function insertOrderLines(docId: number, rows: unknown[] | undefined): Promise<void> {
  if (!Array.isArray(rows)) return;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
    const qty = Number(row.qty ?? 0);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    await db.insert(schema.orderLines).values({
      documentId: docId,
      productId: row.productId != null ? Number(row.productId) : null,
      productName: (row.productName as string) ?? null,
      uom: (row.uom as string) ?? null,
      qty: Math.round(qty),
      unitPrice: row.unitPrice != null ? Number(row.unitPrice) : null,
      discount: row.discount != null ? Number(row.discount) : 0,
      amount: row.amount != null ? Number(row.amount) : 0,
      sortOrder: (row.sortOrder as number) ?? i,
    });
  }
}

async function replaceOrderLines(docId: number, rows: unknown[] | undefined): Promise<void> {
  if (!Array.isArray(rows)) return;
  await db.delete(schema.orderLines).where(eq(schema.orderLines.documentId, docId));
  await insertOrderLines(docId, rows);
}

  async function buildSupervisorDigest(date: string) {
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

  // ============ Permanent route (Call Plan) + daily PJP generation ============
  // The route assignment never changes day to day; each date's PJP list is
  // generated from it lazily on first read and resets to 'planned' daily.
  async function upsertRouteAssignment(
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

  async function generateDailyPlans(date: string, salesman?: string): Promise<void> {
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

// Order totals in rupiah (no cents): subtotal from lines, document discount,
// then PPN at taxRate percent.
function computeOrderTotals(lines: Array<Record<string, any>>, discountTotal: unknown, taxRate: unknown) {
  const cleanLines = lines.filter((l) => Number(l.qty) > 0);
  const subtotal = Math.round(cleanLines.reduce(
    (s, l) => s + Number(l.qty) * Number(l.unitPrice ?? 0) - Number(l.discount ?? 0), 0,
  ));
  const requestedDiscount = Math.max(Number(discountTotal ?? 0), 0);
  const discount = Math.min(requestedDiscount, subtotal);
  const rate = Math.min(Math.max(Number(taxRate ?? 0), 0), 100);
  const taxable = subtotal - discount;
  const tax = Math.round((taxable * rate) / 100);
  return {
    subtotal,
    discountTotal: Math.round(discount),
    taxRate: rate,
    taxTotal: tax,
    grandTotal: Math.round(taxable + tax),
    exceedsSubtotal: requestedDiscount > subtotal,
  };
}

async function getDocument(id: number) {
  const rows = await db.select().from(schema.incentiveDocuments)
    .where(eq(schema.incentiveDocuments.id, id)).limit(1);
  return rows[0];
}

/**
 * Haversine distance in meters between two lat/lng points.
 */
function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Visit-map radius: an input is "in radius" within 50 m of its outlet. */
const OUTLET_RADIUS_M = 50;

/**
 * Persist a GPS point for the live map, resolving position → branch → region.
 * source: 'order' (captured with a synced document) | 'checkin' (explicit).
 */
async function recordLocationPoint(gps: { latitude: number; longitude: number; accuracy?: number | null }, meta: {
  salesman?: string | null;
  positionId?: number | null;
  outletId?: number | null;
  source: 'order' | 'checkin';
  label?: string | null;
}): Promise<void> {
  let branchId: number | null = null;
  let regionId: number | null = null;
  const positionIdNum = meta.positionId != null ? Number(meta.positionId) : null;
  if (positionIdNum && Number.isFinite(positionIdNum)) {
    const positions = await db.select().from(schema.positions)
      .where(eq(schema.positions.id, positionIdNum)).limit(1);
    const position = positions[0];
    if (position?.branchId) {
      branchId = position.branchId;
      const branches = await db.select().from(schema.branches)
        .where(eq(schema.branches.id, position.branchId)).limit(1);
      regionId = branches[0]?.regionId ?? null;
    }
  }
  await db.insert(schema.locationPoints).values({
    salesman: meta.salesman ?? null,
    positionId: positionIdNum,
    branchId,
    regionId,
    outletId: meta.outletId != null ? Number(meta.outletId) : null,
    latitude: gps.latitude,
    longitude: gps.longitude,
    accuracy: gps.accuracy ?? null,
    source: meta.source,
    label: meta.label ?? null,
  });
}

async function recordSyncOp(
  deviceId: string, userId: number, operation: 'create' | 'update' | 'delete', entity: string,
  payload: unknown, status: 'synced' | 'failed',
  opId?: string, serverId?: number,
): Promise<void> {
  await db.insert(schema.syncQueue).values({
    deviceId,
    userId,
    operation,
    entity,
    payload: JSON.stringify(payload ?? {}),
    status,
    syncedAt: new Date().toISOString(),
    // Only synced ops carry the client op id: it is the unique replay key.
    opId: status === 'synced' && opId ? opId : null,
    serverId: status === 'synced' && serverId != null ? serverId : null,
  });
}

function unauthorized(set: { status?: number | string | undefined }) {
  set.status = 401;
  return { error: { code: 'AUTH_INVALID', message: 'Authentication required' } };
}

function forbidden(set: { status?: number | string | undefined }) {
  set.status = 403;
  return { error: { code: 'FORBIDDEN', message: 'Insufficient role' } };
}

function fmtDurationMs(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} menit`;
  return `${Math.floor(minutes / 60)}j ${minutes % 60}m`;
}

// In-app inbox row. Fire-and-forget on purpose: a notification must never
// fail the business action that triggered it.
async function notify(userId: number, type: string, title: string, body?: string, screen = 'Inbox'): Promise<void> {
  try {
    await db.insert(schema.notifications).values({ userId, type, title, body: body ?? null });
    // Push is only the doorbell; the inbox row above is the durable copy.
    void pushToUser(userId, title, body, { screen, type });
  } catch { /* inbox is best-effort */ }
}

// Master-data entity registry for the web inline-editing CRUD: writable
// fields per entity, all admin-gated. childCheck refuses deletes with children.
const MASTER_ENTITIES: Record<string, {
  table: any;
  fields: string[];
  childCheck?: { table: any; column: string; message: string };
  enumCheck?: { field: string; values: string[] };
}> = {
  divisions: { table: schema.divisions, fields: ['name', 'code', 'isActive'] },
  principals: {
    table: schema.principals, fields: ['name', 'code', 'address', 'divisionId', 'isActive'],
    childCheck: { table: schema.brands, column: 'principalId', message: 'Principal masih memiliki brand' },
  },
  brands: { table: schema.brands, fields: ['name', 'principalId', 'isActive', 'barcode'] },
  regions: {
    table: schema.regions, fields: ['name', 'isActive'],
    childCheck: { table: schema.branches, column: 'regionId', message: 'Region masih memiliki cabang' },
  },
  branches: {
    table: schema.branches, fields: ['name', 'code', 'address', 'city', 'regionId', 'latitude', 'longitude', 'radiusM', 'isActive'],
    childCheck: { table: schema.positions, column: 'branchId', message: 'Cabang masih memiliki posisi sales' },
  },
  areas: {
    table: schema.areas, fields: ['code', 'name', 'branchId', 'isActive'],
  },
  positions: {
    table: schema.positions, fields: ['name', 'salesCode', 'positionType', 'joinDate', 'parentPositionId', 'branchId', 'active'],
    enumCheck: { field: 'positionType', values: ['BM', 'SPV', 'SALES'] },
  },
};

function sanitizeMasterValues(
  entity: { fields: string[]; enumCheck?: { field: string; values: string[] } },
  input: Record<string, any>,
  { requireName }: { requireName: boolean },
): Record<string, unknown> | string {
  const values: Record<string, unknown> = {};
  for (const field of entity.fields) {
    if (input[field] === undefined) continue;
    const value = input[field];
    if (field === 'name') {
      if (requireName && !String(value ?? '').trim()) return 'name wajib diisi';
      values[field] = String(value).trim();
    } else if (['divisionId', 'principalId', 'regionId', 'branchId', 'parentPositionId', 'radiusM'].includes(field)) {
      values[field] = value === null || value === '' ? null : Number(value);
    } else {
      values[field] = value === null || value === '' ? null : String(value);
    }
  }
  if (entity.enumCheck && values[entity.enumCheck.field] !== undefined) {
    if (!entity.enumCheck.values.includes(String(values[entity.enumCheck.field]))) {
      return `${entity.enumCheck.field} harus salah satu dari: ${entity.enumCheck.values.join(', ')}`;
    }
  }
  return values;
}

/** Remaining payable amount on a document, or null when no cap applies (doc missing or no total). */
async function documentOpenAmount(documentId: number): Promise<number | null> {
  const docs = await db.select().from(schema.incentiveDocuments)
    .where(eq(schema.incentiveDocuments.id, documentId)).limit(1);
  const doc = docs[0];
  const total = doc?.grandTotal;
  if (!doc || total == null) return null;
  const pays = await db.select().from(schema.payments)
    .where(eq(schema.payments.documentId, documentId));
  const paid = pays.reduce((sum: number, p: any) => sum + p.amount, 0);
  return Math.max(0, total - paid);
}

// Cached branch/region name maps: the live map polls every few seconds and
// these change almost never. 30s TTL bounds staleness for admin renames.
let nameMapsCache: { at: number; branches: Map<number, string>; regions: Map<number, string> } | null = null;
const NAME_MAPS_TTL_MS = 30_000;
async function getNameMaps() {
  const cached = nameMapsCache;
  if (cached && Date.now() - cached.at < NAME_MAPS_TTL_MS) return cached;
  const branches = new Map<number, string>((await db.select().from(schema.branches)).map((b: any) => [b.id, b.name]));
  const regions = new Map<number, string>((await db.select().from(schema.regions)).map((r: any) => [r.id, r.name]));
  nameMapsCache = { at: Date.now(), branches, regions };
  return nameMapsCache;
}

export const app = new Elysia()
  .use(cors({
    // Allowlist only — reflecting any Origin with credentials lets any site
    // read authenticated responses. Override per environment with CORS_ORIGINS.
    origin: (request) => ALLOWED_ORIGINS.has(request.headers.get('Origin') ?? ''),
    credentials: true,
  }))
  .onBeforeHandle(async ({ request, set }) => {
    const path = new URL(request.url).pathname;

    // Public endpoints only — everything else requires a valid, unexpired session.
    if (path === '/api/health') return;
    if (path === '/api/auth/login') return;
    // Uploaded visit photos: random UUID names are the access key, and the
    // web app renders them in an <img> (no bearer header possible).
    if (path.startsWith('/api/uploads/') && request.method === 'GET') return;
    // me/logout validate the token themselves (logout needs it to delete the session row)
    if (path === '/api/auth/me' || path === '/api/auth/logout') return;
    // Seed: the handler enforces its own rules (anonymous only in dev, or on
    // a fresh production install with an empty users table).
    if (path === '/api/seed') return;

    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
  })

  // ============ Health ============
  .get('/api/health', () => ({
    status: 'ok',
    service: 'sfa-return-backend',
    timestamp: new Date().toISOString(),
  }))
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

  // ============ Documents ============
  .get('/api/documents', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get('limit') || 500), 500);
    const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);
    const outletIdParam = url.searchParams.get('outlet_id');
    const salesmanParam = url.searchParams.get('salesman');
    const docConditions = [];
    if (outletIdParam) docConditions.push(eq(schema.incentiveDocuments.outletId, Number(outletIdParam)));
    if (salesmanParam) docConditions.push(eq(schema.incentiveDocuments.salesman, salesmanParam));

    const base = db.select().from(schema.incentiveDocuments);
    const docs = await (docConditions.length ? base.where(and(...docConditions)) : base)
      .orderBy(desc(schema.incentiveDocuments.updatedAt))
      .limit(limit).offset(offset);

    const countBase = db.select({ count: sql<number>`count(*)` }).from(schema.incentiveDocuments);
    const totalRows = await (docConditions.length ? countBase.where(and(...docConditions)) : countBase);
    const total = totalRows[0]?.count || 0;

    return { documents: docs, total };
  })

  .get('/api/documents/:id', async ({ params, set }) => {
    const doc = await getDocument(Number(params.id));
    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }

    const orderLines = await db.select().from(schema.orderLines)
      .where(eq(schema.orderLines.documentId, doc.id))
      .orderBy(asc(schema.orderLines.sortOrder));

    return {
      document: {
        ...doc,
        kwitansi: doc.kwitansi ? JSON.parse(doc.kwitansi) : null,
        orderLines,
      },
    };
  })

  .post('/api/documents', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    if (!input.period || !input.formatId) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'period dan format_id wajib' } };
    }

    const lineInput = Array.isArray(input.orderLines) ? input.orderLines : [];
    const totals = lineInput.length
      ? computeOrderTotals(lineInput, input.discountTotal, input.taxRate)
      : null;
    if (totals?.exceedsSubtotal) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'Diskon melebihi subtotal order' } };
    }

    const docId = await insertReturningId(schema.incentiveDocuments, {
      ownerId: input.ownerId || user.id,
      formatId: input.formatId,
      divisionId: input.divisionId ?? null,
      salesman: input.salesman ?? null,
      product: input.product ?? null,
      period: input.period,
      periodEnd: input.periodEnd ?? null,
      docKind: input.docKind || 'sales',
      nonPjp: input.nonPjp ? 1 : 0,
      positionId: input.positionId ?? null,
      outletId: input.outletId != null ? Number(input.outletId) : null,
      status: 'Draft',
      wilayah: input.wilayah ?? null,
      subtotal: totals?.subtotal ?? null,
      discountTotal: totals?.discountTotal ?? null,
      taxRate: totals?.taxRate ?? null,
      taxTotal: totals?.taxTotal ?? null,
      grandTotal: totals?.grandTotal ?? null,
      photoUrl: input.photoUrl ?? null,
      kwitansi: input.kwitansi ? JSON.stringify(input.kwitansi) : null,
      divisi: input.divisi ?? null,
    });

    await insertOrderLines(docId, input.orderLines);

    await audit(user.id, 'document.create', 'document', docId, null, { period: input.period, status: 'Draft' });

    const doc = await getDocument(docId);
    set.status = 201;
    return { document: doc };
  })

  .patch('/api/documents/:id', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const id = Number(params.id);
    const input = body as Record<string, any>;

    const existing = await getDocument(id);
    if (!existing) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }
    if (existing.status === 'Final' && input.status !== 'Draft') {
      set.status = 409;
      return { error: { code: 'DOCUMENT_LOCKED', message: 'Final documents cannot be edited' } };
    }

    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    for (const field of ['salesman', 'product', 'period', 'periodEnd', 'wilayah', 'divisi', 'status']) {
      if (input[field] !== undefined) updates[field] = input[field];
    }
    if (input.nonPjp !== undefined) updates.nonPjp = input.nonPjp ? 1 : 0;
    if (input.photoUrl !== undefined) updates.photoUrl = input.photoUrl;
    if (input.kwitansi !== undefined) updates.kwitansi = JSON.stringify(input.kwitansi);

    // Recompute totals when lines, discount or tax change.
    if (input.orderLines !== undefined || input.discountTotal !== undefined || input.taxRate !== undefined) {
      const lines = input.orderLines !== undefined
        ? (Array.isArray(input.orderLines) ? input.orderLines : [])
        : await db.select().from(schema.orderLines).where(eq(schema.orderLines.documentId, id));
      if (lines.length > 0) {
        const totals = computeOrderTotals(
          lines as any[],
          input.discountTotal ?? existing.discountTotal,
          input.taxRate ?? existing.taxRate,
        );
        if (totals.exceedsSubtotal) {
          set.status = 422;
          return { error: { code: 'VALIDATION_ERROR', message: 'Diskon melebihi subtotal order' } };
        }
        updates.subtotal = totals.subtotal;
        updates.discountTotal = totals.discountTotal;
        updates.taxRate = totals.taxRate;
        updates.taxTotal = totals.taxTotal;
        updates.grandTotal = totals.grandTotal;
      }
    }

    await db.update(schema.incentiveDocuments).set(updates)
      .where(eq(schema.incentiveDocuments.id, id));

    // Replace child rows wholesale when provided
    await replaceOrderLines(id, input.orderLines);

    await audit(user.id, 'document.update', 'document', id,
      { status: existing.status, salesman: existing.salesman },
      { status: updates.status ?? existing.status, salesman: updates.salesman ?? existing.salesman });

    return { document: await getDocument(id) };
  })

  .post('/api/documents/:id/finalize', async ({ params, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const id = Number(params.id);
    const doc = await getDocument(id);
    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }
    if (doc.status === 'Final') {
      set.status = 409;
      return { error: { code: 'DOCUMENT_LOCKED', message: 'Already Final' } };
    }

    await db.update(schema.incentiveDocuments)
      .set({ status: 'Final', updatedAt: new Date().toISOString() })
      .where(eq(schema.incentiveDocuments.id, id));

    await audit(user.id, 'document.finalize', 'document', id, { status: 'Draft' }, { status: 'Final' });

    // Finalizing makes the document a collectible invoice: ping the salesman
    // it is billed through, so the AR task lands in his inbox/push.
    const salesmanUsers = doc.salesman
      ? await db.select().from(schema.users).where(eq(schema.users.username, doc.salesman)).limit(1)
      : [];
    const salesmanUserId = salesmanUsers[0]?.id ?? null;
    if (salesmanUserId && salesmanUserId !== user.id) {
      const outlet = doc.outletId
        ? (await db.select().from(schema.outlets).where(eq(schema.outlets.id, doc.outletId)).limit(1))[0]
        : null;
      await notify(
        salesmanUserId,
        'billing',
        'Tagihan baru',
        `DOC-${id} • Rp ${(doc.grandTotal ?? 0).toLocaleString('id-ID')}${outlet?.name ? ` • ${outlet.name}` : ''}`,
        'ArCollection',
      );
    }

    if (doc.ownerId && doc.ownerId !== user.id && doc.ownerId !== salesmanUserId) {
      await notify(doc.ownerId, 'order', 'Faktur difinalisasi', `DOC-${id}`, 'Orders');
    }

    return { document: await getDocument(id) };
  })

  .delete('/api/documents/:id', async ({ params, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const id = Number(params.id);
    const doc = await getDocument(id);
    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }
    if (doc.status !== 'Draft') {
      set.status = 409;
      return { error: { code: 'DOCUMENT_LOCKED', message: 'Only Draft can be deleted' } };
    }

    await db.delete(schema.incentiveDocuments).where(eq(schema.incentiveDocuments.id, id));

    await audit(user.id, 'document.delete', 'document', id, { period: doc.period, status: doc.status });

    return { success: true };
  })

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

    await db.update(schema.users).set(updates).where(eq(schema.users.id, id));
    await audit(actor.id, 'user.update', 'user', id,
      { role: target.role, active: target.active },
      { role: updates.role ?? target.role, active: updates.active ?? target.active });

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

  // ============ Outlets (fixed locations for the visit map) ============
  .get('/api/outlets', async ({ request }) => {
    await getSessionUser(request); // auth-only
    const url = new URL(request.url);
    const branchId = url.searchParams.get('branch_id');
    const q = (url.searchParams.get('q') ?? '').trim();
    const city = url.searchParams.get('city');
    const conditions = [eq(schema.outlets.isActive, 1)];
    if (branchId) conditions.push(eq(schema.outlets.branchId, Number(branchId)));
    if (city) conditions.push(eq(schema.outlets.city, city));
    if (q) {
      const like = `%${q}%`;
      conditions.push(sql`(${schema.outlets.name} LIKE ${like} OR ${schema.outlets.address} LIKE ${like} OR ${schema.outlets.externalCode} LIKE ${like})`);
    }
    const hasLimit = url.searchParams.has('limit');
    const limit = Math.min(Number(url.searchParams.get('limit') || 500), 2000);
    const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);
    const base = db.select().from(schema.outlets).where(and(...conditions));
    const countBase = db.select({ count: sql<number>`count(*)` }).from(schema.outlets).where(and(...conditions));
    const totalRows = await countBase;
    const rows = hasLimit
      ? await base.orderBy(asc(schema.outlets.name)).limit(limit).offset(offset)
      : await base.orderBy(asc(schema.outlets.name));
    return { outlets: rows, total: totalRows[0]?.count || 0 };
  })

  // Distinct outlet areas (city values) with counts, for classification filters.
  // Names come from the areas master (filled manually by superadmin); the
  // raw area code is the fallback label until a name is recorded.
  .get('/api/outlets/areas', async ({ request }) => {
    await getSessionUser(request); // auth-only
    const rows = await db.select().from(schema.outlets);
    const counts = new Map<string, number>();
    for (const o of rows as any[]) {
      if (o.isActive !== 1) continue;
      const area = (o.city ?? '').trim() || '(tanpa area)';
      counts.set(area, (counts.get(area) ?? 0) + 1);
    }
    const areaRows = await db.select().from(schema.areas);
    const byCode = new Map((areaRows as any[]).map((a: any) => [a.code, a]));
    const areas = Array.from(counts.entries())
      .map(([area, count]) => ({
        area,
        name: byCode.get(area)?.name ?? area,
        named: !!byCode.get(area),
        id: byCode.get(area)?.id ?? null,
        outlets: count,
      }))
      .sort((a, b) => b.outlets - a.outlets);
    return { areas, total: areas.length };
  })

  // Upsert an area display name by code (superadmin input).
  .post('/api/outlets/areas', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ADMIN_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    const code = typeof input.code === 'string' ? input.code.trim() : '';
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!code || !name) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'code dan name wajib diisi' } };
    }
    const existing = await db.select().from(schema.areas).where(eq(schema.areas.code, code)).limit(1);
    let areaRow: any;
    if (existing[0]) {
      await db.update(schema.areas)
        .set({ name, branchId: input.branchId != null ? Number(input.branchId) : existing[0].branchId })
        .where(eq(schema.areas.id, existing[0].id));
      areaRow = (await db.select().from(schema.areas).where(eq(schema.areas.id, existing[0].id)).limit(1))[0];
    } else {
      const id = await insertReturningId(schema.areas, {
        code, name, branchId: input.branchId != null ? Number(input.branchId) : null, isActive: 1,
      });
      areaRow = (await db.select().from(schema.areas).where(eq(schema.areas.id, id)).limit(1))[0];
    }
    await audit(user.id, 'area.upsert', 'area', areaRow.id, null, { code, name });
    set.status = 201;
    return { area: areaRow };
  })

  .post('/api/outlets', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    if (!input.name || typeof input.latitude !== 'number' || typeof input.longitude !== 'number') {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'name, latitude, longitude wajib' } };
    }

    const outletId = await insertReturningId(schema.outlets, {
      name: String(input.name).trim(),
      ownerName: input.ownerName ?? null,
      phone: input.phone ?? null,
      address: input.address ?? null,
      city: input.city ?? null,
      branchId: input.branchId ?? null,
      creditLimit: input.creditLimit ?? null,
      latitude: input.latitude,
      longitude: input.longitude,
      radiusM: input.radiusM != null ? Number(input.radiusM) : null,
      isActive: 1,
    });

    await audit(user.id, 'outlet.create', 'outlet', outletId, null, { name: input.name });
    const rows = await db.select().from(schema.outlets)
      .where(eq(schema.outlets.id, outletId)).limit(1);
    set.status = 201;
    return { outlet: rows[0] };
  })

  .patch('/api/outlets/:id', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, ADMIN_ROLES)) return forbidden(set);
    const id = Number(params.id);
    const input = body as Record<string, any>;
    const existing = await db.select().from(schema.outlets).where(eq(schema.outlets.id, id)).limit(1);
    if (!existing[0]) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Outlet tidak ditemukan' } };
    }
    const updates: Record<string, any> = {};
    for (const f of ['name', 'ownerName', 'phone', 'address', 'city'] as const) {
      if (input[f] !== undefined) updates[f] = input[f] == null ? null : String(input[f]);
    }
    for (const f of ['branchId', 'creditLimit', 'latitude', 'longitude', 'isActive'] as const) {
      if (input[f] !== undefined) updates[f] = input[f] == null ? null : Number(input[f]);
    }
    if (input.radiusM !== undefined) {
      if (input.radiusM == null || input.radiusM === '') {
        updates.radiusM = null;
      } else {
        const r = Number(input.radiusM);
        if (!Number.isFinite(r) || r < 10 || r > 5000) {
          set.status = 422;
          return { error: { code: 'VALIDATION_ERROR', message: 'radiusM harus antara 10 dan 5000 meter (atau kosong untuk default)' } };
        }
        updates.radiusM = Math.round(r);
      }
    }
    if (Object.keys(updates).length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'Tidak ada field yang diubah' } };
    }
    await db.update(schema.outlets).set(updates).where(eq(schema.outlets.id, id));
    await audit(user.id, 'outlet.update', 'outlet', id, null, updates);
    const rows = await db.select().from(schema.outlets).where(eq(schema.outlets.id, id)).limit(1);
    return { outlet: rows[0] };
  })

  // ============ AR Collection ============
  .get('/api/ar', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const outletId = url.searchParams.get('outlet_id');
    if (!outletId) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'outlet_id wajib' } };
    }

    const outlets = await db.select().from(schema.outlets)
      .where(eq(schema.outlets.id, Number(outletId))).limit(1);
    const outlet = outlets[0];
    if (!outlet) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Outlet not found' } };
    }

    // Open invoices: Final documents linked to this outlet
    const docs = await db.select().from(schema.incentiveDocuments)
      .where(and(
        eq(schema.incentiveDocuments.outletId, Number(outletId)),
        eq(schema.incentiveDocuments.status, 'Final'),
      ))
      .orderBy(desc(schema.incentiveDocuments.id));

    // Payments recorded against this outlet
    const pays = await db.select().from(schema.payments)
      .where(eq(schema.payments.outletId, Number(outletId)));
    const paidTotal = pays.reduce((sum: number, p: any) => sum + p.amount, 0);

    const orderTotalOf = (d: any) => d.grandTotal ?? 0;
    const invoicedTotal = docs.reduce((sum: number, d: any) => sum + orderTotalOf(d), 0);
    const outstanding = Math.max(0, invoicedTotal - paidTotal);
    const creditLimit = outlet.creditLimit ?? 0;

    return {
      outlet: {
        id: outlet.id,
        name: outlet.name,
        ownerName: outlet.ownerName,
        phone: outlet.phone,
        city: outlet.city,
        creditLimit,
      },
      invoicedTotal,
      paidTotal,
      outstanding,
      utilization: creditLimit > 0 ? Math.min(100, (outstanding / creditLimit) * 100) : 0,
      invoices: docs.map((d: any) => {
        const docPays = pays.filter((p: any) => p.documentId === d.id);
        const docPaid = docPays.reduce((sum: number, p: any) => sum + p.amount, 0);
        return {
          id: d.id,
          faktur: `DOC-${String(d.id).padStart(4, '0')}`,
          salesman: d.salesman,
          period: d.period,
          amount: (d.grandTotal ?? 0),
          paid: docPaid,
          open: Math.max(0, (d.grandTotal ?? 0) - docPaid),
          createdAt: d.createdAt,
        };
      }),
    };
  })

  .get('/api/payments', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const outletId = url.searchParams.get('outlet_id');
    const documentId = url.searchParams.get('document_id');
    const limit = Math.min(Number(url.searchParams.get('limit') || 50), 200);
    const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);

    const conditions = [];
    if (outletId) conditions.push(eq(schema.payments.outletId, Number(outletId)));
    if (documentId) conditions.push(eq(schema.payments.documentId, Number(documentId)));

    const base = db.select().from(schema.payments);
    const filtered = conditions.length ? base.where(and(...conditions)) : base;
    const rows = await filtered
      .orderBy(desc(schema.payments.id)).limit(limit).offset(offset);
    const countBase = db.select({ n: count() }).from(schema.payments);
    const totalRows = await (conditions.length ? countBase.where(and(...conditions)) : countBase);
    const totalRow = totalRows[0];

    const outletIds = [...new Set(rows.map((r: any) => r.outletId).filter(Boolean))] as number[];
    const outletRows = outletIds.length
      ? await db.select().from(schema.outlets).where(inArray(schema.outlets.id, outletIds))
      : [];
    const outletNames = new Map(outletRows.map((o: any) => [o.id, o.name]));

    return {
      payments: rows.map((r: any) => ({
        ...r,
        tenders: r.tenders ? JSON.parse(r.tenders) : null,
        outletName: outletNames.get(r.outletId) ?? null,
      })),
      total: Number(totalRow?.n ?? 0),
    };
  })

  .post('/api/payments', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    const amount = Number(input.amount);
    if (!input.outletId || !Number.isFinite(amount) || amount <= 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'outletId dan amount (> 0) wajib' } };
    }
    if (input.method != null && !PAYMENT_METHODS.includes(input.method)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: `method harus salah satu: ${PAYMENT_METHODS.join(', ')}` } };
    }

    // Multi-tender payment: every tender uses a known method and the tenders
    // must add up to the payment amount.
    let tendersJson: string | null = null;
    let method: string | null = input.method ?? null;
    if (input.tenders !== undefined) {
      if (!Array.isArray(input.tenders) || input.tenders.length === 0) {
        set.status = 422;
        return { error: { code: 'VALIDATION_ERROR', message: 'tenders harus array tidak kosong' } };
      }
      let tenderSum = 0;
      for (const tender of input.tenders) {
        const m = String(tender?.method ?? '');
        const a = Number(tender?.amount);
        if (!PAYMENT_METHODS.includes(m) || !Number.isFinite(a) || a <= 0) {
          set.status = 422;
          return { error: { code: 'VALIDATION_ERROR', message: `tender tidak valid: ${m}` } };
        }
        tenderSum += a;
      }
      if (Math.abs(tenderSum - amount) > 0.5) {
        set.status = 422;
        return { error: { code: 'VALIDATION_ERROR', message: 'Total tender harus sama dengan amount' } };
      }
      const clean = input.tenders.map((t: any) => ({
        method: String(t.method),
        amount: Number(t.amount),
        reference: t.reference ?? null,
      }));
      tendersJson = JSON.stringify(clean);
      method = clean.length > 1 ? 'Multi' : (clean[0]?.method ?? null);
    }

    // shortcut: open-amount check is read-then-insert, not one transaction;
    // concurrent payments can overpay a document. Wrap in a transaction if
    // payments ever run concurrently.
    if (input.documentId != null) {
      const open = await documentOpenAmount(Number(input.documentId));
      if (open != null && amount > open) {
        set.status = 409;
        return { error: { code: 'PAYMENT_EXCEEDS_OPEN', message: `Pembayaran melebihi sisa tagihan (${open})` } };
      }
    }

    const paymentId = await insertReturningId(schema.payments, {
      outletId: Number(input.outletId),
      documentId: input.documentId != null ? Number(input.documentId) : null,
      amount,
      method,
      tenders: tendersJson,
      reference: input.reference ?? null,
      dueDate: input.dueDate ?? null,
      materai: input.materai != null ? Number(input.materai) : null,
      proofUrl: input.proofUrl ?? null,
      note: input.note ?? null,
      createdById: user.id,
    });

    await audit(user.id, 'payment.create', 'payment', paymentId, null, {
      outletId: input.outletId, documentId: input.documentId ?? null, amount,
    });

    const rows = await db.select().from(schema.payments)
      .where(eq(schema.payments.id, paymentId)).limit(1);
    set.status = 201;
    return { payment: rows[0] };
  })

  // ============ Uploads (visit photos) ============
  .post('/api/uploads', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const file = (body as any)?.file as File | undefined;
    if (!file) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'file wajib' } };
    }
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'file harus gambar (jpg/png/webp)' } };
    }
    if (file.size > 5_000_000) {
      set.status = 413;
      return { error: { code: 'FILE_TOO_LARGE', message: 'Maksimal 5 MB' } };
    }
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const name = `${crypto.randomUUID()}.${ext}`;
    mkdirSync('./data/uploads', { recursive: true });
    await Bun.write(`./data/uploads/${name}`, file);
    await audit(user.id, 'upload.create', 'upload', name, null, { size: file.size, type: file.type });
    set.status = 201;
    return { url: `/api/uploads/${name}` };
  }, { body: t.Object({ file: t.File() }) })

  // Random UUID names are the access key; no auth so <img> works in the web app.
  .get('/api/uploads/:name', async ({ params, set }) => {
    const name = String(params.name);
    if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(name)) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'File not found' } };
    }
    const file = Bun.file(`./data/uploads/${name}`);
    if (!(await file.exists())) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'File not found' } };
    }
    return file;
  })

  // ============ P1: Approval queue (outlet, attendance, deposit) ============
  .post('/api/approvals', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const input = body as Record<string, any>;
    if (!APPROVAL_TYPES.includes(input.type)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: `type harus salah satu: ${APPROVAL_TYPES.join(', ')}` } };
    }
    const payload = input.payload;
    if (!payload || typeof payload !== 'object') {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'payload wajib (object)' } };
    }
    if (input.type === 'outlet'
      && (!payload.name || typeof payload.latitude !== 'number' || typeof payload.longitude !== 'number')) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'payload outlet: name, latitude, longitude wajib' } };
    }
    if (input.type === 'deposit' && !(Number(payload.amount) > 0)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'payload deposit: amount (> 0) wajib' } };
    }
    if (input.type === 'attendance' && !['in', 'out'].includes(payload.action)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: "payload attendance: action 'in' atau 'out' wajib" } };
    }

    const id = await insertReturningId(schema.approvalRequests, {
      type: input.type,
      payload: JSON.stringify(payload),
      requestedById: user.id,
      requestedBy: user.username,
      note: input.note ?? null,
    });
    await audit(user.id, 'approval.create', 'approval', id, null, { type: input.type });
    // Approvers get an inbox ping.
    const approvers = await db.select().from(schema.users);
    for (const approver of approvers) {
      if (hasRole(approver, APPROVAL_ROLES)) {
        await notify(approver.id, 'approval', `Pengajuan ${input.type} baru`, `Dari ${user.username}`, 'Approvals');
      }
    }
    const created = await db.select().from(schema.approvalRequests)
      .where(eq(schema.approvalRequests.id, id)).limit(1);
    set.status = 201;
    return { approval: created[0] };
  })

  .get('/api/approvals', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const type = url.searchParams.get('type');
    const status = url.searchParams.get('status');
    const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500);

    const conditions = [];
    if (type) conditions.push(eq(schema.approvalRequests.type, type as any));
    if (status) conditions.push(eq(schema.approvalRequests.status, status as any));
    // Non-approvers only see their own requests.
    if (!hasRole(user, APPROVAL_ROLES)) {
      conditions.push(eq(schema.approvalRequests.requestedById, user.id));
    }

    const base = db.select().from(schema.approvalRequests);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(desc(schema.approvalRequests.id)).limit(limit);
    return {
      approvals: rows.map((r: any) => ({ ...r, payload: JSON.parse(r.payload) })),
      pending: rows.filter((r: any) => r.status === 'pending').length,
    };
  })

  .post('/api/approvals/:id/decide', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);

    const input = (body ?? {}) as Record<string, any>;
    const decision = input.status;
    if (!['approved', 'rejected'].includes(decision)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: "status harus 'approved' atau 'rejected'" } };
    }

    const rows = await db.select().from(schema.approvalRequests)
      .where(eq(schema.approvalRequests.id, Number(params.id))).limit(1);
    const req = rows[0];
    if (!req) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Approval not found' } };
    }
    if (req.status !== 'pending') {
      set.status = 409;
      return { error: { code: 'ALREADY_DECIDED', message: `Sudah ${req.status}` } };
    }

    const payload = JSON.parse(req.payload);
    let createdOutletId: number | null = null;
    if (decision === 'approved' && req.type === 'outlet') {
      createdOutletId = await insertReturningId(schema.outlets, {
        name: payload.name,
        ownerName: payload.ownerName ?? null,
        phone: payload.phone ?? null,
        address: payload.address ?? null,
        city: payload.city ?? null,
        branchId: payload.branchId ?? null,
        creditLimit: payload.creditLimit ?? null,
        latitude: payload.latitude,
        longitude: payload.longitude,
        isActive: 1,
      });
    }

    const now = new Date().toISOString();
    await db.update(schema.approvalRequests).set({
      status: decision,
      decidedById: user.id,
      decidedBy: user.username,
      decidedAt: now,
      note: input.note ?? req.note,
    }).where(eq(schema.approvalRequests.id, req.id));

    await notify(
      req.requestedById,
      'approval',
      `Pengajuan ${req.type} ${decision === 'approved' ? 'disetujui' : 'ditolak'}`,
      input.note ?? undefined,
      'Approvals',
    );
    await audit(user.id, `approval.${decision}`, 'approval', req.id, { status: 'pending' }, { status: decision });

    const updated = await db.select().from(schema.approvalRequests)
      .where(eq(schema.approvalRequests.id, req.id)).limit(1);
    return {
      approval: { ...updated[0], payload: JSON.parse(updated[0].payload) },
      ...(createdOutletId ? { outletId: createdOutletId } : {}),
    };
  })

  // ============ P1: Invoice verification ============
  .post('/api/invoice-verifications', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    if (input.documentId == null) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'documentId wajib' } };
    }
    const doc = await getDocument(Number(input.documentId));
    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Dokumen tidak ditemukan' } };
    }
    const existing = await db.select().from(schema.invoiceVerifications)
      .where(and(
        eq(schema.invoiceVerifications.documentId, Number(input.documentId)),
        eq(schema.invoiceVerifications.status, 'pending'),
      )).limit(1);
    if (existing[0]) {
      set.status = 409;
      return { error: { code: 'CONFLICT', message: 'Dokumen sudah menunggu verifikasi' } };
    }
    const id = await insertReturningId(schema.invoiceVerifications, {
      documentId: Number(input.documentId),
      requestedById: user.id,
      requestedBy: user.username,
      note: input.note ?? null,
    });
    const approvers = await db.select().from(schema.users);
    for (const a of approvers) {
      if (hasRole(a, APPROVAL_ROLES)) await notify(a.id, 'approval', 'Verifikasi invoice baru', `Dari ${user.username}`);
    }
    await audit(user.id, 'invoice_verification.create', 'invoice_verification', id, null, { documentId: input.documentId });
    const row = await db.select().from(schema.invoiceVerifications)
      .where(eq(schema.invoiceVerifications.id, id)).limit(1);
    set.status = 201;
    return { verification: row[0] };
  })

  .get('/api/invoice-verifications', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const conditions = [];
    if (status) conditions.push(eq(schema.invoiceVerifications.status, status as any));
    if (!hasRole(user, APPROVAL_ROLES)) {
      conditions.push(eq(schema.invoiceVerifications.requestedById, user.id));
    }
    const base = db.select().from(schema.invoiceVerifications);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(desc(schema.invoiceVerifications.id)).limit(200);
    const docIds = [...new Set(rows.map((r: any) => r.documentId))];
    const docs = docIds.length
      ? await db.select().from(schema.incentiveDocuments).where(inArray(schema.incentiveDocuments.id, docIds))
      : [];
    const byId = new Map(docs.map((d: any) => [d.id, d]));
    return {
      verifications: rows.map((r: any) => {
        const d: any = byId.get(r.documentId);
        return {
          ...r,
          document: d ? {
            id: d.id, salesman: d.salesman, period: d.period,
            grandTotal: d.grandTotal, status: d.status, wilayah: d.wilayah,
          } : null,
        };
      }),
    };
  })

  .post('/api/invoice-verifications/:id/decide', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);

    const input = (body ?? {}) as Record<string, any>;
    if (!['verified', 'rejected'].includes(input.status)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: "status harus 'verified' atau 'rejected'" } };
    }
    const rows = await db.select().from(schema.invoiceVerifications)
      .where(eq(schema.invoiceVerifications.id, Number(params.id))).limit(1);
    const req = rows[0];
    if (!req) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Verifikasi tidak ditemukan' } };
    }
    if (req.status !== 'pending') {
      set.status = 409;
      return { error: { code: 'ALREADY_DECIDED', message: `Sudah ${req.status}` } };
    }
    await db.update(schema.invoiceVerifications).set({
      status: input.status,
      decidedById: user.id,
      decidedBy: user.username,
      decidedAt: new Date().toISOString(),
      note: input.note ?? req.note,
    }).where(eq(schema.invoiceVerifications.id, req.id));
    await notify(req.requestedById, 'approval', `Verifikasi invoice ${input.status}`, input.note ?? undefined);
    await audit(user.id, `invoice_verification.${input.status}`, 'invoice_verification', req.id, { status: 'pending' }, { status: input.status });
    const updated = await db.select().from(schema.invoiceVerifications)
      .where(eq(schema.invoiceVerifications.id, req.id)).limit(1);
    return { verification: updated[0] };
  })

  // ============ P1: Returns with reason ============
  .get('/api/returns', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const outletId = url.searchParams.get('outlet_id');
    const salesman = url.searchParams.get('salesman');
    const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500);
    const conditions = [];
    if (outletId) conditions.push(eq(schema.returnsTable.outletId, Number(outletId)));
    if (salesman) conditions.push(eq(schema.returnsTable.salesman, salesman));
    const base = db.select().from(schema.returnsTable);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(desc(schema.returnsTable.id)).limit(limit);
    const total = rows.length;
    return { returns: rows, total };
  })

  .post('/api/returns', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    if (!input.reason || typeof input.reason !== 'string') {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'reason wajib' } };
    }
    const amount = Number(input.amount ?? 0);
    if (!Number.isFinite(amount) || amount < 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'amount harus angka >= 0' } };
    }
    let outletName: string | null = input.outletName ?? null;
    if (input.outletId != null) {
      const o = await db.select().from(schema.outlets)
        .where(eq(schema.outlets.id, Number(input.outletId))).limit(1);
      outletName = o[0]?.name ?? outletName;
    }
    const id = await insertReturningId(schema.returnsTable, {
      outletId: input.outletId != null ? Number(input.outletId) : null,
      outletName,
      documentId: input.documentId != null ? Number(input.documentId) : null,
      salesman: input.salesman ?? user.username,
      product: input.product ?? null,
      reason: input.reason,
      amount,
      note: input.note ?? null,
      createdById: user.id,
    });
    await audit(user.id, 'return.create', 'return', id, null, { reason: input.reason, amount });

    const approvers = await db.select().from(schema.users);
    for (const approver of approvers) {
      if (hasRole(approver, APPROVAL_ROLES)) {
        await notify(
          approver.id,
          'return',
          'Return baru',
          `Dari ${user.username}${outletName ? ` • ${outletName}` : ''}`,
          'Inbox',
        );
      }
    }
    const row = await db.select().from(schema.returnsTable)
      .where(eq(schema.returnsTable.id, id)).limit(1);
    set.status = 201;
    return { return: row[0] };
  })

  // ============ P1: Outlet stock (opname) ============
  .get('/api/outlet-stocks', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const outletId = url.searchParams.get('outlet_id');
    const base = db.select().from(schema.outletStocks);
    const rows = await (outletId ? base.where(eq(schema.outletStocks.outletId, Number(outletId))) : base)
      .orderBy(asc(schema.outletStocks.id));
    return { stocks: rows };
  })

  .put('/api/outlet-stocks', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    if (input.outletId == null || input.productId == null || !Number.isFinite(Number(input.qty))) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'outletId, productId, qty wajib' } };
    }
    const outletId = Number(input.outletId);
    const productId = Number(input.productId);
    const qty = Math.max(0, Math.round(Number(input.qty)));
    const now = new Date().toISOString();

    const existing = await db.select().from(schema.outletStocks)
      .where(and(eq(schema.outletStocks.outletId, outletId), eq(schema.outletStocks.productId, productId)))
      .limit(1);
    if (existing[0]) {
      await db.update(schema.outletStocks)
        .set({ qty, productName: input.productName ?? existing[0].productName, updatedById: user.id, updatedAt: now })
        .where(eq(schema.outletStocks.id, existing[0].id));
    } else {
      await insertReturningId(schema.outletStocks, {
        outletId, productId,
        productName: input.productName ?? null,
        qty, updatedById: user.id, updatedAt: now,
      });
    }
    const row = await db.select().from(schema.outletStocks)
      .where(and(eq(schema.outletStocks.outletId, outletId), eq(schema.outletStocks.productId, productId)))
      .limit(1);
    return { stock: row[0] };
  })

  // ============ P1: Warehouse and van stock ============
  .get('/api/location-stocks', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const stockType = url.searchParams.get('type');
    const branchId = url.searchParams.get('branch_id');
    const salesman = url.searchParams.get('salesman');
    const conditions = [];
    if (stockType) conditions.push(eq(schema.locationStocks.stockType, stockType as any));
    if (branchId) conditions.push(eq(schema.locationStocks.branchId, Number(branchId)));
    if (salesman) conditions.push(eq(schema.locationStocks.salesman, salesman));
    const base = db.select().from(schema.locationStocks);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(asc(schema.locationStocks.id));
    return { stocks: rows };
  })

  .put('/api/location-stocks', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as Record<string, any>;
    const stockType = input.stockType;
    if (!['warehouse', 'van'].includes(stockType)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: "stockType harus 'warehouse' atau 'van'" } };
    }
    if (input.productId == null || !Number.isFinite(Number(input.qty))) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'productId dan qty wajib' } };
    }
    const branchId = stockType === 'warehouse' ? Number(input.branchId) : null;
    const salesman = stockType === 'van' ? String(input.salesman ?? user.username) : null;
    if (stockType === 'warehouse' && !branchId) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'branchId wajib untuk stock gudang' } };
    }
    const productId = Number(input.productId);
    const qty = Math.max(0, Math.round(Number(input.qty)));
    const now = new Date().toISOString();

    const keyConditions = [
      eq(schema.locationStocks.stockType, stockType as any),
      eq(schema.locationStocks.productId, productId),
      branchId != null ? eq(schema.locationStocks.branchId, branchId) : sql`branch_id IS NULL`,
      salesman != null ? eq(schema.locationStocks.salesman, salesman) : sql`salesman IS NULL`,
    ];
    const existing = await db.select().from(schema.locationStocks)
      .where(and(...keyConditions)).limit(1);
    if (existing[0]) {
      await db.update(schema.locationStocks)
        .set({ qty, productName: input.productName ?? existing[0].productName, updatedById: user.id, updatedAt: now })
        .where(eq(schema.locationStocks.id, existing[0].id));
    } else {
      await insertReturningId(schema.locationStocks, {
        stockType, branchId, salesman, productId,
        productName: input.productName ?? null,
        qty, updatedById: user.id, updatedAt: now,
      });
    }
    const row = await db.select().from(schema.locationStocks)
      .where(and(...keyConditions)).limit(1);
    return { stock: row[0] };
  })

  // ============ P1: Stock van requests and unloading ============
  .post('/api/stock-requests', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    const items = Array.isArray(input.items)
      ? input.items.filter((i: any) => Number(i.qty) > 0)
      : [];
    if (items.length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'items (qty > 0) wajib' } };
    }
    const id = await insertReturningId(schema.stockRequests, {
      requestedById: user.id,
      requestedBy: user.username,
      salesman: input.salesman ?? user.username,
      branchId: input.branchId != null ? Number(input.branchId) : null,
      items: JSON.stringify(items.map((i: any) => ({
        productId: Number(i.productId),
        productName: i.productName ?? null,
        qty: Math.round(Number(i.qty)),
      }))),
      note: input.note ?? null,
    });
    const approvers = await db.select().from(schema.users);
    for (const a of approvers) {
      if (hasRole(a, APPROVAL_ROLES)) await notify(a.id, 'approval', 'Request stock van baru', `Dari ${user.username}`);
    }
    await audit(user.id, 'stock_request.create', 'stock_request', id, null, {});
    const row = await db.select().from(schema.stockRequests)
      .where(eq(schema.stockRequests.id, id)).limit(1);
    set.status = 201;
    return { request: { ...row[0], items: JSON.parse(row[0].items) } };
  })

  .get('/api/stock-requests', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const conditions = [];
    if (status) conditions.push(eq(schema.stockRequests.status, status as any));
    if (!hasRole(user, APPROVAL_ROLES)) conditions.push(eq(schema.stockRequests.requestedById, user.id));
    const base = db.select().from(schema.stockRequests);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(desc(schema.stockRequests.id)).limit(100);
    return { requests: rows.map((r: any) => ({ ...r, items: JSON.parse(r.items) })) };
  })

  .post('/api/stock-requests/:id/decide', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, APPROVAL_ROLES)) return forbidden(set);
    const input = (body ?? {}) as Record<string, any>;
    if (!['approved', 'rejected'].includes(input.status)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: "status harus 'approved' atau 'rejected'" } };
    }
    const rows = await db.select().from(schema.stockRequests)
      .where(eq(schema.stockRequests.id, Number(params.id))).limit(1);
    const req = rows[0];
    if (!req) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Request tidak ditemukan' } };
    }
    if (req.status !== 'pending') {
      set.status = 409;
      return { error: { code: 'ALREADY_DECIDED', message: `Sudah ${req.status}` } };
    }
    if (input.status === 'approved') {
      const items = JSON.parse(req.items) as Array<{ productId: number; productName: string | null; qty: number }>;
      for (const item of items) {
        // van stock increases, warehouse stock decreases
        for (const move of [
          { stockType: 'van', branchId: null, salesman: req.salesman, delta: item.qty },
          { stockType: 'warehouse', branchId: req.branchId, salesman: null, delta: -item.qty },
        ] as const) {
          const conditions = [
            eq(schema.locationStocks.stockType, move.stockType as any),
            eq(schema.locationStocks.productId, item.productId),
            move.branchId != null ? eq(schema.locationStocks.branchId, move.branchId) : sql`branch_id IS NULL`,
            move.salesman != null ? eq(schema.locationStocks.salesman, move.salesman) : sql`salesman IS NULL`,
          ];
          const existing = await db.select().from(schema.locationStocks)
            .where(and(...conditions)).limit(1);
          if (existing[0]) {
            await db.update(schema.locationStocks)
              .set({ qty: Math.max(0, existing[0].qty + move.delta), updatedById: user.id, updatedAt: new Date().toISOString() })
              .where(eq(schema.locationStocks.id, existing[0].id));
          } else if (move.delta > 0) {
            await insertReturningId(schema.locationStocks, {
              stockType: move.stockType, branchId: move.branchId, salesman: move.salesman,
              productId: item.productId, productName: item.productName,
              qty: move.delta, updatedById: user.id, updatedAt: new Date().toISOString(),
            });
          }
        }
      }
    }
    await db.update(schema.stockRequests).set({
      status: input.status,
      decidedById: user.id,
      decidedBy: user.username,
      decidedAt: new Date().toISOString(),
    }).where(eq(schema.stockRequests.id, req.id));
    await notify(req.requestedById, 'approval', `Request stock ${input.status}`, input.note ?? undefined, 'StockLocation');
    await audit(user.id, `stock_request.${input.status}`, 'stock_request', req.id, { status: 'pending' }, { status: input.status });
    const updated = await db.select().from(schema.stockRequests)
      .where(eq(schema.stockRequests.id, req.id)).limit(1);
    return { request: { ...updated[0], items: JSON.parse(updated[0].items) } };
  })

  .post('/api/unloading', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    const items = Array.isArray(input.items)
      ? input.items.filter((i: any) => Number(i.qty) > 0)
      : [];
    if (items.length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'items (qty > 0) wajib' } };
    }
    const salesman = input.salesman ?? user.username;
    const branchId = input.branchId != null ? Number(input.branchId) : null;
    for (const item of items) {
      const qty = Math.round(Number(item.qty));
      // unload: van decreases, warehouse increases
      for (const move of [
        { stockType: 'van', branchId: null, salesman, delta: -qty },
        { stockType: 'warehouse', branchId, salesman: null, delta: qty },
      ] as const) {
        const conditions = [
          eq(schema.locationStocks.stockType, move.stockType as any),
          eq(schema.locationStocks.productId, Number(item.productId)),
          move.branchId != null ? eq(schema.locationStocks.branchId, move.branchId) : sql`branch_id IS NULL`,
          move.salesman != null ? eq(schema.locationStocks.salesman, move.salesman) : sql`salesman IS NULL`,
        ];
        const existing = await db.select().from(schema.locationStocks)
          .where(and(...conditions)).limit(1);
        if (existing[0]) {
          await db.update(schema.locationStocks)
            .set({ qty: Math.max(0, existing[0].qty + move.delta), updatedById: user.id, updatedAt: new Date().toISOString() })
            .where(eq(schema.locationStocks.id, existing[0].id));
        } else if (move.delta > 0) {
          await insertReturningId(schema.locationStocks, {
            stockType: move.stockType, branchId: move.branchId, salesman: move.salesman,
            productId: Number(item.productId), productName: item.productName ?? null,
            qty: move.delta, updatedById: user.id, updatedAt: new Date().toISOString(),
          });
        }
      }
    }
    await audit(user.id, 'stock.unloading', 'stock', salesman, null, { items });
    return { success: true, items: items.length };
  })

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

  // ============ Visit merchandising evidence ============
  .post('/api/visit-merch', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    if (input.outletId == null) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'outletId wajib' } };
    }
    let outletName: string | null = input.outletName ?? null;
    const o = await db.select().from(schema.outlets)
      .where(eq(schema.outlets.id, Number(input.outletId))).limit(1);
    outletName = o[0]?.name ?? outletName;
    const id = await insertReturningId(schema.visitMerch, {
      salesman: input.salesman ?? user.username,
      outletId: Number(input.outletId),
      outletName,
      callPlanId: input.callPlanId != null ? Number(input.callPlanId) : null,
      photoUrl: input.photoUrl ?? null,
      posmInstalled: input.posmInstalled ?? null,
      competitorActivity: input.competitorActivity ?? null,
      competitorNote: input.competitorNote ?? null,
      createdById: user.id,
    });
    await audit(user.id, 'visit_merch.create', 'visit_merch', id, null, { outletId: input.outletId });
    const row = await db.select().from(schema.visitMerch).where(eq(schema.visitMerch.id, id)).limit(1);
    set.status = 201;
    return { merch: row[0] };
  })

  .get('/api/visit-merch', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const outletId = url.searchParams.get('outlet_id');
    const salesman = url.searchParams.get('salesman');
    const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500);
    const conditions = [];
    if (outletId) conditions.push(eq(schema.visitMerch.outletId, Number(outletId)));
    if (salesman) conditions.push(eq(schema.visitMerch.salesman, salesman));
    const base = db.select().from(schema.visitMerch);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(desc(schema.visitMerch.id)).limit(limit);
    return { merch: rows, total: rows.length };
  })

  // ============ Assets / POSM custody ============
  .post('/api/assets', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);
    const input = body as Record<string, any>;
    if (!input.name || typeof input.name !== 'string') {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'name wajib' } };
    }
    const id = await insertReturningId(schema.assets, {
      name: input.name,
      type: input.type === 'asset' ? 'asset' : 'posm',
      category: input.category ?? null,
      branchId: input.branchId != null ? Number(input.branchId) : null,
      outletId: input.outletId != null ? Number(input.outletId) : null,
      outletName: input.outletName ?? null,
      salesman: input.salesman ?? null,
      status: input.status ?? 'gudang',
      photoUrl: input.photoUrl ?? null,
      note: input.note ?? null,
      createdById: user.id,
    });
    await audit(user.id, 'asset.create', 'asset', id, null, { name: input.name });
    const row = await db.select().from(schema.assets).where(eq(schema.assets.id, id)).limit(1);
    set.status = 201;
    return { asset: row[0] };
  })

  .get('/api/assets', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const outletId = url.searchParams.get('outlet_id');
    const salesman = url.searchParams.get('salesman');
    const conditions = [];
    if (status) conditions.push(eq(schema.assets.status, status));
    if (outletId) conditions.push(eq(schema.assets.outletId, Number(outletId)));
    if (salesman) conditions.push(eq(schema.assets.salesman, salesman));
    const base = db.select().from(schema.assets);
    const rows = await (conditions.length ? base.where(and(...conditions)) : base)
      .orderBy(asc(schema.assets.id));
    return { assets: rows, total: rows.length };
  })

  .patch('/api/assets/:id', async ({ params, body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);
    const id = Number(params.id);
    const existing = await db.select().from(schema.assets).where(eq(schema.assets.id, id)).limit(1);
    if (!existing[0]) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Asset not found' } };
    }
    const input = body as Record<string, any>;
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    for (const field of ['name', 'category', 'outletName', 'salesman', 'status', 'photoUrl', 'note']) {
      if (input[field] !== undefined) updates[field] = input[field];
    }
    if (input.outletId !== undefined) updates.outletId = input.outletId != null ? Number(input.outletId) : null;
    if (input.branchId !== undefined) updates.branchId = input.branchId != null ? Number(input.branchId) : null;
    await db.update(schema.assets).set(updates).where(eq(schema.assets.id, id));
    await audit(user.id, 'asset.update', 'asset', id, { status: existing[0].status }, { status: updates.status ?? existing[0].status });
    const row = await db.select().from(schema.assets).where(eq(schema.assets.id, id)).limit(1);
    return { asset: row[0] };
  })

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
      const hasDoc = docs.some((d: any) => d.salesman === p.salesman && d.outletId === p.outletId);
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
          .filter((p: any) => myDocs.some((d: any) => d.outletId === p.outletId))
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

  // ============ Live Tracking (2D map) ============
  .get('/api/tracking', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const regionId = url.searchParams.get('region_id');
    const branchId = url.searchParams.get('branch_id');
    const salesman = url.searchParams.get('salesman');
    const limit = Math.min(Number(url.searchParams.get('limit') || 500), 1000);

    const conditions = [];
    if (regionId) conditions.push(eq(schema.locationPoints.regionId, Number(regionId)));
    if (branchId) conditions.push(eq(schema.locationPoints.branchId, Number(branchId)));
    if (salesman) conditions.push(eq(schema.locationPoints.salesman, salesman));

    const base = db.select().from(schema.locationPoints);
    const filtered = conditions.length > 0 ? base.where(and(...conditions)) : base;
    const points = await filtered.orderBy(desc(schema.locationPoints.id)).limit(limit);

    const { branches: branchNames, regions: regionNames } = await getNameMaps();
    const allOutlets = (await db.select().from(schema.outlets)).filter((o: any) => o.isActive === 1);

    // Bounding box of the returned points, padded — outlets far outside it can
    // never be the plausible nearest for any point on this response.
    // shortcut: 0.1° (~11 km) pad, points >11 km from every outlet resolve no
    // outlet; raise the pad or add a spatial index if data spans denser areas.
    const PAD_DEG = 0.1;
    const MAX_PLAUSIBLE_M = 11_200;
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (const p of points) {
      if (p.latitude < minLat) minLat = p.latitude;
      if (p.latitude > maxLat) maxLat = p.latitude;
      if (p.longitude < minLon) minLon = p.longitude;
      if (p.longitude > maxLon) maxLon = p.longitude;
    }
    const nearPoints = allOutlets.filter((o: any) =>
      o.latitude >= minLat - PAD_DEG && o.latitude <= maxLat + PAD_DEG
      && o.longitude >= minLon - PAD_DEG && o.longitude <= maxLon + PAD_DEG);

    const resolveOutlet = (p: any) => {
      if (allOutlets.length === 0) return null;
      // Explicit link first; otherwise the nearest active outlet near the points
      let outlet = p.outletId != null ? allOutlets.find((o: any) => o.id === Number(p.outletId)) : undefined;
      if (!outlet) {
        outlet = nearPoints.reduce((best: any, o: any) => {
          const d = distanceMeters(p.latitude, p.longitude, o.latitude, o.longitude);
          return !best || d < best.d ? { ...o, d } : best;
        }, null);
        // No outlet inside the padded bbox at all, or the nearest is too far:
        // nothing plausibly nearby, so resolve to null (never deref a null).
        if (!outlet || outlet.d > MAX_PLAUSIBLE_M) return null;
      }
      const distance = distanceMeters(p.latitude, p.longitude, outlet.latitude, outlet.longitude);
      return {
        id: outlet.id,
        name: outlet.name,
        latitude: outlet.latitude,
        longitude: outlet.longitude,
        distanceM: Math.round(distance),
        inRadius: distance <= OUTLET_RADIUS_M,
      };
    };

    return {
      points: points.map((p: any) => {
        const outlet = resolveOutlet(p);
        return {
          id: p.id,
          salesman: p.salesman,
          positionId: p.positionId,
          branchId: p.branchId,
          branchName: branchNames.get(p.branchId) ?? null,
          regionId: p.regionId,
          regionName: regionNames.get(p.regionId) ?? null,
          latitude: p.latitude,
          longitude: p.longitude,
          accuracy: p.accuracy,
          source: p.source,
          label: p.label,
          createdAt: p.createdAt,
          outlet,
          outletRadiusM: OUTLET_RADIUS_M,
        };
      }),
      total: points.length,
    };
  })

  // ============ Time Sessions (geofence stopwatch reporting) ============
  .get('/api/tracking/time-sessions', async ({ request, set }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const url = new URL(request.url);
    const date = url.searchParams.get('date');       // YYYY-MM-DD, optional
    const salesman = url.searchParams.get('salesman');

    const conditions = [];
    if (date) conditions.push(eq(schema.timeSessions.sessionDate, date));
    if (salesman) conditions.push(eq(schema.timeSessions.salesman, salesman));

    const base = db.select().from(schema.timeSessions);
    const filtered = conditions.length > 0 ? base.where(and(...conditions)) : base;
    const sessions = await filtered.orderBy(desc(schema.timeSessions.startedAt)).limit(1000);

    // Aggregate per salesman and per outlet for the requested window
    const bySalesman = new Map<string, { salesman: string; visit: number; travel: number; break: number; sessions: number }>();
    const byOutlet = new Map<string, { outlet: string; visitMs: number; visits: number }>();
    for (const s of sessions as any[]) {
      const key = s.salesman || 'unknown';
      const acc = bySalesman.get(key) ?? { salesman: key, visit: 0, travel: 0, break: 0, sessions: 0 };
      const dur = Number(s.durationMs ?? 0);
      if (s.type === 'visit') acc.visit += dur;
      else if (s.type === 'travel') acc.travel += dur;
      else acc.break += dur;
      acc.sessions += 1;
      bySalesman.set(key, acc);
      if (s.type === 'visit' && s.outletName) {
        const o = byOutlet.get(s.outletName) ?? { outlet: s.outletName, visitMs: 0, visits: 0 };
        o.visitMs += Number(s.durationMs ?? 0);
        o.visits += 1;
        byOutlet.set(s.outletName, o);
      }
    }

    return {
      sessions: sessions.map((s: any) => ({
        id: s.id,
        salesman: s.salesman,
        type: s.type,
        outletId: s.outletId,
        outletName: s.outletName,
        date: s.sessionDate,
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        durationMs: s.durationMs,
      })),
      totals: {
        bySalesman: [...bySalesman.values()].sort((a, b) => b.visit - a.visit),
        byOutlet: [...byOutlet.values()].sort((a, b) => b.visitMs - a.visitMs),
        sessions: sessions.length,
      },
    };
  })

  // ============ Sync Queue (mobile offline) ============
  .post('/api/sync/batch', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as { deviceId?: string; operations?: Array<Record<string, any>> };
    const operations = input.operations;
    if (!Array.isArray(operations) || operations.length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'operations array required' } };
    }

    const deviceId = String(input.deviceId || 'unknown-device');

    const results: Array<Record<string, unknown>> = [];
    for (const op of operations) {
      const base = { id: op.id, entity: op.entity, operation: op.operation };
      try {
        // Idempotency: a replay of an already-synced op id is answered from the
        // recorded result instead of running the write again (network retries
        // after a committed insert must not double-pay or double-create).
        // shortcut: the replay key is global (unique index on op_id); a
        // colliding id from another device returns that device's serverId.
        // Scope by device_id if client ids ever stop being random.
        // shortcut: the key is recorded after the insert, not in the same
        // transaction; a crash between insert and record can still double-apply.
        // Wrap both in a transaction if this ever matters.
        if (op.id) {
          const prior = await db.select().from(schema.syncQueue)
            .where(and(eq(schema.syncQueue.opId, String(op.id)), eq(schema.syncQueue.status, 'synced')))
            .limit(1);
          if (prior.length > 0) {
            results.push({
              ...base, status: 'synced',
              serverId: prior[0].serverId ?? undefined,
              skipped: true,
            });
            continue;
          }
        }
        if (op.entity === 'document' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!p.period || !p.formatId) throw new Error('payload.period dan payload.formatId wajib');

          const lineInput = Array.isArray(p.orderLines) ? p.orderLines : [];
          const totals = lineInput.length ? computeOrderTotals(lineInput, p.discountTotal, p.taxRate) : null;
          if (totals?.exceedsSubtotal) throw new Error('Diskon melebihi subtotal order');

          const docId = await insertReturningId(schema.incentiveDocuments, {
            ownerId: user.id,
            formatId: p.formatId,
            divisionId: p.divisionId ?? null,
            salesman: p.salesman ?? null,
            product: p.product ?? null,
            period: p.period,
            periodEnd: p.periodEnd ?? null,
            docKind: p.docKind || 'sales',
            nonPjp: p.nonPjp ? 1 : 0,
            positionId: p.positionId ?? null,
            outletId: p.outletId != null ? Number(p.outletId) : null,
            status: 'Draft',
            wilayah: p.wilayah ?? null,
            subtotal: totals?.subtotal ?? null,
            discountTotal: totals?.discountTotal ?? null,
            taxRate: totals?.taxRate ?? null,
            taxTotal: totals?.taxTotal ?? null,
            grandTotal: totals?.grandTotal ?? null,
            photoUrl: p.photoUrl ?? null,
            kwitansi: p.kwitansi ? JSON.stringify(p.kwitansi) : null,
            divisi: p.divisi ?? null,
          });

          await insertOrderLines(docId, p.orderLines);

          // GPS captured with the document feeds the live map.
          // Attribution comes from the session — payload salesman is advisory only.
          if (p.gps && typeof p.gps.latitude === 'number' && typeof p.gps.longitude === 'number') {
            await recordLocationPoint(p.gps, {
              salesman: user.username,
              positionId: user.positionId ?? null,
              outletId: p.outletId ?? null,
              source: 'order',
              label: `DOC-${docId}`,
            });
          }

          await recordSyncOp(deviceId, user.id, 'create', 'document', op.payload, 'synced', op.id ? String(op.id) : undefined, docId);

          // Offline-origin order: confirm it landed in the database, and if
          // the outlet is today's visited PJP plan, report EC progress.
          {
            let title = 'Order tersimpan di server';
            let body = `DOC-${docId} tersimpan`;
            if (p.outletId != null) {
              const todayStr = new Date().toISOString().slice(0, 10);
              const plans = await db.select().from(schema.callPlans)
                .where(and(
                  eq(schema.callPlans.salesman, user.username),
                  eq(schema.callPlans.planDate, todayStr),
                  eq(schema.callPlans.isPjp, 1),
                ));
              const visitedPjp = plans.filter((pl: any) => pl.status === 'visited');
              if (visitedPjp.some((pl: any) => pl.outletId === Number(p.outletId))) {
                const myDocs = await db.select().from(schema.incentiveDocuments)
                  .where(eq(schema.incentiveDocuments.salesman, user.username));
                const ecOutlets = new Set(
                  visitedPjp
                    .filter((pl: any) => myDocs.some((d: any) => d.outletId === pl.outletId && String(d.createdAt ?? '').startsWith(todayStr)))
                    .map((pl: any) => pl.outletId),
                );
                title = `Effective Call ${ecOutlets.size}/${plans.length} PJP`;
              }
            }
            await notify(user.id, 'order', title, body, 'Orders');
          }
          results.push({ ...base, status: 'synced', serverId: docId });
        } else if (op.entity === 'document' && op.operation === 'update') {
          const p = op.payload ?? {};
          const docId = Number(p.id);
          const doc = await getDocument(docId);
          if (!doc) throw new Error(`Document ${docId} not found`);
          if (doc.status === 'Final') {
            await recordSyncOp(deviceId, user.id, 'update', 'document', op.payload, 'failed');
            results.push({ ...base, status: 'conflict', serverId: docId, error: 'Document is Final' });
            continue;
          }

          const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
          for (const field of ['salesman', 'product', 'period', 'periodEnd', 'wilayah', 'divisi', 'status']) {
            if (p[field] !== undefined) updates[field] = p[field];
          }
          if (p.nonPjp !== undefined) updates.nonPjp = p.nonPjp ? 1 : 0;
          if (p.photoUrl !== undefined) updates.photoUrl = p.photoUrl;
          if (p.kwitansi !== undefined) updates.kwitansi = JSON.stringify(p.kwitansi);
          if (p.orderLines !== undefined || p.discountTotal !== undefined || p.taxRate !== undefined) {
            const lines = Array.isArray(p.orderLines) ? p.orderLines
              : await db.select().from(schema.orderLines).where(eq(schema.orderLines.documentId, docId));
            if (lines.length > 0) {
              const totals = computeOrderTotals(lines as any[], p.discountTotal ?? doc.discountTotal, p.taxRate ?? doc.taxRate);
              if (totals.exceedsSubtotal) throw new Error('Diskon melebihi subtotal order');
              updates.subtotal = totals.subtotal;
              updates.discountTotal = totals.discountTotal;
              updates.taxRate = totals.taxRate;
              updates.taxTotal = totals.taxTotal;
              updates.grandTotal = totals.grandTotal;
            }
          }
          await db.update(schema.incentiveDocuments).set(updates)
            .where(eq(schema.incentiveDocuments.id, docId));
          await replaceOrderLines(docId, p.orderLines);

          await recordSyncOp(deviceId, user.id, 'update', 'document', op.payload, 'synced', op.id ? String(op.id) : undefined, docId);
          results.push({ ...base, status: 'synced', serverId: docId });
        } else if (op.entity === 'outlet' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!p.name || typeof p.latitude !== 'number' || typeof p.longitude !== 'number') {
            throw new Error('payload.name, payload.latitude, payload.longitude wajib');
          }
          const outletId = await insertReturningId(schema.outlets, {
            name: String(p.name).trim(),
            ownerName: p.ownerName ?? null,
            phone: p.phone ?? null,
            address: p.address ?? null,
            city: p.city ?? null,
            branchId: p.branchId != null ? Number(p.branchId) : null,
            creditLimit: p.creditLimit ?? null,
            latitude: p.latitude,
            longitude: p.longitude,
            isActive: 1,
          });
          await audit(user.id, 'outlet.create', 'outlet', outletId, null, { name: p.name });
          await recordSyncOp(deviceId, user.id, 'create', 'outlet', op.payload, 'synced', op.id ? String(op.id) : undefined, outletId);
          results.push({ ...base, status: 'synced', serverId: outletId });
        } else if (op.entity === 'payment' && op.operation === 'create') {
          const p = op.payload ?? {};
          const amount = Number(p.amount);
          if (p.outletId == null || !Number.isFinite(amount) || amount <= 0) {
            throw new Error('payload.outletId dan payload.amount (> 0) wajib');
          }
          if (p.method != null && !PAYMENT_METHODS.includes(p.method)) {
            throw new Error(`payload.method harus salah satu: ${PAYMENT_METHODS.join(', ')}`);
          }
          if (p.documentId != null) {
            const open = await documentOpenAmount(Number(p.documentId));
            if (open != null && amount > open) {
              // Conflict, not failure: retrying the same payload can never succeed.
              await recordSyncOp(deviceId, user.id, 'create', 'payment', op.payload, 'failed');
              results.push({ ...base, status: 'conflict', error: `amount melebihi sisa tagihan (${open})` });
              continue;
            }
          }
          const tendersJson = Array.isArray(p.tenders) && p.tenders.length
            ? JSON.stringify(p.tenders.map((t: any) => ({
                method: String(t?.method ?? ''),
                amount: Number(t?.amount ?? 0),
                reference: t?.reference ?? null,
              })))
            : null;
          const paymentId = await insertReturningId(schema.payments, {
            outletId: Number(p.outletId),
            documentId: p.documentId != null ? Number(p.documentId) : null,
            amount,
            method: tendersJson && p.tenders.length > 1 ? 'Multi' : (p.method ?? null),
            tenders: tendersJson,
            reference: p.reference ?? null,
            dueDate: p.dueDate ?? null,
            materai: p.materai != null ? Number(p.materai) : null,
            proofUrl: p.proofUrl ?? null,
            note: p.note ?? null,
            createdById: user.id,
          });
          await audit(user.id, 'payment.create', 'payment', paymentId, null, {
            outletId: p.outletId, amount,
          });
          await recordSyncOp(deviceId, user.id, 'create', 'payment', op.payload, 'synced', op.id ? String(op.id) : undefined, paymentId);
          results.push({ ...base, status: 'synced', serverId: paymentId });
        } else if (op.entity === 'checkin' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (typeof p.latitude !== 'number' || typeof p.longitude !== 'number') {
            throw new Error('payload.latitude dan payload.longitude wajib (angka)');
          }
          await recordLocationPoint(
            { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy ?? null },
            {
              salesman: user.username,
              positionId: user.positionId ?? null,
              outletId: p.outletId ?? null,
              source: 'checkin',
              label: p.label ?? 'Check-in GPS',
            },
          );
          await recordSyncOp(deviceId, user.id, 'create', 'checkin', op.payload, 'synced', op.id ? String(op.id) : undefined);
          results.push({ ...base, status: 'synced' });
        } else if (op.entity === 'time_session' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!p.id || !p.type || typeof p.startedAt !== 'number' || typeof p.durationMs !== 'number') {
            throw new Error('payload.id, payload.type, payload.startedAt, payload.durationMs wajib');
          }
          const sessionDate = String(p.date || new Date(Number(p.startedAt)).toISOString().slice(0, 10));
          const row = {
            userId: user.id,
            salesman: user.username,
            type: String(p.type),
            outletId: p.outletId != null ? Number(p.outletId) : null,
            outletName: p.outletName ?? null,
            sessionDate,
            startedAt: Number(p.startedAt),
            endedAt: p.endedAt != null ? Number(p.endedAt) : null,
            durationMs: Math.max(0, Math.round(Number(p.durationMs))),
          };
          // Upsert by client id: replays (app restarts re-queue unsynced rows) are harmless.
          const existing = await db.select().from(schema.timeSessions)
            .where(eq(schema.timeSessions.id, String(p.id))).limit(1);
          if (existing.length > 0) {
            await db.update(schema.timeSessions)
              .set({ endedAt: row.endedAt, durationMs: row.durationMs })
              .where(eq(schema.timeSessions.id, String(p.id)));
          } else {
            await db.insert(schema.timeSessions).values({ id: String(p.id), ...row });
          }
          // Notify when a segment closes (new closed row, or an open row
          // being ended by this replay) — never twice for the same segment.
          const justClosed = row.endedAt != null && (!existing[0] || existing[0].endedAt == null);
          if (justClosed) {
            if (row.type === 'visit') {
              await notify(user.id, 'visit', 'Kunjungan selesai', `${row.outletName ?? 'Outlet'} • ${fmtDurationMs(row.durationMs)}`, 'ActivityProgress');
            } else if (row.type === 'travel' && row.durationMs >= 600_000) {
              await notify(user.id, 'travel', 'Perjalanan selesai', fmtDurationMs(row.durationMs), 'ActivityProgress');
            } else if (row.type === 'break') {
              await notify(user.id, 'break', 'Istirahat selesai', fmtDurationMs(row.durationMs), 'ActivityProgress');
            }
          }
          await recordSyncOp(deviceId, user.id, 'create', 'time_session', op.payload, 'synced', op.id ? String(op.id) : undefined);
          results.push({ ...base, status: 'synced' });
        } else if (op.entity === 'approval' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!APPROVAL_TYPES.includes(p.type)) {
            throw new Error(`payload.type harus salah satu: ${APPROVAL_TYPES.join(', ')}`);
          }
          const approvalId = await insertReturningId(schema.approvalRequests, {
            type: p.type,
            payload: JSON.stringify(p.payload ?? {}),
            requestedById: user.id,
            requestedBy: user.username,
            note: p.note ?? null,
          });
          await recordSyncOp(deviceId, user.id, 'create', 'approval', op.payload, 'synced', op.id ? String(op.id) : undefined, approvalId);
          results.push({ ...base, status: 'synced', serverId: approvalId });
        } else if (op.entity === 'return' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!p.reason) throw new Error('payload.reason wajib');
          const amount = Number(p.amount ?? 0);
          if (!Number.isFinite(amount) || amount < 0) throw new Error('payload.amount harus angka >= 0');
          const returnId = await insertReturningId(schema.returnsTable, {
            outletId: p.outletId != null ? Number(p.outletId) : null,
            outletName: p.outletName ?? null,
            documentId: p.documentId != null ? Number(p.documentId) : null,
            salesman: p.salesman ?? user.username,
            product: p.product ?? null,
            reason: p.reason,
            amount,
            note: p.note ?? null,
            createdById: user.id,
          });
          await recordSyncOp(deviceId, user.id, 'create', 'return', op.payload, 'synced', op.id ? String(op.id) : undefined, returnId);
          results.push({ ...base, status: 'synced', serverId: returnId });
        } else if (op.entity === 'outlet_stock' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (p.outletId == null || p.productId == null || !Number.isFinite(Number(p.qty))) {
            throw new Error('payload.outletId, payload.productId, payload.qty wajib');
          }
          const outletId = Number(p.outletId);
          const productId = Number(p.productId);
          const qty = Math.max(0, Math.round(Number(p.qty)));
          const now = new Date().toISOString();
          const existing = await db.select().from(schema.outletStocks)
            .where(and(eq(schema.outletStocks.outletId, outletId), eq(schema.outletStocks.productId, productId)))
            .limit(1);
          let stockId: number;
          if (existing[0]) {
            stockId = existing[0].id;
            await db.update(schema.outletStocks)
              .set({ qty, productName: p.productName ?? existing[0].productName, updatedById: user.id, updatedAt: now })
              .where(eq(schema.outletStocks.id, stockId));
          } else {
            stockId = await insertReturningId(schema.outletStocks, {
              outletId, productId, productName: p.productName ?? null, qty, updatedById: user.id, updatedAt: now,
            });
          }
          await recordSyncOp(deviceId, user.id, 'create', 'outlet_stock', op.payload, 'synced', op.id ? String(op.id) : undefined, stockId);
          results.push({ ...base, status: 'synced', serverId: stockId });
        } else if (op.entity === 'call_plan' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!p.planDate || p.outletId == null) throw new Error('payload.planDate dan payload.outletId wajib');
          const salesman = p.salesman ?? user.username;
          const existing = await db.select().from(schema.callPlans)
            .where(and(
              eq(schema.callPlans.salesman, salesman),
              eq(schema.callPlans.planDate, p.planDate),
              eq(schema.callPlans.outletId, Number(p.outletId)),
            )).limit(1);
          const planId = existing[0]?.id ?? await insertReturningId(schema.callPlans, {
            salesman,
            planDate: p.planDate,
            outletId: Number(p.outletId),
            outletName: p.outletName ?? null,
            isPjp: p.isPjp === false ? 0 : 1,
            createdById: user.id,
          });
          await upsertRouteAssignment(salesman, Number(p.outletId), p.outletName ?? null, p.isPjp === false ? 0 : 1, user.id);
          await recordSyncOp(deviceId, user.id, 'create', 'call_plan', op.payload, 'synced', op.id ? String(op.id) : undefined, planId);
          results.push({ ...base, status: 'synced', serverId: planId });
        } else if (op.entity === 'visit_merch' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (p.outletId == null) throw new Error('payload.outletId wajib');
          const merchId = await insertReturningId(schema.visitMerch, {
            salesman: user.username,
            outletId: Number(p.outletId),
            outletName: p.outletName ?? null,
            callPlanId: p.callPlanId != null ? Number(p.callPlanId) : null,
            photoUrl: p.photoUrl ?? null,
            posmInstalled: p.posmInstalled ?? null,
            competitorActivity: p.competitorActivity ?? null,
            competitorNote: p.competitorNote ?? null,
            createdById: user.id,
          });
          await recordSyncOp(deviceId, user.id, 'create', 'visit_merch', op.payload, 'synced', op.id ? String(op.id) : undefined, merchId);
          results.push({ ...base, status: 'synced', serverId: merchId });
        } else if (op.entity === 'day_close' && op.operation === 'create') {
          const p = op.payload ?? {};
          const date = String(p.date || new Date().toISOString().slice(0, 10));
          const digest = await buildSupervisorDigest(date);
          const mine = digest.rows.find((r: any) => r.salesman === user.username);
          const body = mine
            ? `${user.username}: EC ${mine.ec}/${mine.pjp} PJP • ${mine.visited}/${mine.planned} visited • koleksi Rp${mine.collection.toLocaleString('id-ID')}`
            : `${user.username} menutup hari`;
          const approvers = await db.select().from(schema.users);
          for (const approver of approvers) {
            if (hasRole(approver, APPROVAL_ROLES) && approver.id !== user.id) {
              await notify(approver.id, 'digest', `Digest akhir hari ${date}`, body, 'Inbox');
            }
          }
          await recordSyncOp(deviceId, user.id, 'create', 'day_close', op.payload, 'synced', op.id ? String(op.id) : undefined);
          results.push({ ...base, status: 'synced' });
        } else {
          throw new Error(`Unsupported entity/operation: ${String(op.entity)}/${String(op.operation)}`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const operation: 'create' | 'update' | 'delete'
          = op.operation === 'update' ? 'update' : op.operation === 'delete' ? 'delete' : 'create';
        await recordSyncOp(deviceId, user.id, operation, String(op.entity ?? 'unknown'), op.payload, 'failed');
        results.push({ ...base, status: 'failed', error: message });
      }
    }

    const synced = results.filter((r) => r.status === 'synced').length;
    await audit(user.id, 'sync.batch', 'sync', deviceId, null, { total: results.length, synced });

    return { results, synced };
  })

  // ============ Seed ============
  .post('/api/seed', async ({ set, request }) => {
    // In production, seed requires a superadmin session — except on a fresh
    // install (empty users table), where the first superadmin is bootstrapped
    // from SUPERADMIN_PASSWORD. Once any user exists, the exception closes.
    if (IS_PROD) {
      const user = await getSessionUser(request);
      if (!user) {
        const existingUsers = await db.select().from(schema.users).limit(1);
        if (existingUsers.length > 0) return unauthorized(set);
      } else if (!hasRole(user, ADMIN_ROLES)) {
        return forbidden(set);
      }
    }

    const existing = await db.select().from(schema.users).limit(1);
    if (existing.length > 0) {
      set.status = 409;
      return { error: { code: 'CONFLICT', message: 'Database already seeded' } };
    }

    const password = process.env.SUPERADMIN_PASSWORD || (IS_PROD ? null : 'super123');
    if (!password) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'SUPERADMIN_PASSWORD env var is required' } };
    }

    await db.insert(schema.users).values({
      username: 'super',
      passwordHash: hashPassword(password),
      role: 'superadmin',
      active: true,
    });

    await db.insert(schema.documentFormats).values({ name: 'Default', version: '1', active: 1 });
    await db.insert(schema.documentFormats).values({ name: 'Sales', version: '1', active: 1 });
    await db.insert(schema.documentFormats).values({ name: 'SPV', version: '1', active: 1 });

    await db.insert(schema.divisions).values({ name: 'General Trade', code: 'GT', isActive: 1 });
    await db.insert(schema.divisions).values({ name: 'Modern Trade', code: 'MT', isActive: 1 });
    await db.insert(schema.regions).values({ name: 'Kalimantan Selatan', isActive: 1 });
    await db.insert(schema.branches).values({
      name: 'Cabang Banjarmasin', code: 'BJM01', city: 'Banjarmasin', regionId: 1,
      latitude: -3.3186, longitude: 114.5944, isActive: 1,
    });
    await db.insert(schema.principals).values({ name: 'PT Sinar FMCG', code: 'SF', divisionId: 1, isActive: 1 });
    await db.insert(schema.brands).values({
      principalId: 1, name: 'Brand A',
      priceKarton: 85000, priceBox: 32000, pricePcs: 4000,
      promo: 'Discount Gaji 5% s.d. 15 Des',
      isActive: 1,
    });
    await db.insert(schema.brands).values({
      principalId: 1, name: 'Brand B',
      priceKarton: 72000, priceBox: 27000, pricePcs: 3500,
      promo: null,
      isActive: 1,
    });

    // Fixed outlet locations (visit-map anchors around Cabang Banjarmasin)
    await db.insert(schema.outlets).values({ name: 'Toko Sumber Rejeki', ownerName: 'H. Rahmat', phone: '0812-3456-7890', address: 'Jl. Ahmad Yani KM 4.5', city: 'Banjarmasin', branchId: 1, creditLimit: 20_000_000, latitude: -3.3162, longitude: 114.5918 });
    await db.insert(schema.outlets).values({ name: 'Minimarket Berkah Jaya', ownerName: 'Ibu Siti', phone: '0813-1111-2222', address: 'Jl. Lambung Mangkurat', city: 'Banjarmasin', branchId: 1, creditLimit: 15_000_000, latitude: -3.3220, longitude: 114.5860 });
    await db.insert(schema.outlets).values({ name: 'Warung Sinar Martapura', ownerName: 'Pak Darto', phone: '0852-9999-8888', address: 'Jl. Veteran', city: 'Martapura', branchId: 1, creditLimit: 8_000_000, latitude: -3.3290, longitude: 114.8500 });

    await db.insert(schema.positions).values({ name: 'BUDI', positionType: 'BM', branchId: 1, active: 1 });
    await db.insert(schema.positions).values({ name: 'BUDO', positionType: 'SPV', parentPositionId: 1, branchId: 1, active: 1 });
    await db.insert(schema.positions).values({ name: 'SARI', positionType: 'SALES', parentPositionId: 2, branchId: 1, active: 1 });

    await audit(0, 'db.seed', 'system', 'seed');
    return { success: true, message: 'Seed complete' };
  });
