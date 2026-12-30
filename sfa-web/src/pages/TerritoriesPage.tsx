import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import MasterList, { type MasterRow } from './MasterList';
import Select from '../components/Select';
import { Map as MapView, MapControls, MapGeoJSON, MapMarker, MarkerContent, MarkerPopup } from '../components/ui/map';
import { Icon } from '../components/Icon';
import { GlobalRadiusCard, OutletRadiusSection } from '../components/RadiusPanels';
import { api } from '../api';
import { LIGHT_POI_STYLE } from '../lib/basemap';

interface RegionRow { id: number; name: string }
interface MasterResponse { regions: RegionRow[]; branches: any[] }

function circleRing(lng: number, lat: number, radiusM: number, steps = 48): [number, number][] {
  const earthR = 6371000;
  const d = radiusM / earthR;
  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const bearing = (i / steps) * 2 * Math.PI;
    const lat2 = Math.asin(Math.sin(latRad) * Math.cos(d) + Math.cos(latRad) * Math.sin(d) * Math.cos(bearing));
    const lng2 = lngRad + Math.atan2(
      Math.sin(bearing) * Math.sin(d) * Math.cos(latRad),
      Math.cos(d) - Math.sin(latRad) * Math.sin(lat2),
    );
    pts.push([(lng2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }
  return pts;
}

export default function TerritoriesPage() {
  const queryClient = useQueryClient();
  const { data: master } = useQuery<MasterResponse>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const regions = master?.regions ?? [];

  const { data: areasData } = useQuery<{ areas: Array<{ area: string; name: string; named: boolean; outlets: number }> }>({
    queryKey: ['outlets-areas'],
    queryFn: () => api.get('/api/outlets/areas'),
    staleTime: 600_000,
  });
  const areaRows = areasData?.areas ?? [];
  const [areaDrafts, setAreaDrafts] = useState<Record<string, string>>({});
  useEffect(() => {
    setAreaDrafts(Object.fromEntries((areasData?.areas ?? []).map((a) => [a.area, a.name])));
  }, [areasData]);

  const saveAreaName = async (code: string) => {
    const name = (areaDrafts[code] ?? '').trim();
    if (!name) return;
    await api.post('/api/outlets/areas', { code, name });
    queryClient.invalidateQueries({ queryKey: ['outlets-areas'] });
  };

  // Branch radius map: click a branch chip, drag the slider, the office
  // circle on the map follows immediately; save persists the override.
  const branches: any[] = master?.branches ?? [];
  const { data: settings } = useQuery<{ officeRadiusDefault: number }>({
    queryKey: ['settings'],
    queryFn: () => api.get('/api/settings'),
    staleTime: 60_000,
    retry: false,
  });
  const officeDefault = settings?.officeRadiusDefault ?? 200;
  const [mapBranchId, setMapBranchId] = useState('');
  const [radiusDraft, setRadiusDraft] = useState(200);
  const [radiusMsg, setRadiusMsg] = useState<string | null>(null);
  // Point picked by clicking the map; null = use the branch's saved coords.
  const [pendingPoint, setPendingPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const mapRef = useRef<any>(null);
  const mapBranch = branches.find((b) => String(b.id) === mapBranchId) ?? branches[0];
  const effectiveLat = pendingPoint?.latitude ?? (mapBranch?.latitude != null ? Number(mapBranch.latitude) : null);
  const effectiveLng = pendingPoint?.longitude ?? (mapBranch?.longitude != null ? Number(mapBranch.longitude) : null);
  const branchValid = effectiveLat != null && effectiveLng != null
    && Math.abs(effectiveLat) > 0.0001 && Math.abs(effectiveLng) > 0.0001;
  // Draggable pin always exists: saved coords, the picked point, or a seed at
  // the fallback city center that the admin drags to the real office.
  const FALLBACK_POINT = { latitude: -3.3186, longitude: 114.5944 };
  const pinPoint = pendingPoint
    ?? (branchValid && effectiveLat != null && effectiveLng != null
      ? { latitude: effectiveLat, longitude: effectiveLng }
      : FALLBACK_POINT);
  useEffect(() => {
    if (mapBranch) setRadiusDraft(mapBranch.radiusM ?? officeDefault);
    setPendingPoint(null);
    setRadiusMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapBranch?.id, officeDefault]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handler = (e: any) => {
      if (!e?.lngLat) return;
      setPendingPoint({ latitude: e.lngLat.lat, longitude: e.lngLat.lng });
      setRadiusMsg(null);
    };
    map.on('click', handler);
    return () => { map.off('click', handler); };
  }, [mapBranch?.id]);
  const officeCircle = useMemo(() => {
    if (!branchValid || effectiveLat == null || effectiveLng == null) return null;
    return {
      type: 'FeatureCollection' as const,
      features: [{
        type: 'Feature' as const,
        geometry: { type: 'Polygon' as const, coordinates: [circleRing(effectiveLng, effectiveLat, radiusDraft)] },
        properties: {},
      }],
    };
  }, [branchValid, effectiveLat, effectiveLng, radiusDraft]);
  const saveBranchRadius = async () => {
    if (!mapBranch) return;
    setRadiusMsg(null);
    try {
      await api.patch(`/api/master-data/branches/${mapBranch.id}`, {
        radiusM: radiusDraft,
        ...(pendingPoint ? { latitude: pendingPoint.latitude, longitude: pendingPoint.longitude } : {}),
      });
      setPendingPoint(null);
      setRadiusMsg(pendingPoint ? 'Titik kantor + radius tersimpan.' : 'Radius kantor tersimpan.');
      queryClient.invalidateQueries({ queryKey: ['master-data'] });
      queryClient.invalidateQueries({ queryKey: ['master-data-branches'] });
    } catch (e: any) {
      setRadiusMsg(e?.message ?? 'Radius gagal disimpan.');
    }
  };

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const [regionId, setRegionId] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saveBranch = async () => {
    setError(null);
    if (!name.trim()) return setError('Nama cabang wajib diisi.');
    setSaving(true);
    try {
      await api.post('/api/master-data/branches', {
        name: name.trim(),
        code: code.trim() || null,
        city: city.trim() || null,
        regionId: regionId ? Number(regionId) : null,
        latitude: latitude.trim() ? Number(latitude) : null,
        longitude: longitude.trim() ? Number(longitude) : null,
        isActive: 1,
      });
      setName(''); setCode(''); setCity(''); setRegionId(''); setLatitude(''); setLongitude('');
      queryClient.invalidateQueries({ queryKey: ['master-data-branches'] });
      queryClient.invalidateQueries({ queryKey: ['master-data'] });
    } catch (e: any) {
      setError(e?.message ?? 'Cabang gagal disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal';

  return (
    <MasterList
      title="Territories"
      description="Cabang beserta region dan kota"
      icon="map"
      endpoint="/api/master-data"
      dataKey="master-data-branches"
      toRows={(data): MasterRow[] => {
        const regionMap = new Map<number, string>((data.regions ?? []).map((r: any) => [r.id, r.name]));
        return (data.branches ?? []).map((b: any) => ({
          id: b.id,
          title: b.name,
          subtitle: `${b.city ?? '-'} • ${b.code ?? '-'}`,
          badge: regionMap.get(b.regionId ?? -1),
          chip: b.isActive ? 'Active' : 'Inactive',
        }));
      }}
      aboveList={
        <>
        <section aria-label="Tambah Cabang Manual" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-2.5">
          <h2 className="font-headline text-headline-md text-light-on-surface">Tambah Cabang (Super Admin)</h2>
          <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Nama Cabang *</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="PT. Cabang Baru" className={inputCls} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Kode</span>
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="BJM" className={inputCls} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Kota / Area</span>
              <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Banjarmasin" className={inputCls} />
            </label>
            <Select ariaLabel="Region" value={regionId} onChange={setRegionId} options={[
              { value: '', label: 'Tanpa region' },
              ...regions.map((r) => ({ value: String(r.id), label: r.name })),
            ]} />
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Latitude Kantor</span>
              <input value={latitude} onChange={(e) => setLatitude(e.target.value)} inputMode="decimal" placeholder="-3.3186" className={inputCls} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Longitude Kantor</span>
              <input value={longitude} onChange={(e) => setLongitude(e.target.value)} inputMode="decimal" placeholder="114.5944" className={inputCls} />
            </label>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={saveBranch} disabled={saving} className="h-8 px-3.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover disabled:opacity-60">
              {saving ? 'Menyimpan...' : 'Simpan Cabang'}
            </button>
            {error && <p className="font-body text-body-sm text-crimson-red">{error}</p>}
          </div>
        </section>

        <section aria-label="Peta Radius Kantor Cabang" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-2.5">
          <h2 className="font-headline text-headline-md text-light-on-surface">Peta Radius Kantor Cabang</h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Klik cabang, klik di peta atau seret pin untuk menunjuk titik kantornya, geser slider — lingkaran radius kantor langsung berubah. Time travel mulai terhitung setelah keluar lingkaran ini.
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pilih cabang">
            {branches.map((b: any) => {
              const active = (mapBranch?.id ?? null) === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setMapBranchId(String(b.id))}
                  aria-pressed={active}
                  className={`min-h-10 px-3 rounded-full border font-label text-label-sm cursor-pointer ${active ? 'bg-obsidian-charcoal text-on-obsidian-charcoal border-obsidian-charcoal' : 'border-light-outline-variant bg-pure-white text-light-on-surface hover:bg-map-ground'}`}
                >
                  {b.code ? `${b.code} • ` : ''}{b.name}
                </button>
              );
            })}
            {branches.length === 0 && <span className="font-body text-body-sm text-light-on-surface-variant">Belum ada cabang.</span>}
          </div>

          <div className="relative rounded-md overflow-hidden border border-light-outline-variant" style={{ height: 380 }}>
            <MapView
              ref={mapRef}
              key={mapBranch?.id ?? 'none'}
              center={branchValid && effectiveLng != null && effectiveLat != null ? [effectiveLng, effectiveLat] : [FALLBACK_POINT.longitude, FALLBACK_POINT.latitude]}
              zoom={branchValid ? 15 : 13}
              minZoom={3}
              maxZoom={19}
              theme="light"
              styles={{ light: LIGHT_POI_STYLE }}
              className="absolute inset-0"
              scrollZoom
            >
              <MapControls position="bottom-right" showZoom showCompass showLocate showFullscreen />
              {officeCircle && (
                <MapGeoJSON
                  id="office-radius"
                  data={officeCircle as any}
                  fillPaint={{ 'fill-color': '#111827', 'fill-opacity': 0.12 }}
                  linePaint={{ 'line-color': '#111827', 'line-width': 2 }}
                />
              )}
              {mapBranch && (
                <MapMarker
                  longitude={pinPoint.longitude}
                  latitude={pinPoint.latitude}
                  draggable
                  onDrag={({ lng, lat }) => setPendingPoint({ latitude: lat, longitude: lng })}
                  onDragEnd={({ lng, lat }) => { setPendingPoint({ latitude: lat, longitude: lng }); setRadiusMsg(null); }}
                >
                  <MarkerContent>
                    <div style={{ width: 30, height: 30, borderRadius: '50%', backgroundColor: '#111827', border: '2.5px solid white', boxShadow: '0 3px 8px rgba(17,24,39,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                      <Icon name="domain" size={16} />
                    </div>
                  </MarkerContent>
                  <MarkerPopup closeButton>
                    <div style={{ fontFamily: 'Inter, sans-serif' }}>
                      <strong>Kantor {mapBranch.name}</strong><br />
                      {pinPoint.latitude.toFixed(6)}, {pinPoint.longitude.toFixed(6)}<br />
                      Radius kantor: {radiusDraft} m<br />
                      Time travel dihitung setelah keluar radius ini.
                      {!pendingPoint && !branchValid ? ' Seret pin ini ke lokasi kantor sebenarnya, lalu Simpan.' : ''}
                    </div>
                  </MarkerPopup>
                </MapMarker>
              )}
              {!branchValid && mapBranch && (
                <div className="absolute inset-0 flex items-center justify-center bg-pure-white/70 pointer-events-none">
                  <p className="font-body text-body-sm text-light-on-surface-variant px-6 text-center">
                    Koordinat kantor {mapBranch.name} belum ada. Pin hitam di tengah peta itu titik awalnya: seret pinnya (atau klik lokasi kantornya) untuk menunjuk kantor sebenarnya, lalu Simpan.
                  </p>
                </div>
              )}
            </MapView>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor="branch-radius-slider" className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant shrink-0 w-28">Radius Kantor</label>
            <input
              id="branch-radius-slider"
              type="range"
              min={10}
              max={1000}
              step={10}
              value={radiusDraft}
              onChange={(e) => setRadiusDraft(Number(e.target.value))}
              disabled={!mapBranch}
              className="flex-1 min-w-32 max-w-sm accent-[#111827] cursor-pointer disabled:cursor-not-allowed"
            />
            <span className="inline-flex items-center gap-1 shrink-0">
              <input
                aria-label="Radius kantor dalam meter, bisa diketik"
                type="number"
                min={10}
                max={5000}
                step={10}
                value={radiusDraft}
                disabled={!mapBranch}
                onChange={(e) => setRadiusDraft(Number(e.target.value))}
                onBlur={(e) => {
                  const n = Number(e.target.value);
                  setRadiusDraft(Number.isFinite(n) ? Math.min(5000, Math.max(10, Math.round(n))) : officeDefault);
                }}
                className="h-8 w-20 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm tabular-nums text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal disabled:opacity-60"
              />
              <span className="font-body text-body-sm text-light-on-surface-variant">m</span>
            </span>
            <button
              type="button"
              onClick={saveBranchRadius}
              disabled={!mapBranch || (!branchValid && !pendingPoint)}
              className="min-h-10 px-3 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-sm hover:bg-sidebar-hover disabled:opacity-60 cursor-pointer"
            >
              {pendingPoint ? 'Simpan Titik + Radius' : 'Simpan Radius'}
            </button>
            {pendingPoint && (
              <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant" role="status">
                Titik: {pendingPoint.latitude.toFixed(5)}, {pendingPoint.longitude.toFixed(5)} (belum tersimpan)
              </span>
            )}
            {radiusMsg && <span className="font-body text-body-sm text-light-on-surface-variant" role="status">{radiusMsg}</span>}
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Default global {officeDefault} m. Nilai slider menimpa default hanya untuk cabang terpilih; radius per outlet diatur di bagian Radius Kunjungan Outlet di bawah.
          </p>
        </section>

        <GlobalRadiusCard />
        <OutletRadiusSection />

        <section aria-label="Nama Area" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-2.5">
          <h2 className="font-headline text-headline-md text-light-on-surface">Nama Area (Klasifikasi Outlet)</h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Kode area berasal dari data outlet. Isi nama wilayah yang benar per kode — nama tampil di filter area halaman Outlets.
          </p>
          {areaRows.length === 0 && (
            <p className="font-body text-body-sm text-light-on-surface-variant">Belum ada area dari data outlet.</p>
          )}
          {areaRows.map((a) => (
            <div key={a.area} className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant w-24 shrink-0">{a.area} ({a.outlets})</span>
              <input
                aria-label={`Nama area ${a.area}`}
                value={areaDrafts[a.area] ?? a.name}
                onChange={(e) => setAreaDrafts((d) => ({ ...d, [a.area]: e.target.value }))}
                placeholder="Nama wilayah / area"
                className={`${inputCls} flex-1 min-w-52`}
              />
              <span className="font-label text-label-sm text-light-on-surface-variant">{a.named ? 'Sudah dinamai' : 'Belum dinamai'}</span>
              <button type="button" onClick={() => saveAreaName(a.area)} className="min-h-10 px-3 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm hover:bg-map-ground">
                Simpan Nama
              </button>
            </div>
          ))}
        </section>
        </>
      }
    />
  );
}
