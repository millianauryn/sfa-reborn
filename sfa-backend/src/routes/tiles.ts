import { Elysia } from 'elysia';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

// Basemap tile proxy with a disk cache: the first browser to view an area
// downloads its tiles (and style/glyphs/sprite) from OpenFreeMap here; every
// later browser on this server gets them from ./data/tile-cache instead, so
// internet traffic for maps is paid once per tile, not once per computer.
// Tiles are immutable by z/x/y for practical purposes and get a 1-year
// Cache-Control; the style JSON is rewritten to point back at this proxy and
// cached in memory only. The route is exempt from the session gate (public
// tiles behind a strict path whitelist — MapLibre fetches them from its Web
// Worker, which does not reliably carry the session cookie), and rewritten
// URLs are ABSOLUTE page-origin URLs: a Web Worker resolves relative URLs
// against its blob script URL, which silently breaks every tile fetch.
const UPSTREAM = 'https://tiles.openfreemap.org';
const CACHE_DIR = './data/tile-cache';
const ALLOWED_PREFIXES = ['planet/', 'fonts/', 'sprites/', 'natural_earth/', 'styles/'];

const CONTENT_TYPES: Record<string, string> = {
  '.pbf': 'application/x-protobuf',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};
function contentTypeFor(path: string): string {
  const ext = path.slice(path.lastIndexOf('.'));
  return CONTENT_TYPES[ext] ?? 'application/octet-stream';
}

const rewrittenCache = new Map<string, string>();
function proxyBase(request: Request): string {
  // Preferred: the frontend states its own origin (?origin=...). Headers are
  // unreliable here — MapLibre's worker sends no usable Referer, and behind
  // the Vite dev proxy the Host header is the container service name, which
  // a browser cannot resolve (http://backend:3004/... broke every map).
  try {
    const originParam = new URL(request.url).searchParams.get('origin');
    if (originParam) {
      const parsed = new URL(originParam);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return `${parsed.origin}/api/tiles`;
    }
  } catch { /* fall through to header-based derivation */ }
  const referer = request.headers.get('referer');
  if (referer) {
    try { return `${new URL(referer).origin}/api/tiles`; } catch { /* fall through */ }
  }
  const proto = request.headers.get('x-forwarded-proto') ?? 'http';
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? 'localhost:3004';
  return `${proto}://${host}/api/tiles`;
}
async function rewrittenUpstream(path: string, base: string): Promise<string | null> {
  const key = `${base}|${path}`;
  const cached = rewrittenCache.get(key);
  if (cached) return cached;
  const res = await fetch(`${UPSTREAM}/${path}`);
  if (!res.ok) return null;
  let text = (await res.text()).split(UPSTREAM).join(base);
  if (path === 'styles/liberty') {
    // The TileJSON URL inside the style must ALSO carry the page origin: the
    // worker fetches it without a Referer, so the Host header alone (rewritten
    // to the container name by the dev proxy) would poison the rewrite — and
    // version it, or the browser keeps serving the old relative-template
    // TileJSON from its HTTP cache for an hour.
    const origin = base.replace(/\/api\/tiles$/, '');
    text = text.split(`${base}/planet"`).join(`${base}/planet?origin=${encodeURIComponent(origin)}&v=4"`);
  }
  rewrittenCache.set(key, text);
  return text;
}

export const tilesRoutes = new Elysia()
  // Diagnostic report from /mapdiag.html: fetch results from the user's real
  // browser (main thread and worker, exactly like MapLibre fetches), appended
  // to data/tile-cache/diag.log so the map-blank cause can be read server-side
  // without needing browser console access.
  .post('/api/tiles/diag', async ({ body, set }) => {
    const input = body as Record<string, any>;
    if (typeof input?.report !== 'string' || input.report.length > 8000) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'report tidak valid' } };
    }
    mkdirSync(CACHE_DIR, { recursive: true });
    appendFileSync(`${CACHE_DIR}/diag.log`, `[${new Date().toISOString()}] ua=${String(input.userAgent ?? '').slice(0, 120)}\n${input.report}\n---\n`);
    return { ok: true };
  })
  .get('/api/tiles/*', async ({ params, set, request }) => {
    const path = String((params as Record<string, string>)['*'] ?? '');
    if (!path || path.includes('..') || path.includes('\\')
      || !(path === 'planet' || ALLOWED_PREFIXES.some((p) => path.startsWith(p)))
      || (path.startsWith('styles/') && path !== 'styles/liberty')) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Tile tidak ditemukan' } };
    }

    if (path === 'styles/liberty' || path === 'planet') {
      const text = await rewrittenUpstream(path, proxyBase(request));
      if (text == null) {
        set.status = 502;
        return { error: { code: 'UPSTREAM_ERROR', message: 'Basemap gagal diambil' } };
      }
      // Short cache: browsers must re-check the rewritten style/tilejson
      // quickly, or a bad rewrite stays pinned in HTTP cache for an hour.
      return new Response(text, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' },
      });
    }

    const cacheFile = `${CACHE_DIR}/${path}`;
    if (existsSync(cacheFile)) {
      return new Response(readFileSync(cacheFile), {
        headers: { 'Content-Type': contentTypeFor(path), 'Cache-Control': 'public, max-age=31536000, immutable' },
      });
    }
    const res = await fetch(`${UPSTREAM}/${path}`);
    if (!res.ok) { set.status = 502; return { error: { code: 'UPSTREAM_ERROR', message: 'Tile gagal diambil' } }; }
    const bytes = Buffer.from(await res.arrayBuffer());
    try {
      mkdirSync(cacheFile.slice(0, cacheFile.lastIndexOf('/')), { recursive: true });
      writeFileSync(cacheFile, bytes);
    } catch { /* cache write is best-effort; the tile still serves */ }
    return new Response(bytes, {
      headers: { 'Content-Type': contentTypeFor(path), 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
  });
