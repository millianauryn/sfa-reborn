import { Hono } from 'hono';
import { z } from 'zod';
import bcrypt from 'bcrypt';
import { db } from '../db/connection.js';
import { adminAuth, requirePermission, type AdminAuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Variables: AdminAuthVariables }>();

app.use('*', adminAuth);
app.use('*', requirePermission('sales.view')); // Super admin only effectively

// Get all permissions
app.get('/permissions', async (c) => {
  const [permissions] = await db.execute(
    `SELECT * FROM permissions ORDER BY category, name`
  );
  return c.json(permissions);
});

// Get all admin users
app.get('/users', async (c) => {
  const user = c.get('adminUser');
  
  // Only super_admin can manage users
  if (user.role !== 'super_admin') {
    return c.json({ error: 'Forbidden' }, 403);
  }

  const [users] = await db.execute(
    `SELECT u.*, 
      GROUP_CONCAT(DISTINCT st.territory_id) as territory_ids,
      GROUP_CONCAT(DISTINCT t.name) as territory_names
    FROM admin_users u
    LEFT JOIN supervisor_territories st ON u.id = st.supervisor_id
    LEFT JOIN territories t ON st.territory_id = t.id
    GROUP BY u.id
    ORDER BY u.created_at DESC`
  );

  const result = (users as any[]).map(u => ({
    ...u,
    password_hash: undefined,
    territories: u.territory_ids ? u.territory_ids.split(',').map(Number) : [],
    territory_names: u.territory_names ? u.territory_names.split(',') : [],
  }));

  return c.json(result);
});

// Create admin user
app.post('/users', async (c) => {
  const user = c.get('adminUser');
  if (user.role !== 'super_admin') return c.json({ error: 'Forbidden' }, 403);

  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(100),
    email: z.string().email(),
    password: z.string().min(6),
    role: z.enum(['super_admin', 'supervisor']),
    territories: z.array(z.number().int().positive()).optional(),
    permissions: z.array(z.string()).optional(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  const passwordHash = await bcrypt.hash(result.data.password, 10);
  const [res] = await db.execute(
    `INSERT INTO admin_users (name, email, password_hash, role, is_active, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [result.data.name, result.data.email, passwordHash, result.data.role, true, user.id]
  );

  const newUserId = (res as any).insertId;

  // Assign territories if supervisor
  if (result.data.role === 'supervisor' && result.data.territories) {
    for (const territoryId of result.data.territories) {
      await db.execute(
        `INSERT IGNORE INTO supervisor_territories (supervisor_id, territory_id) VALUES (?, ?)`,
        [newUserId, territoryId]
      );
    }
  }

  // Assign permissions if supervisor
  if (result.data.role === 'supervisor' && result.data.permissions) {
    const [perms] = await db.execute(
      `SELECT id FROM permissions WHERE code IN (${result.data.permissions.map(() => '?').join(',')})`,
      [...result.data.permissions]
    );
    for (const perm of perms as any[]) {
      await db.execute(
        `INSERT IGNORE INTO supervisor_permissions (supervisor_id, permission_id, granted) VALUES (?, ?, ?)`,
        [newUserId, perm.id, true]
      );
    }
  }

  return c.json({ id: newUserId, ...result.data, password: undefined }, 201);
});

// Get user by ID with permissions
app.get('/users/:id', async (c) => {
  const user = c.get('adminUser');
  if (user.role !== 'super_admin') return c.json({ error: 'Forbidden' }, 403);

  const id = parseInt(c.req.param('id'));
  
  const [users] = await db.execute(
    `SELECT u.*, 
      GROUP_CONCAT(DISTINCT st.territory_id) as territory_ids,
      GROUP_CONCAT(DISTINCT t.name) as territory_names
    FROM admin_users u
    LEFT JOIN supervisor_territories st ON u.id = st.supervisor_id
    LEFT JOIN territories t ON st.territory_id = t.id
    WHERE u.id = ?
    GROUP BY u.id`,
    [id]
  );

  if ((users as any[]).length === 0) {
    return c.json({ error: 'User not found' }, 404);
  }

  const u = (users as any[])[0];
  const [perms] = await db.execute(
    `SELECT p.code FROM permissions p
     JOIN supervisor_permissions sp ON p.id = sp.permission_id
     WHERE sp.supervisor_id = ? AND sp.granted = true`,
    [id]
  );

  return c.json({
    ...u,
    password_hash: undefined,
    territories: u.territory_ids ? u.territory_ids.split(',').map(Number) : [],
    territory_names: u.territory_names ? u.territory_names.split(',') : [],
    permissions: (perms as any[]).map(p => p.code),
  });
});

// Update admin user
app.put('/users/:id', async (c) => {
  const user = c.get('adminUser');
  if (user.role !== 'super_admin') return c.json({ error: 'Forbidden' }, 403);

  const id = parseInt(c.req.param('id'));
  if (id === user.id) return c.json({ error: 'Cannot modify yourself' }, 400);

  const body = await c.req.json();
  const schema = z.object({
    name: z.string().min(1).max(100).optional(),
    email: z.string().email().optional(),
    password: z.string().min(6).optional(),
    role: z.enum(['super_admin', 'supervisor']).optional(),
    is_active: z.boolean().optional(),
    territories: z.array(z.number().int().positive()).optional(),
    permissions: z.array(z.string()).optional(),
  });
  const result = schema.safeParse(body);
  if (!result.success) return c.json({ error: 'Invalid input', details: result.error.errors }, 400);

  const updates: string[] = [];
  const values: any[] = [];
  
  if (result.data.name !== undefined) { updates.push('name = ?'); values.push(result.data.name); }
  if (result.data.email !== undefined) { updates.push('email = ?'); values.push(result.data.email); }
  if (result.data.password !== undefined) { 
    updates.push('password_hash = ?'); 
    values.push(await bcrypt.hash(result.data.password, 10)); 
  }
  if (result.data.role !== undefined) { updates.push('role = ?'); values.push(result.data.role); }
  if (result.data.is_active !== undefined) { updates.push('is_active = ?'); values.push(result.data.is_active); }
  
  if (updates.length > 0) {
    values.push(id);
    await db.execute(`UPDATE admin_users SET ${updates.join(', ')} WHERE id = ?`, values);
  }

  // Update territories if provided
  if (result.data.territories !== undefined) {
    await db.execute(`DELETE FROM supervisor_territories WHERE supervisor_id = ?`, [id]);
    for (const territoryId of result.data.territories) {
      await db.execute(
        `INSERT IGNORE INTO supervisor_territories (supervisor_id, territory_id) VALUES (?, ?)`,
        [id, territoryId]
      );
    }
  }

  // Update permissions if provided
  if (result.data.permissions !== undefined) {
    await db.execute(`DELETE FROM supervisor_permissions WHERE supervisor_id = ?`, [id]);
    const [perms] = await db.execute(
      `SELECT id FROM permissions WHERE code IN (${result.data.permissions.map(() => '?').join(',')})`,
      [...result.data.permissions]
    );
    for (const perm of perms as any[]) {
      await db.execute(
        `INSERT IGNORE INTO supervisor_permissions (supervisor_id, permission_id, granted) VALUES (?, ?, ?)`,
        [id, perm.id, true]
      );
    }
  }

  return c.json({ success: true });
});

// Delete (deactivate) admin user
app.delete('/users/:id', async (c) => {
  const user = c.get('adminUser');
  if (user.role !== 'super_admin') return c.json({ error: 'Forbidden' }, 403);

  const id = parseInt(c.req.param('id'));
  if (id === user.id) return c.json({ error: 'Cannot delete yourself' }, 400);

  await db.execute(`UPDATE admin_users SET is_active = false WHERE id = ?`, [id]);
  return c.json({ success: true });
});

export default app;