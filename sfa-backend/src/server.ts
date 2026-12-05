// SFA Return — Elysia.js Backend Server
import Elysia from 'elysia';
import { cors } from '@elysiajs/cors';
import { db, schema } from './db';
import { hashPassword, verifyPassword, createToken, hashToken } from './auth';
import { eq, and, desc, asc, like, sql } from 'drizzle-orm';

const PORT = Number(process.env.PORT || 3001);

const app = new Elysia()
  .use(cors({ origin: true, credentials: true }))
  .onBeforeHandle(({ request, set }) => {
    // Health check tanpa auth
    const url = new URL(request.url);
    if (url.pathname === '/api/health') return;
    // Auth untuk semua /api/* kecuali /api/auth/login dan /api/seed
    if (url.pathname.startsWith('/api/auth/login')) return;
    if (url.pathname.startsWith('/api/health')) return;
    if (url.pathname.startsWith('/api/auth')) return;
    if (url.pathname.startsWith('/api/seed')) return;

    // Cek session token dari cookie atau header
    const cookieHeader = request.headers.get('cookie') || '';
    const tokenMatch = cookieHeader.match(/session_token=([^;]+)/);
    const bearer = request.headers.get('authorization')?.split(' ')[1];
    const token = tokenMatch?.[1] || bearer;

    if (!token) {
      set.status = 401;
      return { error: { code: 'AUTH_MISSING', message: 'Authentication required' } };
    }

    const tokenHash = hashToken(token);
    const session = db.select().from(schema.sessions)
      .where(and(eq(schema.sessions.tokenHash, tokenHash)))
      .get();

    if (!session) {
      set.status = 401;
      return { error: { code: 'AUTH_INVALID', message: 'Invalid or expired session' } };
    }

    const user = db.select().from(schema.users)
      .where(eq(schema.users.id, session.userId))
      .get();

    if (!user || !user.active) {
      set.status = 401;
      return { error: { code: 'AUTH_INVALID', message: 'User inactive' } };
    }
  })

  // ============ Health ============
  .get('/api/health', () => ({
    status: 'ok',
    service: 'sfa-return-backend',
    timestamp: new Date().toISOString(),
  }))

  // ============ Auth ============
  .post('/api/auth/login', async ({ body, set, cookie }) => {
    const { username, password } = body as { username: string; password: string };
    if (!username || !password) {
      set.status = 400;
      return { error: { code: 'VALIDATION_ERROR', message: 'Username dan password wajib diisi' } };
    }

    const user = db.select().from(schema.users)
      .where(eq(schema.users.username, username.toLowerCase()))
      .get();

    if (!user || !user.active || !verifyPassword(password, user.passwordHash)) {
      set.status = 401;
      return { error: { code: 'AUTH_INVALID', message: 'Invalid credentials' } };
    }

    const { token, tokenHash, expiresAt } = createToken();
    db.insert(schema.sessions).values({ tokenHash, userId: user.id, expiresAt }).run();

    // Set cookie
    set.headers['Set-Cookie'] = `session_token=${token}; HttpOnly; Path=/; Max-Age=86400; SameSite=Lax`;

    // Get user branches
    const branches = db.select().from(schema.userBranches)
      .where(eq(schema.userBranches.userId, user.id)).all();

    return {
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        salesCode: user.salesCode,
        positionId: user.positionId,
        branchIds: branches.map((b: any) => b.branchId),
      },
    };
  })

  .post('/api/auth/logout', ({ set }) => {
    set.headers['Set-Cookie'] = 'session_token=; HttpOnly; Path=/; Max-Age=0';
    return { success: true };
  })

  .get('/api/auth/me', ({ request, set }) => {
    const cookieHeader = request.headers.get('cookie') || '';
    const tokenMatch = cookieHeader.match(/session_token=([^;]+)/);
    const token = tokenMatch?.[1];
    if (!token) {
      set.status = 401;
      return { error: { code: 'AUTH_INVALID', message: 'Not authenticated' } };
    }

    const tokenHash = hashToken(token);
    const session = db.select().from(schema.sessions)
      .where(eq(schema.sessions.tokenHash, tokenHash)).get();

    if (!session) {
      set.status = 401;
      return { error: { code: 'AUTH_INVALID', message: 'Session expired' } };
    }

    const user = db.select().from(schema.users)
      .where(eq(schema.users.id, session.userId)).get();

    if (!user) {
      set.status = 401;
      return { error: { code: 'AUTH_INVALID', message: 'User not found' } };
    }

    const branches = db.select().from(schema.userBranches)
      .where(eq(schema.userBranches.userId, user.id)).all();

    return {
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        salesCode: user.salesCode,
        positionId: user.positionId,
        branchIds: branches.map((b: any) => b.branchId),
      },
    };
  })

  // ============ Documents ============
  .get('/api/documents', ({ request, set }) => {
    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get('limit') || 500), 500);
    const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);

    const docs = db.select().from(schema.incentiveDocuments)
      .orderBy(desc(schema.incentiveDocuments.updatedAt))
      .limit(limit).offset(offset).all();

    const total = db.select({ count: sql<number>`count(*)` })
      .from(schema.incentiveDocuments).get();

    return { documents: docs, total: total?.count || 0 };
  })

  .get('/api/documents/:id', ({ params, set }) => {
    const doc = db.select().from(schema.incentiveDocuments)
      .where(eq(schema.incentiveDocuments.id, Number(params.id))).get();

    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }

    const golongan = db.select().from(schema.golonganRows)
      .where(eq(schema.golonganRows.documentId, doc.id))
      .orderBy(asc(schema.golonganRows.sortOrder)).all();

    const criteria = db.select().from(schema.documentCriteriaRows)
      .where(eq(schema.documentCriteriaRows.documentId, doc.id))
      .orderBy(asc(schema.documentCriteriaRows.sortOrder)).all();

    return {
      document: {
        ...doc,
        kwitansi: doc.kwitansi ? JSON.parse(doc.kwitansi) : null,
        golonganRows: golongan,
        criteriaRows: criteria,
      },
    };
  })

  .post('/api/documents', ({ body, set }) => {
    const input = body as any;
    if (!input.period || !input.formatId) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'period dan format_id wajib' } };
    }

    const result = db.insert(schema.incentiveDocuments).values({
      ownerId: input.ownerId || 1,
      formatId: input.formatId,
      divisionId: input.divisionId,
      salesman: input.salesman,
      product: input.product,
      period: input.period,
      periodEnd: input.periodEnd,
      docKind: input.docKind || 'sales',
      positionId: input.positionId,
      status: 'Draft',
      wilayah: input.wilayah,
      insentifTotal: input.insentifTotal,
      kwitansi: input.kwitansi ? JSON.stringify(input.kwitansi) : null,
      divisi: input.divisi,
    }).run();

    const docId = Number(result.lastInsertRowid);

    // Insert criteria snapshot
    if (Array.isArray(input.golonganRows)) {
      for (let i = 0; i < input.golonganRows.length; i++) {
        const row = input.golonganRows[i];
        db.insert(schema.golonganRows).values({
          documentId: docId,
          label: row.label,
          principalId: row.principalId,
          brandId: row.brandId,
          target: row.target,
          achievement: row.achievement,
          sortOrder: i,
          isGroup: row.isGroup ? 1 : 0,
        }).run();
      }
    }

    const doc = db.select().from(schema.incentiveDocuments)
      .where(eq(schema.incentiveDocuments.id, docId)).get();

    set.status = 201;
    return { document: doc };
  })

  .patch('/api/documents/:id', ({ params, body, set }) => {
    const id = Number(params.id);
    const input = body as any;

    const updates: any = { updatedAt: new Date().toISOString() };
    for (const field of ['salesman', 'product', 'period', 'periodEnd', 'wilayah', 'divisi']) {
      if (input[field] !== undefined) updates[field] = input[field];
    }
    if (input.insentifTotal !== undefined) updates.insentifTotal = input.insentifTotal;
    if (input.kwitansi !== undefined) updates.kwitansi = JSON.stringify(input.kwitansi);
    if (input.status !== undefined) updates.status = input.status;

    db.update(schema.incentiveDocuments).set(updates)
      .where(eq(schema.incentiveDocuments.id, id)).run();

    const doc = db.select().from(schema.incentiveDocuments)
      .where(eq(schema.incentiveDocuments.id, id)).get();

    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }

    return { document: doc };
  })

  .post('/api/documents/:id/finalize', ({ params, set }) => {
    const id = Number(params.id);
    const doc = db.select().from(schema.incentiveDocuments)
      .where(eq(schema.incentiveDocuments.id, id)).get();

    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }
    if (doc.status === 'Final') {
      set.status = 409;
      return { error: { code: 'DOCUMENT_LOCKED', message: 'Already Final' } };
    }

    db.update(schema.incentiveDocuments)
      .set({ status: 'Final', updatedAt: new Date().toISOString() })
      .where(eq(schema.incentiveDocuments.id, id)).run();

    return { document: db.select().from(schema.incentiveDocuments).where(eq(schema.incentiveDocuments.id, id)).get() };
  })

  .delete('/api/documents/:id', ({ params, set }) => {
    const id = Number(params.id);
    const doc = db.select().from(schema.incentiveDocuments)
      .where(eq(schema.incentiveDocuments.id, id)).get();

    if (!doc) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Document not found' } };
    }
    if (doc.status !== 'Draft') {
      set.status = 409;
      return { error: { code: 'DOCUMENT_LOCKED', message: 'Only Draft can be deleted' } };
    }

    db.delete(schema.golonganRows).where(eq(schema.golonganRows.documentId, id)).run();
    db.delete(schema.documentCriteriaRows).where(eq(schema.documentCriteriaRows.documentId, id)).run();
    db.delete(schema.incentiveDocuments).where(eq(schema.incentiveDocuments.id, id)).run();

    return { success: true };
  })

  // ============ Master Data ============
  .get('/api/master-data', () => {
    const divisions = db.select().from(schema.divisions).orderBy(asc(schema.divisions.name)).all();
    const principals = db.select().from(schema.principals).orderBy(asc(schema.principals.name)).all();
    const brands = db.select().from(schema.brands).orderBy(asc(schema.brands.name)).all();
    const regions = db.select().from(schema.regions).orderBy(asc(schema.regions.name)).all();
    const branches = db.select().from(schema.branches).orderBy(asc(schema.branches.name)).all();
    return { divisions, principals, brands, regions, branches };
  })

  .get('/api/positions', () => {
    const positions = db.select().from(schema.positions).orderBy(asc(schema.positions.name)).all();
    return { positions };
  })

  .get('/api/criteria-definitions', () => {
    const criteria = db.select().from(schema.criteriaDefinitions)
      .where(eq(schema.criteriaDefinitions.active, 1))
      .orderBy(asc(schema.criteriaDefinitions.sortOrder)).all();
    return { criteria };
  })

  .get('/api/users', () => {
    const users = db.select().from(schema.users).all();
    return { users: users.map((u: any) => ({ ...u, passwordHash: undefined })) };
  })

  // ============ Sync Queue (mobile offline) ============
  .post('/api/sync/batch', ({ body, set }) => {
    const { operations } = body as { operations: any[] };
    if (!Array.isArray(operations) || operations.length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'operations array required' } };
    }

    const results = [];
    for (const op of operations) {
      try {
        // Process each operation
        results.push({ id: op.id, status: 'synced', entity: op.entity });
      } catch (err: any) {
        results.push({ id: op.id, status: 'failed', error: err.message });
      }
    }

    return { results, synced: results.filter((r) => r.status === 'synced').length };
  })

  // ============ Seed ============
  .post('/api/seed', async ({ set }) => {
    // Seed superadmin
    const existing = db.select().from(schema.users).limit(1).get();
    if (existing) {
      set.status = 409;
      return { error: { code: 'CONFLICT', message: 'Database already seeded' } };
    }

    const passwordHash = hashPassword(process.env.SUPERADMIN_PASSWORD || 'super123');
    db.insert(schema.users).values({
      username: 'super',
      passwordHash,
      role: 'superadmin',
      active: true,
    }).run();

    // Seed document formats
    db.insert(schema.documentFormats).values({ name: 'Default', version: '1', active: 1 }).run();
    db.insert(schema.documentFormats).values({ name: 'Sales', version: '1', active: 1 }).run();
    db.insert(schema.documentFormats).values({ name: 'SPV', version: '1', active: 1 }).run();

    // Seed criteria
    const criteriaLabels = [
      ['EFFECTIVE CALLS', 'calls', 1],
      ['ITEM / FAKTOR', 'items', 2],
      ['LANGGANAN TRANSAKSI', 'transactions', 3],
      ['TOTAL OMZET', 'Rp', 4],
      ['GOLONGAN PRODUK', 'products', 5],
      ['GOL YG GUGUR KURANG DARI 50%', 'count', 6],
      ['CALL COMPLIANCE', '%', 7],
    ];
    for (const [label, unit, order] of criteriaLabels) {
      db.insert(schema.criteriaDefinitions).values({
        label, targetUnit: unit, sortOrder: order, active: 1,
      }).run();
    }

    // Seed sample master data
    db.insert(schema.divisions).values({ name: 'General Trade', code: 'GT', isActive: 1 }).run();
    db.insert(schema.divisions).values({ name: 'Modern Trade', code: 'MT', isActive: 1 }).run();
    db.insert(schema.regions).values({ name: 'Kalimantan Selatan', isActive: 1 }).run();
    db.insert(schema.branches).values({
      name: 'Cabang Banjarmasin', code: 'BJM01', city: 'Banjarmasin', regionId: 1, isActive: 1,
    }).run();
    db.insert(schema.principals).values({ name: 'PT Sinar FMCG', code: 'SF', divisionId: 1, isActive: 1 }).run();
    db.insert(schema.brands).values({ principalId: 1, name: 'Brand A', isActive: 1 }).run();

    // Seed positions
    db.insert(schema.positions).values({ name: 'BUDI', positionType: 'BM', branchId: 1, active: 1 }).run();
    db.insert(schema.positions).values({ name: 'BUDO', positionType: 'SPV', parentPositionId: 1, branchId: 1, active: 1 }).run();
    db.insert(schema.positions).values({ name: 'SARI', positionType: 'SALES', parentPositionId: 2, branchId: 1, active: 1 }).run();

    return { success: true, message: 'Seed complete. Login: super / super123' };
  })

  .listen(PORT);

console.log(`SFA Return Backend listening on http://localhost:${PORT}`);
console.log(`Health: http://localhost:${PORT}/api/health`);
