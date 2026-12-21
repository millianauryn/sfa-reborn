// SFA Return — API tests (in-memory SQLite, no network)
import { test, expect, beforeAll } from 'bun:test';
import { eq } from 'drizzle-orm';

// Must be set before src/db is imported (dynamic import below happens after this line).
process.env.DATABASE_PATH = ':memory:';
process.env.NODE_ENV = 'test';

let app: any;
let db: any;
let schema: any;
let hashPassword: (p: string) => string;
let hashToken: (t: string) => string;

async function call(method: string, path: string, opts: { token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const init: RequestInit = { method, headers };
  if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  const res: Response = await app.handle(new Request(`http://localhost${path}`, init));
  const json: any = await res.json().catch(() => null);
  return { status: res.status, json };
}

let superToken: string;
let trackerPosId = 0;
let trackerToken = '';

beforeAll(async () => {
  ({ app } = await import('../src/app'));
  ({ db, schema } = await import('../src/db'));
  ({ hashPassword, hashToken } = await import('../src/auth'));

  await call('POST', '/api/seed');
  const login = await call('POST', '/api/auth/login', { body: { username: 'super', password: 'super123' } });
  superToken = login.json.token;
  expect(login.status).toBe(200);
});

// ============ Auth ============

test('health is public', async () => {
  const res = await call('GET', '/api/health');
  expect(res.status).toBe(200);
  expect(res.json.status).toBe('ok');
});

test('documents require auth', async () => {
  const res = await call('GET', '/api/documents');
  expect(res.status).toBe(401);
});

test('wrong password is rejected and audited', async () => {
  const res = await call('POST', '/api/auth/login', { body: { username: 'super', password: 'nope' } });
  expect(res.status).toBe(401);
  const fail = db.select().from(schema.auditLogs)
    .where(eq(schema.auditLogs.action, 'auth.login.failed')).all();
  expect(fail.length).toBeGreaterThanOrEqual(1);
});

test('login returns user and token; /api/auth/me works with Bearer', async () => {
  const res = await call('POST', '/api/auth/login', { body: { username: 'super', password: 'super123' } });
  expect(res.status).toBe(200);
  expect(res.json.user.username).toBe('super');
  expect(res.json.user.role).toBe('superadmin');
  expect(typeof res.json.token).toBe('string');

  const me = await call('GET', '/api/auth/me', { token: res.json.token });
  expect(me.status).toBe(200);
  expect(me.json.user.username).toBe('super');
});

test('login is rate limited after repeated failures', async () => {
  for (let i = 0; i < 5; i++) {
    const res = await call('POST', '/api/auth/login', { body: { username: 'ratelimit1', password: 'wrong' } });
    expect(res.status).toBe(401);
  }
  const blocked = await call('POST', '/api/auth/login', { body: { username: 'ratelimit1', password: 'wrong' } });
  expect(blocked.status).toBe(429);
  expect(blocked.json.error.code).toBe('RATE_LIMITED');
  // Trailing-space variant shares the bucket (MariaDB PAD SPACE would
  // authenticate it as the same user, so it must not get a fresh counter).
  const variant = await call('POST', '/api/auth/login', { body: { username: 'ratelimit1 ', password: 'wrong' } });
  expect(variant.status).toBe(429);
});

test('CORS allows only configured origins', async () => {
  const evil = await app.handle(new Request('http://localhost/api/health', {
    headers: { Origin: 'https://evil.example' },
  }));
  expect(evil.headers.get('access-control-allow-origin')).toBeNull();

  const allowed = await app.handle(new Request('http://localhost/api/health', {
    headers: { Origin: 'http://localhost:5174' },
  }));
  expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:5174');
});

test('login cookie carries Secure flag in production', async () => {
  process.env.NODE_ENV = 'production';
  try {
    const res = await app.handle(new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'super', password: 'super123' }),
    }));
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie') ?? '').toContain('Secure');
  } finally {
    process.env.NODE_ENV = 'test';
  }
});

test('expired session is rejected and purged', async () => {
  const token = 'expired-token-for-test';
  db.insert(schema.sessions).values({
    tokenHash: hashToken(token),
    userId: 1,
    expiresAt: new Date(Date.now() - 60_000).toISOString(),
  }).run();

  const me = await call('GET', '/api/auth/me', { token });
  expect(me.status).toBe(401);

  const leftover = db.select().from(schema.sessions)
    .where(eq(schema.sessions.tokenHash, hashToken(token))).all();
  expect(leftover.length).toBe(0);
});

test('logout invalidates the session server-side', async () => {
  const login = await call('POST', '/api/auth/login', { body: { username: 'super', password: 'super123' } });
  const token: string = login.json.token;

  const out = await call('POST', '/api/auth/logout', { token });
  expect(out.status).toBe(200);

  const me = await call('GET', '/api/auth/me', { token });
  expect(me.status).toBe(401);
});

// ============ Roles ============

test('observer is read-only', async () => {
  db.insert(schema.users).values({
    username: 'observer1',
    passwordHash: hashPassword('obs123'),
    role: 'observer',
    active: true,
  }).run();
  const login = await call('POST', '/api/auth/login', { body: { username: 'observer1', password: 'obs123' } });
  const obsToken: string = login.json.token;

  const create = await call('POST', '/api/documents', {
    token: obsToken,
    body: { period: '2026-12', formatId: 1 },
  });
  expect(create.status).toBe(403);

  const users = await call('GET', '/api/users', { token: obsToken });
  expect(users.status).toBe(403);

  const list = await call('GET', '/api/documents', { token: obsToken });
  expect(list.status).toBe(200);
});

test('users list is superadmin-only', async () => {
  const res = await call('GET', '/api/users', { token: superToken });
  expect(res.status).toBe(200);
  expect(res.json.users.length).toBeGreaterThanOrEqual(1);
  expect(res.json.users.every((u: any) => u.passwordHash === undefined)).toBe(true);
});

test('audit-logs: superadmin reads, observer forbidden', async () => {
  const res = await call('GET', '/api/audit-logs', { token: superToken });
  expect(res.status).toBe(200);
  expect(res.json.total).toBeGreaterThanOrEqual(1);
  expect(res.json.logs[0].action).toBeTruthy();

  const obsLogin = await call('POST', '/api/auth/login', {
    body: { username: 'observer1', password: 'obs123' },
  });
  const obs = await call('GET', '/api/audit-logs', { token: obsLogin.json.token });
  expect(obs.status).toBe(403);
});

test('sync/queue: empty queue returns zero pending', async () => {
  const res = await call('GET', '/api/sync/queue', { token: superToken });
  expect(res.status).toBe(200);
  expect(res.json.pending).toBe(0);
  expect(Array.isArray(res.json.queue)).toBe(true);
});

// ============ Documents ============

let docId: number;

test('create document persists golongan AND criteria rows, and is audited', async () => {
  const res = await call('POST', '/api/documents', {
    token: superToken,
    body: {
      period: '2026-12',
      formatId: 1,
      salesman: 'SARI',
      golonganRows: [
        { label: 'Gol A', target: 100, achievement: 80 },
        { label: 'Gol B', target: 50, achievement: 60 },
      ],
      criteriaRows: [
        { criteriaId: 1, label: 'EFFECTIVE CALLS', targetValue: 50, achievementValue: 40 },
        { criteriaId: 4, label: 'TOTAL OMZET', targetValue: 1000000, achievementValue: 900000 },
      ],
    },
  });
  expect(res.status).toBe(201);
  docId = res.json.document.id;

  const detail = await call('GET', `/api/documents/${docId}`, { token: superToken });
  expect(detail.status).toBe(200);
  expect(detail.json.document.golonganRows.length).toBe(2);
  expect(detail.json.document.criteriaRows.length).toBe(2);
  expect(detail.json.document.criteriaRows[0].label).toBe('EFFECTIVE CALLS');

  const auditRow = db.select().from(schema.auditLogs)
    .where(eq(schema.auditLogs.action, 'document.create')).all();
  expect(auditRow.length).toBeGreaterThanOrEqual(1);
});

test('patch replaces child rows when provided', async () => {
  const res = await call('PATCH', `/api/documents/${docId}`, {
    token: superToken,
    body: {
      golonganRows: [{ label: 'Gol A (revised)', target: 120, achievement: 90 }],
      criteriaRows: [
        { criteriaId: 1, label: 'EFFECTIVE CALLS', targetValue: 60, achievementValue: 55 },
      ],
    },
  });
  expect(res.status).toBe(200);

  const detail = await call('GET', `/api/documents/${docId}`, { token: superToken });
  expect(detail.json.document.golonganRows.length).toBe(1);
  expect(detail.json.document.golonganRows[0].label).toBe('Gol A (revised)');
  expect(detail.json.document.criteriaRows.length).toBe(1);
});

test('finalize locks the document', async () => {
  const fin = await call('POST', `/api/documents/${docId}/finalize`, { token: superToken });
  expect(fin.status).toBe(200);
  expect(fin.json.document.status).toBe('Final');

  const patch = await call('PATCH', `/api/documents/${docId}`, {
    token: superToken,
    body: { salesman: 'CHANGED' },
  });
  expect(patch.status).toBe(409);

  const del = await call('DELETE', `/api/documents/${docId}`, { token: superToken });
  expect(del.status).toBe(409);
});

test('draft documents can be deleted', async () => {
  const create = await call('POST', '/api/documents', {
    token: superToken,
    body: { period: '2026-11', formatId: 1 },
  });
  const id = create.json.document.id;

  const del = await call('DELETE', `/api/documents/${id}`, { token: superToken });
  expect(del.status).toBe(200);

  const detail = await call('GET', `/api/documents/${id}`, { token: superToken });
  expect(detail.status).toBe(404);
});

// ============ Sync ============

test('sync/batch creates documents, records the queue, and returns per-op results', async () => {
  const res = await call('POST', '/api/sync/batch', {
    token: superToken,
    body: {
      deviceId: 'test-device',
      operations: [
        {
          id: 'op-1', entity: 'document', operation: 'create',
          payload: { period: '2026-10', formatId: 2, salesman: 'MOBILE',
            golonganRows: [{ label: 'Gol M', target: 10, achievement: 5 }] },
        },
      ],
    },
  });
  expect(res.status).toBe(200);
  expect(res.json.synced).toBe(1);
  expect(res.json.results[0].status).toBe('synced');
  expect(typeof res.json.results[0].serverId).toBe('number');

  const queued = db.select().from(schema.syncQueue)
    .where(eq(schema.syncQueue.deviceId, 'test-device')).all();
  expect(queued.length).toBe(1);
  expect(queued[0].status).toBe('synced');
});

test('sync/batch update on a Final document is a conflict', async () => {
  const res = await call('POST', '/api/sync/batch', {
    token: superToken,
    body: {
      deviceId: 'test-device',
      operations: [
        { id: 'op-f', entity: 'document', operation: 'update', payload: { id: docId, salesman: 'X' } },
      ],
    },
  });
  expect(res.status).toBe(200);
  expect(res.json.results[0].status).toBe('conflict');
});

test('sync/batch rejects unknown entities', async () => {
  const res = await call('POST', '/api/sync/batch', {
    token: superToken,
    body: {
      deviceId: 'test-device',
      operations: [{ id: 'op-2', entity: 'unicorn', operation: 'create', payload: {} }],
    },
  });
  expect(res.status).toBe(200);
  expect(res.json.results[0].status).toBe('failed');
});

test('sync/batch requires operations', async () => {
  const res = await call('POST', '/api/sync/batch', {
    token: superToken,
    body: { operations: [] },
  });
  expect(res.status).toBe(422);
});

test('sync/batch replaying the same op id does not duplicate the payment', async () => {
  const op = {
    id: 'idem-pay-1', entity: 'payment', operation: 'create',
    payload: { outletId: 1, amount: 250_000, method: 'Tunai' },
  };
  const first = await call('POST', '/api/sync/batch', {
    token: superToken, body: { deviceId: 'idem-test', operations: [op] },
  });
  expect(first.json.results[0].status).toBe('synced');

  const replay = await call('POST', '/api/sync/batch', {
    token: superToken, body: { deviceId: 'idem-test', operations: [op] },
  });
  expect(replay.json.results[0].status).toBe('synced');
  expect(replay.json.results[0].serverId).toBe(first.json.results[0].serverId);

  const dupes = db.select().from(schema.payments)
    .where(eq(schema.payments.amount, 250_000)).all();
  expect(dupes.length).toBe(1);
});

// ============ Time Sessions (geofence stopwatch) ============

test('sync/batch upserts time_session rows and time-sessions reporting aggregates them', async () => {
  const startedAt = Date.parse('2026-12-09T08:00:00+08:00');
  const payload = {
    id: 'ts-test-1', type: 'visit', outletId: 1, outletName: 'Toko Uji',
    startedAt, endedAt: startedAt + 120_000, durationMs: 120_000, date: '2026-12-09',
  };
  const res = await call('POST', '/api/sync/batch', {
    token: superToken,
    body: {
      deviceId: 'test-device',
      operations: [
        { id: 'op-ts-1', entity: 'time_session', operation: 'create', payload },
        // replay with a longer duration → upsert by id, no duplicate row
        { id: 'op-ts-2', entity: 'time_session', operation: 'create', payload: { ...payload, endedAt: startedAt + 300_000, durationMs: 300_000 } },
      ],
    },
  });
  expect(res.status).toBe(200);
  expect(res.json.synced).toBe(2);

  const rows = db.select().from(schema.timeSessions).all();
  expect(rows.length).toBe(1);
  expect(rows[0].durationMs).toBe(300_000);
  expect(rows[0].salesman).toBe('super');

  const get = await call('GET', '/api/tracking/time-sessions?date=2026-12-09', { token: superToken });
  expect(get.status).toBe(200);
  expect(get.json.totals.sessions).toBe(1);
  expect(get.json.totals.bySalesman[0].salesman).toBe('super');
  expect(get.json.totals.bySalesman[0].visit).toBe(300_000);
  expect(get.json.totals.byOutlet[0].outlet).toBe('Toko Uji');
  expect(get.json.totals.byOutlet[0].visitMs).toBe(300_000);

  // invalid payload → per-op failure, batch still succeeds
  const bad = await call('POST', '/api/sync/batch', {
    token: superToken,
    body: {
      deviceId: 'test-device',
      operations: [{ id: 'op-ts-3', entity: 'time_session', operation: 'create', payload: { type: 'visit' } }],
    },
  });
  expect(bad.json.results[0].status).toBe('failed');
});

// ============ Tracking (live map) ============

test('document GPS and check-ins feed /api/tracking with region/cabang filters', async () => {
  // Seed a branch + region + position so the position→branch→region resolution works
  // (ids 1 are taken by the boot seed, so these become 2)
  db.insert(schema.regions).values({ name: 'KSL Test', isActive: 1 }).run();
  db.insert(schema.branches).values({
    name: 'Cabang Test', code: 'TST01', city: 'Test', regionId: 2, isActive: 1,
  }).run();
  db.insert(schema.positions).values({ name: 'TRACKER', positionType: 'SALES', branchId: 2, active: 1 }).run();
  trackerPosId = Number(
    db.select().from(schema.positions)
      .where(eq(schema.positions.name, 'TRACKER')).get()?.id,
  );

  // A real tracker user: GPS attribution comes from the session, not the payload.
  // Usernames are stored/looked up lowercase (login lowercases input).
  db.insert(schema.users).values({
    username: 'tracker', passwordHash: hashPassword('track123'),
    role: 'officer', positionId: trackerPosId, active: true,
  }).run();
  const trackerLogin = await call('POST', '/api/auth/login', {
    body: { username: 'tracker', password: 'track123' },
  });
  expect(trackerLogin.status).toBe(200);
  trackerToken = trackerLogin.json.token;

  // 1) document create with GPS (source: order)
  const docBatch = await call('POST', '/api/sync/batch', {
    token: trackerToken,
    body: {
      deviceId: 'track-test',
      operations: [{
        id: 'trk-1', entity: 'document', operation: 'create',
        payload: {
          period: '2026-12', formatId: 1, salesman: 'TRACKER', positionId: trackerPosId,
          gps: { latitude: -3.3186, longitude: 114.5944, accuracy: 8 },
        },
      }],
    },
  });
  expect(docBatch.json.results[0].status).toBe('synced');

  // 2) explicit check-in (source: checkin)
  const checkinBatch = await call('POST', '/api/sync/batch', {
    token: trackerToken,
    body: {
      deviceId: 'track-test',
      operations: [{
        id: 'trk-2', entity: 'checkin', operation: 'create',
        payload: { latitude: -3.3190, longitude: 114.5950, accuracy: 12, salesman: 'TRACKER', positionId: trackerPosId, label: 'Outlet visit' },
      }],
    },
  });
  expect(checkinBatch.json.results[0].status).toBe('synced');

  // 3) unfiltered read returns both points with resolved names
  const all = await call('GET', '/api/tracking', { token: superToken });
  expect(all.status).toBe(200);
  expect(all.json.points.length).toBeGreaterThanOrEqual(2);
  const orderPoint = all.json.points.find((p: any) => p.source === 'order');
  expect(orderPoint.salesman).toBe('tracker');
  expect(orderPoint.branchName).toBe('Cabang Test');
  expect(orderPoint.regionName).toBe('KSL Test');
  expect(Math.abs(orderPoint.latitude + 3.3186)).toBeLessThan(0.0001);

  // 4) filters: by branch, by region, by salesman
  const byBranch = await call('GET', '/api/tracking?branch_id=2', { token: superToken });
  expect(byBranch.json.points.length).toBeGreaterThanOrEqual(2);
  const byRegion = await call('GET', '/api/tracking?region_id=2', { token: superToken });
  expect(byRegion.json.points.length).toBeGreaterThanOrEqual(2);
  const bySales = await call('GET', '/api/tracking?salesman=NOBODY', { token: superToken });
  expect(bySales.json.points.length).toBe(0);

  // 5) session wins over payload: super posting with salesman:'TRACKER' is recorded as super
  const spoof = await call('POST', '/api/sync/batch', {
    token: superToken,
    body: {
      deviceId: 'track-test',
      operations: [{
        id: 'trk-3', entity: 'checkin', operation: 'create',
        payload: { latitude: -3.3195, longitude: 114.5955, salesman: 'TRACKER', positionId: trackerPosId, label: 'Spoof attempt' },
      }],
    },
  });
  expect(spoof.json.results[0].status).toBe('synced');
  const asSuper = await call('GET', '/api/tracking?salesman=super', { token: superToken });
  const spoofed = asSuper.json.points.find((p: any) => p.label === 'Spoof attempt');
  expect(spoofed).toBeTruthy();
  // Position attribution is session-derived too: super has no position, so the
  // payload's positionId must not leak into branch/region resolution.
  expect(spoofed.positionId).toBeNull();
  expect(spoofed.branchName).toBeNull();
  const stillTracker = await call('GET', '/api/tracking?salesman=tracker', { token: superToken });
  expect(stillTracker.json.points.some((p: any) => p.label === 'Spoof attempt')).toBe(false);

  // 6) tracking requires auth
  const unauth = await call('GET', '/api/tracking');
  expect(unauth.status).toBe(401);
});

test('outlets: fixed locations + visit radius evaluation', async () => {
  // Seed two fixed outlets (ids will be 4 and 5 — boot seed adds 3)
  db.insert(schema.outlets).values({ name: 'Toko Alfa', city: 'Banjarmasin', branchId: 2, latitude: -3.3162, longitude: 114.5918 }).run();
  db.insert(schema.outlets).values({ name: 'Toko Beta', city: 'Banjarmasin', branchId: 2, latitude: -3.3220, longitude: 114.5860 }).run();

  // Outlets endpoint (auth required, active only) — boot seed adds 3, this test adds 2
  const outNo = await call('GET', '/api/outlets');
  expect(outNo.status).toBe(401);
  const outlets = await call('GET', '/api/outlets', { token: superToken });
  expect(outlets.status).toBe(200);
  expect(outlets.json.outlets.length).toBe(5);
  const alfa = outlets.json.outlets.find((o: any) => o.name === 'Toko Alfa');
  expect(alfa.latitude).toBeCloseTo(-3.3162);

  // Check-in ~15 m from Toko Sumber Rejeki (seeded id 1, same anchor coords) → in radius (no red)
  // and ~10 km away → out of radius (red + nearest outlet resolved)
  await call('POST', '/api/sync/batch', {
    token: trackerToken,
    body: {
      deviceId: 'radius-test',
      operations: [
        {
          id: 'rad-1', entity: 'checkin', operation: 'create',
          payload: {
            latitude: -3.3162 + 0.0001, longitude: 114.5918 + 0.0001, // ~15 m away
            salesman: 'TRACKER', positionId: trackerPosId, outletId: 1, label: 'Kunjungan dalam radius',
          },
        },
        {
          id: 'rad-2', entity: 'checkin', operation: 'create',
          payload: {
            latitude: -3.3700, longitude: 114.6300, // far away
            salesman: 'TRACKER', positionId: trackerPosId, label: 'Input di luar radius',
          },
        },
      ],
    },
  });

  const tracking = await call('GET', '/api/tracking?salesman=tracker', { token: superToken });
  const rad1 = tracking.json.points.find((p: any) => p.label === 'Kunjungan dalam radius');
  const rad2 = tracking.json.points.find((p: any) => p.label === 'Input di luar radius');

  // In-radius: linked outlet (seeded id 1 = Toko Sumber Rejeki, same anchor coords), distance <= 50
  expect(rad1.outlet.name).toBe('Toko Sumber Rejeki');
  expect(rad1.outlet.inRadius).toBe(true);
  expect(rad1.outlet.distanceM).toBeLessThanOrEqual(50);

  // Out-of-radius: nearest outlet resolved, distance > 50
  expect(rad2.outlet.inRadius).toBe(false);
  expect(rad2.outlet.distanceM).toBeGreaterThan(50);
});

test('tracking: isolated point far from every outlet resolves no outlet', async () => {
  // ~15 km north of the seeded cluster: old code linked it to the nearest
  // outlet anyway (<=100 km guard); the bbox filter must not invent a
  // wrong-cluster link either — no plausible outlet in range means null.
  await call('POST', '/api/sync/batch', {
    token: trackerToken,
    body: {
      deviceId: 'far-test',
      operations: [{
        id: 'far-1', entity: 'checkin', operation: 'create',
        payload: { latitude: -3.1762, longitude: 114.5918, positionId: trackerPosId, label: 'Isolated point' },
      }],
    },
  });
  const t = await call('GET', '/api/tracking?salesman=tracker', { token: superToken });
  const far = t.json.points.find((p: any) => p.label === 'Isolated point');
  expect(far).toBeTruthy();
  expect(far.outlet).toBeNull();
});

test('tracking: point with no outlet inside the padded bbox does not 500', async () => {
  // Remote from every seeded outlet (>11 km pad): nearPoints is empty, so the
  // nearest-outlet reduce finds nothing and the point must resolve to null.
  // A dedicated user keeps the bbox tight around this single remote point.
  db.insert(schema.users).values({
    username: 'remoteuser', passwordHash: hashPassword('remote123'),
    role: 'officer', active: true,
  }).run();
  const login = await call('POST', '/api/auth/login', {
    body: { username: 'remoteuser', password: 'remote123' },
  });
  expect(login.status).toBe(200);
  await call('POST', '/api/sync/batch', {
    token: login.json.token,
    body: {
      deviceId: 'remote-test',
      operations: [{
        id: 'remote-1', entity: 'checkin', operation: 'create',
        payload: { latitude: 0, longitude: 0, label: 'Remote point' },
      }],
    },
  });
  const t = await call('GET', '/api/tracking?salesman=remoteuser', { token: superToken });
  expect(t.status).toBe(200);
  const remote = t.json.points.find((p: any) => p.label === 'Remote point');
  expect(remote).toBeTruthy();
  expect(remote.outlet).toBeNull();
});

test('outlet registration, AR summary, and payment recording', async () => {
  // 1) POST /api/outlets (officer+; observer forbidden)
  const created = await call('POST', '/api/outlets', {
    token: superToken,
    body: {
      name: 'Toko Baru Jaya', ownerName: 'Pak Anto', phone: '0811-222-333',
      address: 'Jl. Kayu Tangi No. 1', city: 'Banjarmasin',
      branchId: 1, creditLimit: 10_000_000,
      latitude: -3.3150, longitude: 114.5900,
    },
  });
  expect(created.status).toBe(201);
  const outletId = created.json.outlet.id;
  expect(created.json.outlet.creditLimit).toBe(10_000_000);

  // Validation: missing coords rejected
  const bad = await call('POST', '/api/outlets', {
    token: superToken,
    body: { name: 'No Coords' },
  });
  expect(bad.status).toBe(422);

  // 2) A Final document linked to this outlet = an open invoice
  const doc = await call('POST', '/api/documents', {
    token: superToken,
    body: { period: '2026-12', formatId: 1, salesman: 'SARI', outletId, insentifTotal: 4_000_000 },
  });
  expect(doc.status).toBe(201);
  const docId2 = doc.json.document.id;
  await call('POST', `/api/documents/${docId2}/finalize`, { token: superToken });

  // 3) AR summary: invoiced 4M, paid 0, outstanding 4M, utilization 40%
  const ar = await call('GET', `/api/ar?outlet_id=${outletId}`, { token: superToken });
  expect(ar.status).toBe(200);
  expect(ar.json.outlet.creditLimit).toBe(10_000_000);
  expect(ar.json.invoicedTotal).toBe(4_000_000);
  expect(ar.json.outstanding).toBe(4_000_000);
  expect(ar.json.utilization).toBeCloseTo(40, 0);
  expect(ar.json.invoices.length).toBe(1);
  expect(ar.json.invoices[0].open).toBe(4_000_000);

  // 4) Record a payment → outstanding drops
  const pay = await call('POST', '/api/payments', {
    token: superToken,
    body: { outletId, documentId: docId2, amount: 1_500_000, method: 'Tunai', note: 'Angsuran 1' },
  });
  expect(pay.status).toBe(201);

  const ar2 = await call('GET', `/api/ar?outlet_id=${outletId}`, { token: superToken });
  expect(ar2.json.paidTotal).toBe(1_500_000);
  expect(ar2.json.outstanding).toBe(2_500_000);
  expect(ar2.json.invoices[0].paid).toBe(1_500_000);
  expect(ar2.json.invoices[0].open).toBe(2_500_000);

  // Payment validation: zero amount rejected
  const badPay = await call('POST', '/api/payments', {
    token: superToken,
    body: { outletId, amount: 0 },
  });
  expect(badPay.status).toBe(422);

  // Overpayment against the document's open amount is rejected (open = 4M - 1.5M)
  const over = await call('POST', '/api/payments', {
    token: superToken,
    body: { outletId, documentId: docId2, amount: 3_000_000, method: 'Tunai' },
  });
  expect(over.status).toBe(409);
  expect(over.json.error.code).toBe('PAYMENT_EXCEEDS_OPEN');

  // Exact open amount is accepted
  const exact = await call('POST', '/api/payments', {
    token: superToken,
    body: { outletId, documentId: docId2, amount: 2_500_000, method: 'Tunai' },
  });
  expect(exact.status).toBe(201);

  // Unallocated payment beyond outlet outstanding: AR floors at 0, never negative
  await call('POST', '/api/payments', { token: superToken, body: { outletId, amount: 10_000_000, method: 'Tunai' } });
  const floored = await call('GET', `/api/ar?outlet_id=${outletId}`, { token: superToken });
  expect(floored.json.outstanding).toBe(0);
  expect(floored.json.invoices[0].open).toBe(0);

  // AR requires outlet_id
  const noId = await call('GET', '/api/ar', { token: superToken });
  expect(noId.status).toBe(422);
});

test('payment method validation and payment history', async () => {
  const created = await call('POST', '/api/outlets', {
    token: superToken,
    body: { name: 'Toko Riwayat', branchId: 1, creditLimit: 5_000_000, latitude: -3.31, longitude: 114.59 },
  });
  const outletId = created.json.outlet.id;
  const doc = await call('POST', '/api/documents', {
    token: superToken,
    body: { period: '2026-12', formatId: 1, salesman: 'SARI', outletId, insentifTotal: 2_000_000 },
  });
  const docId = doc.json.document.id;
  await call('POST', `/api/documents/${docId}/finalize`, { token: superToken });

  // Unknown method is rejected
  const bad = await call('POST', '/api/payments', {
    token: superToken,
    body: { outletId, documentId: docId, amount: 100_000, method: 'Bitcoin' },
  });
  expect(bad.status).toBe(422);

  // Partial payment with a real method
  const ok = await call('POST', '/api/payments', {
    token: superToken,
    body: { outletId, documentId: docId, amount: 500_000, method: 'Transfer', note: 'Angsuran' },
  });
  expect(ok.status).toBe(201);

  // History: filtered by outlet, joined with the outlet name
  const list = await call('GET', `/api/payments?outlet_id=${outletId}`, { token: superToken });
  expect(list.status).toBe(200);
  expect(list.json.total).toBe(1);
  expect(list.json.payments[0].amount).toBe(500_000);
  expect(list.json.payments[0].method).toBe('Transfer');
  expect(list.json.payments[0].outletName).toBe('Toko Riwayat');

  // History: filtered by document
  const byDoc = await call('GET', `/api/payments?document_id=${docId}`, { token: superToken });
  expect(byDoc.json.total).toBe(1);

  // History requires auth
  const noAuth = await call('GET', '/api/payments');
  expect(noAuth.status).toBe(401);
});

test('sync batch creates outlets and payments offline-first', async () => {
  const res = await call('POST', '/api/sync/batch', {
    token: superToken,
    body: {
      deviceId: 'module-sync-test',
      operations: [
        {
          id: 'm-outlet-1', entity: 'outlet', operation: 'create',
          payload: { name: 'Warung Sync', city: 'Banjarmasin', latitude: -3.3200, longitude: 114.5870, creditLimit: 5_000_000 },
        },
        {
          id: 'm-pay-1', entity: 'payment', operation: 'create',
          payload: { outletId: 1, amount: 500_000, method: 'Transfer' },
        },
      ],
    },
  });
  expect(res.status).toBe(200);
  expect(res.json.results[0].status).toBe('synced');
  expect(typeof res.json.results[0].serverId).toBe('number');
  expect(res.json.results[1].status).toBe('synced');
});

// ============ P1 modules ============

test('approval queue: outlet request approved creates the outlet, double decide is 409', async () => {
  const created = await call('POST', '/api/approvals', {
    token: superToken,
    body: {
      type: 'outlet',
      payload: { name: 'Toko Approval', ownerName: 'Bu Sari', latitude: -3.30, longitude: 114.58, creditLimit: 2_000_000 },
      note: 'Outlet baru dari mobile',
    },
  });
  expect(created.status).toBe(201);
  expect(created.json.approval.status).toBe('pending');
  const id = created.json.approval.id;

  // Invalid type is rejected
  const bad = await call('POST', '/api/approvals', { token: superToken, body: { type: 'saldo', payload: {} } });
  expect(bad.status).toBe(422);

  const list = await call('GET', '/api/approvals?type=outlet&status=pending', { token: superToken });
  expect(list.status).toBe(200);
  expect(list.json.approvals.some((a: any) => a.id === id)).toBe(true);
  expect(typeof list.json.approvals[0].payload).toBe('object');

  const decided = await call('POST', `/api/approvals/${id}/decide`, {
    token: superToken, body: { status: 'approved', note: 'Lokasi valid' },
  });
  expect(decided.status).toBe(200);
  expect(decided.json.approval.status).toBe('approved');
  expect(typeof decided.json.outletId).toBe('number');

  const outlet = db.select().from(schema.outlets)
    .where(eq(schema.outlets.id, decided.json.outletId)).all()[0];
  expect(outlet.name).toBe('Toko Approval');

  const again = await call('POST', `/api/approvals/${id}/decide`, {
    token: superToken, body: { status: 'rejected' },
  });
  expect(again.status).toBe(409);

  // Approver inbox ping + requester decision ping
  const inbox = await call('GET', '/api/notifications', { token: superToken });
  expect(inbox.status).toBe(200);
  expect(inbox.json.unread).toBeGreaterThan(0);
  const firstId = inbox.json.notifications[0].id;
  const read = await call('POST', `/api/notifications/${firstId}/read`, { token: superToken });
  expect(read.status).toBe(200);
});

test('attendance approval validates action and rejects unknown decision status', async () => {
  const created = await call('POST', '/api/approvals', {
    token: superToken,
    body: { type: 'attendance', payload: { action: 'in', latitude: -3.31, longitude: 114.59 } },
  });
  expect(created.status).toBe(201);

  const bad = await call('POST', '/api/approvals', {
    token: superToken, body: { type: 'attendance', payload: { action: 'lunch' } },
  });
  expect(bad.status).toBe(422);

  const badDecision = await call('POST', `/api/approvals/${created.json.approval.id}/decide`, {
    token: superToken, body: { status: 'maybe' },
  });
  expect(badDecision.status).toBe(422);
});

test('returns: create, validation, and filtering', async () => {
  const created = await call('POST', '/api/returns', {
    token: superToken,
    body: { outletId: 1, product: 'Indomie Goreng', reason: 'Rusak', amount: 25_000, note: 'Kemasan sobek' },
  });
  expect(created.status).toBe(201);
  expect(created.json.return.reason).toBe('Rusak');

  const missingReason = await call('POST', '/api/returns', {
    token: superToken, body: { outletId: 1, amount: 1000 },
  });
  expect(missingReason.status).toBe(422);

  const list = await call('GET', '/api/returns?outlet_id=1', { token: superToken });
  expect(list.status).toBe(200);
  expect(list.json.returns.some((r: any) => r.reason === 'Rusak')).toBe(true);
});

test('outlet stock upsert keeps one row per outlet+product', async () => {
  const first = await call('PUT', '/api/outlet-stocks', {
    token: superToken,
    body: { outletId: 1, productId: 1, productName: 'Brand A', qty: 10 },
  });
  expect(first.status).toBe(200);
  expect(first.json.stock.qty).toBe(10);

  const second = await call('PUT', '/api/outlet-stocks', {
    token: superToken,
    body: { outletId: 1, productId: 1, productName: 'Brand A', qty: 4 },
  });
  expect(second.status).toBe(200);
  expect(second.json.stock.qty).toBe(4);

  const list = await call('GET', '/api/outlet-stocks?outlet_id=1', { token: superToken });
  expect(list.json.stocks.filter((s: any) => s.productId === 1).length).toBe(1);
});

test('call plan: idempotent create, summary, and visited status', async () => {
  const body = { salesman: 'SARI', planDate: '2026-12-19', outletId: 1, isPjp: true };
  const created = await call('POST', '/api/call-plans', { token: superToken, body });
  expect([200, 201]).toContain(created.status);
  const planId = created.json.plan.id;

  const dup = await call('POST', '/api/call-plans', { token: superToken, body });
  expect(dup.json.plan.id).toBe(planId);

  const updated = await call('PATCH', `/api/call-plans/${planId}`, {
    token: superToken, body: { status: 'visited' },
  });
  expect(updated.status).toBe(200);
  expect(updated.json.plan.status).toBe('visited');
  expect(updated.json.plan.visitedAt).toBeTruthy();

  const list = await call('GET', '/api/call-plans?date=2026-12-19', { token: superToken });
  expect(list.json.summary.SARI.planned).toBe(1);
  expect(list.json.summary.SARI.visited).toBe(1);

  const bad = await call('PATCH', `/api/call-plans/${planId}`, {
    token: superToken, body: { status: 'late' },
  });
  expect(bad.status).toBe(422);
});

test('P1 summary report aggregates the modules', async () => {
  const res = await call('GET', '/api/reports/p1?period=2026-12&date=2026-12-19', { token: superToken });
  expect(res.status).toBe(200);
  expect(res.json.sales.documents).toBeGreaterThan(0);
  expect(typeof res.json.sales.totalValue).toBe('number');
  expect(res.json.collection.payments).toBeGreaterThan(0);
  expect(typeof res.json.collection.byMethod).toBe('object');
  expect(res.json.callPlan.planned).toBeGreaterThan(0);
  expect(res.json.callPlan.visited).toBeGreaterThan(0);
  expect(typeof res.json.target.percentage).toBe('number');
});

test('sales device binding: a locked account cannot log in from another phone', async () => {
  const created = await call('POST', '/api/users', {
    token: superToken,
    body: { username: 'salesdev', password: 'sales1234', role: 'sales' },
  });
  expect(created.status).toBe(201);
  const userId = created.json.user.id;

  const first = await call('POST', '/api/auth/login', {
    body: { username: 'salesdev', password: 'sales1234', deviceId: 'dev-phone-A' },
  });
  expect(first.status).toBe(200);

  // Super admin locks the account to phone A
  const bound = await call('PATCH', `/api/users/${userId}`, {
    token: superToken, body: { deviceId: 'dev-phone-A' },
  });
  expect(bound.status).toBe(200);

  const wrongPhone = await call('POST', '/api/auth/login', {
    body: { username: 'salesdev', password: 'sales1234', deviceId: 'dev-phone-B' },
  });
  expect(wrongPhone.status).toBe(403);
  expect(wrongPhone.json.error.code).toBe('DEVICE_MISMATCH');

  const rightPhone = await call('POST', '/api/auth/login', {
    body: { username: 'salesdev', password: 'sales1234', deviceId: 'dev-phone-A' },
  });
  expect(rightPhone.status).toBe(200);

  // Unlocking lets another phone in again
  await call('PATCH', `/api/users/${userId}`, { token: superToken, body: { deviceId: null } });
  const unlocked = await call('POST', '/api/auth/login', {
    body: { username: 'salesdev', password: 'sales1234', deviceId: 'dev-phone-B' },
  });
  expect(unlocked.status).toBe(200);
});

test('order lines: created with the document, returned in detail, replaced on update', async () => {
  const created = await call('POST', '/api/documents', {
    token: superToken,
    body: {
      period: '2026-12', formatId: 1, salesman: 'SARI',
      orderLines: [
        { productId: 1, productName: 'Brand A', uom: 'Karton', qty: 2, unitPrice: 85_000, amount: 170_000 },
        { productId: 1, productName: 'Brand A', uom: 'PCS', qty: 5, unitPrice: 4_000, amount: 20_000 },
        { productId: 2, productName: 'Brand B', uom: 'Box', qty: 0, unitPrice: 27_000, amount: 0 },
      ],
    },
  });
  expect(created.status).toBe(201);
  const id = created.json.document.id;

  const detail = await call('GET', `/api/documents/${id}`, { token: superToken });
  expect(detail.status).toBe(200);
  // qty 0 lines are skipped
  expect(detail.json.document.orderLines.length).toBe(2);
  expect(detail.json.document.orderLines[0].uom).toBe('Karton');
  expect(detail.json.document.orderLines[0].amount).toBe(170_000);

  const upd = await call('PATCH', `/api/documents/${id}`, {
    token: superToken,
    body: {
      orderLines: [
        { productId: 2, productName: 'Brand B', uom: 'Box', qty: 1, unitPrice: 27_000, amount: 27_000 },
      ],
    },
  });
  expect(upd.status).toBe(200);
  const detail2 = await call('GET', `/api/documents/${id}`, { token: superToken });
  expect(detail2.json.document.orderLines.length).toBe(1);
  expect(detail2.json.document.orderLines[0].productName).toBe('Brand B');
});

test('order totals: subtotal, discount, PPN and grand total are computed server-side', async () => {
  const created = await call('POST', '/api/documents', {
    token: superToken,
    body: {
      period: '2026-12', formatId: 1, salesman: 'SARI',
      discountTotal: 30_000, taxRate: 11,
      orderLines: [
        { productId: 1, productName: 'Brand A', uom: 'Karton', qty: 2, unitPrice: 85_000, amount: 170_000 },
        { productId: 1, productName: 'Brand A', uom: 'PCS', qty: 5, unitPrice: 4_000, amount: 20_000 },
      ],
    },
  });
  expect(created.status).toBe(201);
  const d = created.json.document;
  expect(d.subtotal).toBe(190_000);
  expect(d.discountTotal).toBe(30_000);
  expect(d.taxRate).toBe(11);
  expect(d.taxTotal).toBe(17_600); // (190000 - 30000) * 11%
  expect(d.grandTotal).toBe(177_600);
  expect(d.insentifTotal).toBe(177_600);

  // A discount larger than the subtotal is rejected, not silently clamped
  const bad = await call('POST', '/api/documents', {
    token: superToken,
    body: {
      period: '2026-12', formatId: 1, discountTotal: 999_999,
      orderLines: [{ productId: 1, uom: 'PCS', qty: 1, unitPrice: 1_000 }],
    },
  });
  expect(bad.status).toBe(422);
});

test('photo upload returns a served file and documents store its URL', async () => {
  const form = new FormData();
  form.append('file', new File([new Uint8Array([0xFF, 0xD8, 0xFF, 0x00])], 'photo.jpg', { type: 'image/jpeg' }));
  const upload = await app.handle(new Request('http://localhost/api/uploads', {
    method: 'POST',
    headers: { authorization: `Bearer ${superToken}` },
    body: form,
  }));
  expect(upload.status).toBe(201);
  const uploaded = await upload.json();
  expect(uploaded.url).toMatch(/^\/api\/uploads\/[a-f0-9-]+\.jpg$/);

  // The file is served back
  const served = await app.handle(new Request(`http://localhost${uploaded.url}`));
  expect(served.status).toBe(200);

  // And can be attached to a document
  const doc = await call('POST', '/api/documents', {
    token: superToken,
    body: { period: '2026-12', formatId: 1, photoUrl: uploaded.url },
  });
  expect(doc.status).toBe(201);
  const detail = await call('GET', `/api/documents/${doc.json.document.id}`, { token: superToken });
  expect(detail.json.document.photoUrl).toBe(uploaded.url);
});

test('warehouse and van stock upsert per location', async () => {
  const first = await call('PUT', '/api/location-stocks', {
    token: superToken,
    body: { stockType: 'warehouse', branchId: 1, productId: 1, productName: 'Brand A', qty: 10 },
  });
  expect(first.status).toBe(200);

  const second = await call('PUT', '/api/location-stocks', {
    token: superToken,
    body: { stockType: 'warehouse', branchId: 1, productId: 1, productName: 'Brand A', qty: 3 },
  });
  expect(second.json.stock.qty).toBe(3);

  const van = await call('PUT', '/api/location-stocks', {
    token: superToken,
    body: { stockType: 'van', salesman: 'SARI', productId: 1, qty: 7 },
  });
  expect(van.status).toBe(200);
  expect(van.json.stock.salesman).toBe('SARI');

  const list = await call('GET', '/api/location-stocks?type=warehouse&branch_id=1', { token: superToken });
  expect(list.json.stocks.filter((s: any) => s.productId === 1).length).toBe(1);
  expect(list.json.stocks[0].qty).toBe(3);

  const invalid = await call('PUT', '/api/location-stocks', {
    token: superToken, body: { stockType: 'truck', productId: 1, qty: 1 },
  });
  expect(invalid.status).toBe(422);
});

test('change own password requires the current one', async () => {
  const created = await call('POST', '/api/users', {
    token: superToken,
    body: { username: 'pwuser', password: 'password1', role: 'sales' },
  });
  expect(created.status).toBe(201);
  const login = await call('POST', '/api/auth/login', {
    body: { username: 'pwuser', password: 'password1', deviceId: 'dev-pw' },
  });
  expect(login.status).toBe(200);
  const token = login.json.token;

  const wrong = await call('POST', '/api/auth/change-password', {
    token, body: { currentPassword: 'salah', newPassword: 'password2' },
  });
  expect(wrong.status).toBe(401);

  const short = await call('POST', '/api/auth/change-password', {
    token, body: { currentPassword: 'password1', newPassword: 'short' },
  });
  expect(short.status).toBe(422);

  const ok = await call('POST', '/api/auth/change-password', {
    token, body: { currentPassword: 'password1', newPassword: 'password2' },
  });
  expect(ok.status).toBe(200);

  const relogin = await call('POST', '/api/auth/login', {
    body: { username: 'pwuser', password: 'password2', deviceId: 'dev-pw' },
  });
  expect(relogin.status).toBe(200);
});

// ============ Seed ============

test('re-seeding is rejected', async () => {
  const res = await call('POST', '/api/seed');
  expect(res.status).toBe(409);
});
