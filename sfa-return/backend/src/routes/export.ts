import { Hono } from 'hono';
import { stringify } from 'csv-stringify/sync';
import ExcelJS from 'exceljs';
import { db } from '../db/connection.js';
import { adminAuth, requirePermission, applyTerritoryFilter, type AdminAuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Variables: AdminAuthVariables }>();

app.use('*', adminAuth);
app.use('*', applyTerritoryFilter());

// Helper: Build territory condition
function getTerritoryCondition(user: any): { condition: string; params: any[] } {
  const territoryFilter = user.territories;
  
  if (user.role === 'super_admin') {
    return { condition: '', params: [] };
  }
  
  if (territoryFilter.length === 0 || territoryFilter[0] === -1) {
    return { condition: 'AND 1=0', params: [] }; // No access
  }
  
  return {
    condition: `AND s.territory_id IN (${territoryFilter.map(() => '?').join(',')})`,
    params: [...territoryFilter]
  };
}

// ============ EXPORT ORDERS ============
app.get('/orders', requirePermission('orders.export'), async (c) => {
  const user = c.get('adminUser');
  const format = c.req.query('format') || 'csv';
  const startDate = c.req.query('start_date');
  const endDate = c.req.query('end_date');
  const salesId = c.req.query('sales_id');
  const territoryId = c.req.query('territory_id');

  const { condition, params } = getTerritoryCondition(user);
  
  let conditions = ['s.is_active = true', condition];
  const queryParams = [...params];

  if (startDate) {
    conditions.push('DATE(o.order_date) >= ?');
    queryParams.push(startDate);
  }
  if (endDate) {
    conditions.push('DATE(o.order_date) <= ?');
    queryParams.push(endDate);
  }
  if (salesId) {
    conditions.push('o.sales_id = ?');
    queryParams.push(parseInt(salesId));
  }
  if (territoryId && user.role === 'super_admin') {
    conditions.push('s.territory_id = ?');
    queryParams.push(parseInt(territoryId));
  }

  const whereClause = conditions.filter(c => c).join(' AND ');

  const [orders] = await db.execute(
    `SELECT 
      o.faktur_no,
      s.name as sales_name,
      out.name as outlet_name,
      out.code as outlet_code,
      t.name as territory_name,
      o.order_date,
      o.total_amount,
      o.payment_method,
      o.order_type,
      o.sales_latitude,
      o.sales_longitude,
      o.customer_latitude,
      o.customer_longitude
    FROM orders o
    JOIN sales s ON o.sales_id = s.id
    JOIN outlets out ON o.outlet_id = out.id
    JOIN territories t ON s.territory_id = t.id
    WHERE ${whereClause}
    ORDER BY o.order_date DESC`,
    [...queryParams]
  );

  // Get items for each order
  const orderIds = (orders as any[]).map(o => o.faktur_no);
  let itemsMap: Record<string, any[]> = {};
  if (orderIds.length > 0) {
    const [orderItems] = await db.execute(
      `SELECT oi.*, p.name as product_name, o.faktur_no
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id
       JOIN orders o ON oi.order_id = o.id
       WHERE o.faktur_no IN (${orderIds.map(() => '?').join(',')})`,
      [...orderIds]
    );
    itemsMap = (orderItems as any[]).reduce((acc, item) => {
      if (!acc[item.faktur_no]) acc[item.faktur_no] = [];
      acc[item.faktur_no].push(item);
      return acc;
    }, {} as Record<string, any[]>);
  }

  const data = (orders as any[]).map(o => {
    const items = itemsMap[o.faktur_no] || [];
    const productsStr = items.map(i => 
      `${i.product_name}: ${i.qty_karton}K ${i.qty_box}B ${i.qty_pcs}P`
    ).join('; ');

    return {
      'No Faktur': o.faktur_no,
      'Sales': o.sales_name,
      'Outlet': `${o.outlet_name} (${o.outlet_code})`,
      'Wilayah': o.territory_name,
      'Tanggal Order': new Date(o.order_date).toLocaleString('id-ID'),
      'Total': Number(o.total_amount).toLocaleString('id-ID'),
      'Pembayaran': o.payment_method.toUpperCase(),
      'Tipe': o.order_type === 'route' ? 'ROUTE' : 'NON-ROUTE',
      'Produk': productsStr,
      'Lokasi Sales': o.sales_latitude && o.sales_longitude ? `${o.sales_latitude},${o.sales_longitude}` : '-',
      'Lokasi Customer': o.customer_latitude && o.customer_longitude ? `${o.customer_latitude},${o.customer_longitude}` : '-',
    };
  });

  if (format === 'excel') {
    return exportExcel(c, data, 'orders');
  }
  return exportCSV(c, data, 'orders');
});

// ============ EXPORT VISITS ============
app.get('/visits', requirePermission('visits.export'), async (c) => {
  const user = c.get('adminUser');
  const format = c.req.query('format') || 'csv';
  const startDate = c.req.query('start_date');
  const endDate = c.req.query('end_date');
  const salesId = c.req.query('sales_id');
  const hasPhoto = c.req.query('has_photo');

  const { condition, params } = getTerritoryCondition(user);
  
  let conditions = ['s.is_active = true', condition, 'v.has_order = false'];
  const queryParams = [...params];

  if (startDate) {
    conditions.push('DATE(v.visit_date) >= ?');
    queryParams.push(startDate);
  }
  if (endDate) {
    conditions.push('DATE(v.visit_date) <= ?');
    queryParams.push(endDate);
  }
  if (salesId) {
    conditions.push('v.sales_id = ?');
    queryParams.push(parseInt(salesId));
  }
  if (hasPhoto === 'true') {
    conditions.push('v.photo_url IS NOT NULL AND v.photo_url != \'\'');
  }

  const whereClause = conditions.join(' AND ');

  const [visits] = await db.execute(
    `SELECT 
      v.id,
      s.name as sales_name,
      out.name as outlet_name,
      out.code as outlet_code,
      t.name as territory_name,
      v.visit_date,
      v.visit_type,
      v.photo_url,
      v.reason,
      v.latitude,
      v.longitude
    FROM visits v
    JOIN sales s ON v.sales_id = s.id
    JOIN outlets out ON v.outlet_id = out.id
    JOIN territories t ON s.territory_id = t.id
    WHERE ${whereClause}
    ORDER BY v.visit_date DESC`,
    [...queryParams]
  );

  function sanitizeForCsv(value: string): string {
    if (!value) return '';
    const escaped = value.replace(/"/g, '""');
    if (/^[=+\-@]/.test(escaped)) return `'${escaped}`;
    if (escaped.includes(',') || escaped.includes('"') || escaped.includes('\n')) {
      return `"${escaped}"`;
    }
    return escaped;
  }

  const data = (visits as any[]).map(v => ({
    'ID Visit': v.id,
    'Sales': v.sales_name,
    'Outlet': `${v.outlet_name} (${v.outlet_code})`,
    'Wilayah': v.territory_name,
    'Tanggal Kunjungan': new Date(v.visit_date).toLocaleString('id-ID'),
    'Tipe Kunjungan': v.visit_type === 'actual-route' ? 'Actual Route' : 
                       v.visit_type === 'actual-non-route' ? 'Actual Non-Route' : 'Non-Territory',
    'Memiliki Foto': v.photo_url ? 'Ya' : 'Tidak',
    'Foto URL': v.photo_url ? sanitizeForCsv(v.photo_url) : '',
    'Alasan': v.reason ? sanitizeForCsv(v.reason) : '-',
    'Lokasi': v.latitude && v.longitude ? `${v.latitude},${v.longitude}` : '-',
  }));

  if (format === 'excel') {
    return exportExcel(c, data, 'visits');
  }
  return exportCSV(c, data, 'visits');
});

// ============ EXPORT SALES PERFORMANCE ============
app.get('/performance', requirePermission('reports.export'), async (c) => {
  const user = c.get('adminUser');
  const format = c.req.query('format') || 'excel';
  const startDate = c.req.query('start_date') || new Date().toISOString().split('T')[0];
  const endDate = c.req.query('end_date') || new Date().toISOString().split('T')[0];

  const { condition, params } = getTerritoryCondition(user);
  
  const [salesPerformance] = await db.execute(
    `SELECT 
      s.id,
      s.name as sales_name,
      p.name as principal_name,
      t.name as territory_name,
      (SELECT COUNT(*) FROM sales_call_plan WHERE sales_id = s.id AND is_active = true) as call_plan_total,
      (SELECT COUNT(*) FROM visits WHERE sales_id = s.id AND visit_type = 'actual-route' AND DATE(visit_date) BETWEEN ? AND ?) as visit_route,
      (SELECT COUNT(*) FROM visits WHERE sales_id = s.id AND visit_type = 'actual-non-route' AND DATE(visit_date) BETWEEN ? AND ?) as visit_non_route,
      (SELECT COUNT(*) FROM orders WHERE sales_id = s.id AND DATE(order_date) BETWEEN ? AND ?) as ec_total,
      (SELECT COUNT(*) FROM orders WHERE sales_id = s.id AND order_type = 'route' AND DATE(order_date) BETWEEN ? AND ?) as ec_route,
      (SELECT COUNT(*) FROM orders WHERE sales_id = s.id AND order_type = 'non-route' AND DATE(order_date) BETWEEN ? AND ?) as ec_non_route,
      (SELECT COALESCE(SUM(total_amount), 0) FROM orders WHERE sales_id = s.id AND DATE(order_date) BETWEEN ? AND ?) as total_value
    FROM sales s
    JOIN principals p ON s.principal_id = p.id
    JOIN territories t ON s.territory_id = t.id
    WHERE s.is_active = true ${condition}
    ORDER BY s.name`,
    [startDate, endDate, startDate, endDate, startDate, endDate, startDate, endDate, startDate, endDate, ...params]
  );

  const data = (salesPerformance as any[]).map(s => {
    const visitTotal = s.visit_route + s.visit_non_route;
    const visitCoverage = s.call_plan_total > 0 ? (visitTotal / s.call_plan_total) * 100 : 0;
    const ecRate = visitTotal > 0 ? (s.ec_total / visitTotal) * 100 : 0;

    return {
      'Sales': s.sales_name,
      'Principal': s.principal_name,
      'Wilayah': s.territory_name,
      'Call Plan': s.call_plan_total,
      'Visit Route': s.visit_route,
      'Visit Non-Route': s.visit_non_route,
      'Total Visit': visitTotal,
      'Coverage (%)': visitCoverage.toFixed(1),
      'Total EC': s.ec_total,
      'EC Route': s.ec_route,
      'EC Non-Route': s.ec_non_route,
      'EC Rate (%)': ecRate.toFixed(1),
      'Total Nilai': Number(s.total_value).toLocaleString('id-ID'),
    };
  });

  if (format === 'excel') {
    return exportExcel(c, data, 'performance', true);
  }
  return exportCSV(c, data, 'performance');
});

// ============ HELPER FUNCTIONS ============
function exportCSV(c: any, data: any[], filename: string) {
  const csv = stringify(data, { header: true });
  const date = new Date().toISOString().split('T')[0];
  
  c.header('Content-Type', 'text/csv');
  c.header('Content-Disposition', `attachment; filename="${filename}-${date}.csv"`);
  return c.body(csv);
}

async function exportExcel(c: any, data: any[], filename: string, multiSheet = false) {
  const workbook = new ExcelJS.Workbook();
  const date = new Date().toISOString().split('T')[0];

  if (multiSheet && filename === 'performance') {
    // Sheet 1: Summary
    const sheet1 = workbook.addWorksheet('Summary');
    sheet1.columns = Object.keys(data[0] || {}).map(key => ({ header: key, key }));
    data.forEach(row => sheet1.addRow(row));
    
    // Auto-width
    sheet1.columns.forEach(col => {
      col.width = Math.max(col.header.length, 15);
    });

    // Sheet 2: Detail (optional - could add more detail here)
    const sheet2 = workbook.addWorksheet('Detail');
    sheet2.columns = Object.keys(data[0] || {}).map(key => ({ header: key, key }));
    data.forEach(row => sheet2.addRow(row));
  } else {
    const sheet = workbook.addWorksheet(filename);
    sheet.columns = Object.keys(data[0] || {}).map(key => ({ header: key, key }));
    data.forEach(row => sheet.addRow(row));
    
    // Auto-width
    sheet.columns.forEach(col => {
      col.width = Math.max(col.header.length, 15);
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  
  c.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  c.header('Content-Disposition', `attachment; filename="${filename}-${date}.xlsx"`);
  return c.body(buffer);
}

export default app;