import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapContainer, TileLayer, Marker, Polyline, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Icon } from '../components/Icon';
import { api } from '../api';
import { formatDate } from '../types';

interface ResolvedOutlet {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  distanceM: number;
  inRadius: boolean;
}
interface VisitPoint {
  id: number;
  salesman: string | null;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  source: 'order' | 'checkin';
  label: string | null;
  createdAt: string;
  outlet: ResolvedOutlet | null;
  outletRadiusM: number;
}
interface TrackingResponse { points: VisitPoint[]; total: number }
interface PositionsResponse { positions: Array<{ id: number; name: string; positionType: string }> }

// Out-of-radius input flag — crimson marker with alert dot
const redFlagIcon = () => L.divIcon({
  className: '',
  html: `<div style="position:relative;width:26px;height:26px">
    <span style="position:absolute;inset:0;border-radius:50%;background:#DC2626;border:2.5px solid #FFFFFF;box-shadow:0 3px 8px rgba(220,38,38,.45)"></span>
    <span style="position:absolute;left:8px;top:6px;width:6px;height:10px;border-radius:2px;background:#FFFFFF"></span>
    <span style="position:absolute;left:13px;top:11px;width:4px;height:4px;border-radius:50%;background:#FFFFFF"></span>
  </div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

// In-radius input — clean charcoal dot (no red)
const inRadiusIcon = () => L.divIcon({
  className: '',
  html: `<div style="position:relative;width:22px;height:22px">
    <span style="position:absolute;inset:0;border-radius:50%;background:#FFFFFF;border:2.5px solid #111827;box-shadow:0 2px 6px rgba(17,24,39,.35)"></span>
    <span style="position:absolute;left:7px;top:7px;width:8px;height:8px;border-radius:50%;background:#16A34A"></span>
  </div>`,
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

// Fixed outlet location — green pin (only the outlet, not the sales position)
const outletIcon = () => L.divIcon({
  className: '',
  html: `<div style="position:relative;width:28px;height:28px">
    <span style="position:absolute;inset:0;border-radius:50%;background:#16A34A;border:2.5px solid #FFFFFF;box-shadow:0 3px 8px rgba(22,163,74,.45)"></span>
    <span style="position:absolute;left:7px;top:9px;width:10px;height:7px;background:#FFFFFF;border-radius:1.5px"></span>
    <span style="position:absolute;left:9.5px;top:5.5px;width:5px;height:5px;background:#FFFFFF;border-radius:1px"></span>
  </div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function FitSalesman({ points }: { points: VisitPoint[] }) {
  const map = useMap();
  const bounds = useMemo(() => {
    const coords: Array<[number, number]> = points.flatMap((p) => {
      const c: Array<[number, number]> = [[p.latitude, p.longitude]];
      if (p.outlet) c.push([p.outlet.latitude, p.outlet.longitude]);
      return c;
    });
    return coords.length > 1 ? L.latLngBounds(coords) : null;
  }, [points]);
  if (bounds) {
    setTimeout(() => map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16 }), 0);
  }
  return null;
}

export default function VisitsMap() {
  const [salesman, setSalesman] = useState('all');

  const { data: positions } = useQuery<PositionsResponse>({
    queryKey: ['positions'],
    queryFn: () => api.get('/api/positions'),
    staleTime: 600_000,
  });

  const salesOptions = (positions?.positions ?? [])
    .filter((p) => p.positionType === 'SALES')
    .map((p) => p.name);

  const params = salesman !== 'all' ? `?salesman=${encodeURIComponent(salesman)}` : '';
  const { data: tracking } = useQuery<TrackingResponse>({
    queryKey: ['tracking-visits', salesman],
    queryFn: () => api.get(`/api/tracking${params}`),
    refetchInterval: 60_000,
  });

  const points = tracking?.points ?? [];
  const deviated = points.filter((p) => p.outlet && !p.outlet.inRadius);

  // Outlets touched by this sales' inputs (green pins)
  const outletMap = new Map<number, ResolvedOutlet>();
  for (const p of points) {
    if (p.outlet && !outletMap.has(p.outlet.id)) outletMap.set(p.outlet.id, p.outlet);
  }
  const outlets = Array.from(outletMap.values());

  const noGpsAtAll = salesman !== 'all' && points.length === 0;

  return (
    <main className="flex-1 relative bg-map-ground overflow-hidden">
      {/* Sales selector dock */}
      <div className="absolute top-5 left-1/2 -translate-x-1/2 z-[500] bg-pure-white/95 backdrop-blur-sm border border-light-outline-variant rounded-full px-4 py-2.5 hud-shadow flex items-center gap-3 flex-wrap max-w-[90%]">
        <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
          Sales:
        </span>
        <select
          aria-label="Pilih sales"
          value={salesman}
          onChange={(e) => setSalesman(e.target.value)}
          className="rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface py-1.5 px-3 focus:border-obsidian-charcoal focus:ring-0"
        >
          <option value="all">Semua Sales</option>
          {salesOptions.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>

        <div className="inline-flex items-center gap-3 pl-3 border-l border-light-outline-variant">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-3 h-3 rounded-full bg-gps-verified border border-white shadow" />
            <span className="font-label text-label-sm text-light-on-surface-variant">Outlet</span>
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-3 h-3 rounded-full bg-crimson-red border border-white shadow" />
            <span className="font-label text-label-sm text-light-on-surface-variant">&gt;50m</span>
          </span>
          <span className="font-label text-label-md text-light-on-surface whitespace-nowrap tabular-nums">
            {points.length} input • {deviated.length} deviasi
          </span>
        </div>
      </div>

      <MapContainer
        center={[-3.3186, 114.5944]}
        zoom={13}
        className="absolute inset-0 z-0"
        scrollWheelZoom
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* Green outlet pins — fixed locations */}
        {outlets.map((o) => (
          <Marker key={`outlet-${o.id}`} position={[o.latitude, o.longitude]} icon={outletIcon()}>
            <Popup>
              <div style={{ fontFamily: 'Source Sans 3, sans-serif' }}>
                <strong style={{ color: '#16A34A' }}>{o.name}</strong><br />
                Lokasi outlet (tetap)<br />
                <span style={{ color: '#475569' }}>Radius kunjungan: 50 m</span>
              </div>
            </Popup>
          </Marker>
        ))}

        {points.map((p) => (
          <Fragment key={p.id}>
            {/* Deviation line: input point → its outlet */}
            {p.outlet && !p.outlet.inRadius && (
              <Polyline
                positions={[
                  [p.latitude, p.longitude],
                  [p.outlet.latitude, p.outlet.longitude],
                ]}
                pathOptions={{ color: '#DC2626', weight: 2.5, dashArray: '6 8', opacity: 0.85 }}
              />
            )}
            {/* Input marker: red when out of radius, clean green when inside */}
            <Marker
              position={[p.latitude, p.longitude]}
              icon={p.outlet && !p.outlet.inRadius ? redFlagIcon() : inRadiusIcon()}
            >
              <Popup>
                <div style={{ fontFamily: 'Source Sans 3, sans-serif' }}>
                  <strong>{p.salesman ?? '-'}</strong> • {p.label ?? p.source}<br />
                  {formatDate(p.createdAt)} • GPS ±{Math.round(p.accuracy ?? 0)}m<br />
                  {p.outlet
                    ? (p.outlet.inRadius
                        ? <span style={{ color: '#16A34A' }}>Dalam radius {p.outlet.name} ({p.outlet.distanceM} m)</span>
                        : <span style={{ color: '#DC2626' }}>Di luar radius {p.outlet.name} ({p.outlet.distanceM} m &gt; 50 m)</span>)
                    : <span style={{ color: '#475569' }}>Tanpa referensi outlet terdekat</span>}
                </div>
              </Popup>
            </Marker>
          </Fragment>
        ))}

        <FitSalesman points={points} />
      </MapContainer>

      {/* No GPS state: sales has no points at all */}
      {noGpsAtAll && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[500] bg-crimson-red-soft border border-crimson-red rounded-full px-5 py-2.5 hud-shadow flex items-center gap-2">
          <Icon name="location_off" size={16} className="text-crimson-red" />
          <span className="font-label text-label-md text-crimson-red whitespace-nowrap">
            {salesman} tidak menyalakan GPS-nya — belum ada titik input sama sekali.
          </span>
        </div>
      )}

      {/* All-sales general empty state */}
      {salesman === 'all' && points.length === 0 && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[500] bg-pure-white border border-light-outline-variant rounded-full px-5 py-2.5 hud-shadow flex items-center gap-2">
          <Icon name="location_searching" size={16} className="text-light-on-surface-variant" />
          <span className="font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
            Belum ada input GPS — kirim check-in dari aplikasi mobile.
          </span>
        </div>
      )}
    </main>
  );
}
