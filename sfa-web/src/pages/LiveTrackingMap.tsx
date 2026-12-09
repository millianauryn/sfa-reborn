import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapContainer, TileLayer, Marker, Polyline, Popup, useMap, Circle } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Icon } from '../components/Icon';
import { api } from '../api';
import { formatDate, type MasterData } from '../types';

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

const MARKER_COLORS = ['#2563EB', '#D97706', '#7C3AED', '#0F766E', '#BE185D', '#B45309'];

const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'S';

// Profile-picture marker for a sales rep (initials avatar; pulse ring when live/latest)
const avatarIcon = (name: string, color: string, isLatest: boolean) => L.divIcon({
  className: '',
  html: `<div style="position:relative;width:34px;height:34px">
    ${isLatest ? `<span style="position:absolute;inset:-7px;border-radius:50%;background:${color}40;animation:tpulse 2.4s ease-out infinite"></span>` : ''}
    <span style="position:absolute;inset:0;border-radius:50%;background:#FFFFFF;border:2.5px solid ${color};box-shadow:0 3px 8px rgba(17,24,39,.35);display:flex;align-items:center;justify-content:center;font-family:'Source Sans 3',sans-serif;font-weight:700;font-size:13px;color:#111827;letter-spacing:-0.2px">${initialsOf(name)}</span>
    ${isLatest ? `<span style="position:absolute;right:-2px;bottom:-2px;width:11px;height:11px;border-radius:50%;background:#84CC16;border:2px solid #FFFFFF"></span>` : ''}
  </div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
});

// Fixed cabang office marker — architectural block style per the design language
const branchIcon = () => L.divIcon({
  className: '',
  html: `<div style="position:relative;width:26px;height:26px">
    <span style="position:absolute;left:3px;top:3px;width:20px;height:16px;background:#111827;border-radius:4px;box-shadow:0 2px 6px rgba(17,24,39,.35)"></span>
    <span style="position:absolute;left:8px;top:8px;width:4px;height:4px;background:#84CC16;border-radius:1px;box-shadow:10px 0 0 #84CC16,10px 5px 0 #84CC16,0 5px 0 #84CC16"></span>
  </div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

// Fit the map to the visible points whenever the filter changes
function FitBounds({ points }: { points: TrackPoint[] }) {
  const map = useMap();
  const bounds = useMemo(
    () => (points.length > 1 ? L.latLngBounds(points.map((p) => [p.latitude, p.longitude] as [number, number])) : null),
    [points],
  );
  if (bounds) {
    setTimeout(() => map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 }), 0);
  }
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

  // Group by salesman: latest point marker + trail of recent points
  const salesmen = useMemo(() => {
    const bySales = new Map<string, { color: string; latest: TrackPoint; trail: TrackPoint[] }>();
    let colorIdx = 0;
    for (const p of points) {
      const key = p.salesman ?? '(tanpa salesman)';
      if (!bySales.has(key)) {
        bySales.set(key, {
          color: MARKER_COLORS[colorIdx % MARKER_COLORS.length],
          latest: p,
          trail: [],
        });
        colorIdx += 1;
      }
      bySales.get(key)!.trail.push(p);
    }
    for (const entry of bySales.values()) {
      entry.trail.reverse(); // points come newest-first; trail wants oldest→newest
    }
    return Array.from(bySales.entries());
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

        <div className="inline-flex items-center gap-2 pl-2 border-l border-light-outline-variant">
          <span className="w-2 h-2 rounded-full bg-electric-lime lime-glow shrink-0" />
          <span className="font-label text-label-md text-light-on-surface whitespace-nowrap tabular-nums">
            {points.length} titik • live 30s
          </span>
        </div>
      </div>

      {/* The 2D map — real OpenStreetMap coordinates */}
      <MapContainer
        center={[-3.3186, 114.5944]} // Banjarmasin default
        zoom={12}
        className="absolute inset-0 z-0"
        scrollWheelZoom
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* Fixed cabang office locations */}
        {(master?.branches ?? [])
          .filter((b) => b.latitude != null && b.longitude != null)
          .filter((b) => regionId === 'all' || String(b.regionId) === regionId)
          .filter((b) => branchId === 'all' || String(b.id) === branchId)
          .map((b) => (
            <Marker
              key={`branch-${b.id}`}
              position={[b.latitude!, b.longitude!]}
              icon={branchIcon()}
              zIndexOffset={-100}
            >
              <Popup>
                <div style={{ fontFamily: 'Source Sans 3, sans-serif' }}>
                  <strong>{b.name}</strong><br />
                  {b.city ?? '-'} • {b.code ?? '-'}<br />
                  <span style={{ color: '#475569' }}>Lokasi cabang (tetap)</span>
                </div>
              </Popup>
            </Marker>
          ))}

        {salesmen.map(([name, entry]) => (
          <Fragment key={name}>
            {/* accuracy circle on the latest point */}
            {entry.latest.accuracy != null && entry.latest.accuracy > 0 && (
              <Circle
                center={[entry.latest.latitude, entry.latest.longitude]}
                radius={entry.latest.accuracy}
                pathOptions={{ color: entry.color, fillColor: entry.color, fillOpacity: 0.08, weight: 1 }}
              />
            )}
            {/* movement trail (oldest → newest) */}
            {entry.trail.length > 1 && (
              <Polyline
                positions={entry.trail.map((p) => [p.latitude, p.longitude] as [number, number])}
                pathOptions={{ color: entry.color, weight: 3, dashArray: '2 10', opacity: 0.85 }}
              />
            )}
            {/* latest marker — live phone position */}
            <Marker position={[entry.latest.latitude, entry.latest.longitude]} icon={avatarIcon(name, entry.color, true)}>
              <Popup>
                <div style={{ fontFamily: 'Source Sans 3, sans-serif' }}>
                  <strong style={{ color: entry.color }}>{name}</strong><br />
                  {entry.latest.label ?? entry.latest.source} • {formatDate(entry.latest.createdAt)}<br />
                  {entry.latest.branchName ?? '-'} • {entry.latest.regionName ?? '-'}<br />
                  GPS ±{Math.round(entry.latest.accuracy ?? 0)}m • {entry.trail.length} titik
                </div>
              </Popup>
            </Marker>
            {/* earlier points as faint dots */}
            {entry.trail.slice(0, -1).map((p) => (
              <Marker
                key={p.id}
                position={[p.latitude, p.longitude]}
                icon={avatarIcon(name, entry.color, false)}
                opacity={0.6}
              >
                <Popup>
                  <div style={{ fontFamily: 'Source Sans 3, sans-serif' }}>
                    <strong style={{ color: entry.color }}>{name}</strong><br />
                    {p.label ?? p.source} • {formatDate(p.createdAt)}<br />
                    GPS ±{Math.round(p.accuracy ?? 0)}m
                  </div>
                </Popup>
              </Marker>
            ))}
          </Fragment>
        ))}

        <FitBounds points={points} />
      </MapContainer>

      {/* Empty / no data overlay */}
      {points.length === 0 && (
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
