import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Map as MapView,
  MapControls,
  MapMarker,
  MarkerContent,
  MarkerLabel,
  MarkerPopup,
  MapGeoJSON,
  useMap,
} from '@/components/ui/map';
import type { LngLatBoundsLike } from 'maplibre-gl';
import { api } from '../api';
import { LIGHT_POI_STYLE } from '../lib/basemap';
import { formatDate, type MasterData, type DocumentRow } from '../types';
import { Icon } from '../components/Icon';

interface TrackPoint {
  id: number;
  salesman: string | null;
  branchId: number | null;
  branchName: string | null;
  regionId: number | null;
  regionName: string | null;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  source: 'order' | 'checkin';
  label: string | null;
  createdAt: string;
}
interface TrackingResponse { points: TrackPoint[]; total: number }
interface PositionsResponse { positions: Array<{ id: number; name: string; branchId: number | null }> }
interface OutletLite {
  id: number; name: string; city: string | null; address: string | null; phone: string | null;
  branchId: number | null; latitude: number | null; longitude: number | null;
}
interface TimeSessionLite {
  salesman: string | null;
  type: string; // visit | travel | break
  startedAt: string | number;
  endedAt: string | number | null;
}

type LiveStatusKey = 'order' | 'visit' | 'jalan' | 'istirahat' | 'offline';
const STATUS_META: Record<LiveStatusKey, { label: string; color: string; icon: string }> = {
  order: { label: 'Order', color: '#16A34A', icon: 'receipt_long' },
  visit: { label: 'Visit', color: '#2563EB', icon: 'location_on' },
  jalan: { label: 'Jalan', color: '#D97706', icon: 'directions_car' },
  istirahat: { label: 'Istirahat', color: '#7C3AED', icon: 'local_cafe' },
  offline: { label: 'Offline', color: '#94A3B8', icon: 'location_off' },
};

const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'S';

// One row of the map legend: a miniature of the real marker plus its meaning.
function LegendItem({ swatch, label }: { swatch: ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0 font-label text-label-sm leading-tight text-light-on-surface-variant">
      {swatch}
      {label}
    </span>
  );
}

// Approximate a geodesic circle as a GeoJSON polygon ring (lng/lat points).
function circleRing(lng: number, lat: number, radiusM: number, steps = 48): [number, number][] {
  const earthR = 6371000;
  const d = radiusM / earthR;
  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const bearing = (i / steps) * 2 * Math.PI;
    const lat2 = Math.asin(
      Math.sin(latRad) * Math.cos(d) + Math.cos(latRad) * Math.sin(d) * Math.cos(bearing),
    );
    const lng2 = lngRad + Math.atan2(
      Math.sin(bearing) * Math.sin(d) * Math.cos(latRad),
      Math.cos(d) - Math.sin(latRad) * Math.sin(lat2),
    );
    pts.push([(lng2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }
  return pts;
}

// Fit the viewport to the latest markers whenever the filtered set changes.
function FitBounds({ points }: { points: Array<{ latitude: number; longitude: number }> }) {
  const { map, isLoaded } = useMap();
  const bounds: LngLatBoundsLike | null = useMemo(() => {
    if (!map || !isLoaded || points.length <= 1) return null;
    const lngs = points.map((p) => p.longitude);
    const lats = points.map((p) => p.latitude);
    return [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ] as LngLatBoundsLike;
  }, [map, isLoaded, points]);

  useEffect(() => {
    if (bounds && map) {
      map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 600 });
    }
  }, [bounds, map]);

  return null;
}

export default function LiveTrackingMap() {
  const [regionId, setRegionId] = useState('all');
  const [branchId, setBranchId] = useState('all');
  const [salesman, setSalesman] = useState('all');
  const [legendOpen, setLegendOpen] = useState(true);
  // Playback (rekam jejak): one salesman, replayed along his GPS points
  const [playbackName, setPlaybackName] = useState<string | null>(null);
  const [playbackDate, setPlaybackDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [playIndex, setPlayIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const { data: master } = useQuery<MasterData>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const { data: positions } = useQuery<PositionsResponse>({
    queryKey: ['positions'],
    queryFn: () => api.get('/api/positions'),
    staleTime: 600_000,
  });
  const { data: outletsData } = useQuery<{ outlets: OutletLite[] }>({
    queryKey: ['outlets'],
    queryFn: () => api.get('/api/outlets'),
    staleTime: 600_000,
  });

  const todayStr = new Date().toISOString().slice(0, 10);
  const { data: sessionsData } = useQuery<{ sessions: TimeSessionLite[] }>({
    queryKey: ['time-sessions-live', todayStr],
    queryFn: () => api.get(`/api/tracking/time-sessions?date=${todayStr}`),
    refetchInterval: 30_000,
  });
  const { data: docsData } = useQuery<{ documents: DocumentRow[] }>({
    queryKey: ['documents'],
    queryFn: () => api.get('/api/documents?limit=500'),
    staleTime: 60_000,
  });

  const params = new URLSearchParams();
  if (regionId !== 'all') params.set('region_id', regionId);
  if (branchId !== 'all') params.set('branch_id', branchId);
  if (salesman !== 'all') params.set('salesman', salesman);

  // Live refresh every 30s
  const { data: tracking } = useQuery<TrackingResponse>({
    queryKey: ['tracking', regionId, branchId, salesman],
    queryFn: () => api.get(`/api/tracking?${params.toString()}`),
    refetchInterval: 30_000,
  });

  // Playback points: all GPS points of the selected salesman on the chosen date,
  // chronological (API returns newest-first).
  const { data: playbackData } = useQuery<TrackingResponse>({
    queryKey: ['tracking-playback', playbackName],
    queryFn: () => api.get(`/api/tracking?salesman=${encodeURIComponent(playbackName ?? '')}&limit=1000`),
    enabled: !!playbackName,
  });
  const playbackPoints = useMemo(() => {
    const all = playbackData?.points ?? [];
    return all
      .filter((p) => p.createdAt.slice(0, 10) === playbackDate)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [playbackData, playbackDate]);

  useEffect(() => { setPlayIndex(0); setPlaying(false); }, [playbackName, playbackDate]);
  useEffect(() => {
    if (!playing || playbackPoints.length === 0) return;
    const t = setInterval(() => {
      setPlayIndex((i) => {
        if (i >= playbackPoints.length - 1) { setPlaying(false); return i; }
        return i + 1;
      });
    }, 800 / speed);
    return () => clearInterval(t);
  }, [playing, playbackPoints.length, speed]);

  const points = tracking?.points ?? [];

  // Live status per salesman from today's latest geofence session.
  // visit + has today's document = Order; visit alone = Visit.
  const statusBySalesman = useMemo(() => {
    const map = new Map<string, LiveStatusKey>();
    const sessions = sessionsData?.sessions ?? [];
    const docsToday = (docsData?.documents ?? []).filter((d) =>
      new Date(d.updatedAt).toISOString().slice(0, 10) === todayStr);
    const salesWithDoc = new Set(docsToday.map((d) => d.salesman).filter(Boolean));
    const latestByName = new Map<string, TimeSessionLite>();
    for (const s of sessions) {
      const name = s.salesman ?? '';
      const prev = latestByName.get(name);
      if (!prev || new Date(s.startedAt).getTime() > new Date(prev.startedAt).getTime()) {
        latestByName.set(name, s);
      }
    }
    for (const [name, s] of latestByName) {
      if (s.type === 'break') map.set(name, 'istirahat');
      else if (s.type === 'travel') map.set(name, 'jalan');
      else if (s.type === 'visit') map.set(name, salesWithDoc.has(name) ? 'order' : 'visit');
    }
    return map;
  }, [sessionsData, docsData, todayStr]);

  // ONE unique marker per salesman: their latest GPS point only. No trails.
  // The salesman filter is also applied client-side so a stale server response
  // can never render other reps after one is selected.
  const salesmen = useMemo(() => {
    const latestByName = new Map<string, TrackPoint>();
    for (const p of points) {
      if (salesman !== 'all' && p.salesman !== salesman) continue;
      const key = p.salesman ?? '(tanpa salesman)';
      const prev = latestByName.get(key);
      if (!prev || new Date(p.createdAt).getTime() > new Date(prev.createdAt).getTime()) {
        latestByName.set(key, p);
      }
    }
    return Array.from(latestByName.entries());
  }, [points, salesman]);

  const regions = master?.regions ?? [];
  const branches = (master?.branches ?? [])
    .filter((b) => regionId === 'all' || String(b.regionId) === regionId);
  // Stable option list (positions + any salesman seen in points), so selecting
  // one rep never collapses the dropdown.
  const salesOptions = Array.from(new Set([
    ...(positions?.positions ?? []).map((p) => p.name),
    ...points.map((p) => p.salesman ?? ''),
  ])).filter(Boolean);

  return (
    <main className="flex-1 relative bg-map-ground overflow-hidden">
      {/* Floating filter dock + legend (design HUD pattern) */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[500] bg-pure-white/95 backdrop-blur-sm border border-light-outline-variant rounded-lg px-3 py-2 hud-shadow flex flex-col gap-2 w-[calc(100%-2rem)] sm:w-auto sm:max-w-[92vw]">
        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="Filter by Region"
            value={regionId}
            onChange={(e) => { setRegionId(e.target.value); setBranchId('all'); setSalesman('all'); }}
            className="rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface py-1 px-2.5 focus:border-obsidian-charcoal focus:ring-0"
          >
            <option value="all">All Regions</option>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>

          <select
            aria-label="Filter by Cabang"
            value={branchId}
            onChange={(e) => { setBranchId(e.target.value); setSalesman('all'); }}
            className="rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface py-1 px-2.5 focus:border-obsidian-charcoal focus:ring-0"
          >
            <option value="all">All Cabang</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>

          <select
            aria-label="Filter by Sales"
            value={salesman}
            onChange={(e) => setSalesman(e.target.value)}
            className="rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface py-1 px-2.5 focus:border-obsidian-charcoal focus:ring-0"
          >
            <option value="all">All Sales</option>
            {(salesOptions.length > 0 ? salesOptions : (positions?.positions ?? []).map((p) => p.name))
              .map((s) => <option key={s} value={s}>{s}</option>)}
          </select>

          <span className="font-label text-label-md text-light-on-surface whitespace-nowrap tabular-nums ml-auto pl-1">
            {salesmen.length} sales live • 30s
          </span>

          <button
            type="button"
            aria-expanded={legendOpen}
            aria-controls="map-legend"
            onClick={() => setLegendOpen((open) => !open)}
            className="inline-flex items-center gap-1 pl-2 border-l border-light-outline-variant font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
          >
            <Icon name="legend_toggle" size={15} />
            Legenda
            <Icon name={legendOpen ? 'expand_less' : 'expand_more'} size={14} />
          </button>
        </div>

        {legendOpen && (
          <div id="map-legend" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-1.5 border-t border-light-outline-variant pt-2">
            <LegendItem
              label="Kantor cabang"
              swatch={
                <span className="w-4 h-4 rounded-[4px] bg-obsidian-charcoal flex items-center justify-center shrink-0">
                  <Icon name="corporate_fare" size={9} className="text-electric-lime" />
                </span>
              }
            />
            <LegendItem
              label="Outlet"
              swatch={
                <span className="w-4 h-4 rounded-[3px] bg-pure-white border-2 border-gps-verified flex items-center justify-center shrink-0">
                  <Icon name="storefront" size={8} className="text-gps-verified" />
                </span>
              }
            />
            <LegendItem
              label="Sales (titik terakhir)"
              swatch={<span className="w-4 h-4 rounded-full bg-pure-white border-2 border-obsidian-charcoal shrink-0" />}
            />
            <LegendItem
              label="Radius akurasi GPS"
              swatch={<span className="w-4 h-4 rounded-full border border-map-block-mid bg-map-block-light/50 shrink-0" />}
            />
            <LegendItem
              label="Playback rekam jejak"
              swatch={
                <span className="w-4 h-4 rounded-full border-2 border-crimson-red bg-pure-white flex items-center justify-center shrink-0">
                  <Icon name="play_arrow" size={8} className="text-crimson-red" />
                </span>
              }
            />
            {(Object.keys(STATUS_META) as LiveStatusKey[]).map((k) => (
              <LegendItem
                key={k}
                label={STATUS_META[k].label}
                swatch={
                  <span
                    className="w-4 h-4 rounded-full flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: STATUS_META[k].color }}
                  >
                    <Icon name={STATUS_META[k].icon} size={9} />
                  </span>
                }
              />
            ))}
          </div>
        )}
      </div>

      {/* The 2D map: MapLibre via mapcn, real coordinates, CARTO streets */}
      <div className="absolute inset-0 z-0">
        <MapView
          center={[114.5944, -3.3186]} // [lng, lat], Banjarmasin default
          zoom={12}
          minZoom={3}
          maxZoom={18}
          theme="light"
          styles={{ light: LIGHT_POI_STYLE }}
          className="absolute inset-0"
          scrollZoom
        >
          <MapControls position="bottom-right" showZoom showCompass showLocate showFullscreen />

          {/* Fixed kantor (cabang office) locations */}
          {(master?.branches ?? [])
            .filter((b) => b.latitude != null && b.longitude != null)
            .filter((b) => regionId === 'all' || String(b.regionId) === regionId)
            .filter((b) => branchId === 'all' || String(b.id) === branchId)
            .map((b) => (
              <MapMarker key={`branch-${b.id}`} longitude={b.longitude!} latitude={b.latitude!}>
                <MarkerContent>
                  <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: '#111827', border: '2px solid white', boxShadow: '0 3px 8px rgba(17,24,39,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="corporate_fare" size={17} className="text-electric-lime" />
                  </div>
                </MarkerContent>
                <MarkerLabel position="bottom">{`Kantor • ${b.name}`}</MarkerLabel>
                <MarkerPopup closeButton>
                  <div style={{ fontFamily: 'Source Sans 3, sans-serif' }}>
                    <strong>Kantor {b.name}</strong><br />
                    {b.city ?? '-'} • {b.code ?? '-'}<br />
                    <span style={{ color: '#475569' }}>Lokasi kantor cabang (tetap)</span>
                  </div>
                </MarkerPopup>
              </MapMarker>
            ))}

          {/* Outlets: real coordinates from master data, storefront markers */}
          {(outletsData?.outlets ?? [])
            .filter((o) => o.latitude != null && o.longitude != null)
            .filter((o) => branchId === 'all' || String(o.branchId) === branchId)
            .filter((o) => {
              if (regionId === 'all') return true;
              const b = (master?.branches ?? []).find((br) => br.id === o.branchId);
              return String(b?.regionId ?? '') === regionId;
            })
            .map((o) => (
              <MapMarker key={`outlet-${o.id}`} longitude={o.longitude!} latitude={o.latitude!}>
                <MarkerContent>
                  <div style={{ width: 26, height: 26, borderRadius: 6, backgroundColor: '#FFFFFF', border: '2px solid #16A34A', boxShadow: '0 2px 6px rgba(17,24,39,.25)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="storefront" size={14} className="text-gps-verified" />
                  </div>
                </MarkerContent>
                <MarkerLabel position="bottom">{o.name}</MarkerLabel>
                <MarkerPopup closeButton>
                  <div style={{ fontFamily: 'Source Sans 3, sans-serif' }}>
                    <strong style={{ color: '#16A34A' }}>{o.name}</strong><br />
                    {o.city ?? '-'} • {o.phone ?? '-'}<br />
                    <span style={{ color: '#475569' }}>{o.address ?? 'Alamat belum diisi'}</span>
                  </div>
                </MarkerPopup>
              </MapMarker>
            ))}

          {/* ONE unique live marker per salesman: latest GPS point + current status */}
          {salesmen.map(([name, latest]) => {
            if (playbackName === name) return null; // replaced by playback marker
            const statusKey = statusBySalesman.get(name) ?? 'offline';
            const meta = STATUS_META[statusKey];
            return (
              <div key={name}>
                {latest.accuracy != null && latest.accuracy > 0 && (
                  <MapGeoJSON
                    id={`acc-${latest.id}`}
                    data={{
                      type: 'Feature',
                      geometry: {
                        type: 'Polygon',
                        coordinates: [circleRing(latest.longitude, latest.latitude, latest.accuracy)],
                      },
                      properties: {},
                    }}
                    fillPaint={{ 'fill-color': meta.color, 'fill-opacity': 0.08 }}
                    linePaint={false}
                  />
                )}
                <MapMarker longitude={latest.longitude} latitude={latest.latitude}>
                  <MarkerContent>
                    <div className="relative" style={{ width: 38, height: 38 }}>
                      <span className="absolute inset-0 flex items-center justify-center rounded-full bg-pure-white font-headline font-bold"
                        style={{
                          border: `3px solid ${meta.color}`,
                          boxShadow: '0 3px 8px rgba(17,24,39,.35)',
                          fontSize: 14,
                          color: '#111827',
                          letterSpacing: '-0.2px',
                          fontFamily: 'Source Sans 3, sans-serif',
                        }}>
                        {initialsOf(name)}
                      </span>
                      <span className="absolute flex items-center justify-center rounded-full text-white"
                        style={{ right: -4, bottom: -4, width: 17, height: 17, backgroundColor: meta.color, border: '2px solid #FFFFFF' }}>
                        <Icon name={meta.icon} size={10} />
                      </span>
                    </div>
                  </MarkerContent>
                  <MarkerLabel position="bottom">{`${name} • ${meta.label}`}</MarkerLabel>
                  <MarkerPopup closeButton>
                    <div style={{ fontFamily: 'Source Sans 3, sans-serif' }}>
                      <strong style={{ color: meta.color }}>{name}</strong>{' '}
                      <span style={{ color: meta.color, fontWeight: 600 }}>{meta.label}</span><br />
                      {latest.label ?? latest.source} • {formatDate(latest.createdAt)}<br />
                      {latest.branchName ?? '-'} • {latest.regionName ?? '-'}<br />
                      GPS ±{Math.round(latest.accuracy ?? 0)}m
                      <button
                        type="button"
                        onClick={() => { setPlaybackName(name); setPlaybackDate(latest.createdAt.slice(0, 10)); }}
                        style={{
                          marginTop: 8, width: '100%', padding: '6px 12px', borderRadius: 9999,
                          backgroundColor: '#111827', color: '#84CC16', fontWeight: 600, fontSize: 12,
                          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                        }}
                      >
                        <Icon name="play_circle" size={14} />
                        Playback Rekam Jejak
                      </button>
                    </div>
                  </MarkerPopup>
                </MapMarker>
              </div>
            );
          })}

          {/* Playback trail + moving marker */}
          {playbackName && playbackPoints.length > 0 && (
            <>
              {playIndex > 0 && (
                <MapGeoJSON
                  id="playback-trail"
                  data={{
                    type: 'Feature',
                    geometry: {
                      type: 'LineString',
                      coordinates: playbackPoints.slice(0, playIndex + 1).map((p) => [p.longitude, p.latitude] as [number, number]),
                    },
                    properties: {},
                  }}
                  linePaint={{
                    'line-color': '#111827',
                    'line-width': 3,
                    'line-dasharray': [2, 8],
                    'line-opacity': 0.9,
                  }}
                  fillPaint={false}
                />
              )}
              {playbackPoints[playIndex] && (
                <MapMarker
                  longitude={playbackPoints[playIndex].longitude}
                  latitude={playbackPoints[playIndex].latitude}
                >
                  <MarkerContent>
                    <div className="relative" style={{ width: 38, height: 38 }}>
                      <span className="absolute inset-0 flex items-center justify-center rounded-full bg-pure-white font-headline font-bold"
                        style={{
                          border: '3px solid #DC2626',
                          boxShadow: '0 3px 8px rgba(17,24,39,.35)',
                          fontSize: 14,
                          color: '#111827',
                          fontFamily: 'Source Sans 3, sans-serif',
                        }}>
                        {initialsOf(playbackName)}
                      </span>
                      <span className="absolute flex items-center justify-center rounded-full text-white"
                        style={{ right: -4, bottom: -4, width: 17, height: 17, backgroundColor: '#DC2626', border: '2px solid #FFFFFF' }}>
                        <Icon name="play_arrow" size={10} />
                      </span>
                    </div>
                  </MarkerContent>
                  <MarkerLabel position="bottom">
                    {`${playbackName} • ${new Date(playbackPoints[playIndex].createdAt).toLocaleTimeString('id-ID', { hour12: false })}`}
                  </MarkerLabel>
                </MapMarker>
              )}
            </>
          )}

          <FitBounds points={playbackName
            ? playbackPoints
            : [
                ...salesmen.map(([, p]) => p),
                ...(outletsData?.outlets ?? [])
                  .filter((o) => o.latitude != null && o.longitude != null)
                  .map((o) => ({ latitude: o.latitude!, longitude: o.longitude! })),
              ]} />
        </MapView>
      </div>

      {/* Playback control panel (rekam jejak) */}
      {playbackName && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[500] bg-pure-white border border-light-outline-variant rounded-xl px-3 py-2.5 hud-shadow flex flex-col gap-2 w-[min(680px,92%)]">
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              aria-label={playing ? 'Pause playback' : 'Putar playback'}
              disabled={playbackPoints.length === 0}
              onClick={() => {
                if (!playing && playIndex >= playbackPoints.length - 1) setPlayIndex(0);
                setPlaying((p) => !p);
              }}
              className="w-9 h-9 rounded-full bg-obsidian-charcoal text-electric-lime flex items-center justify-center shrink-0 disabled:opacity-40"
            >
              <Icon name={playing ? 'pause' : 'play_arrow'} size={18} />
            </button>
            <div className="flex flex-col min-w-0">
              <span className="font-title text-title-md text-light-on-surface truncate">Playback: {playbackName}</span>
              <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
                {playbackPoints[playIndex]
                  ? `${formatDate(playbackPoints[playIndex].createdAt)} • ${playbackPoints[playIndex].label ?? playbackPoints[playIndex].source} • GPS ±${Math.round(playbackPoints[playIndex].accuracy ?? 0)}m`
                  : 'Tidak ada titik GPS pada tanggal ini'}
              </span>
            </div>
            <input
              aria-label="Tanggal playback"
              type="date"
              value={playbackDate}
              onChange={(e) => setPlaybackDate(e.target.value)}
              className="ml-auto rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface py-1.5 px-2.5 focus:border-obsidian-charcoal focus:ring-0"
            />
            <button
              type="button"
              aria-label="Tutup playback"
              onClick={() => { setPlaybackName(null); setPlaying(false); }}
              className="w-8 h-8 rounded-full bg-map-ground border border-light-outline-variant flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface shrink-0"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">
              {playbackPoints[0] ? new Date(playbackPoints[0].createdAt).toLocaleTimeString('id-ID', { hour12: false }) : '--:--:--'}
            </span>
            <input
              aria-label="Scrubber playback"
              type="range"
              min={0}
              max={Math.max(playbackPoints.length - 1, 0)}
              value={Math.min(playIndex, Math.max(playbackPoints.length - 1, 0))}
              onChange={(e) => { setPlaying(false); setPlayIndex(Number(e.target.value)); }}
              className="flex-1 accent-[#111827]"
            />
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">
              {playbackPoints.length > 0
                ? `${playIndex + 1}/${playbackPoints.length} • ${new Date(playbackPoints[playbackPoints.length - 1].createdAt).toLocaleTimeString('id-ID', { hour12: false })}`
                : '0/0'}
            </span>
            <div className="flex gap-1">
              {[1, 2, 4].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className={`px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                    speed === s ? 'bg-obsidian-charcoal text-on-obsidian-charcoal' : 'bg-map-ground text-light-on-surface-variant'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Empty / no data overlay */}
      {salesmen.length === 0 && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[500] bg-pure-white border border-light-outline-variant rounded-full px-5 py-2.5 hud-shadow flex items-center gap-2">
          <Icon name="location_searching" size={16} className="text-light-on-surface-variant" />
          <span className="font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
            Belum ada titik GPS. Kirim check-in dari aplikasi mobile untuk mengisi peta.
          </span>
        </div>
      )}
    </main>
  );
}
