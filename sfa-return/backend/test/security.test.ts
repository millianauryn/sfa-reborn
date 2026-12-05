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

const { securityHeaders } = await import('../src/middleware/security-headers.js');
const { adminAuth, salesAuth, requirePermission, applyTerritoryFilter } = await import('../src/middleware/auth.js');
vi.mock('../src/middleware/rate-limit.js', () => {
  return {
    rateLimit: vi.fn((options) => {
      const store = new Map();
      return async (c, next) => {
        const key = options.keyGenerator ? options.keyGenerator(c) : 'default';
        const now = Date.now();
        const entry = store.get(key);
        
        if (!entry || entry.resetTime < Date.now()) {
          store.set(key, { count: 1, resetTime: Date.now() + options.windowMs });
          c.header('X-RateLimit-Limit', String(options.maxRequests));
          c.header('X-RateLimit-Remaining', String(options.maxRequests - 1));
          await next();
          return;
        }
        
        if (entry.count >= options.maxRequests) {
          const retryAfter = Math.ceil((entry.resetTime - Date.now()) / 1000);
          c.header('X-RateLimit-Limit', String(options.maxRequests));
          c.header('X-RateLimit-Remaining', '0');
          c.header('Retry-After', String(Math.ceil((entry.resetTime - Date.now()) / 1000)));
          return c.json({ error: 'Too Many Requests', retryAfter: Math.ceil((entry.resetTime - Date.now()) / 1000) }, 429);
        }
        
        entry.count++;
        c.header('X-RateLimit-Limit', String(options.maxRequests));
        c.header('X-RateLimit-Remaining', String(options.maxRequests - entry.count));
        await next();
      };
    }),
    resetRateLimitStore: vi.fn(),
  };

const app = new Hono();
app.use('*', cors());
app.use('*', securityHeaders);

const JWT_SECRET = 'test-secret-key-for-testing-only-32chars-long-enough';
const SALES_JWT_SECRET = 'test-sales-secret-key-for-testing-32chars-long';

describe('Security Headers Middleware', () => {
  it('adds CSP header', async () => {
    const testApp = new Hono();
    testApp.use('*', securityHeaders);
    testApp.get('/test', (c) => c.json({ ok: true }));

    const res = await testApp.request('/test');
    const csp = res.headers.get('Content-Security-Policy');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("font-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com");
  });

  it('adds HSTS header', async () => {
    const testApp = new Hono();
    testApp.use('*', securityHeaders);
    testApp.get('/test', (c) => c.json({ ok: true }));

    const res = await testApp.request('/test');
    const hsts = res.headers.get('Strict-Transport-Security');
    expect(hsts).toContain('max-age=31536000');
    expect(hsts).toContain('includeSubDomains');
  });

  it('adds X-Frame-Options DENY', async () => {
    const testApp = new Hono();
    testApp.use('*', securityHeaders);
    testApp.get('/test', (c) => c.json({ ok: true }));

    const res = await testApp.request('/test');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
  });

  it('adds X-Content-Type-Options nosniff', async () => {
    const testApp = new Hono();
    testApp.use('*', securityHeaders);
    testApp.get('/test', (c) => c.json({ ok: true }));

    const res = await testApp.request('/test');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('adds Referrer-Policy', async () => {
    const testApp = new Hono();
    testApp.use('*', securityHeaders);
    testApp.get('/test', (c) => c.json({ ok: true }));

    const res = await testApp.request('/test');
    expect(res.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
  });

  it('adds Permissions-Policy', async () => {
    const testApp = new Hono();
    testApp.use('*', securityHeaders);
    testApp.get('/test', (c) => c.json({ ok: true }));

    const res = await testApp.request('/test');
    expect(res.headers.get('Permissions-Policy')).toContain('camera=()');
    expect(res.headers.get('Permissions-Policy')).toContain('microphone=()');
    expect(res.headers.get('Permissions-Policy')).toContain('geolocation=()');
  });
});

describe('Rate Limiting Middleware', () => {
  it('allows requests under limit', async () => {
    const testKey = `test-allow-${Date.now()}-${Math.random()}`;
    const testApp = new Hono();
    const limiter = rateLimit({ windowMs: 60000, max: 5, keyGenerator: () => testKey });
    testApp.use('*', limiter);
    testApp.get('/test', (c) => c.json({ ok: true }));

    for (let i = 0; i < 5; i++) {
      const res = await testApp.request('/test');
      expect(res.status).toBe(200);
    }
  });

  it('blocks requests over limit', async () => {
    const testKey = `test-block-${Date.now()}-${Math.random()}`;
    const testApp = new Hono();
    const limiter = rateLimit({ windowMs: 60000, max: 2, keyGenerator: () => testKey });
    testApp.use('*', limiter);
    testApp.get('/test', (c) => c.json({ ok: true }));

    await testApp.request('/test');
    await testApp.request('/test');
    const res = await testApp.request('/test');
    expect(res.status).toBe(429);
  });
});

describe('Admin Auth Middleware', () => {
  const JWT_SECRET = 'test-secret-key-for-testing-only-32chars-long-enough';
  
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects requests without Authorization header', async () => {
    const testApp = new Hono();
    testApp.use('*', async (c, next) => {
      const res = await adminAuth(c, next);
      if (res) return res;
      return c.json({ ok: true });
    });
    testApp.get('/test', (c) => c.json({ ok: true }));

    const res = await testApp.request('/test');
    expect(res.status).toBe(401);
  });

  it('rejects invalid Authorization format', async () => {
    const testApp = new Hono();
    testApp.use('*', async (c, next) => {
      const res = await adminAuth(c, next);
      if (res) return res;
      return c.json({ ok: true });
    });
    testApp.get('/test', (c) => c.json({ ok: true }));

    const res = await testApp.request('/test', {
      headers: { Authorization: 'Basic abc123' }
    });
    expect(res.status).toBe(401);
  });

  it('rejects invalid token type', async () => {
    const testApp = new Hono();
    testApp.use('*', async (c, next) => {
      const res = await adminAuth(c, next);
      if (res) return res;
      return c.json({ ok: true });
    });
    testApp.get('/test', (c) => c.json({ ok: true }));

    const wrongTypeToken = jwt.sign({ userId: 1, type: 'sales' }, 'test-secret', { expiresIn: '1h' });
    
    const res = await testApp.request('/test', {
      headers: { Authorization: `Bearer ${wrongTypeToken}` }
    });
    expect(res.status).toBe(401);
  });
});

describe('Require Permission Middleware', () => {
  it('allows super_admin without permission check', async () => {
    const testApp = new Hono();
    testApp.use('*', async (c, next) => {
      c.set('adminUser', { 
        id: 1, 
        role: 'super_admin', 
        permissions: [], 
        territories: [] 
      });
      return next();
    });
    testApp.use('*', requirePermission('any.permission'));
    testApp.get('/test', (c) => c.json({ ok: true }));

    const res = await testApp.request('/test');
    expect(res.status).toBe(200);
  });

  it('rejects supervisor without permission', async () => {
    const testApp = new Hono();
    testApp.use('*', async (c, next) => {
      c.set('adminUser', { 
        id: 1, 
        role: 'supervisor', 
        permissions: ['other.permission'], 
        territories: [1] 
      });
      return next();
    });
    testApp.use('*', requirePermission('required.permission'));
    testApp.get('/test', (c) => c.json({ ok: true }));

    const res = await testApp.request('/test');
    expect(res.status).toBe(403);
  });

  it('allows supervisor with required permission', async () => {
    const testApp = new Hono();
    testApp.use('*', async (c, next) => {
      c.set('adminUser', { 
        id: 1, 
        role: 'supervisor', 
        permissions: ['required.permission'], 
        territories: [1] 
      });
      return next();
    });
    testApp.use('*', requirePermission('required.permission'));
    testApp.get('/test', (c) => c.json({ ok: true }));

    const res = await testApp.request('/test');
    expect(res.status).toBe(200);
  });
});

describe('Territory Filter Middleware', () => {
  it('applies territory filter for supervisor', async () => {
    const testApp = new Hono();
    testApp.use('*', async (c, next) => {
      c.set('adminUser', { 
        id: 1, 
        role: 'supervisor', 
        permissions: [], 
        territories: [1, 2] 
      });
      return next();
    });
    testApp.use('*', applyTerritoryFilter());
    testApp.get('/test', (c) => {
      const filter = c.get('territoryFilter');
      return c.json({ filter });
    });

    const res = await testApp.request('/test');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.filter).toEqual([1, 2]);
  });

  it('allows all territories for super_admin', async () => {
    const testApp = new Hono();
    testApp.use('*', async (c, next) => {
      c.set('adminUser', { 
        id: 1, 
        role: 'super_admin', 
        permissions: [], 
        territories: [] 
      });
      return next();
    });
    testApp.use('*', applyTerritoryFilter());
    testApp.get('/test', (c) => {
      const filter = c.get('territoryFilter');
      return c.json({ filter });
    });

    const res = await testApp.request('/test');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.filter).toBeUndefined();
  });

  it('blocks access for supervisor with no territories', async () => {
    const testApp = new Hono();
    testApp.use('*', async (c, next) => {
      c.set('adminUser', { 
        id: 1, 
        role: 'supervisor', 
        permissions: [], 
        territories: [] 
      });
      return next();
    });
    testApp.use('*', applyTerritoryFilter());
    testApp.get('/test', (c) => {
      const filter = c.get('territoryFilter');
      return c.json({ filter });
    });

    const res = await testApp.request('/test');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.filter).toEqual([-1]);
  });
});
});