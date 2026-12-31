// SFA Return — Drizzle Schema
// Dev: bun:sqlite | Prod: MariaDB (mirror in db/schema.mysql.ts)
import { sqliteTable, text, integer, real, primaryKey } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// ============ Users ============
export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  username: text('username').notNull().unique(),
  fullName: text('full_name'),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['superadmin', 'admin', 'supervisor', 'direksi', 'sales', 'officer', 'observer'] }).notNull(),
  salesCode: text('sales_code'),
  // Device binding for sales: when set, only this mobile device may log in.
  deviceId: text('device_id'),
  positionId: integer('position_id'),
  avatarKey: text('avatar_key'),
  avatarColor: text('avatar_color'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const sessions = sqliteTable('sessions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  tokenHash: text('token_hash').notNull().unique(),
  userId: integer('user_id').notNull().references(() => users.id),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// ============ Master Data ============
export const divisions = sqliteTable('divisions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  code: text('code'),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const principals = sqliteTable('principals', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  code: text('code'),
  address: text('address'),
  divisionId: integer('division_id').references(() => divisions.id),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const brands = sqliteTable('brands', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  principalId: integer('principal_id').notNull().references(() => principals.id),
  name: text('name').notNull(),
  // Multi-unit pricing (Karton / Box / PCS) for the product catalog
  priceKarton: real('price_karton'),
  priceBox: real('price_box'),
  pricePcs: real('price_pcs'),
  promo: text('promo'),
  barcode: text('barcode'),
  externalCode: text('external_code'),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const regions = sqliteTable('regions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const branches = sqliteTable('branches', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  code: text('code'),
  address: text('address'),
  city: text('city'),
  regionId: integer('region_id').references(() => regions.id),
  // Fixed office coordinates — anchors for the live tracking map
  latitude: real('latitude'),
  longitude: real('longitude'),
  // Office geofence radius override (meters); null = global office default.
  radiusM: integer('radius_m'),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const areas = sqliteTable('areas', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  branchId: integer('branch_id').references(() => branches.id),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const branchDivisions = sqliteTable('branch_divisions', {
  branchId: integer('branch_id').notNull().references(() => branches.id),
  divisionId: integer('division_id').notNull().references(() => divisions.id),
  isPrimary: integer('is_primary').notNull().default(0),
}, (t) => ({ pk: primaryKey({ columns: [t.branchId, t.divisionId] }) }));

// ============ Positions ============
export const positions = sqliteTable('positions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  salesCode: text('sales_code'),
  positionType: text('position_type', { enum: ['BM', 'SPV', 'SALES'] }).notNull(),
  joinDate: text('join_date'),
  parentPositionId: integer('parent_position_id'),
  branchId: integer('branch_id').references(() => branches.id),
  active: integer('active').notNull().default(1),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const positionBranches = sqliteTable('position_branches', {
  positionId: integer('position_id').notNull().references(() => positions.id),
  branchId: integer('branch_id').notNull().references(() => branches.id),
}, (t) => ({ pk: primaryKey({ columns: [t.positionId, t.branchId] }) }));

export const userBranches = sqliteTable('user_branches', {
  userId: integer('user_id').notNull().references(() => users.id),
  branchId: integer('branch_id').notNull().references(() => branches.id),
}, (t) => ({ pk: primaryKey({ columns: [t.userId, t.branchId] }) }));

// ============ Documents ============
export const documentFormats = sqliteTable('document_formats', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  version: text('version'),
  active: integer('active').notNull().default(1),
});

export const incentiveDocuments = sqliteTable('incentive_documents', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ownerId: integer('owner_id').notNull().references(() => users.id),
  formatId: integer('format_id').references(() => documentFormats.id),
  divisionId: integer('division_id').references(() => divisions.id),
  salesman: text('salesman'),
  salesmanPositionId: integer('salesman_position_id'),
  product: text('product'),
  period: text('period'),
  periodEnd: text('period_end'),
  docKind: text('doc_kind', { enum: ['sales', 'spv'] }).notNull().default('sales'),
  // ESKA-style flag: order taken outside today's PJP plan (e.g. out-of-town
  // outlet). Order is still recorded; supervisors review it as an exception.
  nonPjp: integer('non_pjp').notNull().default(0),
  positionId: integer('position_id'),
  outletId: integer('outlet_id'),
  status: text('status', { enum: ['Draft', 'Final'] }).notNull().default('Draft'),
  wilayah: text('wilayah'),
  // Order totals, computed server-side from order_lines + discount + tax.
  subtotal: real('subtotal'),
  discountTotal: real('discount_total'),
  taxRate: real('tax_rate'),
  taxTotal: real('tax_total'),
  grandTotal: real('grand_total'),
  photoUrl: text('photo_url'),
  kwitansi: text('kwitansi'), // JSON
  divisi: text('divisi'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Order lines (product x unit x qty x price), the ESKA FOrderD1 equivalent.
export const orderLines = sqliteTable('order_lines', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  documentId: integer('document_id').notNull().references(() => incentiveDocuments.id),
  productId: integer('product_id'),
  productName: text('product_name'),
  uom: text('uom'), // Karton | Box | PCS
  qty: integer('qty').notNull().default(0),
  unitPrice: real('unit_price'),
  discount: real('discount').default(0),
  amount: real('amount').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
});

// ============ Outlets (fixed locations for the visit map) ============
export const outlets = sqliteTable('outlets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  ownerName: text('owner_name'),
  phone: text('phone'),
  address: text('address'),
  city: text('city'),
  branchId: integer('branch_id').references(() => branches.id),
  creditLimit: real('credit_limit'),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  externalCode: text('external_code'),
  // Operating hours "HH:MM" local time; null = unknown (no warning).
  openHour: text('open_hour'),
  closeHour: text('close_hour'),
  // Visit geofence radius override (meters); null = global outlet default.
  radiusM: integer('radius_m'),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// ============ Payments (AR collection) ============
export const payments = sqliteTable('payments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  outletId: integer('outlet_id').references(() => outlets.id),
  documentId: integer('document_id'),
  amount: real('amount').notNull(),
  method: text('method'),
  // Multi-tender: JSON array [{ method, amount, reference }]
  tenders: text('tenders'),
  reference: text('reference'),
  dueDate: text('due_date'),
  materai: real('materai'),
  proofUrl: text('proof_url'),
  note: text('note'),
  createdById: integer('created_by_id'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// ============ Visit merchandising evidence ============
export const visitMerch = sqliteTable('visit_merch', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  salesman: text('salesman'),
  outletId: integer('outlet_id').references(() => outlets.id),
  outletName: text('outlet_name'),
  callPlanId: integer('call_plan_id'),
  photoUrl: text('photo_url'), // shelf photo
  posmInstalled: text('posm_installed'),
  competitorActivity: text('competitor_activity'),
  competitorNote: text('competitor_note'),
  createdById: integer('created_by_id'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// ============ Assets / POSM custody ============
export const assets = sqliteTable('assets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  type: text('type', { enum: ['posm', 'asset'] }).notNull().default('posm'),
  category: text('category'),
  branchId: integer('branch_id'),
  outletId: integer('outlet_id'),
  outletName: text('outlet_name'),
  salesman: text('salesman'), // current custodian
  status: text('status', { enum: ['gudang', 'dipinjam', 'di_outlet', 'kembali', 'rusak'] }).notNull().default('gudang'),
  photoUrl: text('photo_url'),
  note: text('note'),
  createdById: integer('created_by_id'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// ============ Tracking (live map) ============
export const locationPoints = sqliteTable('location_points', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  salesman: text('salesman'),
  positionId: integer('position_id'),
  branchId: integer('branch_id'),
  regionId: integer('region_id'),
  outletId: integer('outlet_id'),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  accuracy: real('accuracy'),
  source: text('source', { enum: ['order', 'checkin'] }).notNull(),
  label: text('label'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// ============ Time Sessions (geofence stopwatch, mobile sync) ============
export const timeSessions = sqliteTable('time_sessions', {
  id: text('id').primaryKey(), // client-generated, upsert key
  userId: integer('user_id').notNull(),
  salesman: text('salesman'),
  type: text('type', { enum: ['visit', 'travel', 'break'] }).notNull(),
  outletId: integer('outlet_id'),
  outletName: text('outlet_name'),
  sessionDate: text('session_date').notNull(), // YYYY-MM-DD (device local)
  startedAt: integer('started_at').notNull(),   // epoch ms
  endedAt: integer('ended_at'),                 // epoch ms
  durationMs: integer('duration_ms').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Invoice verification workflow (supervisor checks a final invoice)
export const invoiceVerifications = sqliteTable('invoice_verifications', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  documentId: integer('document_id').notNull().references(() => incentiveDocuments.id),
  status: text('status', { enum: ['pending', 'verified', 'rejected'] }).notNull().default('pending'),
  note: text('note'),
  requestedById: integer('requested_by_id').notNull(),
  requestedBy: text('requested_by'),
  decidedById: integer('decided_by_id'),
  decidedBy: text('decided_by'),
  decidedAt: text('decided_at'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Stock van requests (supervisor approves a warehouse to van transfer)
export const stockRequests = sqliteTable('stock_requests', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  requestedById: integer('requested_by_id').notNull(),
  requestedBy: text('requested_by'),
  salesman: text('salesman'),
  branchId: integer('branch_id'),
  status: text('status', { enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
  items: text('items').notNull(), // JSON [{ productId, productName, qty }]
  note: text('note'),
  decidedById: integer('decided_by_id'),
  decidedBy: text('decided_by'),
  decidedAt: text('decided_at'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// ============ P1 field modules ============

// Generic approval queue (outlet baru, absensi, setoran bank)
export const approvalRequests = sqliteTable('approval_requests', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  type: text('type', { enum: ['outlet', 'attendance', 'deposit'] }).notNull(),
  status: text('status', { enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
  payload: text('payload').notNull(), // JSON, shape depends on type
  requestedById: integer('requested_by_id').notNull(),
  requestedBy: text('requested_by'),
  decidedById: integer('decided_by_id'),
  decidedBy: text('decided_by'),
  decidedAt: text('decided_at'),
  note: text('note'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Sales return with reason code
export const returnsTable = sqliteTable('returns', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  outletId: integer('outlet_id'),
  outletName: text('outlet_name'),
  documentId: integer('document_id'),
  salesman: text('salesman'),
  product: text('product'),
  reason: text('reason').notNull(),
  amount: real('amount').notNull().default(0),
  note: text('note'),
  createdById: integer('created_by_id'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Outlet stock snapshot (stock opname per kunjungan)
export const outletStocks = sqliteTable('outlet_stocks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  outletId: integer('outlet_id').notNull().references(() => outlets.id),
  productId: integer('product_id').notNull(),
  productName: text('product_name'),
  qty: integer('qty').notNull().default(0),
  updatedById: integer('updated_by_id'),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Warehouse and van stock (stock opname outside the outlet)
export const locationStocks = sqliteTable('location_stocks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  stockType: text('stock_type', { enum: ['warehouse', 'van'] }).notNull(),
  branchId: integer('branch_id'),
  salesman: text('salesman'),
  productId: integer('product_id').notNull(),
  productName: text('product_name'),
  qty: integer('qty').notNull().default(0),
  updatedById: integer('updated_by_id'),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Permanent route assignment (the Call Plan): salesman <-> outlet for good.
// Daily PJP rows in call_plans are generated from these and reset each day.
export const routeAssignments = sqliteTable('route_assignments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  salesman: text('salesman').notNull(),
  outletId: integer('outlet_id').notNull().references(() => outlets.id),
  outletName: text('outlet_name'),
  isPjp: integer('is_pjp').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(0),
  // Beat: ISO weekdays the salesman visits this outlet (1=Mon..7=Sun,
  // comma-separated); null/empty = every day. principalId null = all principals.
  visitDays: text('visit_days'),
  weekCycle: text('week_cycle'),
  principalId: integer('principal_id'),
  active: integer('active').notNull().default(1),
  createdById: integer('created_by_id'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const monthlyTargets = sqliteTable('monthly_targets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  period: text('period').notNull(), // YYYY-MM
  salesman: text('salesman').notNull().default(''), // '' = branch/all level
  branchId: integer('branch_id').notNull().default(0), // 0 = all branches
  principalId: integer('principal_id'),
  targetAmount: real('target_amount').notNull(),
  createdById: integer('created_by_id'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Daily call plan (PJP route) per salesman, generated from route_assignments
export const callPlans = sqliteTable('call_plans', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  salesman: text('salesman').notNull(),
  planDate: text('plan_date').notNull(), // YYYY-MM-DD
  outletId: integer('outlet_id').references(() => outlets.id),
  outletName: text('outlet_name'),
  isPjp: integer('is_pjp').notNull().default(1),
  status: text('status', { enum: ['planned', 'visited', 'skipped'] }).notNull().default('planned'),
  pauseReason: text('pause_reason'),
  pausedAt: text('paused_at'),
  visitedAt: text('visited_at'),
  createdById: integer('created_by_id'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// In-app inbox
export const notifications = sqliteTable('notifications', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  type: text('type').notNull().default('info'),
  title: text('title').notNull(),
  body: text('body'),
  isRead: integer('is_read').notNull().default(0),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Expo push tokens, one row per device (user can re-login on a new phone).
export const deviceTokens = sqliteTable('device_tokens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  token: text('token').notNull().unique(),
  platform: text('platform').notNull().default('android'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Web Push subscriptions (VAPID), one row per browser endpoint.
export const webSubscriptions = sqliteTable('web_subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  endpoint: text('endpoint').notNull().unique(),
  keys: text('keys').notNull(), // JSON { p256dh, auth }
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// ============ Audit ============
export const auditLogs = sqliteTable('audit_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  actorId: integer('actor_id').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  oldValue: text('old_value'),
  newValue: text('new_value'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// ============ Sync Queue (mobile offline) ============
export const syncQueue = sqliteTable('sync_queue', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  deviceId: text('device_id').notNull(),
  userId: integer('user_id').notNull(),
  operation: text('operation', { enum: ['create', 'update', 'delete'] }).notNull(),
  entity: text('entity').notNull(),
  payload: text('payload').notNull(), // JSON
  status: text('status', { enum: ['pending', 'synced', 'failed'] }).notNull().default('pending'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  syncedAt: text('synced_at'),
  opId: text('op_id'),           // client op id — unique when set (idempotent replays)
  serverId: integer('server_id'),
});

// (sql import at top of file — used by .default(sql`CURRENT_TIMESTAMP`))

// ============ App settings (key/value, e.g. geofence radius defaults) ============
export const appSettings = sqliteTable('app_settings', {
  key: text('setting_key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});
