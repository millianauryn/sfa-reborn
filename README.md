# SFA Reborn

Sales Force Automation untuk distributor FMCG: aplikasi mobile untuk salesman lapangan (ambil order, kunjungan outlet, penagihan AR, tracking GPS), dashboard web untuk admin/supervisor (monitoring, approval, laporan), dan satu backend REST.

Alur kerja harian salesman di mobile mengikuti urutan yang tidak bisa dilompati: **Absen Go → Start Visit (outlet pertama) → Verifikasi Faktur → Back to Office → End of Day → Sync**. Timer otomatis berjalan berdasarkan radius outlet (50 m): di dalam radius = menit per outlet, di luar radius = time travel, dan tombol Istirahat mem-pause semuanya. Pencatatan GPS hanya hidup antara Start Visit dan End of Day.

## Fitur utama

- **Mobile (Expo SDK 58, sales-only)** — login dengan device binding (1 akun = 1 HP), call plan harian, order entry 3 langkah (multi-satuan karton/box/pcs, bonus, diskon item, PPN, foto outlet), AR collection multi-tender (Tunai/Transfer/Cheq/Giro/QRIS), return dengan alasan, stock gudang/van + request stock van & unloading, register outlet baru (approval), approvals, inbox, dan sync offline (antrian SQLite, batch idempotent, auto-sync).
- **Call Plan permanen** — rute salesman↔outlet ditetapkan sekali di web; daftar PJP dibuat otomatis setiap hari dan statusnya reset harian, lengkap dengan penanda PJP/Non-PJP, pause dengan alasan, dan skip dengan alasan.
- **Web (React + Vite + Tailwind + MapLibre)** — dashboard, field orders, payments & AR, approval center, verifikasi invoice, returns, stock outlet/gudang/van, trade promo, live tracking 2D + playback, history of visit, activity progress, call plan, dan laporan (penjualan, collection, PJP/EC). Semua dropdown dapat dicari; filter peta Region → Cabang → Sales.
- **Push notifications** — mobile via Expo Push/FCM (token terdaftar setelah login, ketuk membuka layar tujuan) dan web via Web Push/VAPID. Isi notifikasi selalu juga tersimpan ke inbox dalam aplikasi.
- **Backend (Elysia + Bun + Drizzle)** — REST `/api/*`, SQLite untuk development dan MariaDB untuk production dengan schema yang sama, RBAC 7 role, audit log, session token opaque (hash SHA-256), rate-limit login, dan total order selalu dihitung ulang di server.

## Struktur repo

```
sfa-backend/          Elysia API + Drizzle (SQLite dev / MariaDB prod), tests
sfa-web/              React admin dashboard (Vite, Tailwind, MapLibre/mapcn)
sfa-return-mobile/    Expo mobile app untuk salesman (Android)
compose.dev.yml       Stack dev (backend :3004, web :5174)
compose.prod.yml      Stack production (MariaDB + backend + web statis)
scripts/backup.sh     Backup DB + foto upload production
```

## Quick start (development)

Prasyarat: [Bun](https://bun.sh), Node.js 20+, dan Docker/Kiri untuk stack container — atau jalankan langsung di host.

```bash
# Backend + web via containers (dev)
kiri compose -f compose.dev.yml up -d
#   API:  http://localhost:3004/api/health
#   Web:  http://localhost:5174

# Mobile (host): Metro, lalu hubungkan HP
cd sfa-return-mobile
bun install
npx expo start            # Metro di :8082
adb reverse tcp:3004 tcp:3004   # API lewat USB untuk HP fisik
```

Akun seed development (hanya untuk dev lokal, ganti di production):

| Username | Password | Role |
|---|---|---|
| `super` | `super123` | Superadmin |
| `sales1` | `sales1234` | Sales (SLS01) |
| `sales2` | `sales1234` | Sales (SLS02) |

Seed pertama kali: `POST /api/seed` (di production hanya bisa saat tabel users masih kosong, dengan `SUPERADMIN_PASSWORD` terisi).

## Production

```bash
cp .env.production.example .env.production   # isi semua secret
kiri compose --env-file .env.production -f compose.prod.yml up -d --build
```

- Semua secret wajib terisi di `.env.production` (password MariaDB, `SUPERADMIN_PASSWORD`, `CORS_ORIGINS`) — compose menolak start bila kosong.
- Web disajikan nginx (proxy `/api/` ke backend); TLS/domain publik ditangani reverse proxy di host (Caddy/nginx/Cloudflare) yang menunjuk ke `WEB_PORT`.
- Backup berkala: `./scripts/backup.sh` (dump DB + arsip foto, retensi 14 hari) — simpan salinannya di luar server.
- Mobile production: build/OTA dengan `EXPO_PUBLIC_API_URL=https://<domain>/api`. Jangan pakai URL tunnel `trycloudflare.com` — URL-nya berubah setiap proses tunnel restart.

Detail deployment ada di `compose.prod.yml` dan `.env.production.example`.

## Push notifications

- **Mobile (FCM):** file `google-services.json` (package `com.sfareturn.mobile`) sudah termasuk di `sfa-return-mobile/`; kredensial FCM V1 di-upload sekali ke EAS (`npx eas-cli@latest credentials`). Perubahan native seperti ini butuh build APK baru, tidak cukup OTA.
- **Web (Web Push/VAPID):** generate kunci dengan `bunx web-push generate-vapid-public-key`, isi `WEB_PUSH_PUBLIC_KEY`/`WEB_PUSH_PRIVATE_KEY` di `.env.production`. Web push membutuhkan HTTPS.

## Testing

```bash
cd sfa-backend && bun test                 # API tests (SQLite in-memory)
cd sfa-web && npm run build                # typecheck + production build
cd sfa-return-mobile && bun test           # unit tests
cd sfa-return-mobile && npx tsc --noEmit   # typecheck mobile
```

## Catatan

- Mobile khusus untuk salesman; admin/supervisor/direksi hanya memakai web.
- Order di luar rute PJP tetap bisa diambil dan ditandai **Non PJP** untuk direview supervisor (pola ESKA).
- Setelah End of Day, semua timer berhenti dan semua input lapangan terkunci sampai Absen Go berikutnya.
- APK Android tersedia sebagai aset di [GitHub Releases](https://github.com/millianauryn/sfa-reborn/releases).
