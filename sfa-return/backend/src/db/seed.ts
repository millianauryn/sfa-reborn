import { db } from './connection.js';
import bcrypt from 'bcrypt';

async function seed() {
  console.log('Seeding initial data...');

  // Principals
  const principals = [
    { name: 'Unilever', code: 'UNL' },
    { name: 'Wings', code: 'WGS' },
    { name: 'Indofood', code: 'IDF' },
    { name: 'Danone', code: 'DNM' },
  ];

  for (const p of principals) {
    await db.execute(
      `INSERT IGNORE INTO principals (name, code) VALUES (?, ?)`,
      [p.name, p.code]
    );
  }
  console.log('Principals seeded');

  // Territories
  const territories = [
    { name: 'Jakarta Timur', code: 'JKT-TIM' },
    { name: 'Jakarta Selatan', code: 'JKT-SEL' },
    { name: 'Jakarta Barat', code: 'JKT-BAR' },
    { name: 'Jakarta Utara', code: 'JKT-UTR' },
    { name: 'Jakarta Pusat', code: 'JKT-PUS' },
    { name: 'Bandung', code: 'BDG' },
    { name: 'Surabaya', code: 'SBY' },
  ];

  for (const t of territories) {
    await db.execute(
      `INSERT IGNORE INTO territories (name, code) VALUES (?, ?)`,
      [t.name, t.code]
    );
  }
  console.log('Territories seeded');

  // Products sample
  const products = [
    { name: 'Indomie Goreng', principal: 'UNL', code: 'IND-GRG', price_karton: 125000, price_box: 25000, price_pcs: 3500 },
    { name: 'Indomie Kuah', principal: 'UNL', code: 'IND-KUH', price_karton: 120000, price_box: 24000, price_pcs: 3500 },
    { name: 'Sariwangi Teh Celup', principal: 'UNL', code: 'SRW-TCH', price_karton: 90000, price_box: 18000, price_pcs: 2500 },
    { name: 'Mie Sedap Goreng', principal: 'WGS', code: 'MSD-GRG', price_karton: 115000, price_box: 23000, price_pcs: 3200 },
    { name: 'Mie Sedap Kuah', principal: 'WGS', code: 'MSD-KUH', price_karton: 110000, price_box: 22000, price_pcs: 3200 },
    { name: 'Kecap Bango', principal: 'UNL', code: 'BCG-KCP', price_karton: 150000, price_box: 30000, price_pcs: 4500 },
    { name: 'Royco Ayam', principal: 'UNL', code: 'RYC-AYM', price_karton: 85000, price_box: 17000, price_pcs: 2200 },
    { name: 'Indofood Sambal', principal: 'IDF', code: 'IDF-SBL', price_karton: 95000, price_box: 19000, price_pcs: 2800 },
    { name: 'Aqua Botol 600ml', principal: 'DNM', code: 'AQA-600', price_karton: 45000, price_box: 9000, price_pcs: 1500 },
    { name: 'Aqua Botol 1500ml', principal: 'DNM', code: 'AQA-1500', price_karton: 65000, price_box: 13000, price_pcs: 2200 },
  ];

  for (const p of products) {
    const [principal] = await db.execute(
      `SELECT id FROM principals WHERE code = ?`,
      [p.principal]
    );
    if ((principal as any[]).length > 0) {
      await db.execute(
        `INSERT IGNORE INTO products (name, principal_id, code, price_karton, price_box, price_pcs) VALUES (?, ?, ?, ?, ?, ?)`,
        [p.name, (principal as any[])[0].id, p.code, p.price_karton, p.price_box, p.price_pcs]
      );
    }
  }
  console.log('Products seeded');

  // Sample outlets
  const outlets = [
    { name: 'Toko Sumber Rezeki', code: 'OUT-JKT-001', address: 'Jl. Raya Bekasi No. 10', territory: 'JKT-TIM', lat: -6.234567, lng: 106.976543 },
    { name: 'Toko Maju Jaya', code: 'OUT-JKT-002', address: 'Jl. Ahmad Yani No. 25', territory: 'JKT-TIM', lat: -6.245678, lng: 106.987654 },
    { name: 'Toko Berkah', code: 'OUT-JKT-003', address: 'Jl. Cut Meutia No. 5', territory: 'JKT-SEL', lat: -6.267890, lng: 106.823456 },
    { name: 'Toko Sejahtera', code: 'OUT-JKT-004', address: 'Jl. Sudirman No. 100', territory: 'JKT-PUS', lat: -6.208765, lng: 106.812345 },
    { name: 'Toko Makmur', code: 'OUT-JKT-005', address: 'Jl. Gatot Subroto No. 50', territory: 'JKT-SEL', lat: -6.256789, lng: 106.834567 },
    { name: 'Toko Jaya Abadi', code: 'OUT-BDG-001', address: 'Jl. Asia Afrika No. 30', territory: 'BDG', lat: -6.917464, lng: 107.619123 },
    { name: 'Toko Bahagia', code: 'OUT-SBY-001', address: 'Jl. Tunjungan No. 15', territory: 'SBY', lat: -7.257472, lng: 112.752088 },
  ];

  for (const o of outlets) {
    const [territory] = await db.execute(
      `SELECT id FROM territories WHERE code = ?`,
      [o.territory]
    );
    if ((territory as any[]).length > 0) {
      await db.execute(
        `INSERT IGNORE INTO outlets (name, code, address, territory_id, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?)`,
        [o.name, o.code, o.address, (territory as any[])[0].id, o.lat, o.lng]
      );
    }
  }
  console.log('Outlets seeded');

  // Sample sales
  const salesData = [
    { name: 'Budi Santoso', email: 'budi@sfa.com', password: 'budi123', principal: 'UNL', territory: 'JKT-TIM', phone: '081234567890' },
    { name: 'Andi Wijaya', email: 'andi@sfa.com', password: 'andi123', principal: 'WGS', territory: 'JKT-TIM', phone: '081234567891' },
    { name: 'Siti Rahayu', email: 'siti@sfa.com', password: 'siti123', principal: 'UNL', territory: 'JKT-SEL', phone: '081234567892' },
    { name: 'Doni Pratama', email: 'doni@sfa.com', password: 'doni123', principal: 'IDF', territory: 'BDG', phone: '081234567893' },
  ];

  for (const s of salesData) {
    const [principal] = await db.execute(`SELECT id FROM principals WHERE code = ?`, [s.principal]);
    const [territory] = await db.execute(`SELECT id FROM territories WHERE code = ?`, [s.territory]);
    
    if ((principal as any[]).length > 0 && (territory as any[]).length > 0) {
      const passwordHash = await bcrypt.hash(s.password, 10);
      const [result] = await db.execute(
        `INSERT IGNORE INTO sales (name, email, password_hash, principal_id, territory_id, phone) VALUES (?, ?, ?, ?, ?, ?)`,
        [s.name, s.email, passwordHash, (principal as any[])[0].id, (territory as any[])[0].id, s.phone]
      );
      if ((result as any).affectedRows > 0) {
        console.log(`Sales created: ${s.name}`);
      }
    }
  }
  console.log('Sales seeded');

  // Call plan for Budi (Unilever, JKT-TIM)
  const [budi] = await db.execute(`SELECT id FROM sales WHERE email = 'budi@sfa.com'`);
  if ((budi as any[]).length > 0) {
    const budiId = (budi as any[])[0].id;
    const callPlanOutlets = ['OUT-JKT-001', 'OUT-JKT-002'];
    for (const code of callPlanOutlets) {
      const [outlet] = await db.execute(`SELECT id FROM outlets WHERE code = ?`, [code]);
      if ((outlet as any[]).length > 0) {
        await db.execute(
          `INSERT IGNORE INTO sales_call_plan (sales_id, outlet_id) VALUES (?, ?)`,
          [budiId, (outlet as any[])[0].id]
        );
      }
    }
    console.log('Call plan for Budi seeded');
  }

  // Call plan for Andi (Wings, JKT-TIM)
  const [andi] = await db.execute(`SELECT id FROM sales WHERE email = 'andi@sfa.com'`);
  if ((andi as any[]).length > 0) {
    const andiId = (andi as any[])[0].id;
    const callPlanOutlets = ['OUT-JKT-001', 'OUT-JKT-003'];
    for (const code of callPlanOutlets) {
      const [outlet] = await db.execute(`SELECT id FROM outlets WHERE code = ?`, [code]);
      if ((outlet as any[]).length > 0) {
        await db.execute(
          `INSERT IGNORE INTO sales_call_plan (sales_id, outlet_id) VALUES (?, ?)`,
          [andiId, (outlet as any[])[0].id]
        );
      }
    }
    console.log('Call plan for Andi seeded');
  }

  // Sample admin users
  const passwordHash = await bcrypt.hash('admin123', 10);
  await db.execute(
    `INSERT IGNORE INTO admin_users (name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?)`,
    ['Admin Jakarta', 'admin@sfa.com', passwordHash, 'supervisor', true]
  );
  
  // Assign territories to admin
  const [admin] = await db.execute(`SELECT id FROM admin_users WHERE email = 'admin@sfa.com'`);
  if ((admin as any[]).length > 0) {
    const adminId = (admin as any[])[0].id;
    const territories = ['JKT-TIM', 'JKT-SEL'];
    for (const code of territories) {
      const [territory] = await db.execute(`SELECT id FROM territories WHERE code = ?`, [code]);
      if ((territory as any[]).length > 0) {
        await db.execute(
          `INSERT IGNORE INTO supervisor_territories (supervisor_id, territory_id) VALUES (?, ?)`,
          [adminId, (territory as any[])[0].id]
        );
      }
    }
    
    // Grant all permissions to admin
    const [perms] = await db.execute(`SELECT id FROM permissions`);
    for (const perm of perms as any[]) {
      await db.execute(
        `INSERT IGNORE INTO supervisor_permissions (supervisor_id, permission_id, granted) VALUES (?, ?, ?)`,
        [adminId, perm.id, true]
      );
    }
    console.log('Admin user seeded with permissions');
  }

  console.log('Seeding complete!');
}

if (import.meta.main) {
  try {
    await seed();
    process.exit(0);
  } catch (error) {
    console.error('Seed failed:', error);
    process.exit(1);
  }
}

export { seed };