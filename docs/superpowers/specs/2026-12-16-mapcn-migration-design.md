# Mapcn Migration — Web Maps (Live Tracking + Visit Map)

Date: 2026-12-16 · Scope: `sfa-web` only (mobile map already deleted)

## Intent

Replace Leaflet/react-leaflet with mapcn (MapLibre GL + shadcn components)
on both web map pages. Keep the map simple and readable: clean street
basemap with street-name labels and place labels, so operators can read
the area at a glance. All data, filters, and live-refresh behavior stay.

## Goals

- `/live-map` and `/visits` rendered with mapcn `<Map>` (installed via
  `npx shadcn@latest add @mapcn/map`, file: `src/components/ui/map.tsx`, not hand-edited).
- Basemap: CARTO Positron light style (mapcn default) — street names,
  place labels, subtle roads. No API key, free tiles.
- `MapControls`: zoom + compass (+ fullscreen optional).
- Coordinates `[longitude, latitude]` everywhere.
- Preserve behavior:
  - Live Tracking: Region → Cabang → Sales filters, 30s auto-refresh,
    salesman avatar markers (latest = live, green dot), dashed trails,
    accuracy circles, cabang office pins, popups with GPS accuracy/time.
  - Visit Map: sales selector, green outlet pins, red flag + dashed line
    when input >50m from outlet, clean dot when inside, "tidak menyalakan
    GPS" empty state.
- Remove `leaflet`, `react-leaflet`, `@types/leaflet` from dependencies.

## Non-goals

- No backend changes (`/api/tracking` shape unchanged).
- No 3D/globe projection, clustering, or heatmap features.
- No mobile changes (map removed there by earlier decision).

## Approaches considered

- **A (chosen):** Finish the mapcn migration on the already-installed
  `map.tsx`. Moderate, uses real data unchanged.
- B: mapcn Delivery Tracker block as page template — Next.js-oriented,
  more adaptation risk for the same result.
- C: Restyle Leaflet to look like mapcn — not mapcn; rejected by request.

## Implementation notes (builder calls)

- Trails/deviation lines: `MapGeoJSON` LineString features with `linePaint`
  (dasharray), one feature per salesman so colors stay per-feature via
  `["get","color"]` expressions or separate layers per salesman.
- Accuracy circles: `MapGeoJSON` polygon approximated from center+radius
  meters (small helper, ~40-gon approximations not needed — use a generated
  circle polygon function).
- Avatar markers: `MapMarker` + `MarkerContent` (React children, existing
  avatar styling) + `MarkerPopup` for click popups.
- Height: map parent must have a size — page is `flex-1 relative` with the
  `Map` filling it (`h-full w-full`), filter dock overlays stay.
- Theme: light forced via existing `--color-*` tokens added to `index.css`
  (background/popover/muted/border/ring); `theme="light"` on `<Map>` to
  lock Positron regardless of OS dark mode.
- Fit-bounds on filter change: use `useMap()` + `map.fitBounds` in an
  effect (client component), guarded on `isLoaded`.

## Verification

- `npm run build` exits 0 (tsc + vite).
- Browser check: `/live-map` and `/visits` render basemap with street
  labels, markers/trails visible, popups open, filters work, 0 console errors.
- `bun test` in sfa-backend untouched (30/30 expected).
