// SFA Return — API tests (in-memory SQLite, no network)
import { test, expect, beforeAll } from 'bun:test';
import { eq, and } from 'drizzle-orm';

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

test('create document ignores legacy golongan/criteria payloads and is audited', async () => {
  const res = await call('POST', '/api/documents', {
    token: superToken,
    body: {
      period: '2026-12',
      formatId: 1,
      salesman: 'SARI',
      golonganRows: [{ label: 'Gol A', target: 100, achievement: 80 }],
      criteriaRows: [{ criteriaId: 1, label: 'EFFECTIVE CALLS', targetValue: 50, achievementValue: 40 }],
    },
  });
  expect(res.status).toBe(201);
  docId = res.json.document.id;

  const detail = await call('GET', `/api/documents/${docId}`, { token: superToken });
  expect(detail.status).toBe(200);
  expect(detail.json.document.golonganRows).toBeUndefined();
  expect(detail.json.document.criteriaRows).toBeUndefined();

  const auditRow = db.select().from(schema.auditLogs)
    .where(eq(schema.auditLogs.action, 'document.create')).all();
  expect(auditRow.length).toBeGreaterThanOrEqual(1);
});

test('patch ignores legacy golongan/criteria payloads', async () => {
  const res = await call('PATCH', `/api/documents/${docId}`, {
    token: superToken,
    body: {
      golonganRows: [{ label: 'Gol A (revised)', target: 120, achievement: 90 }],
      criteriaRows: [{ criteriaId: 1, label: 'EFFECTIVE CALLS', targetValue: 60, achievementValue: 55 }],
    },
  });
  expect(res.status).toBe(200);

  const detail = await call('GET', `/api/documents/${docId}`, { token: superToken });
  expect(detail.json.document.golonganRows).toBeUndefined();
  expect(detail.json.document.criteriaRows).toBeUndefined();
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
          payload: { period: '2026-10', formatId: 2, salesman: 'MOBILE' },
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
    body: { period: '2026-12', formatId: 1, salesman: 'SARI', outletId, orderLines: [{ productId: 1, qty: 40, unitPrice: 100_000 }] },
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
    body: { period: '2026-12', formatId: 1, salesman: 'SARI', outletId, orderLines: [{ productId: 1, qty: 20, unitPrice: 100_000 }] },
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
  expect(res.json.target).toBeUndefined();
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
  expect(d.grandTotal).toBe(177_600);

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

test('source guard: no sqlite-only .run()/.all()/.get() remain in app/session (MariaDB builders are thenables)', async () => {
  const { readFileSync } = await import('fs');
  for (const f of ['app.ts', 'session.ts']) {
    const src = readFileSync(`src/${f}`, 'utf8');
    expect(src.includes('.run()')).toBe(false);
    expect(src.includes('.all()')).toBe(false);
    expect(src.includes('.get()')).toBe(false);
  }
});

test('non-PJP flag: stored on create and returned in detail/list', async () => {
  const flagged = await call('POST', '/api/documents', {
    token: superToken,
    body: { period: '2026-12', formatId: 1, salesman: 'SARI', outletId: 9, nonPjp: true },
  });
  expect(flagged.status).toBe(201);
  expect(flagged.json.document.nonPjp).toBe(1);

  const detail = await call('GET', `/api/documents/${flagged.json.document.id}`, { token: superToken });
  expect(detail.json.document.nonPjp).toBe(1);

  const plain = await call('POST', '/api/documents', {
    token: superToken,
    body: { period: '2026-12', formatId: 1, salesman: 'SARI', outletId: 9 },
  });
  expect(plain.status).toBe(201);
  expect(plain.json.document.nonPjp).toBe(0);

  // Flag can be corrected via PATCH while still Draft
  const upd = await call('PATCH', `/api/documents/${plain.json.document.id}`, {
    token: superToken, body: { nonPjp: true },
  });
  expect(upd.status).toBe(200);
  expect(upd.json.document.nonPjp).toBe(1);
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

test('multi-tender payments: sum must match, tenders are stored and returned', async () => {
  const badSum = await call('POST', '/api/payments', {
    token: superToken,
    body: { outletId: 1, amount: 100_000, tenders: [{ method: 'Tunai', amount: 60_000 }] },
  });
  expect(badSum.status).toBe(422);

  const badMethod = await call('POST', '/api/payments', {
    token: superToken,
    body: { outletId: 1, amount: 100_000, tenders: [{ method: 'Bitcoin', amount: 100_000 }] },
  });
  expect(badMethod.status).toBe(422);

  const ok = await call('POST', '/api/payments', {
    token: superToken,
    body: {
      outletId: 1, amount: 100_000,
      tenders: [
        { method: 'Tunai', amount: 60_000 },
        { method: 'Transfer', amount: 40_000, reference: 'TRX-99' },
      ],
      dueDate: '2027-01-15', materai: 10_000,
    },
  });
  expect(ok.status).toBe(201);
  expect(ok.json.payment.method).toBe('Multi');
  expect(ok.json.payment.dueDate).toBe('2027-01-15');

  const list = await call('GET', '/api/payments?outlet_id=1&limit=5', { token: superToken });
  const saved = list.json.payments.find((p: any) => p.id === ok.json.payment.id);
  expect(saved.tenders.length).toBe(2);
  expect(saved.tenders[1].reference).toBe('TRX-99');
  expect(saved.materai).toBe(10_000);
});

test('invoice verification: request, list, decide, double decide is 409', async () => {
  const doc = await call('POST', '/api/documents', {
    token: superToken, body: { period: '2026-12', formatId: 1, salesman: 'SARI' },
  });
  const docId = doc.json.document.id;

  const created = await call('POST', '/api/invoice-verifications', {
    token: superToken, body: { documentId: docId, note: 'Cek faktur' },
  });
  expect(created.status).toBe(201);
  expect(created.json.verification.status).toBe('pending');

  const dup = await call('POST', '/api/invoice-verifications', { token: superToken, body: { documentId: docId } });
  expect(dup.status).toBe(409);

  const list = await call('GET', '/api/invoice-verifications?status=pending', { token: superToken });
  expect(list.json.verifications.some((v: any) => v.id === created.json.verification.id)).toBe(true);
  expect(list.json.verifications[0].document).toBeTruthy();

  const decided = await call('POST', `/api/invoice-verifications/${created.json.verification.id}/decide`, {
    token: superToken, body: { status: 'verified' },
  });
  expect(decided.status).toBe(200);
  expect(decided.json.verification.status).toBe('verified');

  const again = await call('POST', `/api/invoice-verifications/${created.json.verification.id}/decide`, {
    token: superToken, body: { status: 'rejected' },
  });
  expect(again.status).toBe(409);

  const missing = await call('POST', '/api/invoice-verifications', { token: superToken, body: {} });
  expect(missing.status).toBe(422);
});

test('stock van request moves stock on approval and unloading reverses it', async () => {
  await call('PUT', '/api/location-stocks', {
    token: superToken,
    body: { stockType: 'warehouse', branchId: 1, productId: 1, productName: 'Brand A', qty: 20 },
  });

  const created = await call('POST', '/api/stock-requests', {
    token: superToken,
    body: { branchId: 1, items: [{ productId: 1, productName: 'Brand A', qty: 5 }] },
  });
  expect(created.status).toBe(201);
  expect(created.json.request.status).toBe('pending');
  const id = created.json.request.id;

  const decided = await call('POST', `/api/stock-requests/${id}/decide`, {
    token: superToken, body: { status: 'approved' },
  });
  expect(decided.status).toBe(200);
  expect(decided.json.request.status).toBe('approved');

  const wh = await call('GET', '/api/location-stocks?type=warehouse&branch_id=1', { token: superToken });
  expect(wh.json.stocks.find((s: any) => s.productId === 1).qty).toBe(15);
  const van = await call('GET', '/api/location-stocks?type=van&salesman=super', { token: superToken });
  expect(van.json.stocks.find((s: any) => s.productId === 1).qty).toBe(5);

  const unload = await call('POST', '/api/unloading', {
    token: superToken,
    body: { branchId: 1, items: [{ productId: 1, productName: 'Brand A', qty: 5 }] },
  });
  expect(unload.status).toBe(200);

  const wh2 = await call('GET', '/api/location-stocks?type=warehouse&branch_id=1', { token: superToken });
  expect(wh2.json.stocks.find((s: any) => s.productId === 1).qty).toBe(20);
  const van2 = await call('GET', '/api/location-stocks?type=van&salesman=super', { token: superToken });
  expect(van2.json.stocks.find((s: any) => s.productId === 1).qty).toBe(0);

  const bad = await call('POST', '/api/stock-requests', { token: superToken, body: { items: [] } });
  expect(bad.status).toBe(422);
});

test('push tokens: register upserts per token, delete removes own token', async () => {
  const token = 'ExponentPushToken[test-device]';
  const reg = await call('POST', '/api/devices/push-token', {
    token: superToken, body: { token, platform: 'android' },
  });
  expect(reg.status).toBe(200);
  const again = await call('POST', '/api/devices/push-token', {
    token: superToken, body: { token, platform: 'android' },
  });
  expect(again.status).toBe(200);
  const rows = db.select().from(schema.deviceTokens)
    .where(eq(schema.deviceTokens.token, token)).all();
  expect(rows.length).toBe(1);

  const bad = await call('POST', '/api/devices/push-token', { token: superToken, body: {} });
  expect(bad.status).toBe(422);

  const del = await call('DELETE', `/api/devices/push-token?token=${encodeURIComponent(token)}`, { token: superToken });
  expect(del.status).toBe(200);
  expect(db.select().from(schema.deviceTokens)
    .where(eq(schema.deviceTokens.token, token)).all().length).toBe(0);
});

test('web push subscriptions: upsert by endpoint, vapid key endpoint responds', async () => {
  const subscription = { endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } };
  const reg = await call('POST', '/api/web-subscriptions', { token: superToken, body: { subscription } });
  expect(reg.status).toBe(200);
  const again = await call('POST', '/api/web-subscriptions', { token: superToken, body: { subscription } });
  expect(again.status).toBe(200);
  expect(db.select().from(schema.webSubscriptions)
    .where(eq(schema.webSubscriptions.endpoint, subscription.endpoint)).all().length).toBe(1);

  const keyRes = await call('GET', '/api/push/vapid-public-key', { token: superToken });
  expect(keyRes.status).toBe(200);
  expect('publicKey' in keyRes.json).toBe(true);

  const del = await call('DELETE', '/api/web-subscriptions', {
    token: superToken, body: { endpoint: subscription.endpoint },
  });
  expect(del.status).toBe(200);
  expect(db.select().from(schema.webSubscriptions)
    .where(eq(schema.webSubscriptions.endpoint, subscription.endpoint)).all().length).toBe(0);
});

test('notifications: call plan creation pings the salesman, return creation pings approvers', async () => {
  const created = await call('POST', '/api/users', {
    token: superToken,
    body: { username: 'salesnotif', password: 'sales1234', role: 'sales' },
  });
  expect(created.status).toBe(201);
  const sales1 = created.json.user;
  const before = db.select().from(schema.notifications)
    .where(eq(schema.notifications.userId, sales1.id)).all().length;

  const cp = await call('POST', '/api/call-plans', {
    token: superToken,
    body: { salesman: 'salesnotif', planDate: '2026-12-27', outletId: 1 },
  });
  expect(cp.status).toBe(201);
  const afterRows = db.select().from(schema.notifications)
    .where(eq(schema.notifications.userId, sales1.id)).all();
  expect(afterRows.length).toBe(before + 1);
  expect(afterRows.some((n: any) => n.type === 'callplan')).toBe(true);

  const ret = await call('POST', '/api/returns', {
    token: superToken,
    body: { reason: 'Produk rusak', amount: 1000, outletId: 1 },
  });
  expect(ret.status).toBe(201);
  const superUser = db.select().from(schema.users)
    .where(eq(schema.users.username, 'super')).all()[0];
  const superNotifs = db.select().from(schema.notifications)
    .where(eq(schema.notifications.userId, superUser.id)).all();
  expect(superNotifs.some((n: any) => n.type === 'return')).toBe(true);
});

test('notifications: closed time sessions ping once, synced PJP order reports EC progress', async () => {
  const superUser = db.select().from(schema.users)
    .where(eq(schema.users.username, 'super')).all()[0];
  const notifsOf = (uid: number, type: string) => db.select().from(schema.notifications)
    .where(and(eq(schema.notifications.userId, uid), eq(schema.notifications.type, type))).all();

  const startedAt = Date.now() - 20 * 60_000;
  const payload = {
    id: 'ts-notif-1', type: 'visit', outletId: 1, outletName: 'Toko Notif',
    startedAt, endedAt: Date.now(), durationMs: 20 * 60_000,
  };
  const beforeVisit = notifsOf(superUser.id, 'visit').length;
  for (let i = 0; i < 2; i++) {
    const res = await call('POST', '/api/sync/batch', {
      token: superToken,
      body: {
        deviceId: 'test-device',
        operations: [{ id: `op-ts-notif-${i}`, entity: 'time_session', operation: 'create', payload }],
      },
    });
    expect(res.status).toBe(200);
  }
  expect(notifsOf(superUser.id, 'visit').length).toBe(beforeVisit + 1);

  // EC: salesman with a visited PJP plan today syncs an order for that outlet.
  const created = await call('POST', '/api/users', {
    token: superToken,
    body: { username: 'salerec', password: 'sales1234', role: 'sales' },
  });
  expect(created.status).toBe(201);
  const today = new Date().toISOString().slice(0, 10);
  const cp = await call('POST', '/api/call-plans', {
    token: superToken,
    body: { salesman: 'salerec', planDate: today, outletId: 1 },
  });
  expect(cp.status).toBe(201);
  const patched = await call('PATCH', `/api/call-plans/${cp.json.plan.id}`, {
    token: superToken, body: { status: 'visited' },
  });
  expect(patched.status).toBe(200);

  const ecLogin = await call('POST', '/api/auth/login', {
    body: { username: 'salerec', password: 'sales1234' },
  });
  const sync = await call('POST', '/api/sync/batch', {
    token: ecLogin.json.token,
    body: {
      deviceId: 'test-device',
      operations: [{
        id: 'op-ec-1', entity: 'document', operation: 'create',
        payload: { period: '2026-12', formatId: 1, salesman: 'salerec', outletId: 1 },
      }],
    },
  });
  expect(sync.json.synced).toBe(1);
  const ecNotifs = notifsOf(created.json.user.id, 'order');
  expect(ecNotifs.length).toBeGreaterThan(0);
  expect(ecNotifs[ecNotifs.length - 1].title).toContain('Effective Call 1/1 PJP');
});

test('notifications: finalizing a document pings billing to the assigned salesman', async () => {
  const created = await call('POST', '/api/users', {
    token: superToken,
    body: { username: 'salesbill', password: 'sales1234', role: 'sales' },
  });
  expect(created.status).toBe(201);
  const doc = await call('POST', '/api/documents', {
    token: superToken,
    body: {
      period: '2026-12', formatId: 1, salesman: 'salesbill', outletId: 1,
      orderLines: [{ productId: 1, qty: 2, unitPrice: 50_000 }],
    },
  });
  expect(doc.status).toBe(201);
  await call('POST', `/api/documents/${doc.json.document.id}/finalize`, { token: superToken });
  const rows = db.select().from(schema.notifications)
    .where(and(
      eq(schema.notifications.userId, created.json.user.id),
      eq(schema.notifications.type, 'billing'),
    )).all();
  expect(rows.length).toBe(1);
  expect(rows[0].title).toBe('Tagihan baru');
});

test('permanent route generates fresh daily PJP rows that reset each day', async () => {
  const created = await call('POST', '/api/users', {
    token: superToken,
    body: { username: 'salesroute', password: 'sales1234', role: 'sales' },
  });
  expect(created.status).toBe(201);

  const day1 = '2026-12-20';
  const day2 = '2026-12-21';
  const assigned = await call('POST', '/api/call-plans', {
    token: superToken,
    body: { salesman: 'salesroute', planDate: day1, outletId: 1 },
  });
  expect(assigned.status).toBe(201);

  // Mark day1 visited.
  const patched = await call('PATCH', `/api/call-plans/${assigned.json.plan.id}`, {
    token: superToken, body: { status: 'visited' },
  });
  expect(patched.status).toBe(200);

  // Day2 read generates a fresh planned row from the permanent route.
  const gen = await call('GET', `/api/call-plans?date=${day2}&salesman=salesroute`, { token: superToken });
  expect(gen.status).toBe(200);
  expect(gen.json.plans.length).toBe(1);
  expect(gen.json.plans[0].status).toBe('planned');
  expect(gen.json.plans[0].outletId).toBe(1);

  // Day1 row is untouched (still visited), generation did not duplicate it.
  const back = await call('GET', `/api/call-plans?date=${day1}&salesman=salesroute`, { token: superToken });
  expect(back.json.plans.length).toBe(1);
  expect(back.json.plans[0].status).toBe('visited');

  // The assignment itself is permanent: exactly one route row.
  const routes = db.select().from(schema.routeAssignments)
    .where(eq(schema.routeAssignments.salesman, 'salesroute')).all();
  expect(routes.length).toBe(1);
});

test('visit merch, assets, payment proof and supervisor digest', async () => {
  const merch = await call('POST', '/api/visit-merch', {
    token: superToken,
    body: { outletId: 1, posmInstalled: 'Banner 2x1', competitorActivity: 'Promo kompetitor', photoUrl: '/api/uploads/merch.jpg' },
  });
  expect(merch.status).toBe(201);
  const merchList = await call('GET', '/api/visit-merch?outlet_id=1', { token: superToken });
  expect(merchList.json.merch.length).toBeGreaterThanOrEqual(1);

  const asset = await call('POST', '/api/assets', {
    token: superToken,
    body: { name: 'Display Rak A', type: 'posm', status: 'gudang' },
  });
  expect(asset.status).toBe(201);
  const patched = await call('PATCH', `/api/assets/${asset.json.asset.id}`, {
    token: superToken,
    body: { status: 'di_outlet', outletId: 1, outletName: 'Toko Sumber Rejeki', salesman: 'SARI' },
  });
  expect(patched.status).toBe(200);
  expect(patched.json.asset.status).toBe('di_outlet');

  const payDoc = await call('POST', '/api/documents', {
    token: superToken,
    body: { period: '2026-12', formatId: 1, salesman: 'SARI', outletId: 1, orderLines: [{ productId: 1, qty: 1, unitPrice: 25_000 }] },
  });
  await call('POST', `/api/documents/${payDoc.json.document.id}/finalize`, { token: superToken });
  const pay = await call('POST', '/api/payments', {
    token: superToken,
    body: { outletId: 1, documentId: payDoc.json.document.id, amount: 25_000, method: 'QRIS', proofUrl: '/api/uploads/proof.jpg' },
  });
  expect(pay.status).toBe(201);
  expect(pay.json.payment.proofUrl).toBe('/api/uploads/proof.jpg');

  const today = new Date().toISOString().slice(0, 10);
  const digest = await call('GET', `/api/reports/supervisor-digest?date=${today}`, { token: superToken });
  expect(digest.status).toBe(200);
  expect(Array.isArray(digest.json.rows)).toBe(true);

  // day_close sync pings supervisors (super here) with a digest notification.
  const dayClose = await call('POST', '/api/sync/batch', {
    token: superToken,
    body: {
      deviceId: 'test-device',
      operations: [{ id: 'op-digest-1', entity: 'day_close', operation: 'create', payload: { date: today } }],
    },
  });
  expect(dayClose.json.synced).toBe(1);
});

test('manager reports: exceptions, scorecard, AR aging, coverage, forecast, targets', async () => {
  const period = '2026-12';
  const target = await call('POST', '/api/targets', {
    token: superToken,
    body: { period, salesman: 'SARI', targetAmount: 10_000_000 },
  });
  expect(target.status).toBe(201);
  expect(target.json.target.targetAmount).toBe(10_000_000);

  const badTarget = await call('POST', '/api/targets', {
    token: superToken, body: { period: '202612', targetAmount: 5 },
  });
  expect(badTarget.status).toBe(422);

  const achievement = await call('GET', `/api/reports/target-achievement?period=${period}&salesman=SARI`, { token: superToken });
  expect(achievement.status).toBe(200);
  expect(achievement.json.target).toBe(10_000_000);
  expect(typeof achievement.json.achievement).toBe('number');

  const scorecard = await call('GET', `/api/reports/scorecard?period=${period}`, { token: superToken });
  expect(scorecard.status).toBe(200);
  expect(Array.isArray(scorecard.json.rows)).toBe(true);

  const exceptions = await call('GET', '/api/reports/exceptions?date=2026-12-20', { token: superToken });
  expect(exceptions.status).toBe(200);
  expect(Array.isArray(exceptions.json.alerts)).toBe(true);

  const aging = await call('GET', '/api/reports/ar-aging', { token: superToken });
  expect(aging.status).toBe(200);
  expect(typeof aging.json.totalOpen).toBe('number');

  const coverage = await call('GET', '/api/reports/coverage?days=30', { token: superToken });
  expect(coverage.status).toBe(200);
  expect(Array.isArray(coverage.json.neverVisited)).toBe(true);
  expect(Array.isArray(coverage.json.workload)).toBe(true);

  const forecast = await call('GET', `/api/reports/forecast?period=${period}`, { token: superToken });
  expect(forecast.status).toBe(200);
  expect(forecast.json.daysInMonth).toBe(31);

  const del = await call('DELETE', `/api/targets/${target.json.target.id}`, { token: superToken });
  expect(del.status).toBe(200);
});

test('outlets areas endpoint + manual branch creation with coordinates', async () => {
  const branch = await call('POST', '/api/master-data/branches', {
    token: superToken,
    body: { name: 'Cabang Uji Manual', code: 'UJI', city: 'Banjarmasin', latitude: -3.31, longitude: 114.59, isActive: 1 },
  });
  expect(branch.status).toBe(201);

  const outlet = await call('POST', '/api/outlets', {
    token: superToken,
    body: { name: 'Toko Area Uji', latitude: -3.31, longitude: 114.59, city: 'AreaUji' },
  });
  expect(outlet.status).toBe(201);

  const areas = await call('GET', '/api/outlets/areas', { token: superToken });
  expect(areas.status).toBe(200);
  expect(areas.json.areas.some((a: any) => a.area === 'AreaUji' && a.outlets >= 1)).toBe(true);

  const filtered = await call('GET', '/api/outlets?city=AreaUji', { token: superToken });
  expect(filtered.json.outlets.every((o: any) => o.city === 'AreaUji')).toBe(true);

  const named = await call('POST', '/api/outlets/areas', {
    token: superToken, body: { code: 'AreaUji', name: 'Area Uji Benar' },
  });
  expect(named.status).toBe(201);
  const areasNamed = await call('GET', '/api/outlets/areas', { token: superToken });
  const found = areasNamed.json.areas.find((a: any) => a.area === 'AreaUji');
  expect(found.name).toBe('Area Uji Benar');
  expect(found.named).toBe(true);
});

test('sales day status counts partition all sales users', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const res = await call('GET', `/api/reports/sales-day-status?date=${today}`, { token: superToken });
  expect(res.status).toBe(200);
  expect(res.json.totalSales).toBeGreaterThan(0);
  expect(res.json.ordered + res.json.notOrdered).toBe(res.json.totalSales);
  expect(res.json.attended + res.json.notAttended).toBe(res.json.totalSales);
  expect(res.json.endedDay + res.json.notEndedDay).toBe(res.json.totalSales);
  expect(res.json.rows.length).toBe(res.json.totalSales);
  expect(res.json.rows.every((r: any) => typeof r.salesman === 'string')).toBe(true);
});

test('visit order qty endpoint returns per-outlet aggregates', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const res = await call('GET', `/api/reports/visit-order-qty?from=${today}&to=${today}`, { token: superToken });
  expect(res.status).toBe(200);
  expect(Array.isArray(res.json.rows)).toBe(true);
  expect(res.json.rows.every((r: any) => typeof r.qty === 'number' && typeof r.items === 'number')).toBe(true);
});

test('visit order detail endpoint validates params and returns documents', async () => {
  const bad = await call('GET', '/api/reports/visit-order-detail', { token: superToken });
  expect(bad.status).toBe(422);
  const res = await call('GET', '/api/reports/visit-order-detail?salesman=sales1&outlet_id=1', { token: superToken });
  expect(res.status).toBe(200);
  expect(Array.isArray(res.json.documents)).toBe(true);

  // A sales token may read its own detail but never another salesman's
  // (payment tenders/references included).
  const salesLogin = await call('POST', '/api/auth/login', { body: { username: 'salesdev', password: 'sales1234' } });
  expect(salesLogin.status).toBe(200);
  const own = await call('GET', '/api/reports/visit-order-detail?salesman=salesdev&outlet_id=1', { token: salesLogin.json.token });
  expect(own.status).toBe(200);
  const other = await call('GET', '/api/reports/visit-order-detail?salesman=sales1&outlet_id=1', { token: salesLogin.json.token });
  expect(other.status).toBe(403);
});

test('sales-users endpoint returns active sales usernames', async () => {
  const res = await call('GET', '/api/sales-users', { token: superToken });
  expect(res.status).toBe(200);
  expect(Array.isArray(res.json.salesUsers)).toBe(true);
  expect(res.json.salesUsers.every((u: any) => typeof u.username === 'string')).toBe(true);
});

test('radius settings defaults + superadmin update + outlet radius patch', async () => {
  const before = await call('GET', '/api/settings', { token: superToken });
  expect(before.status).toBe(200);
  expect(before.json.outletRadiusDefault).toBe(100);
  expect(before.json.officeRadiusDefault).toBe(200);

  const saved = await call('POST', '/api/settings', {
    token: superToken, body: { outletRadiusDefault: 120 },
  });
  expect(saved.status).toBe(200);
  expect(saved.json.outletRadiusDefault).toBe(120);

  const outlet = await call('POST', '/api/outlets', {
    token: superToken,
    body: { name: 'Toko Radius Uji', latitude: -3.31, longitude: 114.59 },
  });
  expect(outlet.status).toBe(201);
  const patched = await call('PATCH', `/api/outlets/${outlet.json.outlet.id}`, {
    token: superToken, body: { radiusM: 150 },
  });
  expect(patched.status).toBe(200);
  expect(patched.json.outlet.radiusM).toBe(150);

  const bad = await call('PATCH', `/api/outlets/${outlet.json.outlet.id}`, {
    token: superToken, body: { radiusM: 5 },
  });
  expect(bad.status).toBe(422);
});

test('sales cannot order at an outlet that is not on their route', async () => {
  const created = await call('POST', '/api/users', {
    token: superToken,
    body: { username: 'routeuser1', password: 'sales1234', role: 'sales' },
  });
  expect(created.status).toBe(201);
  const login = await call('POST', '/api/auth/login', { body: { username: 'routeuser1', password: 'sales1234' } });
  expect(login.status).toBe(200);
  const salesToken = login.json.token;

  const blocked = await call('POST', '/api/documents', {
    token: salesToken,
    body: {
      period: '2026-12', formatId: 1, salesman: 'routeuser1', outletId: 1, docKind: 'sales',
      orderLines: [{ productId: 1, qty: 1, unitPrice: 1000, amount: 1000 }],
    },
  });
  expect(blocked.status).toBe(422);
  expect(blocked.json.error.code).toBe('OUTLET_NOT_ON_ROUTE');

  const assigned = await call('POST', '/api/call-plans', {
    token: superToken,
    body: { salesman: 'routeuser1', planDate: '2026-12-29', outletId: 1, isPjp: true },
  });
  expect(assigned.status).toBe(201);

  const allowed = await call('POST', '/api/documents', {
    token: salesToken,
    body: {
      period: '2026-12', formatId: 1, salesman: 'routeuser1', outletId: 1, docKind: 'sales',
      orderLines: [{ productId: 1, qty: 1, unitPrice: 1000, amount: 1000 }],
    },
  });
  expect(allowed.status).toBe(201);
});

// ============ Seed ============

test('re-seeding is rejected', async () => {
  const res = await call('POST', '/api/seed');
  expect(res.status).toBe(409);
});
