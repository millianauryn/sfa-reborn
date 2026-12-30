// Light basemap with POI icons rendered by the style itself (mosque, school,
// shop, office...), so places are marked directly on the map like a classic
// map legend. Served through the backend tile proxy (/api/tiles), which
// caches OpenFreeMap tiles on disk: each tile crosses the internet once,
// then every browser on this server reuses the cached copy.
export const LIGHT_POI_STYLE = `${window.location.origin}/api/tiles/styles/liberty?v=2`;
