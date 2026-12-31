// SFA Return — Drizzle schema for MariaDB/MySQL (mirrors src/schema.ts).
// Column names match the SQLite schema exactly so the app layer is driver-agnostic.
import { mysqlTable, varchar, text, int, double, boolean, bigint, primaryKey } from 'drizzle-orm/mysql-core';
import { sql } from 'drizzle-orm';

// ============ App settings (key/value, e.g. geofence radius defaults) ============
export const appSettings = mysqlTable('app_settings', {
  key: varchar('setting_key', { length: 128 }).primaryKey(),
  value: text('value').notNull(),
  updatedAt: varchar('updated_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

// ============ Users ============
export const users = mysqlTable('users', {
  id: int('id').autoincrement().primaryKey(),
  username: varchar('username', { length: 255 }).notNull().unique(),
  fullName: varchar('full_name', { length: 255 }),
  passwordHash: text('password_hash').notNull(),
  role: varchar('role', { length: 32 }).notNull(),
  salesCode: varchar('sales_code', { length: 64 }),
  deviceId: varchar('device_id', { length: 128 }),
  positionId: int('position_id'),
  avatarKey: varchar('avatar_key', { length: 128 }),
  avatarColor: varchar('avatar_color', { length: 32 }),
  active: boolean('active').notNull().default(true),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
  updatedAt: varchar('updated_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const sessions = mysqlTable('sessions', {
  id: int('id').autoincrement().primaryKey(),
  tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
  userId: int('user_id').notNull(),
  expiresAt: varchar('expires_at', { length: 64 }).notNull(),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

// ============ Master Data ============
export const divisions = mysqlTable('divisions', {
  id: int('id').autoincrement().primaryKey(),
  name: varchar('name', { length: 255 }).notNull().unique(),
  code: varchar('code', { length: 64 }),
  isActive: int('is_active').notNull().default(1),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const principals = mysqlTable('principals', {
  id: int('id').autoincrement().primaryKey(),
  name: varchar('name', { length: 255 }).notNull().unique(),
  code: varchar('code', { length: 64 }),
  address: text('address'),
  divisionId: int('division_id'),
  isActive: int('is_active').notNull().default(1),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const brands = mysqlTable('brands', {
  id: int('id').autoincrement().primaryKey(),
  principalId: int('principal_id').notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  priceKarton: double('price_karton'),
  priceBox: double('price_box'),
  pricePcs: double('price_pcs'),
  promo: varchar('promo', { length: 255 }),
  barcode: varchar('barcode', { length: 64 }),
  externalCode: varchar('external_code', { length: 64 }),
  isActive: int('is_active').notNull().default(1),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const regions = mysqlTable('regions', {
  id: int('id').autoincrement().primaryKey(),
  name: varchar('name', { length: 255 }).notNull().unique(),
  isActive: int('is_active').notNull().default(1),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const branches = mysqlTable('branches', {
  id: int('id').autoincrement().primaryKey(),
  name: varchar('name', { length: 255 }).notNull().unique(),
  code: varchar('code', { length: 64 }),
  address: text('address'),
  city: varchar('city', { length: 255 }),
  regionId: int('region_id'),
  // Fixed office coordinates — anchors for the live tracking map
  latitude: double('latitude'),
  longitude: double('longitude'),
  // Office geofence radius override (meters); null = global office default.
  radiusM: int('radius_m'),
  isActive: int('is_active').notNull().default(1),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const areas = mysqlTable('areas', {
  id: int('id').autoincrement().primaryKey(),
  code: varchar('code', { length: 64 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  branchId: int('branch_id'),
  isActive: int('is_active').notNull().default(1),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const branchDivisions = mysqlTable('branch_divisions', {
  branchId: int('branch_id').notNull(),
  divisionId: int('division_id').notNull(),
  isPrimary: int('is_primary').notNull().default(0),
}, (t) => ({ pk: primaryKey({ columns: [t.branchId, t.divisionId] }) }));

// ============ Positions ============
export const positions = mysqlTable('positions', {
  id: int('id').autoincrement().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  salesCode: varchar('sales_code', { length: 64 }),
  positionType: varchar('position_type', { length: 16 }).notNull(),
  joinDate: varchar('join_date', { length: 64 }),
  parentPositionId: int('parent_position_id'),
  branchId: int('branch_id'),
  active: int('active').notNull().default(1),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const positionBranches = mysqlTable('position_branches', {
  positionId: int('position_id').notNull(),
  branchId: int('branch_id').notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.positionId, t.branchId] }) }));

export const userBranches = mysqlTable('user_branches', {
  userId: int('user_id').notNull(),
  branchId: int('branch_id').notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.userId, t.branchId] }) }));

// ============ Documents ============
export const documentFormats = mysqlTable('document_formats', {
  id: int('id').autoincrement().primaryKey(),
  name: varchar('name', { length: 255 }).notNull().unique(),
  version: varchar('version', { length: 32 }),
  active: int('active').notNull().default(1),
});

export const incentiveDocuments = mysqlTable('incentive_documents', {
  id: int('id').autoincrement().primaryKey(),
  ownerId: int('owner_id').notNull(),
  formatId: int('format_id'),
  divisionId: int('division_id'),
  salesman: varchar('salesman', { length: 255 }),
  salesmanPositionId: int('salesman_position_id'),
  product: text('product'),
  period: varchar('period', { length: 32 }),
  periodEnd: varchar('period_end', { length: 32 }),
  docKind: varchar('doc_kind', { length: 16 }).notNull().default('sales'),
  nonPjp: int('non_pjp').notNull().default(0),
  positionId: int('position_id'),
  outletId: int('outlet_id'),
  status: varchar('status', { length: 16 }).notNull().default('Draft'),
  wilayah: varchar('wilayah', { length: 255 }),
  subtotal: double('subtotal'),
  discountTotal: double('discount_total'),
  taxRate: double('tax_rate'),
  taxTotal: double('tax_total'),
  grandTotal: double('grand_total'),
  photoUrl: varchar('photo_url', { length: 512 }),
  kwitansi: text('kwitansi'),
  divisi: varchar('divisi', { length: 255 }),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
  updatedAt: varchar('updated_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const orderLines = mysqlTable('order_lines', {
  id: int('id').autoincrement().primaryKey(),
  documentId: int('document_id').notNull(),
  productId: int('product_id'),
  productName: varchar('product_name', { length: 255 }),
  uom: varchar('uom', { length: 16 }),
  qty: int('qty').notNull().default(0),
  unitPrice: double('unit_price'),
  discount: double('discount').default(0),
  amount: double('amount').notNull().default(0),
  sortOrder: int('sort_order').notNull().default(0),
});

// ============ Outlets (fixed locations for the visit map) ============
export const outlets = mysqlTable('outlets', {
  id: int('id').autoincrement().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  ownerName: varchar('owner_name', { length: 255 }),
  phone: varchar('phone', { length: 64 }),
  address: text('address'),
  city: varchar('city', { length: 255 }),
  branchId: int('branch_id'),
  creditLimit: double('credit_limit'),
  latitude: double('latitude').notNull(),
  longitude: double('longitude').notNull(),
  externalCode: varchar('external_code', { length: 64 }),
  openHour: varchar('open_hour', { length: 8 }),
  closeHour: varchar('close_hour', { length: 8 }),
  // Visit geofence radius override (meters); null = global outlet default.
  radiusM: int('radius_m'),
  isActive: int('is_active').notNull().default(1),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

// ============ Payments (AR collection) ============
export const payments = mysqlTable('payments', {
  id: int('id').autoincrement().primaryKey(),
  outletId: int('outlet_id'),
  documentId: int('document_id'),
  amount: double('amount').notNull(),
  method: varchar('method', { length: 32 }),
  tenders: text('tenders'),
  reference: varchar('reference', { length: 128 }),
  dueDate: varchar('due_date', { length: 32 }),
  materai: double('materai'),
  proofUrl: varchar('proof_url', { length: 512 }),
  note: text('note'),
  createdById: int('created_by_id'),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

// ============ Visit merchandising evidence ============
export const visitMerch = mysqlTable('visit_merch', {
  id: int('id').autoincrement().primaryKey(),
  salesman: varchar('salesman', { length: 255 }),
  outletId: int('outlet_id'),
  outletName: varchar('outlet_name', { length: 255 }),
  callPlanId: int('call_plan_id'),
  photoUrl: varchar('photo_url', { length: 512 }),
  posmInstalled: text('posm_installed'),
  competitorActivity: text('competitor_activity'),
  competitorNote: text('competitor_note'),
  createdById: int('created_by_id'),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const assets = mysqlTable('assets', {
  id: int('id').autoincrement().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  type: varchar('type', { length: 16 }).notNull().default('posm'),
  category: varchar('category', { length: 128 }),
  branchId: int('branch_id'),
  outletId: int('outlet_id'),
  outletName: varchar('outlet_name', { length: 255 }),
  salesman: varchar('salesman', { length: 255 }),
  status: varchar('status', { length: 16 }).notNull().default('gudang'),
  photoUrl: varchar('photo_url', { length: 512 }),
  note: text('note'),
  createdById: int('created_by_id'),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
  updatedAt: varchar('updated_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

// ============ Tracking (live map) ============
export const locationPoints = mysqlTable('location_points', {
  id: int('id').autoincrement().primaryKey(),
  salesman: varchar('salesman', { length: 255 }),
  positionId: int('position_id'),
  branchId: int('branch_id'),
  regionId: int('region_id'),
  outletId: int('outlet_id'),
  latitude: double('latitude').notNull(),
  longitude: double('longitude').notNull(),
  accuracy: double('accuracy'),
  source: varchar('source', { length: 16 }).notNull(),
  label: varchar('label', { length: 255 }),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

// ============ Time Sessions (geofence stopwatch, mobile sync) ============
export const timeSessions = mysqlTable('time_sessions', {
  id: varchar('id', { length: 64 }).primaryKey(), // client-generated, upsert key
  userId: int('user_id').notNull(),
  salesman: varchar('salesman', { length: 255 }),
  type: varchar('type', { length: 16 }).notNull(),
  outletId: int('outlet_id'),
  outletName: varchar('outlet_name', { length: 255 }),
  sessionDate: varchar('session_date', { length: 10 }).notNull(), // YYYY-MM-DD (device local)
  startedAt: bigint('started_at', { mode: 'number' }).notNull(),  // epoch ms
  endedAt: bigint('ended_at', { mode: 'number' }),                // epoch ms
  durationMs: int('duration_ms').notNull(),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const invoiceVerifications = mysqlTable('invoice_verifications', {
  id: int('id').autoincrement().primaryKey(),
  documentId: int('document_id').notNull(),
  status: varchar('status', { length: 16 }).notNull().default('pending'),
  note: text('note'),
  requestedById: int('requested_by_id').notNull(),
  requestedBy: varchar('requested_by', { length: 255 }),
  decidedById: int('decided_by_id'),
  decidedBy: varchar('decided_by', { length: 255 }),
  decidedAt: varchar('decided_at', { length: 64 }),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const stockRequests = mysqlTable('stock_requests', {
  id: int('id').autoincrement().primaryKey(),
  requestedById: int('requested_by_id').notNull(),
  requestedBy: varchar('requested_by', { length: 255 }),
  salesman: varchar('salesman', { length: 255 }),
  branchId: int('branch_id'),
  status: varchar('status', { length: 16 }).notNull().default('pending'),
  items: text('items').notNull(),
  note: text('note'),
  decidedById: int('decided_by_id'),
  decidedBy: varchar('decided_by', { length: 255 }),
  decidedAt: varchar('decided_at', { length: 64 }),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

// ============ P1 field modules ============

export const approvalRequests = mysqlTable('approval_requests', {
  id: int('id').autoincrement().primaryKey(),
  type: varchar('type', { length: 16 }).notNull(),
  status: varchar('status', { length: 16 }).notNull().default('pending'),
  payload: text('payload').notNull(),
  requestedById: int('requested_by_id').notNull(),
  requestedBy: varchar('requested_by', { length: 255 }),
  decidedById: int('decided_by_id'),
  decidedBy: varchar('decided_by', { length: 255 }),
  decidedAt: varchar('decided_at', { length: 64 }),
  note: text('note'),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const returnsTable = mysqlTable('returns', {
  id: int('id').autoincrement().primaryKey(),
  outletId: int('outlet_id'),
  outletName: varchar('outlet_name', { length: 255 }),
  documentId: int('document_id'),
  salesman: varchar('salesman', { length: 255 }),
  product: varchar('product', { length: 255 }),
  reason: varchar('reason', { length: 255 }).notNull(),
  amount: double('amount').notNull().default(0),
  note: text('note'),
  createdById: int('created_by_id'),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const outletStocks = mysqlTable('outlet_stocks', {
  id: int('id').autoincrement().primaryKey(),
  outletId: int('outlet_id').notNull(),
  productId: int('product_id').notNull(),
  productName: varchar('product_name', { length: 255 }),
  qty: int('qty').notNull().default(0),
  updatedById: int('updated_by_id'),
  updatedAt: varchar('updated_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const locationStocks = mysqlTable('location_stocks', {
  id: int('id').autoincrement().primaryKey(),
  stockType: varchar('stock_type', { length: 16 }).notNull(),
  branchId: int('branch_id'),
  salesman: varchar('salesman', { length: 255 }),
  productId: int('product_id').notNull(),
  productName: varchar('product_name', { length: 255 }),
  qty: int('qty').notNull().default(0),
  updatedById: int('updated_by_id'),
  updatedAt: varchar('updated_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const routeAssignments = mysqlTable('route_assignments', {
  id: int('id').autoincrement().primaryKey(),
  salesman: varchar('salesman', { length: 255 }).notNull(),
  outletId: int('outlet_id').notNull(),
  outletName: varchar('outlet_name', { length: 255 }),
  isPjp: int('is_pjp').notNull().default(1),
  sortOrder: int('sort_order').notNull().default(0),
  visitDays: varchar('visit_days', { length: 64 }),
  weekCycle: varchar('week_cycle', { length: 16 }),
  principalId: int('principal_id'),
  active: int('active').notNull().default(1),
  createdById: int('created_by_id'),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const monthlyTargets = mysqlTable('monthly_targets', {
  id: int('id').autoincrement().primaryKey(),
  period: varchar('period', { length: 7 }).notNull(),
  salesman: varchar('salesman', { length: 255 }).notNull().default(''),
  branchId: int('branch_id').notNull().default(0),
  principalId: int('principal_id'),
  targetAmount: double('target_amount').notNull(),
  createdById: int('created_by_id'),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
  updatedAt: varchar('updated_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const callPlans = mysqlTable('call_plans', {
  id: int('id').autoincrement().primaryKey(),
  salesman: varchar('salesman', { length: 255 }).notNull(),
  planDate: varchar('plan_date', { length: 10 }).notNull(),
  outletId: int('outlet_id'),
  outletName: varchar('outlet_name', { length: 255 }),
  isPjp: int('is_pjp').notNull().default(1),
  status: varchar('status', { length: 16 }).notNull().default('planned'),
  pauseReason: varchar('pause_reason', { length: 255 }),
  pausedAt: varchar('paused_at', { length: 64 }),
  visitedAt: varchar('visited_at', { length: 64 }),
  createdById: int('created_by_id'),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const notifications = mysqlTable('notifications', {
  id: int('id').autoincrement().primaryKey(),
  userId: int('user_id').notNull(),
  type: varchar('type', { length: 32 }).notNull().default('info'),
  title: varchar('title', { length: 255 }).notNull(),
  body: text('body'),
  isRead: int('is_read').notNull().default(0),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const deviceTokens = mysqlTable('device_tokens', {
  id: int('id').autoincrement().primaryKey(),
  userId: int('user_id').notNull(),
  token: text('token').notNull().unique(),
  platform: varchar('platform', { length: 16 }).notNull().default('android'),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
  updatedAt: varchar('updated_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

export const webSubscriptions = mysqlTable('web_subscriptions', {
  id: int('id').autoincrement().primaryKey(),
  userId: int('user_id').notNull(),
  endpoint: text('endpoint').notNull().unique(),
  keys: text('keys').notNull(),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

// ============ Audit ============
export const auditLogs = mysqlTable('audit_logs', {
  id: int('id').autoincrement().primaryKey(),
  actorId: int('actor_id').notNull(),
  action: varchar('action', { length: 128 }).notNull(),
  entityType: varchar('entity_type', { length: 64 }).notNull(),
  entityId: varchar('entity_id', { length: 128 }).notNull(),
  oldValue: text('old_value'),
  newValue: text('new_value'),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
});

// ============ Sync Queue (mobile offline) ============
export const syncQueue = mysqlTable('sync_queue', {
  id: int('id').autoincrement().primaryKey(),
  deviceId: varchar('device_id', { length: 128 }).notNull(),
  userId: int('user_id').notNull(),
  operation: varchar('operation', { length: 16 }).notNull(),
  entity: varchar('entity', { length: 64 }).notNull(),
  payload: text('payload').notNull(),
  status: varchar('status', { length: 16 }).notNull().default('pending'),
  createdAt: varchar('created_at', { length: 64 }).notNull().default(sql`CURRENT_TIMESTAMP` as never),
  syncedAt: varchar('synced_at', { length: 64 }),
  opId: varchar('op_id', { length: 128 }), // client op id — unique when set (idempotent replays)
  serverId: int('server_id'),
});
