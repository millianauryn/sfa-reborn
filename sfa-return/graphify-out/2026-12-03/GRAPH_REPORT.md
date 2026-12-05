# Graph Report - sfa-return  (2026-12-03)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 495 nodes · 871 edges · 25 communities (22 shown, 3 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 1 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- store/index.ts
- src/App.tsx
- backend/package.json
- types/index.ts
- compilerOptions
- compilerOptions
- mobile/package.json
- dependencies
- compilerOptions
- middleware/auth.ts
- admin/package.json
- SyncService
- connection.ts
- ApiService
- LocationService
- devDependencies
- ApiService
- sales.ts
- dependencies
- src/index.ts
- compilerOptions
- devDependencies
- export.ts
- scripts
- scripts

## God Nodes (most connected - your core abstractions)
1. `useAuthStore` - 27 edges
2. `SyncService` - 20 edges
3. `compilerOptions` - 18 edges
4. `compilerOptions` - 17 edges
5. `lucide-react` - 16 edges
6. `compilerOptions` - 16 edges
7. `ApiService` - 14 edges
8. `api` - 14 edges
9. `LocationService` - 11 edges
10. `ApiService` - 11 edges

## Surprising Connections (you probably didn't know these)
- `OutletCardProps` --references--> `Outlet`  [EXTRACTED]
  mobile/src/components/OutletCard.tsx → mobile/src/db/models.ts
- `OutletWithCallPlan` --inherits--> `Outlet`  [EXTRACTED]
  mobile/src/store/index.ts → mobile/src/db/models.ts
- `ProductWithPrincipal` --inherits--> `Product`  [EXTRACTED]
  mobile/src/store/index.ts → mobile/src/db/models.ts
- `AdminAuthVariables` --references--> `AdminUser`  [EXTRACTED]
  backend/src/middleware/auth.ts → backend/src/types/index.ts
- `SalesAuthVariables` --references--> `Sales`  [EXTRACTED]
  backend/src/middleware/auth.ts → backend/src/types/index.ts

## Import Cycles
- None detected.

## Communities (25 total, 3 thin omitted)

### Community 0 - "store/index.ts"
Cohesion: 0.05
Nodes (54): App(), OutletCard(), OutletCardProps, styles, styles, SyncIndicator(), SyncIndicatorProps, adapter (+46 more)

### Community 1 - "src/App.tsx"
Cohesion: 0.09
Nodes (39): App(), Layout(), navigation, ProtectedRoute(), ProtectedRouteProps, CallPlanItem, CallPlanPage(), Outlet (+31 more)

### Community 2 - "backend/package.json"
Cohesion: 0.06
Nodes (33): exceljs, dependencies, bcrypt, csv-stringify, exceljs, hono, @hono/node-server, jsonwebtoken (+25 more)

### Community 3 - "types/index.ts"
Cohesion: 0.10
Nodes (22): DashboardResponse, LoginRequest, LoginResponse, Order, OrderItem, OrderItemWithProduct, OrderWithDetails, Outlet (+14 more)

### Community 4 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowImportingTsExtensions, baseUrl, isolatedModules, jsx, lib, module, moduleResolution (+12 more)

### Community 5 - "compilerOptions"
Cohesion: 0.10
Nodes (19): compilerOptions, baseUrl, declaration, declarationMap, esModuleInterop, forceConsistentCasingInFileNames, lib, module (+11 more)

### Community 6 - "mobile/package.json"
Cohesion: 0.10
Nodes (19): axios, react, name, private, version, @babel/core, @babel/preset-env, @babel/preset-react (+11 more)

### Community 7 - "dependencies"
Cohesion: 0.10
Nodes (20): dependencies, axios, date-fns, @nozbe/watermelondb, react, react-native, @react-native-async-storage/async-storage, react-native-geolocation-service (+12 more)

### Community 8 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowSyntheticDefaultImports, baseUrl, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, jsx, lib (+10 more)

### Community 9 - "middleware/auth.ts"
Cohesion: 0.20
Nodes (13): adminAuth, AdminAuthVariables, generateAdminToken(), generateSalesToken(), requirePermission(), salesAuth, SalesAuthVariables, app (+5 more)

### Community 10 - "admin/package.json"
Cohesion: 0.12
Nodes (15): axios, date-fns, eslint, react, @types/react, typescript, zustand, name (+7 more)

### Community 12 - "connection.ts"
Cohesion: 0.18
Nodes (8): db, pool, testConnection(), migrations, permissionSeeds, runMigrations(), bcrypt, mysql2

### Community 14 - "LocationService"
Cohesion: 0.18
Nodes (4): DualLocation, LocationCoords, LocationService, react-native-geolocation-service

### Community 15 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, @babel/core, @babel/preset-env, @babel/preset-react, @babel/preset-typescript, eslint, jest, metro-react-native-babel-preset (+4 more)

### Community 17 - "sales.ts"
Cohesion: 0.18
Nodes (7): syncOrderItemSchema, syncOrderSchema, syncVisitSchema, OfflineDataResponse, SyncOrder, SyncOrderItem, SyncVisit

### Community 18 - "dependencies"
Cohesion: 0.20
Nodes (10): dependencies, axios, date-fns, exceljs, file-saver, lucide-react, react, react-dom (+2 more)

### Community 19 - "src/index.ts"
Cohesion: 0.24
Nodes (8): app, PORT, errorHandler, notFoundHandler(), app, app, app, @hono/node-server

### Community 20 - "compilerOptions"
Cohesion: 0.22
Nodes (8): compilerOptions, allowSyntheticDefaultImports, composite, module, moduleResolution, skipLibCheck, strict, include

### Community 21 - "devDependencies"
Cohesion: 0.25
Nodes (8): devDependencies, eslint, @types/file-saver, @types/react, @types/react-dom, typescript, vite, @vitejs/plugin-react

### Community 22 - "export.ts"
Cohesion: 0.25
Nodes (3): applyTerritoryFilter(), app, csv-stringify

### Community 23 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, android, ios, lint, start, test

### Community 24 - "scripts"
Cohesion: 0.40
Nodes (5): scripts, build, dev, lint, preview

## Knowledge Gaps
- **27 isolated node(s):** `axios`, `react`, `@types/file-saver`, `@types/react-dom`, `bun-types` (+22 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 289 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `exceljs` connect `backend/package.json` to `admin/package.json`?**
  _High betweenness centrality (0.299) - this node is a cross-community bridge._
- **What connects `axios`, `react`, `@types/file-saver` to the rest of the system?**
  _27 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `store/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05350140056022409 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `src/App.tsx` to `admin/package.json`?**
  _High betweenness centrality (0.106) - this node is a cross-community bridge._
- **Should `src/App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.08779631255487269 - nodes in this community are weakly interconnected._
- **Why does `hono` connect `middleware/auth.ts` to `backend/package.json`, `types/index.ts`, `sales.ts`, `src/index.ts`, `export.ts`?**
  _High betweenness centrality (0.098) - this node is a cross-community bridge._
- **Should `backend/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.058823529411764705 - nodes in this community are weakly interconnected._