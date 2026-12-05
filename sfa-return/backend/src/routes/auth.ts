import { Hono } from 'hono';
import { z } from 'zod';
import bcrypt from 'bcrypt';
import { db } from '../db/connection.js';
import { adminAuth, salesAuth, generateAdminToken, generateSalesToken } from '../middleware/auth.js';
import { loginRateLimit, refreshRateLimit } from '../middleware/rate-limit.js';

const app = new Hono();

// Validation schemas
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain uppercase letter')
    .regex(/[a-z]/, 'Password must contain lowercase letter')
    .regex(/[0-9]/, 'Password must contain number')
    .regex(/[^A-Za-z0-9]/, 'Password must contain special character'),
});

// Admin Login
app.post('/admin/login', loginRateLimit, async (c) => {
  const body = await c.req.json();
  const result = loginSchema.safeParse(body);
  
  if (!result.success) {
    return c.json({ error: 'Invalid input', details: result.error.errors }, 400);
  }

  const { email, password } = result.data;

  const [users] = await db.execute(
    `SELECT * FROM admin_users WHERE email = ? AND is_active = true`,
    [email]
  );

  if ((users as any[]).length === 0) {
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  const user = (users as any[])[0];

  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    return c.json({ error: 'Account locked. Try again later.' }, 423);
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  
  if (!valid) {
    const attempts = (user.failed_attempts || 0) + 1;
    const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
    await db.execute(
      `UPDATE admin_users SET failed_attempts = ?, locked_until = ? WHERE id = ?`,
      [attempts, lockedUntil, user.id]
    );
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  await db.execute(
    `UPDATE admin_users SET failed_attempts = 0, locked_until = NULL WHERE id = ?`,
    [user.id]
  );

  const token = generateAdminToken(user.id);

  // Get permissions and territories
  const [perms] = await db.execute(
    `SELECT p.code FROM permissions p
     JOIN supervisor_permissions sp ON p.id = sp.permission_id
     WHERE sp.supervisor_id = ? AND sp.granted = true`,
    [user.id]
  );

  const [territories] = await db.execute(
    `SELECT territory_id FROM supervisor_territories WHERE supervisor_id = ?`,
    [user.id]
  );

  return c.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      permissions: (perms as any[]).map(p => p.code),
      territories: (territories as any[]).map(t => t.territory_id),
    }
  });
});

// Sales Login (Mobile)
app.post('/sales/login', loginRateLimit, async (c) => {
  const body = await c.req.json();
  const result = loginSchema.safeParse(body);
  
  if (!result.success) {
    return c.json({ error: 'Invalid input', details: result.error.errors }, 400);
  }

  const { email, password } = result.data;

  const [sales] = await db.execute(
    `SELECT * FROM sales WHERE email = ? AND is_active = true`,
    [email]
  );

  if ((sales as any[]).length === 0) {
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  const salesUser = (sales as any[])[0];

  if (salesUser.locked_until && new Date(salesUser.locked_until) > new Date()) {
    return c.json({ error: 'Account locked. Try again later.' }, 423);
  }

  const valid = await bcrypt.compare(password, salesUser.password_hash);
  
  if (!valid) {
    const attempts = (salesUser.failed_attempts || 0) + 1;
    const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
    await db.execute(
      `UPDATE sales SET failed_attempts = ?, locked_until = ? WHERE id = ?`,
      [attempts, lockedUntil, salesUser.id]
    );
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  await db.execute(
    `UPDATE sales SET failed_attempts = 0, locked_until = NULL WHERE id = ?`,
    [salesUser.id]
  );

  const token = generateSalesToken(salesUser.id);

  return c.json({
    token,
    sales: {
      id: salesUser.id,
      name: salesUser.name,
      email: salesUser.email,
      principal_id: salesUser.principal_id,
      territory_id: salesUser.territory_id,
    }
  });
});

// Get current admin user
app.get('/admin/me', adminAuth, async (c) => {
  const user = c.get('adminUser');
  return c.json({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: user.permissions,
    territories: user.territories,
  });
});

// Get current sales user
app.get('/sales/me', salesAuth, async (c) => {
  const sales = c.get('salesUser');
  return c.json({
    id: sales.id,
    name: sales.name,
    email: sales.email,
    principal_id: sales.principal_id,
    territory_id: sales.territory_id,
  });
});

// Refresh token (admin)
app.post('/admin/refresh', refreshRateLimit, adminAuth, async (c) => {
  const user = c.get('adminUser');
  const token = generateAdminToken(user.id);
  return c.json({ token });
});

// Refresh token (sales)
app.post('/sales/refresh', refreshRateLimit, salesAuth, async (c) => {
  const sales = c.get('salesUser');
  const token = generateSalesToken(sales.id);
  return c.json({ token });
});

export default app;