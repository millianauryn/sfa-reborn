import { createMiddleware } from 'hono/factory';

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

const store = new Map<string, RateLimitEntry>();

export function resetRateLimitStore(): void {
  store.clear();
}

function getKey(identifier: string, endpoint: string): string {
  return `${identifier}:${endpoint}`;
}

function cleanup(): void {
  const now = Date.now();
  for (const [key, entry] of store.entries()) {
    if (entry.resetTime < now) {
      store.delete(key);
    }
  }
}

setInterval(cleanup, 60000);

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyGenerator?: (c: any) => string;
}

export function rateLimit(options: RateLimitOptions) {
  const { windowMs, maxRequests, keyGenerator = defaultKeyGenerator } = options;

  return createMiddleware(async (c, next) => {
    const key = keyGenerator(c);
    const now = Date.now();
    const entry = store.get(key);

    if (!entry || entry.resetTime < now) {
      store.set(key, { count: 1, resetTime: now + windowMs });
      setRateLimitHeaders(c, maxRequests, maxRequests - 1, entry?.resetTime || now + windowMs);
      await next();
      return;
    }

    if (entry.count >= maxRequests) {
      const retryAfter = Math.ceil((entry.resetTime - now) / 1000);
      setRateLimitHeaders(c, maxRequests, 0, entry.resetTime);
      return c.json(
        { error: 'Too Many Requests', retryAfter },
        429,
        { 'Retry-After': String(retryAfter) }
      );
    }

    entry.count++;
    setRateLimitHeaders(c, maxRequests, maxRequests - entry.count, entry.resetTime);
    await next();
  });
}

function defaultKeyGenerator(c: any): string {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim()
    || c.req.header('x-real-ip')
    || 'unknown';
  const path = c.req.path;
  return getKey(ip, path);
}

function setRateLimitHeaders(
  c: any,
  limit: number,
  remaining: number,
  resetTime: number
): void {
  c.header('X-RateLimit-Limit', String(limit));
  c.header('X-RateLimit-Remaining', String(Math.max(0, remaining)));
  c.header('X-RateLimit-Reset', String(Math.ceil(resetTime / 1000)));
}

export const loginRateLimit = rateLimit({
  windowMs: 60000,
  maxRequests: 5,
  keyGenerator: (c) => {
    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim()
      || c.req.header('x-real-ip')
      || 'unknown';
    return getKey(ip, 'login');
  }
});

export const refreshRateLimit = rateLimit({
  windowMs: 60000,
  maxRequests: 20,
  keyGenerator: (c) => {
    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim()
      || c.req.header('x-real-ip')
      || 'unknown';
    return getKey(ip, 'refresh');
  }
});