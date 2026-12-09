# SFA Return — Web Dashboard

React 19 + Vite 8 + TypeScript dashboard for the SFA incentive backend
(`../sfa-backend`, Bun + Elysia). Tailwind CSS v4 design tokens, TanStack Query,
Zustand, Recharts, lucide-react.

## Pages

| Route | Page | Access |
|---|---|---|
| `/login` | Login (cookie session) | public |
| `/dashboard` | Stats + charts: docs per period, Draft/Final split, incentive per salesman | any role |
| `/orders` | Document list with search/filter/pagination, detail panel with golongan + criteria rows, finalize/delete actions | observer = read-only |
| `/map` | Activity distribution per wilayah/branch (live GPS pending a backend endpoint) | any role |
| `/users` | Registered accounts | superadmin only |

## Setup

```bash
npm install

# 1. Start the backend first (../sfa-backend) — it serves the API and auth cookie.
#    Dev proxy: /api → http://localhost:3003 (see vite.config.ts)

# 2. Start the dashboard
npm run dev       # http://localhost:5174

# Production build
npm run build     # tsc -b && vite build
npm run preview
```

Default seeded login (dev): `super` / `super123` (set via `SUPERADMIN_PASSWORD`
on the backend).

## Auth model

- Login posts to `/api/auth/login`; the backend sets an HttpOnly `session_token`
  cookie (24h) and the web client keeps a localStorage session flag.
- On boot the flag triggers `GET /api/auth/me` to restore the session;
  a 401 clears it.
- Logout calls `POST /api/auth/logout` (server-side session invalidation).
- Role gating: `observer` gets no mutation buttons; `/users` redirects
  non-superadmins to the dashboard.

## Notes

- `npm run lint` uses oxlint.
- Design tokens live in `src/index.css` (`@theme` — colors, type scale, radii).
