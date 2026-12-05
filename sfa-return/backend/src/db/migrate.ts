import { db } from './connection.js';

const migrations = [
  // Principals
  `CREATE TABLE IF NOT EXISTS principals (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    code VARCHAR(20) UNIQUE NOT NULL
  ) ENGINE=InnoDB;`,

  // Territories
  `CREATE TABLE IF NOT EXISTS territories (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    code VARCHAR(20) UNIQUE
  ) ENGINE=InnoDB;`,

  // Sales (mobile users)
  `CREATE TABLE IF NOT EXISTS sales (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE,
    password_hash VARCHAR(255),
    principal_id INT NOT NULL,
    territory_id INT NOT NULL,
    phone VARCHAR(20),
    is_active BOOLEAN DEFAULT true,
    failed_attempts INT DEFAULT 0,
    locked_until TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (principal_id) REFERENCES principals(id),
    FOREIGN KEY (territory_id) REFERENCES territories(id)
  ) ENGINE=InnoDB;`,

  `ALTER TABLE sales ADD COLUMN IF NOT EXISTS failed_attempts INT DEFAULT 0`,
  `ALTER TABLE sales ADD COLUMN IF NOT EXISTS locked_until TIMESTAMP NULL`,

  // Outlets
  `CREATE TABLE IF NOT EXISTS outlets (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(200) NOT NULL,
    code VARCHAR(50) UNIQUE,
    address TEXT,
    territory_id INT NOT NULL,
    latitude DECIMAL(10, 8),
    longitude DECIMAL(11, 8),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (territory_id) REFERENCES territories(id)
  ) ENGINE=InnoDB;`,

  // Sales Call Plan (many-to-many)
  `CREATE TABLE IF NOT EXISTS sales_call_plan (
    id INT PRIMARY KEY AUTO_INCREMENT,
    sales_id INT NOT NULL,
    outlet_id INT NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (sales_id) REFERENCES sales(id) ON DELETE CASCADE,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE,
    UNIQUE KEY unique_sales_outlet (sales_id, outlet_id)
  ) ENGINE=InnoDB;`,

  // Products
  `CREATE TABLE IF NOT EXISTS products (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(200) NOT NULL,
    principal_id INT NOT NULL,
    code VARCHAR(50) UNIQUE,
    price_karton DECIMAL(12, 2) DEFAULT 0,
    price_box DECIMAL(12, 2) DEFAULT 0,
    price_pcs DECIMAL(12, 2) DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (principal_id) REFERENCES principals(id)
  ) ENGINE=InnoDB;`,

  // Orders
  `CREATE TABLE IF NOT EXISTS orders (
    id INT PRIMARY KEY AUTO_INCREMENT,
    faktur_no VARCHAR(100) UNIQUE NOT NULL,
    sales_id INT NOT NULL,
    outlet_id INT NOT NULL,
    order_date TIMESTAMP NOT NULL,
    total_amount DECIMAL(15, 2) NOT NULL,
    payment_method ENUM('cash', 'kredit') DEFAULT 'cash',
    order_type ENUM('route', 'non-route') NOT NULL,
    sales_latitude DECIMAL(10, 8),
    sales_longitude DECIMAL(11, 8),
    customer_latitude DECIMAL(10, 8),
    customer_longitude DECIMAL(11, 8),
    created_offline BOOLEAN DEFAULT false,
    synced_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (sales_id) REFERENCES sales(id),
    FOREIGN KEY (outlet_id) REFERENCES outlets(id),
    INDEX idx_sales (sales_id),
    INDEX idx_outlet (outlet_id),
    INDEX idx_date (order_date)
  ) ENGINE=InnoDB;`,

  // Order Items
  `CREATE TABLE IF NOT EXISTS order_items (
    id INT PRIMARY KEY AUTO_INCREMENT,
    order_id INT NOT NULL,
    product_id INT NOT NULL,
    qty_karton INT DEFAULT 0,
    qty_box INT DEFAULT 0,
    qty_pcs INT DEFAULT 0,
    unit_price DECIMAL(12, 2),
    subtotal DECIMAL(15, 2),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
  ) ENGINE=InnoDB;`,

  // Visits
  `CREATE TABLE IF NOT EXISTS visits (
    id INT PRIMARY KEY AUTO_INCREMENT,
    sales_id INT NOT NULL,
    outlet_id INT NOT NULL,
    visit_date TIMESTAMP NOT NULL,
    visit_type ENUM('actual-route', 'actual-non-route', 'non-territory') NOT NULL,
    has_order BOOLEAN DEFAULT false,
    order_id INT NULL,
    photo_url TEXT,
    reason TEXT,
    latitude DECIMAL(10, 8),
    longitude DECIMAL(11, 8),
    created_offline BOOLEAN DEFAULT false,
    synced_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (sales_id) REFERENCES sales(id),
    FOREIGN KEY (outlet_id) REFERENCES outlets(id),
    FOREIGN KEY (order_id) REFERENCES orders(id),
    INDEX idx_sales (sales_id),
    INDEX idx_date (visit_date)
  ) ENGINE=InnoDB;`,

  // Admin Users
  `CREATE TABLE IF NOT EXISTS admin_users (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('super_admin', 'supervisor') NOT NULL,
    is_active BOOLEAN DEFAULT true,
    failed_attempts INT DEFAULT 0,
    locked_until TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_by INT NULL,
    FOREIGN KEY (created_by) REFERENCES admin_users(id),
    INDEX idx_email (email),
    INDEX idx_role (role)
  ) ENGINE=InnoDB;`,

  `ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS failed_attempts INT DEFAULT 0`,
  `ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMP NULL`,

  // Supervisor Territories
  `CREATE TABLE IF NOT EXISTS supervisor_territories (
    id INT PRIMARY KEY AUTO_INCREMENT,
    supervisor_id INT NOT NULL,
    territory_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (supervisor_id) REFERENCES admin_users(id) ON DELETE CASCADE,
    FOREIGN KEY (territory_id) REFERENCES territories(id),
    UNIQUE KEY unique_supervisor_territory (supervisor_id, territory_id)
  ) ENGINE=InnoDB;`,

  // Permissions
  `CREATE TABLE IF NOT EXISTS permissions (
    id INT PRIMARY KEY AUTO_INCREMENT,
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(100) NOT NULL,
    category VARCHAR(50) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB;`,

  // Supervisor Permissions
  `CREATE TABLE IF NOT EXISTS supervisor_permissions (
    id INT PRIMARY KEY AUTO_INCREMENT,
    supervisor_id INT NOT NULL,
    permission_id INT NOT NULL,
    granted BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (supervisor_id) REFERENCES admin_users(id) ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES permissions(id),
    UNIQUE KEY unique_supervisor_permission (supervisor_id, permission_id)
  ) ENGINE=InnoDB;`,

  // Indexes
  `CREATE INDEX IF NOT EXISTS idx_outlet_code ON outlets(code);`,
  `CREATE INDEX IF NOT EXISTS idx_products_principal ON products(principal_id);`,
];

const permissionSeeds = [
  // Dashboard
  { code: 'dashboard.view', name: 'Lihat Dashboard', category: 'dashboard' },

  // Sales
  { code: 'sales.view', name: 'Lihat Data Sales', category: 'sales' },
  { code: 'sales.create', name: 'Tambah Sales', category: 'sales' },
  { code: 'sales.edit', name: 'Edit Sales', category: 'sales' },
  { code: 'sales.delete', name: 'Nonaktifkan Sales', category: 'sales' },

  // Outlets
  { code: 'outlets.view', name: 'Lihat Data Outlet', category: 'outlets' },
  { code: 'outlets.create', name: 'Tambah Outlet', category: 'outlets' },
  { code: 'outlets.edit', name: 'Edit Outlet', category: 'outlets' },
  { code: 'outlets.delete', name: 'Hapus Outlet', category: 'outlets' },

  // Call Plan
  { code: 'callplan.view', name: 'Lihat Call Plan', category: 'callplan' },
  { code: 'callplan.manage', name: 'Kelola Call Plan', category: 'callplan' },

  // Products
  { code: 'products.view', name: 'Lihat Produk', category: 'products' },
  { code: 'products.create', name: 'Tambah Produk', category: 'products' },
  { code: 'products.edit', name: 'Edit Produk/Harga', category: 'products' },

  // Orders
  { code: 'orders.view', name: 'Lihat Order', category: 'orders' },
  { code: 'orders.export', name: 'Export Order', category: 'orders' },

  // Visits
  { code: 'visits.view', name: 'Lihat Visit', category: 'visits' },
  { code: 'visits.export', name: 'Export Visit', category: 'visits' },

  // Reports
  { code: 'reports.view', name: 'Lihat Laporan', category: 'reports' },
  { code: 'reports.export', name: 'Export Laporan', category: 'reports' },
];

async function runMigrations() {
  console.log('Running migrations...');

  for (const migration of migrations) {
    try {
      await db.execute(migration);
      console.log('✓ Migration executed');
    } catch (error) {
      console.error('Migration failed:', error);
      throw error;
    }
  }

  console.log('All migrations completed');

  // Seed permissions
  console.log('Seeding permissions...');
  for (const perm of permissionSeeds) {
    try {
      await db.execute(
        `INSERT IGNORE INTO permissions (code, name, category) VALUES (?, ?, ?)`,
        [perm.code, perm.name, perm.category]
      );
    } catch (error) {
      console.error('Permission seed failed:', error);
    }
  }
  console.log('Permissions seeded');

  // Create default super admin if not exists
  const [existing] = await db.execute(
    `SELECT id FROM admin_users WHERE email = ?`,
    ['superadmin@sfa.com']
  );

  if ((existing as any[]).length === 0) {
    const bcrypt = await import('bcrypt');
    const passwordHash = await bcrypt.default.hash('superadmin123', 10);

    const [result] = await db.execute(
      `INSERT INTO admin_users (name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?)`,
      ['Super Admin', 'superadmin@sfa.com', passwordHash, 'super_admin', true]
    );
    console.log('Default super admin created: superadmin@sfa.com / superadmin123');
  }
}

if (import.meta.main) {
  try {
    await runMigrations();
    console.log('Migration complete!');
    process.exit(0);
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }
}

export { runMigrations };