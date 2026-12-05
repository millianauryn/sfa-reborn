// SFA Return — Database connection + auto-migrate
// Dev: bun:sqlite | Prod: MariaDB (ganti blok berkomentar)
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { Database } from 'bun:sqlite';
import * as schema from './schema';

const DB_PATH = process.env.DATABASE_PATH || './data/sfa.db';

// Pastikan folder data ada
import { mkdirSync } from 'fs';
mkdirSync('./data', { recursive: true });

// ---- SQLite (dev) ----
const sqlite = new Database(DB_PATH);
sqlite.exec('PRAGMA foreign_keys = ON');
sqlite.exec('PRAGMA journal_mode = WAL');

// Auto-migrate: buat tabel kalau belum ada (idempotent)
sqlite.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('superadmin', 'officer', 'observer')),
  sales_code TEXT,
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

CREATE TABLE IF NOT EXISTS criteria_definitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL,
  target_unit TEXT,
  formula TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS position_criteria (
  position_id INTEGER NOT NULL REFERENCES positions(id),
  criteria_id INTEGER NOT NULL REFERENCES criteria_definitions(id),
  PRIMARY KEY (position_id, criteria_id)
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
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Final')),
  wilayah TEXT,
  insentif_total REAL,
  kwitansi TEXT,
  divisi TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS golongan_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES incentive_documents(id),
  parent_id INTEGER,
  label TEXT,
  principal_id INTEGER,
  brand_id INTEGER,
  target REAL,
  achievement REAL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_group INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS document_criteria_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES incentive_documents(id),
  criteria_id INTEGER NOT NULL,
  label TEXT NOT NULL,
  target_unit TEXT,
  formula TEXT,
  target_value REAL,
  achievement_value REAL,
  percentage REAL,
  percentage_value REAL,
  status TEXT,
  incentive_amount REAL,
  sort_order INTEGER NOT NULL DEFAULT 0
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
  synced_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_docs_owner ON incentive_documents(owner_id);
CREATE INDEX IF NOT EXISTS idx_docs_period ON incentive_documents(period);
CREATE INDEX IF NOT EXISTS idx_golongan_doc ON golongan_rows(document_id);
CREATE INDEX IF NOT EXISTS idx_criteria_doc ON document_criteria_rows(document_id);
`);

export const db = drizzle(sqlite, { schema });

// ---- MariaDB (prod) — aktifkan kalau DB sudah tersedia ----
// import mariadb from 'mariadb';
// import { drizzle } from 'drizzle-orm/mariadb';
// const pool = mariadb.createPool({ host: '127.0.0.1', port: 3306, user: 'sfa', password: '...', database: 'sfa_return', connectionLimit: 10 });
// export const db = drizzle(pool, { schema });

export { schema };