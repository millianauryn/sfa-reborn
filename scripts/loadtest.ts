// Load test runner for SFA Reborn backend (Bun, no extra dependencies).
// Usage:
//   bun run scripts/loadtest.ts
// Env: BASE_URL (default http://localhost:3004), LOADTEST_USER, LOADTEST_PASSWORD,
//      LOADTEST_DURATION_SEC (per scenario, default 8), LOADTEST_CONCURRENCY (default "10,50")
//
// Measures req/s, p50/p95/p99 latency and errors per endpoint at each
// concurrency level. Intended for the local/dev backend with realistic data.

const BASE = (process.env.BASE_URL || 'http://localhost:3004').replace(/\/$/, '');
const USERNAME = process.env.LOADTEST_USER || 'super';
const PASSWORD = process.env.LOADTEST_PASSWORD || 'super123';
const DURATION_SEC = Number(process.env.LOADTEST_DURATION_SEC || 8);
const CONCURRENCIES = (process.env.LOADTEST_CONCURRENCY || '10,50')
  .split(',').map((s) => Number(s.trim())).filter((n) => n > 0);

async function login(): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`login failed: HTTP ${res.status}`);
  const json: any = await res.json();
  return json.token;
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function runScenario(name: string, path: string, token: string | null, concurrency: number): Promise<void> {
  const latencies: number[] = [];
  let errors = 0;
  let bytes = 0;
  const deadline = Date.now() + DURATION_SEC * 1000;

  const worker = async () => {
    while (Date.now() < deadline) {
      const t0 = performance.now();
      try {
        const res = await fetch(`${BASE}${path}`, {
          headers: token ? { authorization: `Bearer ${token}` } : {},
        });
        const buf = await res.arrayBuffer();
        bytes += buf.byteLength;
        if (!res.ok) errors++;
      } catch {
        errors++;
      }
      latencies.push(performance.now() - t0);
    }
  };

  await Promise.all(Array.from({ length: concurrency }, worker));
  latencies.sort((a, b) => a - b);
  const totalSec = DURATION_SEC;
  const rps = latencies.length / totalSec;
  console.log(
    `${name.padEnd(28)} c=${String(concurrency).padEnd(4)} req/s=${rps.toFixed(1).padStart(8)}`
    + ` p50=${percentile(latencies, 50).toFixed(0).padStart(5)}ms`
    + ` p95=${percentile(latencies, 95).toFixed(0).padStart(5)}ms`
    + ` p99=${percentile(latencies, 99).toFixed(0).padStart(5)}ms`
    + ` err=${errors} avgKB=${(bytes / 1024 / Math.max(1, latencies.length)).toFixed(1)}`,
  );
}

async function main(): Promise<void> {
  const token = await login();
  const master: any = await (await fetch(`${BASE}/api/master-data`, {
    headers: { authorization: `Bearer ${token}` },
  })).json();
  const principalId = master.principals?.[0]?.id;
  const branchId = master.branches?.[0]?.id;
  const period = new Date().toISOString().slice(0, 7);

  const scenarios: Array<[string, string, string | null]> = [
    ['health', '/api/health', null],
    ['master-data (all)', '/api/master-data', token],
    ['master-data?principal_id', `/api/master-data?principal_id=${principalId}`, token],
    ['outlets?branch_id&limit', `/api/outlets?branch_id=${branchId}&limit=100`, token],
    ['outlets (all, legacy)', '/api/outlets', token],
    ['documents?limit=50', '/api/documents?limit=50', token],
    ['scorecard', `/api/reports/scorecard?period=${period}`, token],
  ];

  console.log(`BASE=${BASE} duration=${DURATION_SEC}s concurrencies=${CONCURRENCIES.join(',')}`);
  for (const [name, path, tok] of scenarios) {
    for (const conc of CONCURRENCIES) {
      await runScenario(name, path, tok, conc);
    }
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
