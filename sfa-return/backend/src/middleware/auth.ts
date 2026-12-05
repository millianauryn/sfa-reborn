import { createMiddleware } from 'hono/factory';
import { verify } from 'hono/jwt';
import { db } from '../db/connection.js';
import type { AdminUser, Sales } from '../types/index.js';

const JWT_SECRET = process.env.JWT_SECRET;
const SALES_JWT_SECRET = process.env.SALES_JWT_SECRET;

if (!JWT_SECRET) throw new Error('JWT_SECRET env var required');
if (!SALES_JWT_SECRET) throw new Error('SALES_JWT_SECRET env var required');

export interface AdminAuthVariables {
  adminUser: AdminUser & {
    permissions: string[];
    territories: number[];
  };
}

export interface SalesAuthVariables {
  salesUser: Sales;
}

export const adminAuth = createMiddleware<{ Variables: AdminAuthVariables }>(async (c, next) => {
  const authHeader = c.req.header('Authorization');
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ error: 'Unauthorized: Missing or invalid token' }, 401);
  }

  const token = authHeader.slice(7);

  try {
    const payload = await verify(token, JWT_SECRET) as any;
    
    if (payload.type !== 'admin') {
      return c.json({ error: 'Unauthorized: Invalid token type' }, 401);
    }

    // Get fresh user data with permissions
    const [users] = await db.execute(
      `SELECT u.*, 
        GROUP_CONCAT(DISTINCT p.code) as permissions,
        GROUP_CONCAT(DISTINCT st.territory_id) as territories
      FROM admin_users u
      LEFT JOIN supervisor_permissions sp ON u.id = sp.supervisor_id AND sp.granted = true
      LEFT JOIN permissions p ON sp.permission_id = p.id
      LEFT JOIN supervisor_territories st ON u.id = st.supervisor_id
      WHERE u.id = ? AND u.is_active = true
      GROUP BY u.id`,
      [payload.userId]
    );

    if ((users as any[]).length === 0) {
      return c.json({ error: 'Unauthorized: User not found or inactive' }, 401);
    }

    const user = (users as any[])[0];
    const permissions = user.permissions ? user.permissions.split(',') : [];
    const territories = user.territories ? user.territories.split(',').map(Number) : [];

    c.set('adminUser', {
      ...user,
      permissions,
      territories
    });

    await next();
  } catch (error) {
    return c.json({ error: 'Unauthorized: Invalid or expired token' }, 401);
  }
});

export const salesAuth = createMiddleware<{ Variables: SalesAuthVariables }>(async (c, next) => {
  const authHeader = c.req.header('Authorization');
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ error: 'Unauthorized: Missing or invalid token' }, 401);
  }

  const token = authHeader.slice(7);

  try {
    const payload = await verify(token, SALES_JWT_SECRET) as any;
    
    if (payload.type !== 'sales') {
      return c.json({ error: 'Unauthorized: Invalid token type' }, 401);
    }

    const [sales] = await db.execute(
      `SELECT * FROM sales WHERE id = ? AND is_active = true`,
      [payload.userId]
    );

    if ((sales as any[]).length === 0) {
      return c.json({ error: 'Unauthorized: Sales not found or inactive' }, 401);
    }

    c.set('salesUser', (sales as any[])[0]);
    await next();
  } catch (error) {
    return c.json({ error: 'Unauthorized: Invalid or expired token' }, 401);
  }
});

export const requirePermission = (permissionCode: string) => {
  return createMiddleware<{ Variables: AdminAuthVariables }>(async (c, next) => {
    const user = c.get('adminUser');
    
    if (user.role === 'super_admin') {
      await next();
      return;
    }
    
    if (!user.permissions.includes(permissionCode)) {
      return c.json({ error: `Forbidden: Missing permission ${permissionCode}` }, 403);
    }
    
    await next();
  });
};

export const applyTerritoryFilter = () => {
  return createMiddleware<{ Variables: AdminAuthVariables }>(async (c, next) => {
    const user = c.get('adminUser');
    
    if (user.role === 'supervisor') {
      if (user.territories.length === 0) {
        // No territories assigned = no access
        c.set('territoryFilter', [-1]); // Will match nothing
      } else {
        c.set('territoryFilter', user.territories);
      }
    }
    
    await next();
  });
};

export function generateAdminToken(userId: number): string {
  const jwt = require('hono/jwt');
  return jwt.sign({ userId, type: 'admin', exp: Math.floor(Date.now() / 1000) + 86400 * 7 }, JWT_SECRET);
}

export function generateSalesToken(userId: number): string {
  const jwt = require('hono/jwt');
  return jwt.sign({ userId, type: 'sales', exp: Math.floor(Date.now() / 1000) + 86400 * 30 }, SALES_JWT_SECRET);
}

export function verifyAdminToken(token: string): Promise<any> {
  return verify(token, JWT_SECRET);
}

export function verifySalesToken(token: string): Promise<any> {
  return verify(token, SALES_JWT_SECRET);
}