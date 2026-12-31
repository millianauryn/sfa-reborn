/* eslint-disable @typescript-eslint/no-explicit-any */
// MariaDB idempotent migrations: CREATE TABLE IF NOT EXISTS on boot plus
// ALTERs for columns added after the first release. Extracted verbatim from
// db/index.ts so each dialect's DDL can evolve independently.
export async function initMariadb(mariadbPool: any): Promise<void> {
  await mariadbPool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(255) NOT NULL UNIQUE,
      full_name VARCHAR(255),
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
      open_hour VARCHAR(8),
      close_hour VARCHAR(8),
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
      visit_days VARCHAR(64),
      week_cycle VARCHAR(16),
      principal_id INT,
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
  for (const col of ['owner_name VARCHAR(255)', 'phone VARCHAR(64)', 'credit_limit DOUBLE', 'external_code VARCHAR(64)', 'radius_m INT', 'open_hour VARCHAR(8)', 'close_hour VARCHAR(8)']) {
    try { await mariadbPool.query(`ALTER TABLE outlets ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  try { await mariadbPool.query('ALTER TABLE users ADD COLUMN device_id VARCHAR(128)'); } catch { /* exists */ }
  try { await mariadbPool.query('ALTER TABLE users ADD COLUMN full_name VARCHAR(255)'); } catch { /* exists */ }
  for (const col of ['pause_reason VARCHAR(255)', 'paused_at VARCHAR(64)']) {
    try { await mariadbPool.query(`ALTER TABLE call_plans ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  for (const col of ['tenders TEXT', 'reference VARCHAR(128)', 'due_date VARCHAR(32)', 'materai DOUBLE', 'proof_url VARCHAR(512)']) {
    try { await mariadbPool.query(`ALTER TABLE payments ADD COLUMN ${col}`); } catch { /* exists */ }
  }
  try { await mariadbPool.query('ALTER TABLE incentive_documents ADD COLUMN outlet_id INT'); } catch { /* exists */ }
  try { await mariadbPool.query('ALTER TABLE route_assignments ADD COLUMN visit_days VARCHAR(64)'); } catch { /* exists */ }
  try { await mariadbPool.query('ALTER TABLE route_assignments ADD COLUMN week_cycle VARCHAR(16)'); } catch { /* exists */ }
  try { await mariadbPool.query('ALTER TABLE route_assignments ADD COLUMN principal_id INT'); } catch { /* exists */ }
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
  // Orders have no Draft stage anymore: every order is Final (live) from
  // creation. Convert legacy Draft rows once (idempotent at every boot).
  try { await mariadbPool.query("UPDATE incentive_documents SET status='Final' WHERE status='Draft'"); } catch { /* older schema */ }
}
