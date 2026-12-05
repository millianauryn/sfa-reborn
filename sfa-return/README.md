# SFA Return - Sales Force Automation System

Sistem manajemen sales force untuk mobile sales (Android) dengan admin dashboard web. Dibangun dengan arsitektur modern: React Native (mobile), React + Vite (admin), Bun + Hono (backend), MariaDB (database).

## 🏗️ Arsitektur Sistem

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Mobile App    │     │  Admin Web      │     │  Backend API    │
│  (React Native) │◄───►│   (React+Vite)  │◄───►│  (Bun + Hono)   │
└─────────────────┘     └─────────────────┘     └────────┬────────┘
                                                         │
                                                ┌────────▼────────┐
                                                │   MariaDB       │
                                                │   Database      │
                                                └─────────────────┘
```

## 📱 Fitur Mobile (Sales)

### Core Features
- **Login Sales** - Autentikasi dengan JWT token
- **Offline-First** - Semua data tersimpan lokal (SQLite via WatermelonDB)
- **Call Plan** - Daftar outlet wajib kunjungi per sales
- **Input Order (EC)** - Multi produk dengan qty Karton/Box/Pcs
- **GPS Auto-Capture** - Lokasi sales & customer saat order
- **Visit Tracking** - Actual Route / Non-Route / Non-Territory
- **No Order Visit** - Foto + alasan wajib jika tidak order
- **Background Sync** - Batch 10 records per sync, retry otomatis

### Order Flow
```
Pilih Outlet → Validasi Territory → Input Produk → Konfirmasi 
→ GPS Auto-Capture → Simpan Offline → Background Sync
```

### Color Coding
- 🔴 **Merah** = Non-Route (di luar call plan tapi masih wilayah)
- ⚫ **Hitam** = Route (sesuai call plan)

## 🖥️ Fitur Admin Dashboard

### Master Data
- **Sales** - CRUD, assign principal & territory
- **Outlets** - CRUD + kode outlet + koordinat GPS
- **Call Plan** - Assign outlet ke sales (many-to-many)
- **Products** - CRUD + harga per unit (Karton/Box/Pcs)
- **Principals** - Brand management
- **Territories** - Wilayah management

### Monitoring & Tracking
- **Dashboard Real-time** - Order hari ini, visit, sales aktif
- **Order List** - Filter + detail + GPS location + color coding
- **Visit List** - Foto review + alasan no-order + GPS
- **Sales Performance** - EC rate, coverage, ranking

### Role-Based Access (RBAC)
| Role | Akses |
|------|-------|
| **Super Admin** | Full access + manage users + custom permissions |
| **Supervisor** | Custom permissions per user + territory filtering |

### Export Data
- **CSV** - Untuk import database/analisis
- **Excel** - Multi-sheet, formatting otomatis, siap presentasi
- **Filter** - Tanggal, sales, wilayah, tipe order, pembayaran

## 🗄️ Database Schema (MariaDB)

### Core Tables
- `principals` - Brand/principal
- `territories` - Wilayah/area
- `sales` - Sales force (mobile users)
- `outlets` - Outlet/toko + kode + GPS
- `sales_call_plan` - Relasi sales ↔ outlet (call plan)
- `products` - Katalog produk + harga per unit
- `orders` - Entry Call (EC) + GPS + payment method
- `order_items` - Detail produk per order
- `visits` - Tracking kunjungan + foto + alasan

### Admin Tables
- `admin_users` - Super admin & supervisor
- `supervisor_territories` - Wilayah per supervisor
- `permissions` - Daftar permission granular
- `supervisor_permissions` - Permission per supervisor

## 🚀 Quick Start

### Prerequisites
- Docker & Docker Compose
- Node.js 20+ (untuk development lokal)
- Bun 1.1+ (backend)

### With Docker (Recommended)
```bash
# Clone & masuk direktori
cd sfa-return

# Start semua services
docker-compose up -d

# Cek logs
docker-compose logs -f

# Akses:
# Admin: http://localhost:5173
# API: http://localhost:3000
# DB: localhost:3306
```

### Development Lokal

#### Backend
```bash
cd backend
cp .env.example .env
# Edit .env dengan config database
bun install
bun run db:migrate
bun run db:seed
bun run dev
```

#### Admin
```bash
cd admin
npm install
npm run dev
# Akses: http://localhost:5173
```

#### Mobile
```bash
cd mobile
npm install
# Android
npx react-native run-android
# iOS (macOS only)
npx react-native run-ios
```

## 🔐 Default Login

### Admin
- **Super Admin**: `superadmin@sfa.com` / `superadmin123`
- **Supervisor**: `admin@sfa.com` / `admin123`

### Sales (Mobile)
- `budi@sfa.com` / `budi123` (Unilever, Jakarta Timur)
- `andi@sfa.com` / `andi123` (Wings, Jakarta Timur)
- `siti@sfa.com` / `siti123` (Unilever, Jakarta Selatan)

## 📦 API Endpoints

### Auth
```
POST   /api/auth/login           # Login (admin & sales)
POST   /api/auth/refresh         # Refresh token
GET    /api/auth/me              # Current user
```

### Sales (Mobile)
```
GET    /api/sales/offline-data   # Download master data
POST   /api/sales/orders/sync-batch     # Sync orders (batch 10)
POST   /api/sales/visits/sync-batch     # Sync visits (batch 10)
POST   /api/sales/uploads/photo         # Upload foto
```

### Admin
```
GET    /api/admin/dashboard              # Dashboard stats
GET    /api/admin/sales                  # CRUD sales
GET    /api/admin/outlets                # CRUD outlets
GET    /api/admin/call-plan              # Manage call plan
GET    /api/admin/products               # CRUD products
GET    /api/admin/orders                 # List orders + filter
GET    /api/admin/visits                 # List visits + filter
GET    /api/admin/reports/performance    # Sales performance
GET    /api/admin/export/orders          # Export orders
GET    /api/admin/export/visits          # Export visits
GET    /api/admin/export/performance     # Export performance
```

## 🎨 Color Coding Reference

### Order Type
| Type | Warna | Keterangan |
|------|-------|------------|
| Route | ⚫ Hitam | Sesuai call plan |
| Non-Route | 🔴 Merah | Di luar call plan (masih wilayah) |

### Payment Method
| Method | Badge |
|--------|-------|
| Cash | 🟢 Hijau |
| Kredit | 🟠 Orange |

### Visit Type
| Type | Warna |
|------|-------|
| Actual Route | ⚫ Hitam |
| Actual Non-Route | 🔴 Merah |
| Non-Territory | 🔴 Merah (bg-red-600) |

## 📱 Mobile App Requirements

### Permissions (Android)
```xml
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" />
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
<uses-permission android:name="android.permission.WAKE_LOCK" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
```

### Build APK
```bash
cd mobile
# Debug
npx react-native build-android --variant=debug
# Release
npx react-native build-android --variant=release
# Output: android/app/build/outputs/apk/
```

## 🔧 Environment Variables

### Backend (.env)
```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=sfa_user
DB_PASSWORD=sfapassword
DB_NAME=sfa_db
JWT_SECRET=your-super-secret-jwt-key-min-32-chars
SALES_JWT_SECRET=your-super-secret-sales-jwt-key-min-32-chars
PORT=3000
NODE_ENV=development
BASE_URL=http://localhost:3000
UPLOAD_DIR=./uploads/photos
```

### Admin (.env)
```env
VITE_API_URL=http://localhost:3000/api
```

## 📊 Export Formats

### CSV
- Kompatibel Excel, Google Sheets, database
- Encoding UTF-8
- Header: Indonesian labels

### Excel (.xlsx)
- Multi-sheet untuk laporan kompleks
- Auto-formatting: currency, date, percentage
- Auto-filter & frozen headers
- Currency format: Rp 1.000.000

## 🔒 Security

- JWT Authentication (access + refresh tokens)
- Role-based access control (RBAC)
- Password hashing: bcrypt (cost 10)
- SQL injection protection: parameterized queries
- CORS configured for specific origins
- Photo upload validation (type, size)

## 📈 Performance

- **Backend**: Bun + Hono (10k+ req/s)
- **Database**: MariaDB with proper indexing
- **Mobile**: Offline-first, sync batch 10 records
- **Admin**: React + Vite (fast HMR, optimized build)

## 🐛 Troubleshooting

### Mobile GPS tidak akurat
- Pastikan GPS mode: High Accuracy
- Cek permission location
- Test di outdoor

### Sync gagal
- Cek koneksi internet
- Cek logs backend: `docker-compose logs backend`
- Pastikan token belum expired

### Admin tidak load data
- Cek CORS di backend
- Cek network tab browser
- Pastikan token valid

## 📝 License

MIT License - Feel free to use for commercial projects.

## 🤝 Contributing

1. Fork repository
2. Create feature branch
3. Commit changes
4. Push to branch
5. Create Pull Request

---

**SFA Return** - Modern Sales Force Automation untuk tim sales mobile Indonesia 🇮🇩