import { describe, it, expect, beforeAll, afterAll, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test-secret-key-for-testing-only-32chars-long-enough';
process.env.SALES_JWT_SECRET = 'test-sales-secret-key-for-testing-32chars-long';

const mockDb = {
  execute: vi.fn(),
};

vi.mock('../src/db/connection.js', () => ({
  db: mockDb,
}));

const authRoutes = (await import('../src/routes/auth.js')).default;
const { adminAuth, salesAuth } = await import('../src/middleware/auth.js');
const { resetRateLimitStore } = await import('../src/middleware/rate-limit.js');

const app = new Hono();
app.use('*', cors());
app.route('/api/auth', authRoutes);

const JWT_SECRET = 'test-secret-key-for-testing-only-32chars-long-enough';
const SALES_JWT_SECRET = 'test-sales-secret-key-for-testing-32chars-long';

describe('Auth Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
  });

  describe('POST /api/auth/admin/login', () => {
    it('returns 400 for invalid email format', async () => {
      const res = await app.request('/api/auth/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'invalid', password: 'Password123!' })
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe('Invalid input');
    });

    it('returns 400 for missing password', async () => {
      const res = await app.request('/api/auth/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'test@test.com' })
      });
      expect(res.status).toBe(400);
    });

    it('returns 401 for non-existent user', async () => {
      mockDb.execute.mockResolvedValueOnce([[]]);
      
      const res = await app.request('/api/auth/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'nonexistent@test.com', password: 'Password123!' })
      });
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe('Invalid credentials');
    });

    it('returns 401 for wrong password', async () => {
      const passwordHash = await bcrypt.hash('Password123!', 10);
      mockDb.execute.mockResolvedValueOnce([[{ 
        id: 1, 
        email: 'test-admin@test.com', 
        password_hash: passwordHash,
        role: 'super_admin',
        is_active: true,
        name: 'Test Admin'
      }]]);
      
      const res = await app.request('/api/auth/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'test-admin@test.com', password: 'WrongPassword123!' })
      });
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe('Invalid credentials');
    });

    it('returns 200 with token for valid credentials', async () => {
      const passwordHash = await bcrypt.hash('Password123!', 10);
      // First call: user lookup
      mockDb.execute.mockResolvedValueOnce([[{ 
        id: 1, 
        email: 'test-admin@test.com', 
        password_hash: passwordHash,
        role: 'super_admin',
        is_active: true,
        name: 'Test Admin'
      }]]);
      // Second call: reset failed attempts
      mockDb.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      // Third call: permissions
      mockDb.execute.mockResolvedValueOnce([[{ code: 'dashboard.view' }]]);
      // Fourth call: territories
      mockDb.execute.mockResolvedValueOnce([[{ territory_id: 1 }]]);
      
      const res = await app.request('/api/auth/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'test-admin@test.com', password: 'Password123!' })
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.token).toBeDefined();
      expect(body.user).toBeDefined();
      expect(body.user.email).toBe('test-admin@test.com');
      expect(body.user.role).toBe('super_admin');
    });
  });

  describe('POST /api/auth/sales/login', () => {
    it('returns 200 with token for valid credentials', async () => {
      const passwordHash = await bcrypt.hash('Password123!', 10);
      mockDb.execute.mockResolvedValueOnce([[{ 
        id: 1, 
        email: 'test-sales@test.com', 
        password_hash: passwordHash,
        principal_id: 1,
        territory_id: 1,
        is_active: true,
        name: 'Test Sales'
      }]]);
      // Second call: reset failed attempts
      mockDb.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      
      const res = await app.request('/api/auth/sales/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'test-sales@test.com', password: 'Password123!' })
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.token).toBeDefined();
      expect(body.sales).toBeDefined();
      expect(body.sales.email).toBe('test-sales@test.com');
    });

    it('returns 401 for wrong password', async () => {
      const passwordHash = await bcrypt.hash('Password123!', 10);
      mockDb.execute.mockResolvedValueOnce([[{ 
        id: 1, 
        email: 'test-sales@test.com', 
        password_hash: passwordHash,
        is_active: true
      }]]);
      
      const res = await app.request('/api/auth/sales/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'test-sales@test.com', password: 'WrongPassword123!' })
      });
      expect(res.status).toBe(401);
    });
  });

  describe('JWT Token Validation', () => {
    it('rejects token with wrong type', async () => {
      const adminToken = jwt.sign({ userId: 1, type: 'admin' }, JWT_SECRET, { expiresIn: '1h' });
      const salesToken = jwt.sign({ userId: 1, type: 'sales' }, SALES_JWT_SECRET, { expiresIn: '1h' });
      
      const adminRes = await app.request('/api/auth/sales/me', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      expect(adminRes.status).toBe(401);

      const salesRes = await app.request('/api/auth/admin/me', {
        headers: { Authorization: `Bearer ${salesToken}` }
      });
      expect(salesRes.status).toBe(401);
    });

    it('rejects expired tokens', async () => {
      const expiredToken = jwt.sign({ userId: 1, type: 'admin' }, JWT_SECRET, { expiresIn: '-1h' });
      const res = await app.request('/api/auth/admin/me', {
        headers: { Authorization: `Bearer ${expiredToken}` }
      });
      expect(res.status).toBe(401);
    });

    it('rejects tampered tokens', async () => {
      const token = jwt.sign({ userId: 1, type: 'admin' }, 'wrong-secret', { expiresIn: '1h' });
      const res = await app.request('/api/auth/admin/me', {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(res.status).toBe(401);
    });
  });

  describe('Password Hashing', () => {
    it('uses bcrypt with cost 10', async () => {
      const password = 'testpassword123';
      const hash = await bcrypt.hash(password, 10);
      expect(hash).toMatch(/^\$2[aby]\$10\$/);
      const valid = await bcrypt.compare(password, hash);
      expect(valid).toBe(true);
    });
  });
});