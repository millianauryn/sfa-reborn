# SFA Return — Backend

Bun + Elysia + Drizzle ORM (bun:sqlite in dev, MariaDB/MySQL in prod) backend
for the SFA incentive system: positions (BM/SPV/SALES), master data with
multi-unit product pricing, incentive documents (Draft→Final) with outlet
links, fixed outlet locations, AR collections + payments, live GPS tracking
points, and the mobile offline sync queue.

Sibling projects (this monorepo): `../sfa-web` (admin dashboard) and
`../sfa-return-mobile` (field app).

## Setup

```bash
bun install

# 1. Start the server (PORT=3003 matches the sfa-web dev proxy)
PORT=3003 bun run dev   # listens on http://localhost:3003 (default 3001 when PORT is unset)

# 2. Seed the dev database (once)
curl -X POST http://localhost:3003/api/seed
# → creates superadmin (password from SUPERADMIN_PASSWORD env, dev fallback: super123)
```

Copy `.env.example` to `.env` to override `PORT`, `DATABASE_PATH`, `DB_DRIVER`,
`DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME`, `NODE_ENV`,
`SUPERADMIN_PASSWORD`, `CORS_ORIGINS` (comma-separated allowlist; dev default
`http://localhost:5174,http://localhost:5173` — set the real web origin in
production or credentialed browser requests fail). In `NODE_ENV=production`
the server refuses to boot without `SUPERADMIN_PASSWORD`, and `/api/seed`
requires a superadmin session.

### MariaDB (production driver)

```bash
docker compose up -d db
DB_DRIVER=mariadb DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=sfa \
  DB_PASSWORD=sfapassword DB_NAME=sfa_db bun run dev
```

Schema migrations are idempotent on boot for both drivers (CREATE TABLE IF
NOT EXISTS + guarded ALTERs for late-arriving columns).

## Scripts

| Script | What it does |
|---|---|
| `bun run dev` / `bun run start` | Start the server |
| `bun test` | Run the API test suite (in-memory SQLite, no network) |
| `bun run typecheck` | `tsc --noEmit` |

## Auth model

- Login: `POST /api/auth/login` → sets an HttpOnly `session_token` cookie **and**
  returns the token in the body (for non-browser clients using
  `Authorization: Bearer <token>`).
- Sessions expire after 24h; expiry is enforced and expired rows are purged.
- `POST /api/auth/logout` deletes the session row server-side.
- Roles: `superadmin` (everything) · `officer` (create/update/finalize/delete
  documents, sync, outlets, payments) · `observer` (read-only).

## API

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | public |
| POST | `/api/auth/login` | public |
| GET | `/api/auth/me` | current user + branchIds |
| POST | `/api/auth/logout` | invalidates the session |
| GET | `/api/documents` | `?limit=&offset=` |
| GET | `/api/documents/:id` | header + golonganRows + criteriaRows |
| POST | `/api/documents` | persists golonganRows AND criteriaRows; optional outletId |
| PATCH | `/api/documents/:id` | header fields; replaces child rows when provided; Final docs locked |
| POST | `/api/documents/:id/finalize` | Draft → Final |
| DELETE | `/api/documents/:id` | Draft only |
| GET | `/api/master-data` | divisions, principals, brands (with Karton/Box/PCS prices + promo), regions, branches (with coords) |
| GET | `/api/positions` | BM/SPV/SALES hierarchy |
| GET | `/api/criteria-definitions` | active criteria |
| GET | `/api/users` | superadmin only |
| GET | `/api/audit-logs` | superadmin only, `?limit=&offset=` |
| GET | `/api/sync/queue` | superadmin only — pending count + recent rows |
| GET | `/api/outlets` | fixed outlet locations; `?branch_id=` |
| POST | `/api/outlets` | register outlet (officer+), GPS coordinates required |
| GET | `/api/ar?outlet_id=` | credit limit, invoiced/paid/outstanding, open faktur list |
| POST | `/api/payments` | record payment against outlet/document (officer+) |
| GET | `/api/tracking` | GPS points for the live/visit maps; `?region_id=&branch_id=&salesman=&limit=`; each point carries nearest/fixed outlet resolution with distance + 50 m inRadius flag |
| POST | `/api/sync/batch` | mobile offline sync (see below) |
| POST | `/api/seed` | dev: public · prod: superadmin only |

## Mobile sync contract

```
POST /api/sync/batch
{ "deviceId": "abc", "operations": [
    { "id": "op-1", "entity": "document", "operation": "create",
      "payload": { "period": "...", "formatId": 1, "...": ...,
                   "golonganRows": [...], "criteriaRows": [...],
                   "gps": { "latitude": ..., "longitude": ..., "accuracy": ... },
                   "outletId": 3 } },
    { "id": "op-2", "entity": "checkin", "operation": "create",
      "payload": { "latitude": ..., "longitude": ..., "salesman": "...",
                   "positionId": 3, "outletId": 1, "label": "Kunjungan ..." } },
    { "id": "op-3", "entity": "outlet", "operation": "create", "payload": { ... } },
    { "id": "op-4", "entity": "payment", "operation": "create", "payload": { ... } }
] }

→ { "results": [ { "id": "op-1", "status": "synced" | "failed" | "conflict",
                   "serverId": 12, "error": "..." } ],
    "synced": 1 }
```

Every operation is recorded in the `sync_queue` table (device, user, entity,
payload, synced/failed). Updating a Final document yields `conflict`.

All mutations are written to `audit_logs` (login, logout, document lifecycle,
sync batches, outlets, payments, seed).

## Database

Dev: SQLite at `DATABASE_PATH` (default `./data/sfa.db`), auto-migrated on
boot. Production: MariaDB via `DB_DRIVER=mariadb` (mysql2 pool) with the
same idempotent migrations.
