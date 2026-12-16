import { useEffect, useMemo, useState } from 'react';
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
function FitBounds({ points }: { points: TrackPoint[] }) {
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
  const salesmen = useMemo(() => {
    const latestByName = new Map<string, TrackPoint>();
    for (const p of points) {
      const key = p.salesman ?? '(tanpa salesman)';
      const prev = latestByName.get(key);
      if (!prev || new Date(p.createdAt).getTime() > new Date(prev.createdAt).getTime()) {
        latestByName.set(key, p);
      }
    }
    return Array.from(latestByName.entries());
  }, [points]);

  const regions = master?.regions ?? [];
  const branches = (master?.branches ?? [])
    .filter((b) => regionId === 'all' || String(b.regionId) === regionId);
  const salesOptions = Array.from(new Set(points.map((p) => p.salesman ?? '')))
    .filter(Boolean);

  return (
    <main className="flex-1 relative bg-map-ground overflow-hidden">
      {/* Floating filter dock (design HUD pattern) */}
      <div className="absolute top-5 left-1/2 -translate-x-1/2 z-[500] bg-pure-white/95 backdrop-blur-sm border border-light-outline-variant rounded-full px-4 py-2.5 hud-shadow flex items-center gap-3 flex-wrap max-w-[90%]">
        <select
          aria-label="Filter by Region"
          value={regionId}
          onChange={(e) => { setRegionId(e.target.value); setBranchId('all'); }}
          className="rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface py-1.5 px-3 focus:border-obsidian-charcoal focus:ring-0"
        >
          <option value="all">All Regions</option>
          {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>

        <select
          aria-label="Filter by Cabang"
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          className="rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface py-1.5 px-3 focus:border-obsidian-charcoal focus:ring-0"
        >
          <option value="all">All Cabang</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>

        <select
          aria-label="Filter by Sales"
          value={salesman}
          onChange={(e) => setSalesman(e.target.value)}
          className="rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface py-1.5 px-3 focus:border-obsidian-charcoal focus:ring-0"
        >
          <option value="all">All Sales</option>
          {(salesOptions.length > 0 ? salesOptions : (positions?.positions ?? []).map((p) => p.name))
            .map((s) => <option key={s} value={s}>{s}</option>)}
        </select>

        {/* Status legend */}
        <div className="inline-flex items-center gap-2.5 pl-3 border-l border-light-outline-variant">
          {(Object.keys(STATUS_META) as LiveStatusKey[]).filter((k) => k !== 'offline').map((k) => (
            <span key={k} className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: STATUS_META[k].color }} />
              {STATUS_META[k].label}
            </span>
          ))}
          <span className="font-label text-label-md text-light-on-surface whitespace-nowrap tabular-nums pl-1">
            {salesmen.length} sales live • 30s
          </span>
        </div>
      </div>

      {/* The 2D map — MapLibre via mapcn, real coordinates, CARTO streets */}
      <div className="absolute inset-0 z-0">
        <MapView
          center={[114.5944, -3.3186]} // [lng, lat] — Banjarmasin default
          zoom={12}
          minZoom={3}
          maxZoom={18}
          theme="light"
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
                    <Icon name="storefront" size={17} className="text-electric-lime" />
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

          {/* ONE unique live marker per salesman — latest GPS point + current status */}
          {salesmen.map(([name, latest]) => {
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
                    </div>
                  </MarkerPopup>
                </MapMarker>
              </div>
            );
          })}

          <FitBounds points={salesmen.map(([, p]) => p)} />
        </MapView>
      </div>

      {/* Empty / no data overlay */}
      {salesmen.length === 0 && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[500] bg-pure-white border border-light-outline-variant rounded-full px-5 py-2.5 hud-shadow flex items-center gap-2">
          <Icon name="location_searching" size={16} className="text-light-on-surface-variant" />
          <span className="font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
            Belum ada titik GPS — kirim check-in dari aplikasi mobile untuk mengisi peta.
          </span>
        </div>
      )}
    </main>
  );
}
