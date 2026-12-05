import { Hono } from 'hono';
import { z } from 'zod';
import bcrypt from 'bcrypt';
import { stringify } from 'csv-stringify/sync';
import ExcelJS from 'exceljs';
import { db } from '../db/connection.js';
import { adminAuth, requirePermission, applyTerritoryFilter, type AdminAuthVariables } from '../middleware/auth.js';
import type { 
  SalesSummaryResponse, 
  OrderWithDetails, 
  VisitWithDetails,
  DashboardResponse,
  TopSales,
  TerritoryOrder 
} from '../types/index.js';

const app = new Hono<{ Variables: AdminAuthVariables }>();

// Apply auth and territory filter to all admin routes
app.use('*', adminAuth);
app.use('*', applyTerritoryFilter());

// ============ DASHBOARD ============
app.get('/dashboard', requirePermission('dashboard.view'), async (c) => {
  const user = c.get('adminUser');
  const territoryFilter = c.get('territoryFilter') as number[] | null;

  // Build territory condition
  let territoryCondition = '';
  const params: any[] = [];
  
  if (territoryFilter && territoryFilter.length > 0 && territoryFilter[0] !== -1) {
    territoryCondition = `AND s.territory_id IN (${territoryFilter.map(() => '?').join(',')})`;
    params.push(...territoryFilter);
  }

  // Today's stats
  const today = new Date().toISOString().split('T')[0];
  
  const [todayOrders] = await db.execute(
    `SELECT COUNT(*) as count FROM orders o
     JOIN sales s ON o.sales_id = s.id
     WHERE DATE(o.order_date) = ? ${territoryCondition}`,
    [today, ...params]
  );

  const [todayVisits] = await db.execute(
    `SELECT COUNT(*) as count FROM visits v
     JOIN sales s ON v.sales_id = s.id
     WHERE DATE(v.visit_date) = ? ${territoryCondition}`,
    [today, ...params]
  );

  const [activeSales] = await db.execute(
    `SELECT COUNT(*) as count FROM sales 
     WHERE is_active = true ${territoryCondition}`,
    [...params]
  );

  const [totalSales] = await db.execute(
    `SELECT COUNT(*) as count FROM sales ${territoryCondition}`,
    [...params]
  );

  // Top sales
  const [topSales] = await db.execute(
    `SELECT s.id as sales_id, s.name as sales_name, 
       COUNT(o.id) as total_orders, SUM(o.total_amount) as total_value
     FROM sales s
     LEFT JOIN orders o ON s.id = o.sales_id AND DATE(o.order_date) = ?
     WHERE s.is_active = true ${territoryCondition}
     GROUP BY s.id, s.name
     ORDER BY total_value DESC
     LIMIT 5`,
    [today, ...params]
  );

  // Orders per territory
  const [ordersPerTerritory] = await db.execute(
    `SELECT t.id as territory_id, t.name as territory_name,
       COUNT(o.id) as order_count, COALESCE(SUM(o.total_amount), 0) as total_value
     FROM territories t
     LEFT JOIN sales s ON t.id = s.territory_id AND s.is_active = true
     LEFT JOIN orders o ON s.id = o.sales_id AND DATE(o.order_date) = ?
     ${territoryCondition ? `AND t.id IN (${territoryFilter!.map(() => '?').join(',')})` : ''}
     GROUP BY t.id, t.name
     ORDER BY order_count DESC`,
    [today, ...(territoryFilter && territoryFilter[0] !== -1 ? territoryFilter : [])]
  );

  // Recent orders
  const [recentOrders] = await db.execute(
    `SELECT o.id, o.faktur_no, o.outlet_id, o.order_date, o.total_amount, o.payment_method, 
       o.order_type, o.sales_latitude, o.sales_longitude, o.customer_latitude, o.customer_longitude,
       s.name as sales_name, out.name as outlet_name, out.code as outlet_code
     FROM orders o
     JOIN sales s ON o.sales_id = s.id
     JOIN outlets out ON o.outlet_id = out.id
     WHERE s.is_active = true ${territoryCondition}
     ORDER BY o.order_date DESC
     LIMIT 10`,
    [...params]
  );

  const response: DashboardResponse = {
    today_orders: (todayOrders as any[])[0].count,
    today_visits: (todayVisits as any[])[0].count,
    active_sales: (activeSales as any[])[0].count,
    total_sales: (totalSales as any[])[0].count,
    top_sales: (topSales as any[]).map(t => ({
      sales_id: t.sales_id,
      sales_name: t.sales_name,
      total_orders: t.total_orders,
      total_value: Number(t.total_value || 0),
    })),
    orders_per_territory: (ordersPerTerritory as any[]).map(t => ({
      territory_id: t.territory_id,
      territory_name: t.territory_name,
      order_count: t.order_count,
      total_value: Number(t.total_value),
    })),
    recent_orders: (recentOrders as any[]).map(o => ({
      ...o,
      order_date: o.order_date.toISOString(),
      total_amount: Number(o.total_amount),
      sales_latitude: o.sales_latitude ? Number(o.sales_latitude) : null,
      sales_longitude: o.sales_longitude ? Number(o.sales_longitude) : null,
      customer_latitude: o.customer_latitude ? Number(o.customer_latitude) : null,
      customer_longitude: o.customer_longitude ? Number(o.customer_longitude) : null,
      distance_meters: calculateDistance(
        o.sales_latitude, o.sales_longitude,
        o.customer_latitude, o.customer_longitude
      ),
      items: [],
    })),
  };

  return c.json(response);
});

// ============ MASTER DATA: PRINCIPALS ============
app.get('/principals', requirePermission('sales.view'), async (c) => {
  const [principals] = await db.execute(`SELECT * FROM principals ORDER BY name`);
  return c.json(principals);
});

app.post('/principals', requirePermission('sales.create'), async (c) => {
  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(100),
    code: z.string().min(1).max(20).toUpperCase(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  const [res] = await db.execute(
    `INSERT INTO principals (name, code) VALUES (?, ?)`,
    [result.data.name, result.data.code]
  );
  return c.json({ id: (res as any).insertId, ...result.data }, 201);
});

app.put('/principals/:id', requirePermission('sales.edit'), async (c) => {
  const id = parseInt(c.req.param('id'));
  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(100),
    code: z.string().min(1).max(20).toUpperCase(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  await db.execute(
    `UPDATE principals SET name = ?, code = ? WHERE id = ?`,
    [result.data.name, result.data.code, id]
  );
  return c.json({ id, ...result.data });
});

app.delete('/principals/:id', requirePermission('sales.delete'), async (c) => {
  const id = parseInt(c.req.param('id'));
  await db.execute(`DELETE FROM principals WHERE id = ?`, [id]);
  return c.json({ success: true });
});

// ============ MASTER DATA: TERRITORIES ============
app.get('/territories', requirePermission('sales.view'), async (c) => {
  const [territories] = await db.execute(`SELECT * FROM territories ORDER BY name`);
  return c.json(territories);
});

app.post('/territories', requirePermission('sales.create'), async (c) => {
  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(100),
    code: z.string().min(1).max(20).toUpperCase().optional(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  const [res] = await db.execute(
    `INSERT INTO territories (name, code) VALUES (?, ?)`,
    [result.data.name, result.data.code || null]
  );
  return c.json({ id: (res as any).insertId, ...result.data }, 201);
});

app.put('/territories/:id', requirePermission('sales.edit'), async (c) => {
  const id = parseInt(c.req.param('id'));
  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(100),
    code: z.string().min(1).max(20).toUpperCase().optional(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  await db.execute(
    `UPDATE territories SET name = ?, code = ? WHERE id = ?`,
    [result.data.name, result.data.code || null, id]
  );
  return c.json({ id, ...result.data });
});

app.delete('/territories/:id', requirePermission('sales.delete'), async (c) => {
  const id = parseInt(c.req.param('id'));
  await db.execute(`DELETE FROM territories WHERE id = ?`, [id]);
  return c.json({ success: true });
});

// ============ MASTER DATA: SALES ============
app.get('/sales', requirePermission('sales.view'), async (c) => {
  const territoryFilter = c.get('territoryFilter') as number[] | null;
  
  let territoryCondition = '';
  const params: any[] = [];
  
  if (territoryFilter && territoryFilter.length > 0 && territoryFilter[0] !== -1) {
    territoryCondition = `AND s.territory_id IN (${territoryFilter.map(() => '?').join(',')})`;
    params.push(...territoryFilter);
  }

  const [sales] = await db.execute(
    `SELECT s.*, p.name as principal_name, t.name as territory_name
     FROM sales s
     JOIN principals p ON s.principal_id = p.id
     JOIN territories t ON s.territory_id = t.id
     WHERE s.is_active = true ${territoryCondition}
     ORDER BY s.name`,
    [...params]
  );

  return c.json(sales);
});

app.post('/sales', requirePermission('sales.create'), async (c) => {
  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(100),
    email: z.string().email(),
    password: z.string().min(6),
    principal_id: z.number().int().positive(),
    territory_id: z.number().int().positive(),
    phone: z.string().max(20).optional(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  const passwordHash = await bcrypt.hash(result.data.password, 10);
  const [res] = await db.execute(
    `INSERT INTO sales (name, email, password_hash, principal_id, territory_id, phone)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [result.data.name, result.data.email, passwordHash, result.data.principal_id, result.data.territory_id, result.data.phone || null]
  );
  return c.json({ id: (res as any).insertId, ...result.data, password: undefined }, 201);
});

app.put('/sales/:id', requirePermission('sales.edit'), async (c) => {
  const id = parseInt(c.req.param('id'));
  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(100),
    principal_id: z.number().int().positive().optional(),
    territory_id: z.number().int().positive().optional(),
    phone: z.string().max(20).nullable().optional(),
    is_active: z.boolean().optional(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  const updates: string[] = [];
  const values: any[] = [];
  
  if (result.data.name !== undefined) { updates.push('name = ?'); values.push(result.data.name); }
  if (result.data.principal_id !== undefined) { updates.push('principal_id = ?'); values.push(result.data.principal_id); }
  if (result.data.territory_id !== undefined) { updates.push('territory_id = ?'); values.push(result.data.territory_id); }
  if (result.data.phone !== undefined) { updates.push('phone = ?'); values.push(result.data.phone); }
  if (result.data.is_active !== undefined) { updates.push('is_active = ?'); values.push(result.data.is_active); }
  
  if (updates.length === 0) return c.json({ error: 'No fields to update' }, 400);

  values.push(id);
  await db.execute(`UPDATE sales SET ${updates.join(', ')} WHERE id = ?`, values);
  return c.json({ id, ...result.data });
});

app.delete('/sales/:id', requirePermission('sales.delete'), async (c) => {
  const id = parseInt(c.req.param('id'));
  await db.execute(`UPDATE sales SET is_active = false WHERE id = ?`, [id]);
  return c.json({ success: true });
});

// ============ MASTER DATA: OUTLETS ============
app.get('/outlets', requirePermission('outlets.view'), async (c) => {
  const territoryFilter = c.get('territoryFilter') as number[] | null;
  
  let territoryCondition = '';
  const params: any[] = [];
  
  if (territoryFilter && territoryFilter.length > 0 && territoryFilter[0] !== -1) {
    territoryCondition = `WHERE territory_id IN (${territoryFilter.map(() => '?').join(',')})`;
    params.push(...territoryFilter);
  }

  const [outlets] = await db.execute(
    `SELECT o.*, t.name as territory_name
     FROM outlets o
     JOIN territories t ON o.territory_id = t.id
     ${territoryCondition}
     ORDER BY o.name`,
    [...params]
  );

  return c.json((outlets as any[]).map(o => ({
    ...o,
    latitude: o.latitude ? Number(o.latitude) : null,
    longitude: o.longitude ? Number(o.longitude) : null,
  })));
});

app.post('/outlets', requirePermission('outlets.create'), async (c) => {
  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(200),
    code: z.string().min(1).max(50),
    address: z.string().optional(),
    territory_id: z.number().int().positive(),
    latitude: z.number().nullable().optional(),
    longitude: z.number().nullable().optional(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  const [res] = await db.execute(
    `INSERT INTO outlets (name, code, address, territory_id, latitude, longitude)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [result.data.name, result.data.code, result.data.address || null, result.data.territory_id, result.data.latitude || null, result.data.longitude || null]
  );
  return c.json({ id: (res as any).insertId, ...result.data }, 201);
});

app.put('/outlets/:id', requirePermission('outlets.edit'), async (c) => {
  const id = parseInt(c.req.param('id'));
  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(200).optional(),
    code: z.string().min(1).max(50).optional(),
    address: z.string().nullable().optional(),
    territory_id: z.number().int().positive().optional(),
    latitude: z.number().nullable().optional(),
    longitude: z.number().nullable().optional(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  const updates: string[] = [];
  const values: any[] = [];
  
  if (result.data.name !== undefined) { updates.push('name = ?'); values.push(result.data.name); }
  if (result.data.code !== undefined) { updates.push('code = ?'); values.push(result.data.code); }
  if (result.data.address !== undefined) { updates.push('address = ?'); values.push(result.data.address); }
  if (result.data.territory_id !== undefined) { updates.push('territory_id = ?'); values.push(result.data.territory_id); }
  if (result.data.latitude !== undefined) { updates.push('latitude = ?'); values.push(result.data.latitude); }
  if (result.data.longitude !== undefined) { updates.push('longitude = ?'); values.push(result.data.longitude); }
  
  if (updates.length === 0) return c.json({ error: 'No fields to update' }, 400);

  values.push(id);
  await db.execute(`UPDATE outlets SET ${updates.join(', ')} WHERE id = ?`, values);
  return c.json({ id, ...result.data });
});

app.delete('/outlets/:id', requirePermission('outlets.delete'), async (c) => {
  const id = parseInt(c.req.param('id'));
  await db.execute(`DELETE FROM outlets WHERE id = ?`, [id]);
  return c.json({ success: true });
});

// ============ CALL PLAN ============
app.get('/call-plan', requirePermission('callplan.view'), async (c) => {
  const salesId = c.req.query('sales_id');
  const territoryFilter = c.get('territoryFilter') as number[] | null;
  
  let query = `
    SELECT scp.*, s.name as sales_name, o.name as outlet_name, o.code as outlet_code
    FROM sales_call_plan scp
    JOIN sales s ON scp.sales_id = s.id
    JOIN outlets o ON scp.outlet_id = o.id
    WHERE scp.is_active = true AND s.is_active = true
  `;
  const params: any[] = [];

  if (salesId) {
    query += ` AND scp.sales_id = ?`;
    params.push(parseInt(salesId));
  }

  if (territoryFilter && territoryFilter.length > 0 && territoryFilter[0] !== -1) {
    query += ` AND s.territory_id IN (${territoryFilter.map(() => '?').join(',')})`;
    params.push(...territoryFilter);
  }

  query += ` ORDER BY s.name, o.name`;

  const [callPlan] = await db.execute(query, params);
  return c.json(callPlan);
});

app.post('/call-plan', requirePermission('callplan.manage'), async (c) => {
  const body = await c.req.json();
  const schema = z.object({
    sales_id: z.number().int().positive(),
    outlet_id: z.number().int().positive(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  // Verify sales and outlet are in same territory
  const [sales] = await db.execute(`SELECT territory_id FROM sales WHERE id = ?`, [result.data.sales_id]);
  const [outlet] = await db.execute(`SELECT territory_id FROM outlets WHERE id = ?`, [result.data.outlet_id]);

  if ((sales as any[]).length === 0 || (outlet as any[]).length === 0) {
    return c.json({ error: 'Sales or outlet not found' }, 404);
  }

  if ((sales as any[])[0].territory_id !== (outlet as any[])[0].territory_id) {
    return c.json({ error: 'Sales and outlet must be in same territory' }, 400);
  }

  await db.execute(
    `INSERT INTO sales_call_plan (sales_id, outlet_id) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE is_active = true`,
    [result.data.sales_id, result.data.outlet_id]
  );
  return c.json({ success: true });
});

app.delete('/call-plan/:id', requirePermission('callplan.manage'), async (c) => {
  const id = parseInt(c.req.param('id'));
  await db.execute(`DELETE FROM sales_call_plan WHERE id = ?`, [id]);
  return c.json({ success: true });
});

// ============ MASTER DATA: PRODUCTS ============
app.get('/products', requirePermission('products.view'), async (c) => {
  const [products] = await db.execute(
    `SELECT p.*, pr.name as principal_name
     FROM products p
     JOIN principals pr ON p.principal_id = pr.id
     WHERE p.is_active = true
     ORDER BY p.name`
  );

  return c.json((products as any[]).map(p => ({
    ...p,
    price_karton: Number(p.price_karton),
    price_box: Number(p.price_box),
    price_pcs: Number(p.price_pcs),
  })));
});

app.post('/products', requirePermission('products.create'), async (c) => {
  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(200),
    principal_id: z.number().int().positive(),
    code: z.string().min(1).max(50),
    price_karton: z.number().nonnegative().default(0),
    price_box: z.number().nonnegative().default(0),
    price_pcs: z.number().nonnegative().default(0),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  const [res] = await db.execute(
    `INSERT INTO products (name, principal_id, code, price_karton, price_box, price_pcs)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [result.data.name, result.data.principal_id, result.data.code, result.data.price_karton, result.data.price_box, result.data.price_pcs]
  );
  return c.json({ id: (res as any).insertId, ...result.data }, 201);
});

app.put('/products/:id', requirePermission('products.edit'), async (c) => {
  const id = parseInt(c.req.param('id'));
  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(200).optional(),
    principal_id: z.number().int().positive().optional(),
    code: z.string().min(1).max(50).optional(),
    price_karton: z.number().nonnegative().optional(),
    price_box: z.number().nonnegative().optional(),
    price_pcs: z.number().nonnegative().optional(),
    is_active: z.boolean().optional(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  const updates: string[] = [];
  const values: any[] = [];
  
  if (result.data.name !== undefined) { updates.push('name = ?'); values.push(result.data.name); }
  if (result.data.principal_id !== undefined) { updates.push('principal_id = ?'); values.push(result.data.principal_id); }
  if (result.data.code !== undefined) { updates.push('code = ?'); values.push(result.data.code); }
  if (result.data.price_karton !== undefined) { updates.push('price_karton = ?'); values.push(result.data.price_karton); }
  if (result.data.price_box !== undefined) { updates.push('price_box = ?'); values.push(result.data.price_box); }
  if (result.data.price_pcs !== undefined) { updates.push('price_pcs = ?'); values.push(result.data.price_pcs); }
  if (result.data.is_active !== undefined) { updates.push('is_active = ?'); values.push(result.data.is_active); }
  
  if (updates.length === 0) return c.json({ error: 'No fields to update' }, 400);

  values.push(id);
  await db.execute(`UPDATE products SET ${updates.join(', ')} WHERE id = ?`, values);
  return c.json({ id, ...result.data });
});

// ============ ORDERS ============
app.get('/orders', requirePermission('orders.view'), async (c) => {
  const territoryFilter = c.get('territoryFilter') as number[] | null;
  const salesId = c.req.query('sales_id');
  const startDate = c.req.query('start_date');
  const endDate = c.req.query('end_date');
  
  let conditions = ['s.is_active = true'];
  const params: any[] = [];

  if (territoryFilter && territoryFilter.length > 0 && territoryFilter[0] !== -1) {
    conditions.push(`s.territory_id IN (${territoryFilter.map(() => '?').join(',')})`);
    params.push(...territoryFilter);
  }

  if (salesId) {
    conditions.push('o.sales_id = ?');
    params.push(parseInt(salesId));
  }

  if (startDate) {
    conditions.push('DATE(o.order_date) >= ?');
    params.push(startDate);
  }

  if (endDate) {
    conditions.push('DATE(o.order_date) <= ?');
    params.push(endDate);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [orders] = await db.execute(
    `SELECT o.*, s.name as sales_name, out.name as outlet_name, out.code as outlet_code
     FROM orders o
     JOIN sales s ON o.sales_id = s.id
     JOIN outlets out ON o.outlet_id = out.id
     ${whereClause}
     ORDER BY o.order_date DESC
     LIMIT 500`,
    [...params]
  );

  // Get items for each order
  const orderIds = (orders as any[]).map(o => o.id);
  let items: any[] = [];
  if (orderIds.length > 0) {
    const [orderItems] = await db.execute(
      `SELECT oi.*, p.name as product_name
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id
       WHERE oi.order_id IN (${orderIds.map(() => '?').join(',')})`,
      [...orderIds]
    );
    items = orderItems as any[];
  }

  const result = (orders as any[]).map(o => ({
    ...o,
    order_date: o.order_date.toISOString(),
    total_amount: Number(o.total_amount),
    sales_latitude: o.sales_latitude ? Number(o.sales_latitude) : null,
    sales_longitude: o.sales_longitude ? Number(o.sales_longitude) : null,
    customer_latitude: o.customer_latitude ? Number(o.customer_latitude) : null,
    customer_longitude: o.customer_longitude ? Number(o.customer_longitude) : null,
    distance_meters: calculateDistance(
      o.sales_latitude, o.sales_longitude,
      o.customer_latitude, o.customer_longitude
    ),
    items: items.filter(i => i.order_id === o.id).map(i => ({
      ...i,
      unit_price: Number(i.unit_price),
      subtotal: Number(i.subtotal),
    })),
  }));

  return c.json(result);
});

// ============ VISITS ============
app.get('/visits', requirePermission('visits.view'), async (c) => {
  const territoryFilter = c.get('territoryFilter') as number[] | null;
  const salesId = c.req.query('sales_id');
  const startDate = c.req.query('start_date');
  const endDate = c.req.query('end_date');
  const hasPhoto = c.req.query('has_photo');
  
  let conditions = ['s.is_active = true'];
  const params: any[] = [];

  if (territoryFilter && territoryFilter.length > 0 && territoryFilter[0] !== -1) {
    conditions.push(`s.territory_id IN (${territoryFilter.map(() => '?').join(',')})`);
    params.push(...territoryFilter);
  }

  if (salesId) {
    conditions.push('v.sales_id = ?');
    params.push(parseInt(salesId));
  }

  if (startDate) {
    conditions.push('DATE(v.visit_date) >= ?');
    params.push(startDate);
  }

  if (endDate) {
    conditions.push('DATE(v.visit_date) <= ?');
    params.push(endDate);
  }

  if (hasPhoto === 'true') {
    conditions.push('v.photo_url IS NOT NULL AND v.photo_url != \'\'');
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [visits] = await db.execute(
    `SELECT v.*, s.name as sales_name, out.name as outlet_name, out.code as outlet_code
     FROM visits v
     JOIN sales s ON v.sales_id = s.id
     JOIN outlets out ON v.outlet_id = out.id
     ${whereClause}
     ORDER BY v.visit_date DESC
     LIMIT 500`,
    [...params]
  );

  function isSafePhotoUrl(url: string | null): string | null {
    if (!url) return null;
    try {
      const u = new URL(url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      const allowedHosts = (process.env.ALLOWED_PHOTO_HOSTS || '').split(',').map(h => h.trim()).filter(Boolean);
      if (allowedHosts.length > 0 && !allowedHosts.includes(u.hostname)) return null;
      return url;
    } catch {
      return null;
    }
  }

  const result = (visits as any[]).map(v => ({
    ...v,
    visit_date: v.visit_date.toISOString(),
    latitude: v.latitude ? Number(v.latitude) : null,
    longitude: v.longitude ? Number(v.longitude) : null,
    photo_url: isSafePhotoUrl(v.photo_url),
  }));

  return c.json(result);
});

// ============ SALES SUMMARY (Supervisor Dashboard) ============
app.get('/supervisor/sales-summary', requirePermission('reports.view'), async (c) => {
  const salesId = c.req.query('sales_id');
  const startDate = c.req.query('start_date') || new Date().toISOString().split('T')[0];
  const endDate = c.req.query('end_date') || new Date().toISOString().split('T')[0];
  
  if (!salesId) {
    return c.json({ error: 'sales_id required' }, 400);
  }

  const territoryFilter = c.get('territoryFilter') as number[] | null;
  
  let territoryCondition = '';
  const params: any[] = [parseInt(salesId), startDate, endDate];
  
  if (territoryFilter && territoryFilter.length > 0 && territoryFilter[0] !== -1) {
    territoryCondition = `AND s.territory_id IN (${territoryFilter.map(() => '?').join(',')})`;
    params.push(...territoryFilter);
  }

  // Get sales info
  const [salesInfo] = await db.execute(
    `SELECT s.*, p.name as principal_name, t.name as territory_name
     FROM sales s
     JOIN principals p ON s.principal_id = p.id
     JOIN territories t ON s.territory_id = t.id
     WHERE s.id = ? ${territoryCondition}`,
    [parseInt(salesId), ...(territoryFilter && territoryFilter[0] !== -1 ? territoryFilter : [])]
  );

  if ((salesInfo as any[]).length === 0) {
    return c.json({ error: 'Sales not found' }, 404);
  }

  const sales = (salesInfo as any[])[0];

  // Call plan total
  const [callPlan] = await db.execute(
    `SELECT COUNT(*) as count FROM sales_call_plan WHERE sales_id = ? AND is_active = true`,
    [salesId]
  );

  // Visits
  const [visitRoute] = await db.execute(
    `SELECT COUNT(*) as count FROM visits 
     WHERE sales_id = ? AND visit_type = 'actual-route' AND DATE(visit_date) BETWEEN ? AND ?`,
    [salesId, startDate, endDate]
  );

  const [visitNonRoute] = await db.execute(
    `SELECT COUNT(*) as count FROM visits 
     WHERE sales_id = ? AND visit_type = 'actual-non-route' AND DATE(visit_date) BETWEEN ? AND ?`,
    [salesId, startDate, endDate]
  );

  // Orders (EC)
  const [ecTotal] = await db.execute(
    `SELECT COUNT(*) as count FROM orders 
     WHERE sales_id = ? AND DATE(order_date) BETWEEN ? AND ?`,
    [salesId, startDate, endDate]
  );

  const [ecRoute] = await db.execute(
    `SELECT COUNT(*) as count FROM orders 
     WHERE sales_id = ? AND order_type = 'route' AND DATE(order_date) BETWEEN ? AND ?`,
    [salesId, startDate, endDate]
  );

  const [ecNonRoute] = await db.execute(
    `SELECT COUNT(*) as count FROM orders 
     WHERE sales_id = ? AND order_type = 'non-route' AND DATE(order_date) BETWEEN ? AND ?`,
    [salesId, startDate, endDate]
  );

  const [totalValue] = await db.execute(
    `SELECT COALESCE(SUM(total_amount), 0) as total FROM orders 
     WHERE sales_id = ? AND DATE(order_date) BETWEEN ? AND ?`,
    [salesId, startDate, endDate]
  );

  const callPlanTotal = (callPlan as any[])[0].count;
  const visitRouteCount = (visitRoute as any[])[0].count;
  const visitNonRouteCount = (visitNonRoute as any[])[0].count;
  const visitTotal = visitRouteCount + visitNonRouteCount;
  const visitCoverage = callPlanTotal > 0 ? (visitTotal / callPlanTotal) * 100 : 0;
  const ecTotalCount = (ecTotal as any[])[0].count;
  const ecRouteCount = (ecRoute as any[])[0].count;
  const ecNonRouteCount = (ecNonRoute as any[])[0].count;
  const ecRate = visitTotal > 0 ? (ecTotalCount / visitTotal) * 100 : 0;

  const response: SalesSummaryResponse = {
    sales: {
      id: sales.id,
      name: sales.name,
      principal: sales.principal_name,
      territory: sales.territory_name,
    },
    call_plan_total: callPlanTotal,
    visit_route: visitRouteCount,
    visit_non_route: visitNonRouteCount,
    visit_total: visitTotal,
    visit_coverage: Math.round(visitCoverage * 100) / 100,
    ec_total: ecTotalCount,
    ec_route: ecRouteCount,
    ec_non_route: ecNonRouteCount,
    ec_rate: Math.round(ecRate * 100) / 100,
    total_value: Number((totalValue as any[])[0].total),
  };

  return c.json(response);
});

// ============ SUPERVISOR ORDERS (with color coding) ============
app.get('/supervisor/orders', requirePermission('orders.view'), async (c) => {
  const salesId = c.req.query('sales_id');
  const startDate = c.req.query('start_date') || new Date().toISOString().split('T')[0];
  const endDate = c.req.query('end_date') || new Date().toISOString().split('T')[0];
  
  if (!salesId) {
    return c.json({ error: 'sales_id required' }, 400);
  }

  const territoryFilter = c.get('territoryFilter') as number[] | null;
  
  let territoryCondition = '';
  const params: any[] = [parseInt(salesId), startDate, endDate];
  
  if (territoryFilter && territoryFilter.length > 0 && territoryFilter[0] !== -1) {
    territoryCondition = `AND s.territory_id IN (${territoryFilter.map(() => '?').join(',')})`;
    params.push(...territoryFilter);
  }

  const [orders] = await db.execute(
    `SELECT o.*, out.name as outlet_name, out.code as outlet_code
     FROM orders o
     JOIN sales s ON o.sales_id = s.id
     JOIN outlets out ON o.outlet_id = out.id
     WHERE o.sales_id = ? AND DATE(o.order_date) BETWEEN ? AND ? ${territoryCondition}
     ORDER BY o.order_date DESC`,
    [...params]
  );

  const result = (orders as any[]).map(o => ({
    ...o,
    order_date: o.order_date.toISOString(),
    total_amount: Number(o.total_amount),
    sales_latitude: o.sales_latitude ? Number(o.sales_latitude) : null,
    sales_longitude: o.sales_longitude ? Number(o.sales_longitude) : null,
    customer_latitude: o.customer_latitude ? Number(o.customer_latitude) : null,
    customer_longitude: o.customer_longitude ? Number(o.customer_longitude) : null,
    distance_meters: calculateDistance(
      o.sales_latitude, o.sales_longitude,
      o.customer_latitude, o.customer_longitude
    ),
    // Color coding for frontend
    display_color: o.order_type === 'route' ? 'black' : 'red',
    display_label: o.order_type === 'route' ? 'ROUTE' : 'NON-ROUTE',
  }));

  return c.json(result);
});

// ============ SUPERVISOR VISITS NO ORDER ============
app.get('/supervisor/visits-no-order', requirePermission('visits.view'), async (c) => {
  const salesId = c.req.query('sales_id');
  const startDate = c.req.query('start_date') || new Date().toISOString().split('T')[0];
  const endDate = c.req.query('end_date') || new Date().toISOString().split('T')[0];
  
  if (!salesId) {
    return c.json({ error: 'sales_id required' }, 400);
  }

  const territoryFilter = c.get('territoryFilter') as number[] | null;
  
  let territoryCondition = '';
  const params: any[] = [parseInt(salesId), startDate, endDate];
  
  if (territoryFilter && territoryFilter.length > 0 && territoryFilter[0] !== -1) {
    territoryCondition = `AND s.territory_id IN (${territoryFilter.map(() => '?').join(',')})`;
    params.push(...territoryFilter);
  }

  const [visits] = await db.execute(
    `SELECT v.*, out.name as outlet_name, out.code as outlet_code
     FROM visits v
     JOIN sales s ON v.sales_id = s.id
     JOIN outlets out ON v.outlet_id = out.id
     WHERE v.sales_id = ? AND v.has_order = false AND DATE(v.visit_date) BETWEEN ? AND ? ${territoryCondition}
     ORDER BY v.visit_date DESC`,
    [...params]
  );

  const result = (visits as any[]).map(v => ({
    ...v,
    visit_date: v.visit_date.toISOString(),
    latitude: v.latitude ? Number(v.latitude) : null,
    longitude: v.longitude ? Number(v.longitude) : null,
  }));

  return c.json(result);
});

// Haversine formula for distance calculation
function calculateDistance(
  lat1: number | null, lng1: number | null,
  lat2: number | null, lng2: number | null
): number | null {
  if (lat1 === null || lng1 === null || lat2 === null || lng2 === null) return null;
  
  const R = 6371000; // Earth radius in meters
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export default app;