import { Elysia } from 'elysia';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

// Basemap tile proxy with a disk cache: the first browser to view an area
// downloads its tiles (and style/glyphs/sprite) from OpenFreeMap here; every
// later browser on this server gets them from ./data/tile-cache instead, so
// internet traffic for maps is paid once per tile, not once per computer.
// Tiles are immutable by z/x/y for practical purposes and get a 1-year
// Cache-Control; the style JSON is rewritten to point back at this proxy and
// cached in memory only. Like every /api route this sits behind the global
// session gate, so it cannot be abused as an open proxy.
const UPSTREAM = 'https://tiles.openfreemap.org';
const CACHE_DIR = './data/tile-cache';
const ALLOWED_PREFIXES = ['planet/', 'fonts/', 'sprites/', 'ne2/', 'styles/'];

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

let styleCache: string | null = null;
let tilejsonCache: string | null = null;

export const tilesRoutes = new Elysia()
  .get('/api/tiles/*', async ({ params, set }) => {
    const path = String((params as Record<string, string>)['*'] ?? '');
    if (!path || path.includes('..') || path.includes('\\')
      || !(path === 'planet' || ALLOWED_PREFIXES.some((p) => path.startsWith(p)))
      || (path.startsWith('styles/') && path !== 'styles/liberty')) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'Tile tidak ditemukan' } };
    }

    if (path === 'styles/liberty') {
      if (!styleCache) {
        const res = await fetch(`${UPSTREAM}/styles/liberty`);
        if (!res.ok) { set.status = 502; return { error: { code: 'UPSTREAM_ERROR', message: 'Style basemap gagal diambil' } }; }
        styleCache = (await res.text()).split(UPSTREAM).join('/api/tiles');
      }
      return new Response(styleCache, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
      });
    }

    // TileJSON: its tile URL template points upstream too, so rewrite it back
    // at this proxy (in memory only; the .pbf tiles under it disk-cache).
    if (path === 'planet') {
      if (!tilejsonCache) {
        const res = await fetch(`${UPSTREAM}/planet`);
        if (!res.ok) { set.status = 502; return { error: { code: 'UPSTREAM_ERROR', message: 'TileJSON gagal diambil' } }; }
        tilejsonCache = (await res.text()).split(UPSTREAM).join('/api/tiles');
      }
      return new Response(tilejsonCache, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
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
