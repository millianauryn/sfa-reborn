/* eslint-disable @typescript-eslint/no-explicit-any */
// SQLite idempotent migrations (dev/test): CREATE TABLE IF NOT EXISTS on
// boot plus ALTERs for columns added after the first release. Extracted
// verbatim from db/index.ts so each dialect's DDL can evolve independently.
export async function initSqlite(sqlite: any): Promise<void> {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT,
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
      open_hour TEXT,
      close_hour TEXT,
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
      visit_days TEXT,
      week_cycle TEXT,
      principal_id INTEGER,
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
  for (const col of ['owner_name TEXT', 'phone TEXT', 'credit_limit REAL', 'external_code TEXT', 'radius_m INTEGER', 'open_hour TEXT', 'close_hour TEXT']) {
    try { sqlite.exec(`ALTER TABLE outlets ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  try { sqlite.exec('ALTER TABLE users ADD COLUMN device_id TEXT'); } catch { /* exists */ }
  try { sqlite.exec('ALTER TABLE users ADD COLUMN full_name TEXT'); } catch { /* exists */ }
  for (const col of ['pause_reason TEXT', 'paused_at TEXT']) {
    try { sqlite.exec(`ALTER TABLE call_plans ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  for (const col of ['tenders TEXT', 'reference TEXT', 'due_date TEXT', 'materai REAL', 'proof_url TEXT']) {
    try { sqlite.exec(`ALTER TABLE payments ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  try { sqlite.exec('ALTER TABLE incentive_documents ADD COLUMN outlet_id INTEGER'); } catch { /* exists */ }
  try { sqlite.exec('ALTER TABLE route_assignments ADD COLUMN visit_days TEXT'); } catch { /* exists */ }
  try { sqlite.exec('ALTER TABLE route_assignments ADD COLUMN week_cycle TEXT'); } catch { /* exists */ }
  try { sqlite.exec('ALTER TABLE route_assignments ADD COLUMN principal_id INTEGER'); } catch { /* exists */ }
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
  // Orders have no Draft stage anymore: every order is Final (live) from
  // creation. Convert legacy Draft rows once (idempotent at every boot).
  try { sqlite.exec("UPDATE incentive_documents SET status='Final' WHERE status='Draft'"); } catch { /* older schema */ }
}
