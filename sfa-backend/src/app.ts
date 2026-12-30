// SFA Return — Elysia app assembly (routes only, no listen — see src/server.ts).
// Domain routes live in src/routes/*.ts and shared helpers in src/lib/*.ts;
// this file only wires CORS, the global auth gate, and the route plugins in
// their original registration order.
import Elysia from 'elysia';
import { cors } from '@elysiajs/cors';
import { getSessionUser } from './session';
import { unauthorized } from './lib/context';
import { healthRoutes } from './routes/health';
import { authRoutes } from './routes/auth';
import { documentsRoutes } from './routes/documents';
import { masterDataRoutes } from './routes/master-data';
import { usersRoutes } from './routes/users';
import { outletsRoutes } from './routes/outlets';
import { paymentsRoutes } from './routes/payments';
import { uploadsRoutes } from './routes/uploads';
import { approvalsRoutes } from './routes/approvals';
import { invoicesRoutes } from './routes/invoices';
import { returnsRoutes } from './routes/returns';
import { stockRoutes } from './routes/stock';
import { callplansRoutes } from './routes/callplans';
import { inboxRoutes } from './routes/inbox';
import { pushSubscriptionsRoutes } from './routes/push-subscriptions';
import { merchRoutes } from './routes/merch';
import { assetsRoutes } from './routes/assets';
import { reportsRoutes } from './routes/reports';
import { trackingRoutes } from './routes/tracking';
import { syncRoutes } from './routes/sync';
import { seedRoutes } from './routes/seed';
import { tilesRoutes } from './routes/tiles';

// CORS allowlist: dev web servers plus anything named in CORS_ORIGINS.
const ALLOWED_ORIGINS = new Set(
  (process.env.CORS_ORIGINS || 'http://localhost:5174,http://localhost:5173')
    .split(',').map((s) => s.trim()).filter(Boolean),
);

export const app = new Elysia()
  .use(cors({
    // Allowlist only — reflecting any Origin with credentials lets any site
    // read authenticated responses. Override per environment with CORS_ORIGINS.
    origin: (request) => ALLOWED_ORIGINS.has(request.headers.get('Origin') ?? ''),
    credentials: true,
  }))
  .onBeforeHandle({ as: 'global' }, async ({ request, set }) => {
    const path = new URL(request.url).pathname;

    // Public endpoints only — everything else requires a valid, unexpired session.
    if (path === '/api/health') return;
    if (path === '/api/auth/login') return;
    // Uploaded visit photos: random UUID names are the access key, and the
    // web app renders them in an <img> (no bearer header possible).
    if (path.startsWith('/api/uploads/') && request.method === 'GET') return;
    // Basemap tiles: public OpenFreeMap assets behind a path whitelist.
    // MapLibre fetches them from its Web Worker, which does not reliably
    // carry the session cookie — gating them blanks every map.
    if (path.startsWith('/api/tiles/') && request.method === 'GET') return;
    // Diagnostic report page (size-capped, harmless): must work even without
    // a session so the blank-map cause can be reported from any state.
    if (path === '/api/tiles/diag' && request.method === 'POST') return;
    // me/logout validate the token themselves (logout needs it to delete the session row)
    if (path === '/api/auth/me' || path === '/api/auth/logout') return;
    // Seed: the handler enforces its own rules (anonymous only in dev, or on
    // a fresh production install with an empty users table).
    if (path === '/api/seed') return;

    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
  })
  .use(healthRoutes)
  .use(authRoutes)
  .use(documentsRoutes)
  .use(masterDataRoutes)
  .use(usersRoutes)
  .use(outletsRoutes)
  .use(paymentsRoutes)
  .use(uploadsRoutes)
  .use(approvalsRoutes)
  .use(invoicesRoutes)
  .use(returnsRoutes)
  .use(stockRoutes)
  .use(callplansRoutes)
  .use(inboxRoutes)
  .use(pushSubscriptionsRoutes)
  .use(merchRoutes)
  .use(assetsRoutes)
  .use(reportsRoutes)
  .use(trackingRoutes)
  .use(syncRoutes)
  .use(tilesRoutes)
  .use(seedRoutes);
