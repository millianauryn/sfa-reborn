// Light basemap with POI icons rendered by the style itself (mosque, school,
// shop, office...), so places are marked directly on the map like a classic
// map legend. Served through the backend tile proxy (/api/tiles), which
// caches OpenFreeMap tiles on disk: each tile crosses the internet once,
// then every browser on this server reuses the cached copy.
const PAGE_ORIGIN = window.location.origin;
// The proxy rewrites tile URLs to absolute page-origin URLs; it cannot trust
// Referer/Host headers for this (MapLibre's worker sends neither reliably,
// and the Vite proxy rewrites Host to the container name), so the frontend
// states its origin explicitly and the proxy echoes it into the style.
export const LIGHT_POI_STYLE = `${PAGE_ORIGIN}/api/tiles/styles/liberty?origin=${encodeURIComponent(PAGE_ORIGIN)}&v=4`;
