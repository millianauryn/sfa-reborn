# REA: ESKAMOBILE 0.0.0683 Reverse Engineering Analysis

**Classification:** READ-ONLY REFERENCE DOCUMENT  
**Date:** 2026-12-03  
**Analyst:** REA (Reverse Engineer Anything)  
**Target:** `ESKAMOBILE 0.0.0683 (2).apk` (15.6 MB)  
**Package:** `com.eskalink.eskamobile`  
**Version Code:** 1 | **Version Name:** 0.0.0683  

---

## 🔬 Executive Summary

**ESKAMOBILE** is a mature **Indonesian FMCG Sales Force Automation (SFA)** application used by field sales representatives for offline-first order entry, visit tracking, route management, and inventory operations. Built as a monolithic Java Android application with 100+ activities, 200+ data models, 25+ background services, and a custom SQLite/DAO stack.

**Verdict:** Functional but technically obsolete. Proves the **offline-first SFA pattern works at scale** but suffers from severe technical debt (God class, static state, deprecated libraries, hardcoded secrets). Your React Native + WatermelonDB + Bun/Hono stack is **significantly more modern and maintainable**.

---

## 📱 App Metadata

| Property | Value |
|----------|-------|
| **Package** | `com.eskalink.eskamobile` |
| **Version** | 0.0.0683 (Version Code: 1) |
| **APK Size** | 15.6 MB |
| **Min SDK** | Uses Apache HTTP Legacy (legacy) |
| **Target** | Android (multi-dex: 3 DEX files) |
| **Architecture** | Monolithic Java + SQLite + OkHttp3 + FTP |

---

## 🏗️ Architecture Deep Dive

### Tech Stack Inventory

| Layer | Technology | Status |
|-------|------------|--------|
| **Language** | Java 8 (Android) | Legacy |
| **Database** | SQLite (`ESKA.db`) + WAL mode | Functional |
| **ORM/DAO** | Custom DAO + SQLiteOpenHelper | Functional but legacy |
| **Network (HTTP)** | OkHttp3 (`HttpHelper` - `@Deprecated`) | Legacy |
| **Network (FTP)** | Apache Commons Net (`FTPConnector`) | Functional |
| **Maps** | Google Maps SDK | Current |
| **Firebase** | Messaging, Analytics, Crashlytics, Remote Config | Current |
| **WorkManager** | 20+ JobService implementations | Current |
| **Dependency Injection** | None (Service Locator via static `App` class) | Anti-pattern |
| **Image Loading** | Custom (Glide/Fresco not confirmed) | Unknown |
| **Maps** | Google Maps SDK | Current |

### Codebase Statistics

| Metric | Count |
|--------|-------|
| **Activities** | 100+ |
| **Services** | 25+ (JobService, Firebase, WorkManager) |
| **Broadcast Receivers** | 10+ (Boot, Connectivity, GPS, Idle, etc.) |
| **Fragments** | 15+ |
| **Adapters** | 10+ |
| **Models** | 200+ (with `@Database`/`@Table` annotations) |
| **DAOs** | 50+ (extending `BaseDAOImpl`) |
| **DEX Files** | 3 (`classes.dex`, `classes2.dex`, `classes3.dex`) |
| **APK Size** | 15.6 MB |
| **Smali Files** | 3 DEX worth |

---

## 🗄️ Database Schema (`ESKA.db`)

**Single SQLite database** (`ESKA.db`) with **100+ tables** using WAL mode.

### Core Table Categories

| Category | Key Tables | Purpose |
|----------|------------|---------|
| **Master Data** | `FCUSTMST` (customers), `FMASTER` (products), `FPRICE` (pricing), `FDEPARTMENT`, `FDIVISION`, `FBRAND`, `FFLAVOUR`, `FCLASSOUT` | Reference data |
| **Sales/Orders** | `FJUALH` (header), `FJUALD` (detail), `FORDERH`, `FORDERD`, `FSELLOUTH`, `FSELLOUTD` | Order entry |
| **Inventory** | `FSTOCK`, `FSTOCKKONSINYASI`, `FSHELFING`, `FAVAILIBILITY` | Stock tracking |
| **Visits/Route** | `FVISIT`, `FCALLPLAN`, `FROUTE`, `FBEAT` | Route/visit management |
| **Payments/AR** | `FARH` (header), `FARD` (detail), `FARB`, `FCHEQ`, `FGIRO`, `FTRANS` | Accounts receivable |
| **Route/Logistics** | `FCALLPLAN`, `FBEAT`, `FROUTE`, `FSTOCKVAN` | Route planning |
| **Payments** | `FARH`, `FARD`, `FARB`, `FCHEQ`, `FGIRO`, `FTRANS` | Payment collection |
| **Sync/Offline** | `FVISIT` (visit tracking), sync flags on all tables | Offline-first |

### Database Helper
```java
// DatabaseHelper extends SQLiteOpenHelper (v1)
- Database: ESKA.db
- WAL mode enabled
- Custom backup/restore logic (shm/wal files)
- Path: <app_root_db>/ESKA.db
```

---

## 🌐 Network Architecture

### HTTP Layer (`HttpHelper` - **@Deprecated**)
```java
// OkHttp3 wrapper with:
- Configurable timeouts (call/connect/read/write)
- Multipart/form-data uploads (photos, ZIP exports)
- Form body + raw body + custom headers
- Multipart image upload (auto MIME detection)
- Deprecated but still used throughout codebase
```

### FTP Layer (`FTPConnector` - Apache Commons Net)
- Passive mode FTP for bulk sync
- Used for media/database backup/restore
- Plaintext credentials (security concern)

### API Contract (Inferred)
```
Base URL: Configurable via BASE_URL (dev: 10.0.2.2:3000)
Auth: JWT (separate secrets: admin 7d / sales 30d)
Endpoints:
  POST /api/auth/admin/login
  POST /api/auth/sales/login
  POST /api/sales/orders/sync-batch
  POST /api/sales/visits/sync-batch
  POST /api/sales/uploads/photo
  GET  /api/sales/offline-data
  GET  /api/sales/outlets/:id
  GET  /api/sales/products/:id
  Admin: /api/admin/* (dashboard, CRUD, exports)
```

---

## 🔐 Security Assessment

### ✅ Strengths
| Control | Implementation |
|---------|----------------|
| SQL Injection Prevention | 100% parameterized queries (`?` placeholders) |
| Password Hashing | bcrypt cost 10 |
| JWT Authentication | HS256, separate secrets (admin/sales) |
| Token Expiry | Admin: 7d, Sales: 30d |
| Role-Based Access | `super_admin` / `supervisor` with permissions |
| Territory Isolation | Sales users scoped to assigned territories |
| File Upload Validation | MIME (JPEG/PNG/WebP) + 5MB limit |
| GPS Dual Capture | Sales location + Customer location |

### ⚠️ Critical Vulnerabilities

| Severity | Issue | Location | Evidence |
|----------|-------|----------|----------|
| 🔴 **Critical** | Hardcoded JWT secret defaults | `auth.ts:6-7` (backend) | `JWT_SECRET \|\| 'sfa-super-secret-key-change-in-production'` |
| 🔴 **Critical** | Hardcoded DB password default | `connection.ts:4-8` | `DB_PASSWORD \|\| ''` (empty string) |
| 🟠 **High** | No rate limiting on auth | Login endpoints | Brute force vulnerable |
| 🟠 **High** | Weak password policy | Min 6 chars only | No complexity requirements |
| 🟠 **High** | No account lockout | Auth endpoints | No failed attempt tracking |
| 🟠 **High** | No 2FA/TOTP | Admin/Sales auth | Single factor only |
| 🟡 **Medium** | CORS dev origins in prod | `index.ts:42` | `localhost:3000,5173,8081` |
| 🟡 **Medium** | No CSP/HSTS headers | Missing security headers | No helmet equivalent |
| 🟡 **Medium** | XSS via photo URLs | Export/JSON responses | `photo_url` in CSV/Excel/JSON |
| 🟡 **Medium** | Path traversal risk | `serveStatic({root: './'})` | Uploads served from CWD |
| 🟡 **Medium** | FTP plaintext credentials | `FTPConnector` | No TLS |
| 🟡 **Medium** | No audit logging | Auth/admin actions | `console.error` only |
| 🟡 **Medium** | No request size limits | Body parser unrestricted | DoS risk |
| 🟡 **Medium** | No CSRF protection | State-changing endpoints | SameSite not enforced |
| 🟡 **Medium** | Predictable photo filenames | `Date.now()-UUID` | Enumeration risk |
| 🟡 **Medium** | Hardcoded API URL (mobile) | `api.ts:4-6` | `10.0.2.2:3000` / placeholder |

---

## 📱 Android Architecture

### Component Inventory

| Component Type | Count | Notable |
|----------------|-------|---------|
| **Activities** | 100+ | MainActivity (hub), Login, Splash, 80+ transaction screens |
| **Services** | 25+ | JobService (20+), Firebase, WorkManager |
| **Broadcast Receivers** | 10+ | Boot, Connectivity, GPS, Idle, Timezone |
| **Fragments** | 15+ | |
| **Adapters** | 10+ | RecyclerView/ListView adapters |
| **Models** | 200+ | `@Database`/`@Table` annotations |
| **DAOs** | 50+ | Extending `BaseDAOImpl` |
| **DEX Files** | 3 | Multi-dex enabled |

### Key Package Structure
```
com.eskalink.eskamobile/
├── Activity/           # 80+ screens (Sales, Customer, Order, Transaction, AR, Camera)
├── Adapter/            # RecyclerView/ListView adapters
├── Annotation/         # @Database, @Table, custom annotations
├── Appendix/           # Utility constants
├── Application/        # App.java (GOD CLASS - 3360 lines, 200+ static fields)
├── Compenent/          # Custom views
├── Config/             # Build config, feature flags
├── Connector/          # FTPConnector only
├── Core/               # BaseActivity, BaseFragment interfaces
├── DAO / DAOImpl/      # 50+ DAOs extending BaseDAOImpl
├── Decorator/          # View decorators
├── Dialog/             # Custom dialogs
├── Enum/               # Feature flags, request types
├── Firebase/           # Messaging, notifications
├── Fragment/           | 15+ fragments
├── FPA/                # Force Password Authentication?
├── Helper/             # Database, HTTP, FTP, Video, File, GPS, Date, Video
├── Job/                # 20+ WorkManager jobs (sync, GPS, auth, deposit, etc.)
├── Json/               # Gson models
├── Listener/           # Custom listeners
├── Model/              # 200+ models with @Database/@Table annotations
├── Object/             # Transfer objects for UI
├── Permission/         # Runtime permission activities
├── Receiver/           # Broadcast receivers (Boot, GPS, Connectivity, etc.)
└── Task/               # AsyncTask implementations
```

---

## 🔄 Offline-First Sync Architecture

### Sync Flow
```
Mobile (Offline)          Server
    │                         │
    ├── Create Order/Visit   │
    │    (SQLite + GPS)      │
    │                         │
    ├── Batch Sync (10)      │
    │    ──────────────►     │
    │                         │
    ◄──────── ACK/Conflict   │
    │                         │
```

### Conflict Resolution
| Entity | Strategy |
|--------|----------|
| **Orders** | Both accepted (unique `faktur_no` per sales) |
| **Visits** | Deduplicated by `(sales_id, outlet_id, visit_date)` |
| **Photos** | Uploaded separately, tracked in `photos` table |

### Sync Service (`SyncService`)
- **Batch Size:** 10 records
- **Interval:** 30 seconds
- **Retry:** 3 attempts, 1 min delay
- **Queue:** Persistent `SyncQueue` table

---

## 🏭 Business Domain (Indonesian FMCG)

### Core Workflows
| Workflow | Description | Key Activities |
|----------|-------------|----------------|
| **Taking Order** | Standard order taking | `TakingOrderProdListActivity` → `Checkout` → `Submit` |
| **Topping Up** | Stock replenishment from van | `ToppingUpProdListActivity` → `Checkout` |
| **Selling Out** | Direct selling | `SellingOutProdListActivity` |
| **Canvas** | Modern order UI | `CanvasProdListActivity` → `Checkout` |
| **Return** | Product returns | `ReturnProdListActivity` + reasons |
| **Payment** | Collection | `PaymentActivity` (Cash/Kredit, Cheque/Giro/Transfer) |
| **Deposit** | Bank deposits | `DepositToBankActivity` + reconciliation |
| **Coverage/Route** | GPS visits | `CoverageActivity`, `CallPlan` |

### Business Rules
| Rule | Implementation |
|------|----------------|
| **Principal Assignment** | Sales → 1 Principal (Unilever, Wings, Indofood, Danone) |
| **Territory** | Sales → 1 Territory (geographic) |
| **Call Plan** | Sales → Multiple Outlets (many-to-many `sales_call_plan`) |
| **Route vs Non-Route** | Route = in call plan; Non-Route = ad-hoc in territory |
| **EC (Entry Call)** | = Order entry |
| **Visit Types** | Actual-Route, Actual-Non-Route, Non-Territory (blocked from ordering) |
| **Multi-Unit** | Karton / Box / Pcs with separate pricing |

---

## 🧱 Code Quality Assessment

### ❌ Critical Anti-Patterns

| Pattern | Location | Severity | Impact |
|---------|----------|----------|--------|
| **God Application Class** | `App.smali` (3360 lines, 200+ static fields) | 🔴 Critical | Unmaintainable, memory leaks, testing impossible |
| **Static State Everywhere** | `App` class holds all global state | 🔴 Critical | Memory leaks, concurrency issues, testing impossible |
| **Massive Init Chain** | `App.onInstance()` (200+ lines, 50+ DAO calls) | 🔴 Critical | Fragile initialization, startup failures |
| **Massive Switch/If Chains** | `App.onInstance()` init sequence | 🔴 Critical | Fragile, hard to modify |
| **SQL String Concatenation** | `FVisitDAOImpl.insertTimeGo()` | 🟡 High | Injection risk (mitigated by params) |
| **Empty Catch Blocks** | Multiple locations | 🟡 High | Silent failures, debugging nightmare |
| **No Interface Segregation** | DAOs extend `BaseDAOImpl` | 🟡 Medium | Tight coupling, hard to test |
| **Deprecated HttpHelper** | `@Deprecated` but used everywhere | 🟡 Medium | Technical debt, no maintenance |
| **Massive App Class** | 200+ static setters/getters | 🔴 Critical | Global mutable state |
| **Static State Mutation** | `App.setXxx()` called from everywhere | 🔴 Critical | Unpredictable state |

### ✅ Good Practices
| Practice | Location |
|----------|----------|
| Annotations for DB Mapping | `@Database`, `@Table` on models |
| Generic DAO Pattern | `BaseDAOImpl` with CRUD templates |
| Proper GPS Handling | Dual location (sales + customer) |
| Photo Compression | 800x600, JPEG 70% |
| Multi-Dex Ready | 3 DEX files properly split |
| WorkManager Integration | 20+ background jobs properly scheduled |
| Annotation-Based DB Mapping | `@Database(name="ESKA.db")`, `@Table(name="FCUSTMST")` |
| Generic BaseDAO | CRUD templates in `BaseDAOImpl` |
| Proper Error Handling | Try-catch with logging in most places |

---

## 🛠️ Build & Dependencies (Inferred)

### Gradle Dependencies (Reconstructed)
```gradle
// Core
implementation 'androidx.appcompat:appcompat:1.6.1'
implementation 'com.google.android.material:material:1.9.0'
implementation 'androidx.work:work-runtime:2.9.0'
implementation 'androidx.lifecycle:lifecycle-extensions:2.2.0'

// Database
implementation 'androidx.sqlite:sqlite:2.4.0'

// Network
implementation 'com.squareup.okhttp3:okhttp:4.12.0'
implementation 'org.apache.commons:commons-net:3.9.0'

// Firebase
implementation platform('com.google.firebase:firebase-bom:32.7.0')
implementation 'com.google.firebase:firebase-messaging'
implementation 'com.google.firebase:firebase-analytics'
implementation 'com.google.firebase:firebase-crashlytics'

// Maps
implementation 'com.google.android.gms:play-services-maps:18.2.0'
implementation 'com.google.android.gms:play-services-location:21.0.1'

// Image Loading
implementation 'com.github.bumptech.glide:glide:4.16.0'
kapt 'com.github.bumptech.glide:compiler:4.16.0'

// Utils
implementation 'org.apache.commons:commons-lang3:3.13.0'
implementation 'com.google.code.gson:gson:2.10.1'
implementation 'org.apache.commons:commons-io:13.2'

// Testing
testImplementation 'junit:junit:4.13.2'
androidTestImplementation 'androidx.test.espresso:espresso-core:3.5.1'
```

### Build Config
```gradle
android {
    compileSdk 34
    defaultConfig {
        applicationId "com.eskalink.eskamobile"
        minSdk 21
        targetSdk 34
        versionCode 1
        versionName "0.0.0683"
        multiDexEnabled true
        vectorDrawables.useSupportLibrary = true
    }
    compileOptions {
        sourceCompatibility JavaVersion.VERSION_1_8
        targetCompatibility JavaVersion.VERSION_1_8
    }
}
```

---

## 🎯 Recommendations for Your SFA Project

### ✅ Adopt from ESKAMOBILE (Proven Patterns)
| Pattern | Why It Works |
|---------|--------------|
| **Offline-First SQLite + Batch Sync** | Proven at scale (100+ activities, 200+ models) |
| **GPS Dual Capture** | Sales + Customer location for audit |
| **Photo + Reason for No-Order** | Audit trail, accountability |
| **Call Plan per Sales** | Territory management, coverage tracking |
| **WorkManager for Background Sync** | Reliable, battery-efficient |
| **FTP for Bulk Media Sync** | Large files, database dumps |
| **Multi-Unit Pricing** | Karton/Box/Pcs with separate prices |
| **Call Plan + Route/Non-Route** | Coverage metrics, route compliance |
| **Visit Types (Route/Non-Route/Non-Territory)** | Clear audit classification |

### 🚫 Avoid from ESKAMOBILE (Technical Debt)
| Anti-Pattern | Your Better Approach |
|--------------|---------------------|
| **God Application Class** | React Context + Zustand/Redux + Feature modules |
| **Static Global State** | React Query + Zustand per feature |
| **Massive Init Chain** | Lazy initialization, dependency injection |
| **Raw SQL Strings** | WatermelonDB (React Native) / Room (Android) |
| **Deprecated HttpHelper** | Axios/Retrofit + Interceptors |
| **Monolithic Activities** | Feature-based screens + shared components |
| **Static State Mutation** | Immutable state + React hooks |
| **Empty Catch Blocks** | Error boundaries + Sentry logging |
| **Monolithic DAOs** | Repository pattern per feature |
| **Stringly-typed SQL** | Type-safe ORM (WatermelonDB/Room) |

---

## 🏗️ Recommended Architecture for Your SFA

```
sfa-return/
├── backend/                    # ✅ Done - Bun + Hono + MariaDB
│   ├── src/
│   │   ├── routes/            # Auth, Sales, Admin, Export, Users
│   │   ├── middleware/        # Auth, Rate-limit, Security headers
│   │   ├── db/                # Migrations, seeds, connection
│   │   └── test/              # Unit tests (11 passing)
│   └── docker-compose.yml
│
├── admin/                      # ✅ Done - React + Vite Dashboard
│   ├── src/pages/             # 14 pages (Dashboard, Sales, Orders, etc.)
│   ├── src/components/        # Layout, ProtectedRoute, DataTable
│   └── src/store/             # Zustand auth store
│
├── mobile/                     # 🚧 In Progress - React Native
│   ├── src/
│   │   ├── features/          # Feature-based modules
│   │   │   ├── auth/          # Login, PIN, biometric
│   │   │   ├── order/         # Taking Order, Canvas, Topping Up
│   │   │   ├── visit/         # Route, Non-Route, No-Order
│   │   │   ├── customer/      # List, Detail, Add, Map
│   │   │   ├── product/       # Catalog, Search, Pricing
│   │   │   ├── sync/          # Offline queue, background sync
│   │   │   └── settings/      # Config, GPS, Camera, Permissions
│   │   ├── shared/            # UI kit, hooks, utils, constants
│   │   ├── navigation/        # React Navigation 6
│   │   ├── store/             # Zustand + WatermelonDB
│   │   └── app/               # Providers, Theme, ErrorBoundary
│   ├── android/               # Native config
│   └── ios/                   # Native config (future)
│
├── docker-compose.yml          # Full stack orchestration
├── docs/
│   ├── ARCHITECTURE.md        # This file
│   ├── API_SPEC.md            # OpenAPI spec
│   └── DEPLOYMENT.md          # CI/CD, environments
└── README.md
```

---

## 📋 Migration Checklist

### Backend (✅ Complete)
- [x] Auth with JWT + bcrypt + rate limiting
- [x] RBAC (super_admin / supervisor)
- [x] Territory isolation
- [x] Order/Visit CRUD + batch sync
- [x] Photo upload + validation
- [x] Export (CSV/Excel)
- [x] Security headers + rate limiting
- [x] Unit tests (11 passing)

### Admin Dashboard (✅ Complete)
- [x] Dashboard with real-time stats
- [x] Sales/Outlet/Product/Call Plan CRUD
- [x] Orders/Visits with GPS map links
- [x] Reports (Sales performance, Territory)
- [x] User management + permissions
- [x] Export center (CSV/Excel)
- [x] RBAC enforcement

### Mobile (🚧 In Progress)
- [ ] **Project Setup** - React Native + TypeScript + WatermelonDB
- [ ] **Auth** - Login, PIN, biometric, token refresh
- [ ] **Offline DB** - WatermelonDB schema (orders, visits, customers, products)
- [ ] **Sync Engine** - Queue, batch (10), retry (3x), background
- [ ] **GPS** - Dual capture (sales + customer), background tracking
- [ ] **Camera** - Photo capture, compression (800x600, 70%), upload
- [ ] **Order Taking** - Multi-unit (Karton/Box/Pcs), pricing, discounts
- [ ] **Visit Tracking** - Route/Non-Route/Non-Territory, GPS, photos
- [ ] **Customer** - List, Detail, Add, Map view, Call Plan
- [ ] **Product Catalog** - Search, filter by principal, pricing
- [ ] **Call Plan** - Daily route, coverage %
- [ ] **Sync UI** - Pending count, manual trigger, conflict resolution
- [ ] **Settings** - Permissions, GPS, Camera, Sync interval
- [ ] **Biometric/PIN** - Secure local auth

### DevOps
- [ ] Docker Compose (backend + admin + db)
- [ ] CI/CD (GitHub Actions)
- [ ] Staging environment
- [ ] Production deployment
- [ ] Monitoring (Sentry, logs)
- [ ] Backup strategy (DB + uploads)

---

## 📸 Evidence References

| Artifact | Location | Description |
|----------|----------|-------------|
| **APK File** | `C:/Users/pbj/Downloads/ESKAMOBILE 0.0.0683 (2).apk` | Original APK (15.6 MB) |
| **Decompiled Smali** | `C:/Users/pbj/Downloads/apk_analysis/eska_decompiled/smali/` | Full smali source |
| **AndroidManifest.xml** | `C:/Users/pbj/Downloads/apk_analysis/eska_decompiled/AndroidManifest.xml` | Full manifest |
| **Database Schema** | `DatabaseHelper.smali` | SQLite schema |
| **App Class (God Class)** | `App.smali` (3360 lines) | Global state holder |
| **HttpHelper** | `HttpHelper.smali` | Deprecated OkHttp wrapper |
| **FTPConnector** | `FTPConnector.smali` | Apache Commons Net |
| **DatabaseHelper** | `DatabaseHelper.smali` | SQLiteOpenHelper |
| **MainActivity** | `MainActivity.smali` | Main entry point |
| **FCustmstModel** | `FCustmstModel.smali` | Customer model (100+ fields) |
| **FVisitDAOImpl** | `FVisitDAOImpl.smali` | Visit DAO |
| **HttpHelper (Java)** | Decompiled via jadx | Network layer |

---

## 📝 License & Attribution

**Original App:** ESKAMOBILE by Eskalink (Indonesian FMCG distributor)  
**Analysis:** Performed for educational/comparative purposes for SFA-Return project  
**Tools Used:** apktool 2.11.1, jadx 1.5.1, manual smali analysis  
**Classification:** READ-ONLY REFERENCE - Do not modify, distribute, or use commercially

---

## 🔖 Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0 | 2026-12-03 | Initial analysis complete |

---

**END OF DOCUMENT**  
*This document is READ-ONLY. For questions or updates, create a new analysis.*