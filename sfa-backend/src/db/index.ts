// SFA Return — Database connection + auto-migrate
// Driver selection via DB_DRIVER env:
//   sqlite   (default) — bun:sqlite file DB, dev/test
//   mariadb            — MariaDB/MySQL via mysql2 pool, production
// Both paths run idempotent CREATE TABLE IF NOT EXISTS migrations on boot,
// plus idempotent ALTERs for columns added after the first release.
import { mkdirSync } from 'fs';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { drizzle as drizzleMysql2 } from 'drizzle-orm/mysql2';
import { Database } from 'bun:sqlite';
import * as schema from './schema';
import * as mysqlSchema from './schema.mysql';

export type DbDialect = 'sqlite' | 'mariadb';
export const dbDialect: DbDialect = (process.env.DB_DRIVER || 'sqlite').toLowerCase() as DbDialect;

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: any;
let schemaExport: any;
let mariadbPool: any;

if (dbDialect === 'mariadb') {
  const mysql = (await import('mysql2/promise')).default;
  const pool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'sfa',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'sfa_return',
    connectionLimit: 10,
    multipleStatements: true,
  });
  mariadbPool = pool;

  // Idempotent MariaDB migration (MySQL dialect)
  await mariadbPool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(255) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role VARCHAR(32) NOT NULL,
      sales_code VARCHAR(64),
      device_id VARCHAR(128),
      position_id INT,
      avatar_key VARCHAR(128),
      avatar_color VARCHAR(32),
      active TINYINT(1) NOT NULL DEFAULT 1,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      token_hash VARCHAR(128) NOT NULL UNIQUE,
      user_id INT NOT NULL,
      expires_at VARCHAR(64) NOT NULL,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS divisions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      code VARCHAR(64),
      is_active INT NOT NULL DEFAULT 1,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS principals (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      code VARCHAR(64),
      address TEXT,
      division_id INT,
      is_active INT NOT NULL DEFAULT 1,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS brands (
      id INT AUTO_INCREMENT PRIMARY KEY,
      principal_id INT NOT NULL,
      name VARCHAR(255) NOT NULL,
      price_karton DOUBLE,
      price_box DOUBLE,
      price_pcs DOUBLE,
      promo VARCHAR(255),
      barcode VARCHAR(64),
      external_code VARCHAR(64),
      is_active INT NOT NULL DEFAULT 1,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS regions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      is_active INT NOT NULL DEFAULT 1,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS branches (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      code VARCHAR(64),
      address TEXT,
      city VARCHAR(255),
      region_id INT,
      latitude DOUBLE,
      longitude DOUBLE,
      is_active INT NOT NULL DEFAULT 1,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS branch_divisions (
      branch_id INT NOT NULL,
      division_id INT NOT NULL,
      is_primary INT NOT NULL DEFAULT 0,
      PRIMARY KEY (branch_id, division_id)
    );
    CREATE TABLE IF NOT EXISTS positions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      sales_code VARCHAR(64),
      position_type VARCHAR(16) NOT NULL,
      join_date VARCHAR(64),
      parent_position_id INT,
      branch_id INT,
      active INT NOT NULL DEFAULT 1,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS position_branches (
      position_id INT NOT NULL,
      branch_id INT NOT NULL,
      PRIMARY KEY (position_id, branch_id)
    );
    CREATE TABLE IF NOT EXISTS user_branches (
      user_id INT NOT NULL,
      branch_id INT NOT NULL,
      PRIMARY KEY (user_id, branch_id)
    );
    CREATE TABLE IF NOT EXISTS document_formats (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      version VARCHAR(32),
      active INT NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS incentive_documents (
      id INT AUTO_INCREMENT PRIMARY KEY,
      owner_id INT NOT NULL,
      format_id INT,
      division_id INT,
      salesman VARCHAR(255),
      salesman_position_id INT,
      product TEXT,
      period VARCHAR(32),
      period_end VARCHAR(32),
      doc_kind VARCHAR(16) NOT NULL DEFAULT 'sales',
      position_id INT,
      outlet_id INT,
      status VARCHAR(16) NOT NULL DEFAULT 'Draft',
      wilayah VARCHAR(255),
      subtotal DOUBLE,
      discount_total DOUBLE,
      tax_rate DOUBLE,
      tax_total DOUBLE,
      grand_total DOUBLE,
      photo_url VARCHAR(512),
      kwitansi TEXT,
      divisi VARCHAR(255),
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS order_lines (
      id INT AUTO_INCREMENT PRIMARY KEY,
      document_id INT NOT NULL,
      product_id INT,
      product_name VARCHAR(255),
      uom VARCHAR(16),
      qty INT NOT NULL DEFAULT 0,
      unit_price DOUBLE,
      discount DOUBLE DEFAULT 0,
      amount DOUBLE NOT NULL DEFAULT 0,
      sort_order INT NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      actor_id INT NOT NULL,
      action VARCHAR(128) NOT NULL,
      entity_type VARCHAR(64) NOT NULL,
      entity_id VARCHAR(128) NOT NULL,
      old_value TEXT,
      new_value TEXT,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS sync_queue (
      id INT AUTO_INCREMENT PRIMARY KEY,
      device_id VARCHAR(128) NOT NULL,
      user_id INT NOT NULL,
      operation VARCHAR(16) NOT NULL,
      entity VARCHAR(64) NOT NULL,
      payload TEXT NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'pending',
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      synced_at VARCHAR(64),
      op_id VARCHAR(128),
      server_id INT
    );
    CREATE TABLE IF NOT EXISTS location_points (
      id INT AUTO_INCREMENT PRIMARY KEY,
      salesman VARCHAR(255),
      position_id INT,
      branch_id INT,
      region_id INT,
      outlet_id INT,
      latitude DOUBLE NOT NULL,
      longitude DOUBLE NOT NULL,
      accuracy DOUBLE,
      source VARCHAR(16) NOT NULL,
      label VARCHAR(255),
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS outlets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      owner_name VARCHAR(255),
      phone VARCHAR(64),
      address TEXT,
      city VARCHAR(255),
      branch_id INT,
      credit_limit DOUBLE,
      latitude DOUBLE NOT NULL,
      longitude DOUBLE NOT NULL,
      external_code VARCHAR(64),
      is_active INT NOT NULL DEFAULT 1,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      outlet_id INT,
      document_id INT,
      amount DOUBLE NOT NULL,
      method VARCHAR(32),
      tenders TEXT,
      reference VARCHAR(128),
      due_date VARCHAR(32),
      materai DOUBLE,
      proof_url VARCHAR(512),
      note TEXT,
      created_by_id INT,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS visit_merch (
      id INT AUTO_INCREMENT PRIMARY KEY,
      salesman VARCHAR(255),
      outlet_id INT,
      outlet_name VARCHAR(255),
      call_plan_id INT,
      photo_url VARCHAR(512),
      posm_installed TEXT,
      competitor_activity TEXT,
      competitor_note TEXT,
      created_by_id INT,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS assets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      type VARCHAR(16) NOT NULL DEFAULT 'posm',
      category VARCHAR(128),
      branch_id INT,
      outlet_id INT,
      outlet_name VARCHAR(255),
      salesman VARCHAR(255),
      status VARCHAR(16) NOT NULL DEFAULT 'gudang',
      photo_url VARCHAR(512),
      note TEXT,
      created_by_id INT,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS time_sessions (
      id VARCHAR(64) PRIMARY KEY,
      user_id INT NOT NULL,
      salesman VARCHAR(255),
      type VARCHAR(16) NOT NULL,
      outlet_id INT,
      outlet_name VARCHAR(255),
      session_date VARCHAR(10) NOT NULL,
      started_at BIGINT NOT NULL,
      ended_at BIGINT,
      duration_ms INT NOT NULL,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS stock_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requested_by_id INT NOT NULL,
      requested_by VARCHAR(255),
      salesman VARCHAR(255),
      branch_id INT,
      status VARCHAR(16) NOT NULL DEFAULT 'pending',
      items TEXT NOT NULL,
      note TEXT,
      decided_by_id INT,
      decided_by VARCHAR(255),
      decided_at VARCHAR(64),
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS invoice_verifications (
      id INT AUTO_INCREMENT PRIMARY KEY,
      document_id INT NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'pending',
      note TEXT,
      requested_by_id INT NOT NULL,
      requested_by VARCHAR(255),
      decided_by_id INT,
      decided_by VARCHAR(255),
      decided_at VARCHAR(64),
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS approval_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      type VARCHAR(16) NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'pending',
      payload TEXT NOT NULL,
      requested_by_id INT NOT NULL,
      requested_by VARCHAR(255),
      decided_by_id INT,
      decided_by VARCHAR(255),
      decided_at VARCHAR(64),
      note TEXT,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS returns (
      id INT AUTO_INCREMENT PRIMARY KEY,
      outlet_id INT,
      outlet_name VARCHAR(255),
      document_id INT,
      salesman VARCHAR(255),
      product VARCHAR(255),
      reason VARCHAR(255) NOT NULL,
      amount DOUBLE NOT NULL DEFAULT 0,
      note TEXT,
      created_by_id INT,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS outlet_stocks (
      id INT AUTO_INCREMENT PRIMARY KEY,
      outlet_id INT NOT NULL,
      product_id INT NOT NULL,
      product_name VARCHAR(255),
      qty INT NOT NULL DEFAULT 0,
      updated_by_id INT,
      updated_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_outletstocks_outlet_product (outlet_id, product_id)
    );
    CREATE TABLE IF NOT EXISTS location_stocks (
      id INT AUTO_INCREMENT PRIMARY KEY,
      stock_type VARCHAR(16) NOT NULL,
      branch_id INT,
      salesman VARCHAR(255),
      product_id INT NOT NULL,
      product_name VARCHAR(255),
      qty INT NOT NULL DEFAULT 0,
      updated_by_id INT,
      updated_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS areas (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(255) NOT NULL,
      branch_id INT,
      is_active INT NOT NULL DEFAULT 1,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS app_settings (
      setting_key VARCHAR(128) PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS route_assignments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      salesman VARCHAR(255) NOT NULL,
      outlet_id INT NOT NULL,
      outlet_name VARCHAR(255),
      is_pjp INT NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      active INT NOT NULL DEFAULT 1,
      created_by_id INT,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_route_salesman_outlet (salesman, outlet_id)
    );
    CREATE TABLE IF NOT EXISTS monthly_targets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      period VARCHAR(7) NOT NULL,
      salesman VARCHAR(255) NOT NULL DEFAULT '',
      branch_id INT NOT NULL DEFAULT 0,
      principal_id INT,
      target_amount DOUBLE NOT NULL,
      created_by_id INT,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_target_period_salesman_branch (period, salesman, branch_id)
    );
    CREATE TABLE IF NOT EXISTS call_plans (
      id INT AUTO_INCREMENT PRIMARY KEY,
      salesman VARCHAR(255) NOT NULL,
      plan_date VARCHAR(10) NOT NULL,
      outlet_id INT,
      outlet_name VARCHAR(255),
      is_pjp INT NOT NULL DEFAULT 1,
      status VARCHAR(16) NOT NULL DEFAULT 'planned',
      pause_reason VARCHAR(255),
      paused_at VARCHAR(64),
      visited_at VARCHAR(64),
      created_by_id INT,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      type VARCHAR(32) NOT NULL DEFAULT 'info',
      title VARCHAR(255) NOT NULL,
      body TEXT,
      is_read INT NOT NULL DEFAULT 0,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS device_tokens (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      platform VARCHAR(16) NOT NULL DEFAULT 'android',
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS web_subscriptions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      keys TEXT NOT NULL,
      created_at VARCHAR(64) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Backfill permanent routes from historical daily plans (one-time, ignore dupes).
  try {
    await mariadbPool.query(`
      INSERT IGNORE INTO route_assignments (salesman, outlet_id, outlet_name, is_pjp, sort_order, active, created_by_id)
      SELECT DISTINCT salesman, outlet_id, outlet_name, is_pjp, 0, 1, created_by_id
      FROM call_plans WHERE outlet_id IS NOT NULL
    `);
  } catch { /* exists / not critical */ }

  // MariaDB has no CREATE INDEX IF NOT EXISTS — create, tolerate "exists" errors.
  const indexes = [
    'CREATE INDEX idx_sessions_token ON sessions (token_hash)',
    'CREATE INDEX idx_docs_owner ON incentive_documents (owner_id)',
    'CREATE INDEX idx_docs_period ON incentive_documents (period)',
    'CREATE INDEX idx_brands_principal ON brands (principal_id)',
    'CREATE INDEX idx_brands_external ON brands (external_code)',
    'CREATE INDEX idx_outlets_branch ON outlets (branch_id)',
    'CREATE INDEX idx_outlets_external ON outlets (external_code)',
    'CREATE INDEX idx_tracking_branch ON location_points (branch_id)',
    'CREATE INDEX idx_tracking_salesman ON location_points (salesman)',
    'CREATE INDEX idx_timesessions_date ON time_sessions (session_date)',
    'CREATE INDEX idx_timesessions_salesman ON time_sessions (salesman)',
    'CREATE INDEX idx_approvals_status ON approval_requests (status)',
    'CREATE INDEX idx_returns_outlet ON returns (outlet_id)',
    'CREATE INDEX idx_callplans_date ON call_plans (plan_date, salesman)',
    'CREATE INDEX idx_notifications_user ON notifications (user_id, is_read)',
  ];
  for (const ddl of indexes) {
    try { await mariadbPool.query(ddl); } catch { /* already exists */ }
  }

  // Existing DBs: add brand price/promo, outlet owner/credit, document outlet link (idempotent)
  for (const col of ['latitude DOUBLE', 'longitude DOUBLE', 'radius_m INT']) {
    try { await mariadbPool.query(`ALTER TABLE branches ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  for (const col of [
    'price_karton DOUBLE', 'price_box DOUBLE', 'price_pcs DOUBLE', 'promo VARCHAR(255)', 'barcode VARCHAR(64)', 'external_code VARCHAR(64)',
  ]) {
    try { await mariadbPool.query(`ALTER TABLE brands ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  for (const col of ['owner_name VARCHAR(255)', 'phone VARCHAR(64)', 'credit_limit DOUBLE', 'external_code VARCHAR(64)', 'radius_m INT']) {
    try { await mariadbPool.query(`ALTER TABLE outlets ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  try { await mariadbPool.query('ALTER TABLE users ADD COLUMN device_id VARCHAR(128)'); } catch { /* exists */ }
  for (const col of ['pause_reason VARCHAR(255)', 'paused_at VARCHAR(64)']) {
    try { await mariadbPool.query(`ALTER TABLE call_plans ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  for (const col of ['tenders TEXT', 'reference VARCHAR(128)', 'due_date VARCHAR(32)', 'materai DOUBLE', 'proof_url VARCHAR(512)']) {
    try { await mariadbPool.query(`ALTER TABLE payments ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  try { await mariadbPool.query('ALTER TABLE incentive_documents ADD COLUMN outlet_id INT'); } catch { /* exists */ }
  // Permanent routes backfilled from every dated plan row that ever existed.
  try {
    await mariadbPool.query(`INSERT IGNORE INTO route_assignments (salesman, outlet_id, outlet_name, is_pjp, sort_order, active, created_by_id)
      SELECT DISTINCT salesman, outlet_id, outlet_name, is_pjp, 0, 1, created_by_id FROM call_plans WHERE outlet_id IS NOT NULL`);
  } catch { /* table may not exist on very old installs pre-DDL */ }
  for (const col of ['subtotal DOUBLE', 'discount_total DOUBLE', 'tax_rate DOUBLE', 'tax_total DOUBLE', 'grand_total DOUBLE', 'photo_url VARCHAR(512)', 'non_pjp INT NOT NULL DEFAULT 0']) {
    try { await mariadbPool.query(`ALTER TABLE incentive_documents ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  try { await mariadbPool.query('ALTER TABLE location_points ADD COLUMN outlet_id INT'); } catch { /* exists */ }
  try { await mariadbPool.query('ALTER TABLE sync_queue ADD COLUMN op_id VARCHAR(128)'); } catch { /* exists */ }
  try { await mariadbPool.query('ALTER TABLE sync_queue ADD COLUMN server_id INT'); } catch { /* exists */ }
  // Idempotent replay guard: one synced row per client op id (NULLs allowed).
  try { await mariadbPool.query('CREATE UNIQUE INDEX idx_syncqueue_opid ON sync_queue (op_id)'); } catch { /* exists */ }
  // Prune: synced audit rows older than 30 days, EXCEPT idempotency keys
  // (op_id rows) which must survive forever or an old retry double-applies.
  // created_at is a 'YYYY-MM-DD HH:MM:SS' string, so lexicographic = datetime.
  try { await mariadbPool.query("DELETE FROM sync_queue WHERE status='synced' AND op_id IS NULL AND created_at < DATE_SUB(NOW(), INTERVAL 30 DAY)"); } catch { /* older schema */ }

  db = drizzleMysql2(pool, { schema: mysqlSchema, mode: 'default' });
  schemaExport = mysqlSchema;
} else {
  // ---- SQLite (dev/test) ----
  const DB_PATH = process.env.DATABASE_PATH || './data/sfa.db';
  mkdirSync('./data', { recursive: true });

  const sqlite = new Database(DB_PATH);
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec('PRAGMA journal_mode = WAL');

  // Auto-migrate: buat tabel kalau belum ada (idempotent)
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('superadmin', 'admin', 'supervisor', 'direksi', 'sales', 'officer', 'observer')),
      sales_code TEXT,
      device_id TEXT,
      position_id INTEGER,
      avatar_key TEXT,
      avatar_color TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS divisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS principals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT,
      address TEXT,
      division_id INTEGER REFERENCES divisions(id),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS brands (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      principal_id INTEGER NOT NULL REFERENCES principals(id),
      name TEXT NOT NULL,
      price_karton REAL,
      price_box REAL,
      price_pcs REAL,
      promo TEXT,
      barcode TEXT,
      external_code TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS regions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT,
      address TEXT,
      city TEXT,
      region_id INTEGER REFERENCES regions(id),
      latitude REAL,
      longitude REAL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS branch_divisions (
      branch_id INTEGER NOT NULL REFERENCES branches(id),
      division_id INTEGER NOT NULL REFERENCES divisions(id),
      is_primary INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (branch_id, division_id)
    );

    CREATE TABLE IF NOT EXISTS positions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sales_code TEXT,
      position_type TEXT NOT NULL CHECK (position_type IN ('BM', 'SPV', 'SALES')),
      join_date TEXT,
      parent_position_id INTEGER,
      branch_id INTEGER REFERENCES branches(id),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS position_branches (
      position_id INTEGER NOT NULL REFERENCES positions(id),
      branch_id INTEGER NOT NULL REFERENCES branches(id),
      PRIMARY KEY (position_id, branch_id)
    );

    CREATE TABLE IF NOT EXISTS user_branches (
      user_id INTEGER NOT NULL REFERENCES users(id),
      branch_id INTEGER NOT NULL REFERENCES branches(id),
      PRIMARY KEY (user_id, branch_id)
    );

    CREATE TABLE IF NOT EXISTS document_formats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      version TEXT,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS incentive_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES users(id),
      format_id INTEGER REFERENCES document_formats(id),
      division_id INTEGER REFERENCES divisions(id),
      salesman TEXT,
      salesman_position_id INTEGER,
      product TEXT,
      period TEXT,
      period_end TEXT,
      doc_kind TEXT NOT NULL DEFAULT 'sales' CHECK (doc_kind IN ('sales', 'spv')),
      position_id INTEGER,
      outlet_id INTEGER,
      status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Final')),
      wilayah TEXT,
      subtotal REAL,
      discount_total REAL,
      tax_rate REAL,
      tax_total REAL,
      grand_total REAL,
      photo_url TEXT,
      kwitansi TEXT,
      divisi TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS order_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL REFERENCES incentive_documents(id),
      product_id INTEGER,
      product_name TEXT,
      uom TEXT,
      qty INTEGER NOT NULL DEFAULT 0,
      unit_price REAL,
      discount REAL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS location_points (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      salesman TEXT,
      position_id INTEGER,
      branch_id INTEGER,
      region_id INTEGER,
      outlet_id INTEGER,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      accuracy REAL,
      source TEXT NOT NULL CHECK (source IN ('order', 'checkin')),
      label TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS outlets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      owner_name TEXT,
      phone TEXT,
      address TEXT,
      city TEXT,
      branch_id INTEGER REFERENCES branches(id),
      credit_limit REAL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      external_code TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      outlet_id INTEGER REFERENCES outlets(id),
      document_id INTEGER,
      amount REAL NOT NULL,
      method TEXT,
      tenders TEXT,
      reference TEXT,
      due_date TEXT,
      materai REAL,
      proof_url TEXT,
      note TEXT,
      created_by_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS visit_merch (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      salesman TEXT,
      outlet_id INTEGER REFERENCES outlets(id),
      outlet_name TEXT,
      call_plan_id INTEGER,
      photo_url TEXT,
      posm_installed TEXT,
      competitor_activity TEXT,
      competitor_note TEXT,
      created_by_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'posm' CHECK (type IN ('posm', 'asset')),
      category TEXT,
      branch_id INTEGER,
      outlet_id INTEGER,
      outlet_name TEXT,
      salesman TEXT,
      status TEXT NOT NULL DEFAULT 'gudang' CHECK (status IN ('gudang', 'dipinjam', 'di_outlet', 'kembali', 'rusak')),
      photo_url TEXT,
      note TEXT,
      created_by_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      old_value TEXT,
      new_value TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      operation TEXT NOT NULL CHECK (operation IN ('create', 'update', 'delete')),
      entity TEXT NOT NULL,
      payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'synced', 'failed')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      synced_at TEXT,
      op_id TEXT,
      server_id INTEGER
    );

    CREATE TABLE IF NOT EXISTS time_sessions (
      id TEXT PRIMARY KEY NOT NULL,
      user_id INTEGER NOT NULL,
      salesman TEXT,
      type TEXT NOT NULL CHECK (type IN ('visit', 'travel', 'break')),
      outlet_id INTEGER,
      outlet_name TEXT,
      session_date TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      ended_at INTEGER,
      duration_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS stock_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requested_by_id INTEGER NOT NULL,
      requested_by TEXT,
      salesman TEXT,
      branch_id INTEGER,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      items TEXT NOT NULL,
      note TEXT,
      decided_by_id INTEGER,
      decided_by TEXT,
      decided_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS invoice_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL REFERENCES incentive_documents(id),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
      note TEXT,
      requested_by_id INTEGER NOT NULL,
      requested_by TEXT,
      decided_by_id INTEGER,
      decided_by TEXT,
      decided_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS approval_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK (type IN ('outlet', 'attendance', 'deposit')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      payload TEXT NOT NULL,
      requested_by_id INTEGER NOT NULL,
      requested_by TEXT,
      decided_by_id INTEGER,
      decided_by TEXT,
      decided_at TEXT,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS returns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      outlet_id INTEGER,
      outlet_name TEXT,
      document_id INTEGER,
      salesman TEXT,
      product TEXT,
      reason TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      note TEXT,
      created_by_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS outlet_stocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      outlet_id INTEGER NOT NULL REFERENCES outlets(id),
      product_id INTEGER NOT NULL,
      product_name TEXT,
      qty INTEGER NOT NULL DEFAULT 0,
      updated_by_id INTEGER,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (outlet_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS location_stocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stock_type TEXT NOT NULL CHECK (stock_type IN ('warehouse', 'van')),
      branch_id INTEGER,
      salesman TEXT,
      product_id INTEGER NOT NULL,
      product_name TEXT,
      qty INTEGER NOT NULL DEFAULT 0,
      updated_by_id INTEGER,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS areas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      branch_id INTEGER REFERENCES branches(id),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      setting_key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS route_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      salesman TEXT NOT NULL,
      outlet_id INTEGER NOT NULL REFERENCES outlets(id),
      outlet_name TEXT,
      is_pjp INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_by_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(salesman, outlet_id)
    );

    CREATE TABLE IF NOT EXISTS monthly_targets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      period TEXT NOT NULL,
      salesman TEXT NOT NULL DEFAULT '',
      branch_id INTEGER NOT NULL DEFAULT 0,
      principal_id INTEGER,
      target_amount REAL NOT NULL,
      created_by_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(period, salesman, branch_id)
    );

    CREATE TABLE IF NOT EXISTS call_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      salesman TEXT NOT NULL,
      plan_date TEXT NOT NULL,
      outlet_id INTEGER REFERENCES outlets(id),
      outlet_name TEXT,
      is_pjp INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'visited', 'skipped')),
      pause_reason TEXT,
      paused_at TEXT,
      visited_at TEXT,
      created_by_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      title TEXT NOT NULL,
      body TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS device_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token TEXT NOT NULL UNIQUE,
      platform TEXT NOT NULL DEFAULT 'android',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS web_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      keys TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_docs_owner ON incentive_documents(owner_id);
    CREATE INDEX IF NOT EXISTS idx_docs_period ON incentive_documents(period);
    CREATE INDEX IF NOT EXISTS idx_brands_principal ON brands(principal_id);
    CREATE INDEX IF NOT EXISTS idx_brands_external ON brands(external_code);
    CREATE INDEX IF NOT EXISTS idx_outlets_branch ON outlets(branch_id);
    CREATE INDEX IF NOT EXISTS idx_outlets_external ON outlets(external_code);
    CREATE INDEX IF NOT EXISTS idx_tracking_branch ON location_points(branch_id);
    CREATE INDEX IF NOT EXISTS idx_tracking_salesman ON location_points(salesman);
    CREATE INDEX IF NOT EXISTS idx_timesessions_date ON time_sessions(session_date);
    CREATE INDEX IF NOT EXISTS idx_timesessions_salesman ON time_sessions(salesman);
    CREATE INDEX IF NOT EXISTS idx_approvals_status ON approval_requests(status);
    CREATE INDEX IF NOT EXISTS idx_returns_outlet ON returns(outlet_id);
    CREATE INDEX IF NOT EXISTS idx_callplans_date ON call_plans(plan_date, salesman);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
  `);

  // Backfill permanent routes from historical daily plans (one-time).
  try {
    sqlite.exec(`
      INSERT OR IGNORE INTO route_assignments (salesman, outlet_id, outlet_name, is_pjp, sort_order, active, created_by_id)
      SELECT DISTINCT salesman, outlet_id, outlet_name, is_pjp, 0, 1, created_by_id
      FROM call_plans WHERE outlet_id IS NOT NULL
    `);
  } catch { /* exists / not critical */ }

  // Existing DBs: add late-arriving columns (idempotent)
  for (const col of ['latitude REAL', 'longitude REAL', 'radius_m INTEGER']) {
    try { sqlite.exec(`ALTER TABLE branches ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  for (const col of [
    'price_karton REAL', 'price_box REAL', 'price_pcs REAL', 'promo TEXT', 'barcode TEXT', 'external_code TEXT',
  ]) {
    try { sqlite.exec(`ALTER TABLE brands ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  for (const col of ['owner_name TEXT', 'phone TEXT', 'credit_limit REAL', 'external_code TEXT', 'radius_m INTEGER']) {
    try { sqlite.exec(`ALTER TABLE outlets ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  try { sqlite.exec('ALTER TABLE users ADD COLUMN device_id TEXT'); } catch { /* exists */ }
  for (const col of ['pause_reason TEXT', 'paused_at TEXT']) {
    try { sqlite.exec(`ALTER TABLE call_plans ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  for (const col of ['tenders TEXT', 'reference TEXT', 'due_date TEXT', 'materai REAL', 'proof_url TEXT']) {
    try { sqlite.exec(`ALTER TABLE payments ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  try { sqlite.exec('ALTER TABLE incentive_documents ADD COLUMN outlet_id INTEGER'); } catch { /* exists */ }
  // Permanent routes backfilled from every dated plan row that ever existed.
  try {
    sqlite.exec(`INSERT OR IGNORE INTO route_assignments (salesman, outlet_id, outlet_name, is_pjp, sort_order, active, created_by_id)
      SELECT DISTINCT salesman, outlet_id, outlet_name, is_pjp, 0, 1, created_by_id FROM call_plans WHERE outlet_id IS NOT NULL`);
  } catch { /* table may not exist on very old installs pre-DDL */ }
  for (const col of ['subtotal REAL', 'discount_total REAL', 'tax_rate REAL', 'tax_total REAL', 'grand_total REAL', 'photo_url TEXT', 'non_pjp INTEGER NOT NULL DEFAULT 0']) {
    try { sqlite.exec(`ALTER TABLE incentive_documents ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  try { sqlite.exec('ALTER TABLE location_points ADD COLUMN outlet_id INTEGER'); } catch { /* exists */ }
  try { sqlite.exec('ALTER TABLE sync_queue ADD COLUMN op_id TEXT'); } catch { /* exists */ }
  try { sqlite.exec('ALTER TABLE sync_queue ADD COLUMN server_id INTEGER'); } catch { /* exists */ }
  // Older dev DBs kept a 3-role CHECK constraint. SQLite cannot alter a
  // CHECK, so rebuild the users table once when 'sales' is not allowed.
  const usersDdl = sqlite.query("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get() as { sql?: string } | null;
  if (usersDdl?.sql && !usersDdl.sql.includes("'sales'")) {
    sqlite.exec(`
      PRAGMA foreign_keys = OFF;
      CREATE TABLE users_rebuilt (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('superadmin', 'admin', 'supervisor', 'direksi', 'sales', 'officer', 'observer')),
        sales_code TEXT,
        device_id TEXT,
        position_id INTEGER,
        avatar_key TEXT,
        avatar_color TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO users_rebuilt (id, username, password_hash, role, sales_code, device_id, position_id, avatar_key, avatar_color, active, created_at, updated_at)
        SELECT id, username, password_hash, role, sales_code, device_id, position_id, avatar_key, avatar_color, active, created_at, updated_at FROM users;
      DROP TABLE users;
      ALTER TABLE users_rebuilt RENAME TO users;
      PRAGMA foreign_keys = ON;
    `);
  }
  // Idempotent replay guard: one synced row per client op id (NULLs allowed).
  // After the ALTERs so existing DBs have the column first.
  sqlite.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_syncqueue_opid ON sync_queue(op_id)');
  // Prune: synced audit rows older than 30 days, EXCEPT idempotency keys
  // (op_id rows) which must survive forever or an old retry double-applies.
  // created_at is a 'YYYY-MM-DD HH:MM:SS' string, so lexicographic = datetime.
  try { sqlite.exec("DELETE FROM sync_queue WHERE status='synced' AND op_id IS NULL AND created_at < datetime('now','-30 days')"); } catch { /* older schema */ }

  db = drizzle(sqlite, { schema });
  schemaExport = schema;
}

/**
 * Insert returning the new auto-increment id, driver-agnostic.
 * sqlite: bun:sqlite RunResult.lastInsertRowid
 * mariadb: drizzle mysql2 $returningId()
 */
export async function insertReturningId(table: any, values: any): Promise<number> {
  if (dbDialect === 'mariadb') {
    // drizzle mysql $returningId() → [{ id: number }]
    const res = await db.insert(table).values(values).$returningId();
    return Number((res[0] as any).id);
  }
  const result = await db.insert(table).values(values);
  return Number((result as any).lastInsertRowid);
}

export { db, schemaExport as schema };
