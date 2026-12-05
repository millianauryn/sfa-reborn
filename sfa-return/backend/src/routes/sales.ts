import { Hono } from 'hono';
import { z } from 'zod';
import { db } from '../db/connection.js';
import { salesAuth } from '../middleware/auth.js';
import type { SyncOrder, SyncOrderItem, SyncVisit, OfflineDataResponse } from '../types/index.js';

const app = new Hono();

// Validation schemas
const syncOrderItemSchema = z.object({
  product_id: z.number().int().positive(),
  qty_karton: z.number().int().min(0).default(0),
  qty_box: z.number().int().min(0).default(0),
  qty_pcs: z.number().int().min(0).default(0),
  unit_price: z.number().nonnegative(),
  subtotal: z.number().nonnegative(),
});

const syncOrderSchema = z.object({
  id: z.string().uuid(),
  faktur_no: z.string().min(1),
  sales_id: z.number().int().positive(),
  outlet_id: z.number().int().positive(),
  order_date: z.string().datetime(),
  total_amount: z.number().nonnegative(),
  payment_method: z.enum(['cash', 'kredit']),
  order_type: z.enum(['route', 'non-route']),
  sales_latitude: z.number().nullable(),
  sales_longitude: z.number().nullable(),
  customer_latitude: z.number().nullable(),
  customer_longitude: z.number().nullable(),
  items: z.array(syncOrderItemSchema),
});

const syncVisitSchema = z.object({
  id: z.string().uuid(),
  sales_id: z.number().int().positive(),
  outlet_id: z.number().int().positive(),
  visit_date: z.string().datetime(),
  visit_type: z.enum(['actual-route', 'actual-non-route', 'non-territory']),
  has_order: z.boolean(),
  order_id: z.string().uuid().nullable(),
  photo_url: z.string().nullable(),
  reason: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
});

// Get offline data for mobile app
app.get('/offline-data', salesAuth, async (c) => {
  const sales = c.get('salesUser');

  // Get outlets in sales territory
  const [outlets] = await db.execute(
    `SELECT id, name, code, address, territory_id, latitude, longitude 
     FROM outlets 
     WHERE territory_id = ? AND latitude IS NOT NULL AND longitude IS NOT NULL`,
    [sales.territory_id]
  );

  // Get products for sales principal
  const [products] = await db.execute(
    `SELECT id, name, principal_id, code, price_karton, price_box, price_pcs 
     FROM products 
     WHERE principal_id = ? AND is_active = true`,
    [sales.principal_id]
  );

  // Get call plan for this sales
  const [callPlan] = await db.execute(
    `SELECT outlet_id FROM sales_call_plan 
     WHERE sales_id = ? AND is_active = true`,
    [sales.id]
  );

  // Get territory info
  const [territories] = await db.execute(
    `SELECT id, name, code FROM territories WHERE id = ?`,
    [sales.territory_id]
  );

  const response: OfflineDataResponse = {
    outlets: (outlets as any[]).map(o => ({
      ...o,
      latitude: Number(o.latitude),
      longitude: Number(o.longitude),
    })),
    products: (products as any[]).map(p => ({
      ...p,
      price_karton: Number(p.price_karton),
      price_box: Number(p.price_box),
      price_pcs: Number(p.price_pcs),
    })),
    call_plan: (callPlan as any[]).map(cp => ({ outlet_id: cp.outlet_id })),
    territories: (territories as any[]).map(t => ({
      ...t,
    })),
  };

  return c.json(response);
});

// Sync orders (batch)
app.post('/orders/sync-batch', salesAuth, async (c) => {
  const sales = c.get('salesUser');
  const body = await c.req.json();
  
  const result = z.object({ orders: z.array(syncOrderSchema) }).safeParse(body);
  if (!result.success) {
    return c.json({ error: 'Invalid input', details: result.error.errors }, 400);
  }

  const { orders } = result.data;
  let syncedCount = 0;

  for (const order of orders) {
    // Verify ownership
    if (order.sales_id !== sales.id) {
      continue; // Skip unauthorized
    }

    // Check if already synced
    const [existing] = await db.execute(
      `SELECT id FROM orders WHERE faktur_no = ?`,
      [order.faktur_no]
    );

    if ((existing as any[]).length > 0) {
      continue; // Already synced
    }

    // Insert order
    const [orderResult] = await db.execute(
      `INSERT INTO orders (
        faktur_no, sales_id, outlet_id, order_date, total_amount,
        payment_method, order_type, sales_latitude, sales_longitude,
        customer_latitude, customer_longitude, created_offline, synced_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        order.faktur_no, order.sales_id, order.outlet_id, order.order_date,
        order.total_amount, order.payment_method, order.order_type,
        order.sales_latitude, order.sales_longitude,
        order.customer_latitude, order.customer_longitude, true
      ]
    );

    const orderId = (orderResult as any).insertId;

    // Insert order items
    for (const item of order.items) {
      await db.execute(
        `INSERT INTO order_items (
          order_id, product_id, qty_karton, qty_box, qty_pcs, unit_price, subtotal
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [orderId, item.product_id, item.qty_karton, item.qty_box, item.qty_pcs, item.unit_price, item.subtotal]
      );
    }

    // Create visit record for this order
    const visitType = order.order_type === 'route' ? 'actual-route' : 'actual-non-route';
    await db.execute(
      `INSERT INTO visits (
        sales_id, outlet_id, visit_date, visit_type, has_order, order_id,
        latitude, longitude, created_offline, synced_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        order.sales_id, order.outlet_id, order.order_date, visitType,
        true, orderId, order.sales_latitude, order.sales_longitude, true
      ]
    );

    syncedCount++;
  }

  return c.json({ success: true, synced_count: syncedCount });
});

// Sync visits (batch)
app.post('/visits/sync-batch', salesAuth, async (c) => {
  const sales = c.get('salesUser');
  const body = await c.req.json();
  
  const result = z.object({ visits: z.array(syncVisitSchema) }).safeParse(body);
  if (!result.success) {
    return c.json({ error: 'Invalid input', details: result.error.errors }, 400);
  }

  const { visits } = result.data;
  let syncedCount = 0;

  for (const visit of visits) {
    if (visit.sales_id !== sales.id) {
      continue;
    }

    // Check if already synced (by sales_id + outlet_id + visit_date)
    const [existing] = await db.execute(
      `SELECT id FROM visits 
       WHERE sales_id = ? AND outlet_id = ? AND visit_date = ?`,
      [visit.sales_id, visit.outlet_id, visit.visit_date]
    );

    if ((existing as any[]).length > 0) {
      continue;
    }

    await db.execute(
      `INSERT INTO visits (
        sales_id, outlet_id, visit_date, visit_type, has_order, order_id,
        photo_url, reason, latitude, longitude, created_offline, synced_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        visit.sales_id, visit.outlet_id, visit.visit_date, visit.visit_type,
        visit.has_order, visit.order_id, visit.photo_url, visit.reason,
        visit.latitude, visit.longitude, true
      ]
    );

    syncedCount++;
  }

  return c.json({ success: true, synced_count: syncedCount });
});

// Upload photo
app.post('/uploads/photo', salesAuth, async (c) => {
  const formData = await c.req.formData();
  const file = formData.get('file') as File;
  
  if (!file) {
    return c.json({ error: 'No file provided' }, 400);
  }

  // Validate file type
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    return c.json({ error: 'Invalid file type. Only JPEG, PNG, WebP allowed' }, 400);
  }

  // Validate size (max 5MB)
  if (file.size > 5 * 1024 * 1024) {
    return c.json({ error: 'File too large. Max 5MB' }, 400);
  }

  // Save file
  const uploadDir = process.env.UPLOAD_DIR || './uploads/photos';
  const fs = await import('fs/promises');
  const path = await import('path');
  
  await fs.mkdir(uploadDir, { recursive: true });
  
  const filename = `${Date.now()}-${crypto.randomUUID()}.${file.type.split('/')[1]}`;
  const filepath = path.join(uploadDir, filename);
  
  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(filepath, buffer);

  function getTrustedBaseUrl(): string {
    const configured = process.env.BASE_URL;
    if (configured) {
      try {
        const u = new URL(configured);
        const allowedHosts = (process.env.ALLOWED_PHOTO_HOSTS || '').split(',').map(h => h.trim()).filter(Boolean);
        if (allowedHosts.length === 0 || allowedHosts.includes(u.hostname)) {
          return configured;
        }
      } catch {}
    }
    return `http://localhost:${process.env.PORT || 3000}`;
  }

  // Return URL
  const baseUrl = getTrustedBaseUrl();
  const url = `${baseUrl}/uploads/photos/${filename}`;

  return c.json({ url });
});

// Get outlet by ID (for mobile detail)
app.get('/outlets/:id', salesAuth, async (c) => {
  const sales = c.get('salesUser');
  const outletId = parseInt(c.req.param('id'));

  const [outlets] = await db.execute(
    `SELECT id, name, code, address, territory_id, latitude, longitude 
     FROM outlets WHERE id = ? AND territory_id = ?`,
    [outletId, sales.territory_id]
  );

  if ((outlets as any[]).length === 0) {
    return c.json({ error: 'Outlet not found' }, 404);
  }

  const outlet = (outlets as any[])[0];
  return c.json({
    ...outlet,
    latitude: outlet.latitude ? Number(outlet.latitude) : null,
    longitude: outlet.longitude ? Number(outlet.longitude) : null,
  });
});

// Get product by ID
app.get('/products/:id', salesAuth, async (c) => {
  const sales = c.get('salesUser');
  const productId = parseInt(c.req.param('id'));

  const [products] = await db.execute(
    `SELECT p.* FROM products p
     WHERE p.id = ? AND p.principal_id = ? AND p.is_active = true`,
    [productId, sales.principal_id]
  );

  if ((products as any[]).length === 0) {
    return c.json({ error: 'Product not found' }, 404);
  }

  const product = (products as any[])[0];
  return c.json({
    ...product,
    price_karton: Number(product.price_karton),
    price_box: Number(product.price_box),
    price_pcs: Number(product.price_pcs),
  });
});

export default app;