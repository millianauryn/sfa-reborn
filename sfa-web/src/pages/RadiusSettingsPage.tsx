import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner } from '../components/Feedback';
import { Map as MapView, MapControls, MapGeoJSON, MapMarker, MarkerContent, MarkerPopup } from '../components/ui/map';
import { Icon } from '../components/Icon';
import { api } from '../api';
import { LIGHT_POI_STYLE } from '../lib/basemap';
import type { MasterData } from '../types';

interface BranchRow { id: number; name: string; code: string | null; city: string | null; latitude: number | null; longitude: number | null; radiusM: number | null }
interface OutletRow { id: number; name: string; address: string | null; city: string | null; externalCode: string | null; latitude: number | null; longitude: number | null; radiusM: number | null; branchId: number | null }
interface OutletsResponse { outlets: OutletRow[]; total: number }
interface SettingsResponse { outletRadiusDefault: number; officeRadiusDefault: number }

const validCoords = (lat: number | null | undefined, lng: number | null | undefined) =>
  lat != null && lng != null && Math.abs(lat) > 0.0001 && Math.abs(lng) > 0.0001;

function circleRing(lng: number, lat: number, radiusM: number, steps = 40): [number, number][] {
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

const inputCls = 'h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal';
const saveBtnCls = 'min-h-10 px-3 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-sm hover:bg-sidebar-hover disabled:opacity-60 cursor-pointer';

export default function RadiusSettingsPage() {
  const queryClient = useQueryClient();
  const [branchId, setBranchId] = useState('');
  const [search, setSearch] = useState('');
  const [selectedOutletId, setSelectedOutletId] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const { data: master } = useQuery<MasterData>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const branches: BranchRow[] = (master?.branches ?? []) as unknown as BranchRow[];
  const branch: BranchRow | undefined = branches.find((b) => String(b.id) === branchId);

  const { data: settings } = useQuery<SettingsResponse>({
    queryKey: ['settings'],
    queryFn: () => api.get('/api/settings'),
    staleTime: 60_000,
  });
  const outletDefault = settings?.outletRadiusDefault ?? 100;
  const officeDefault = settings?.officeRadiusDefault ?? 200;

  const [defaultOutletRadius, setDefaultOutletRadius] = useState('100');
  const [defaultOfficeRadius, setDefaultOfficeRadius] = useState('200');
  const [branchLat, setBranchLat] = useState('');
  const [branchLng, setBranchLng] = useState('');
  const [branchRadius, setBranchRadius] = useState('');
  const [outletRadiusDrafts, setOutletRadiusDrafts] = useState<Record<number, string>>({});

  useEffect(() => { if (settings) { setDefaultOutletRadius(String(settings.outletRadiusDefault)); setDefaultOfficeRadius(String(settings.officeRadiusDefault)); } }, [settings]);
  useEffect(() => {
    setBranchLat(branch?.latitude != null ? String(branch.latitude) : '');
    setBranchLng(branch?.longitude != null ? String(branch.longitude) : '');
    setBranchRadius(branch?.radiusM != null ? String(branch.radiusM) : '');
    setSelectedOutletId(null);
    setOutletRadiusDrafts({});
  }, [branchId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Outlets load only after a branch is picked (never render all outlets).
  const outletParams = useMemo(() => {
    const p = new URLSearchParams();
    if (branchId) p.set('branch_id', branchId);
    if (search.trim()) p.set('q', search.trim());
    p.set('limit', '200');
    return p.toString();
  }, [branchId, search]);
  const { data: outletsData, isError: outletsError, refetch: refetchOutlets } = useQuery<OutletsResponse>({
    queryKey: ['outlets-radius', branchId, search, outletDefault],
    queryFn: () => api.get(`/api/outlets?${outletParams}`),
    enabled: branchId !== '',
    staleTime: 60_000,
  });
  const outlets = outletsData?.outlets ?? [];
  const drawable = outlets.filter((o) => validCoords(o.latitude, o.longitude));
  const skippedCount = outlets.length - drawable.length;
  const selectedOutlet = outlets.find((o) => o.id === selectedOutletId) ?? drawable[0] ?? null;

  const parseRadius = (v: string): number | null => {
    const n = Number(v.replace(/[^0-9]/g, ''));
    return Number.isFinite(n) && n >= 10 && n <= 5000 ? Math.round(n) : null;
  };

  const officeRadius = branch?.radiusM ?? officeDefault;
  // Live preview: an unsaved slider/input value drives the circle immediately.
  const branchRadiusDraft = branchRadius.trim() === '' ? null : parseRadius(branchRadius);
  const officeRadiusPreview = branchId && branchRadiusDraft != null ? branchRadiusDraft : officeRadius;
  const officeValid = branch != null && validCoords(branch.latitude, branch.longitude);
  // Dragged/typed office point previews in place of the saved coords.
  const draftLat = Number(branchLat.replace(',', '.'));
  const draftLng = Number(branchLng.replace(',', '.'));
  const draftPointValid = Number.isFinite(draftLat) && Number.isFinite(draftLng)
    && Math.abs(draftLat) > 0.0001 && Math.abs(draftLng) > 0.0001
    && Math.abs(draftLat) <= 90 && Math.abs(draftLng) <= 180;
  const officePoint = draftPointValid
    ? { latitude: draftLat, longitude: draftLng }
    : officeValid ? { latitude: branch!.latitude!, longitude: branch!.longitude! } : null;
  const center: [number, number] = useMemo(() => {
    if (selectedOutlet && validCoords(selectedOutlet.latitude, selectedOutlet.longitude)) {
      return [selectedOutlet.longitude!, selectedOutlet.latitude!];
    }
    if (officeValid) return [branch.longitude!, branch.latitude!];
    if (drawable[0]) return [drawable[0].longitude!, drawable[0].latitude!];
    return [114.5944, -3.3186];
  }, [selectedOutlet, officeValid, branch, drawable]);

  const circles = useMemo(() => {
    const feats: Array<{ type: 'Feature'; geometry: { type: 'Polygon'; coordinates: [number, number][][] }; properties: Record<string, unknown> }> = [];
    if (officePoint) {
      feats.push({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [circleRing(officePoint.longitude, officePoint.latitude, officeRadiusPreview)] },
        properties: { kind: 'office' },
      });
    }
    for (const o of drawable.slice(0, 300)) {
      const r = o.radiusM ?? outletDefault;
      feats.push({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [circleRing(o.longitude!, o.latitude!, r)] },
        properties: { kind: o.id === selectedOutlet?.id ? 'selected' : 'outlet' },
      });
    }
    return { type: 'FeatureCollection' as const, features: feats };
  }, [officePoint, officeRadiusPreview, drawable, outletDefault, selectedOutlet]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setErr(null); setMsg(null);
    try {
      await fn();
      setMsg(ok);
      queryClient.invalidateQueries({ queryKey: ['outlets-radius'] });
      queryClient.invalidateQueries({ queryKey: ['master-data'] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    } catch (e: any) {
      setErr(e?.message ?? 'Gagal menyimpan.');
    }
  };

  const saveDefaults = () => {
    const o = parseRadius(defaultOutletRadius);
    const f = parseRadius(defaultOfficeRadius);
    if (o == null || f == null) return setErr('Radius harus angka 10 sampai 5000 meter.');
    void run(() => api.post('/api/settings', { outletRadiusDefault: o, officeRadiusDefault: f }), 'Radius default tersimpan.');
  };

  const saveBranch = () => {
    if (!branch) return;
    const lat = Number(branchLat.replace(',', '.'));
    const lng = Number(branchLng.replace(',', '.'));
    const radius = branchRadius.trim() === '' ? null : parseRadius(branchRadius);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      return setErr('Koordinat kantor tidak valid.');
    }
    if (branchRadius.trim() !== '' && radius == null) return setErr('Radius kantor harus 10 sampai 5000 meter, atau kosongkan untuk default.');
    void run(() => api.patch(`/api/master-data/branches/${branch.id}`, { latitude: lat, longitude: lng, radiusM: radius }), 'Radius kantor tersimpan.');
  };

  const saveOutlet = (o: OutletRow) => {
    const draft = outletRadiusDrafts[o.id] ?? (o.radiusM != null ? String(o.radiusM) : '');
    const radius = draft.trim() === '' ? null : parseRadius(draft);
    if (draft.trim() !== '' && radius == null) return setErr('Radius outlet harus 10 sampai 5000 meter, atau kosongkan untuk default.');
    void run(() => api.patch(`/api/outlets/${o.id}`, { radiusM: radius }), `Radius ${o.name} tersimpan.`);
  };

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4 min-w-0">
      <PageHeader
        title="Radius Geofence"
        description="Atur radius kantor (200 m) dan radius kunjungan outlet (100 m). Time travel mulai terhitung setelah keluar radius kantor."
      />
      {outletsError && <ErrorBanner message="Gagal memuat outlet." onRetry={() => refetchOutlets()} />}
      {msg && <p className="font-body text-body-sm text-on-gps-verified" role="status">{msg}</p>}
      {err && <p className="font-body text-body-sm text-crimson-red" role="alert">{err}</p>}

      <section aria-label="Filter Cabang" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-2.5">
        <div className="grid gap-2.5 grid-cols-1 lg:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Cabang</span>
            <Select
              ariaLabel="Pilih cabang"
              value={branchId}
              onChange={setBranchId}
              options={[
                { value: '', label: 'Pilih Cabang dulu' },
                ...branches.map((b) => ({ value: String(b.id), label: b.code ? `${b.code} • ${b.name}` : b.name })),
              ]}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Cari Outlet</span>
            <input
              aria-label="Cari outlet"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nama / alamat / kode outlet..."
              disabled={!branchId}
              className={`${inputCls} disabled:opacity-50`}
            />
          </label>
          <p className="font-body text-body-sm text-light-on-surface-variant self-end">
            {branchId
              ? `Menampilkan ${drawable.length} outlet berkordinat dari ${outletsData?.total ?? outlets.length} di cabang ini (maks. 300 lingkaran).`
              : 'Outlet hanya dimuat setelah cabang dipilih, agar peta tidak me-render semua outlet sekaligus.'}
            {skippedCount > 0 ? ` ${skippedCount} outlet tanpa koordinat valid tidak digambar.` : ''}
          </p>
        </div>
      </section>

      <div className="flex flex-col xl:flex-row items-start gap-4 min-w-0">
        <section aria-label="Peta Radius" className="flex-1 w-full min-w-0 relative bg-pure-white border border-light-outline-variant rounded-md overflow-hidden" style={{ height: '62vh' }}>
          <MapView
            key={`${branchId}-${selectedOutlet?.id ?? 'none'}`}
            center={center}
            zoom={officeValid || drawable.length > 0 ? 14 : 11}
            minZoom={3}
            maxZoom={19}
            theme="light"
            styles={{ light: LIGHT_POI_STYLE }}
            className="absolute inset-0"
            scrollZoom
          >
            <MapControls position="bottom-right" showZoom showCompass showLocate showFullscreen />
            {circles.features.length > 0 && (
              <MapGeoJSON
                id="radius-circles"
                data={circles as any}
                fillPaint={{
                  'fill-color': ['match', ['get', 'kind'], 'office', '#111827', 'selected', '#D97706', '#16A34A'],
                  'fill-opacity': 0.12,
                } as any}
                linePaint={{
                  'line-color': ['match', ['get', 'kind'], 'office', '#111827', 'selected', '#D97706', '#16A34A'],
                  'line-width': 1.5,
                } as any}
              />
            )}
            {officePoint && (
              <MapMarker
                longitude={officePoint.longitude}
                latitude={officePoint.latitude}
                draggable
                onDragEnd={({ lng, lat }) => { setBranchLat(lat.toFixed(6)); setBranchLng(lng.toFixed(6)); }}
              >
                <MarkerContent>
                  <div style={{ width: 30, height: 30, borderRadius: '50%', backgroundColor: '#111827', border: '2.5px solid white', boxShadow: '0 3px 8px rgba(17,24,39,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                    <Icon name="domain" size={16} />
                  </div>
                </MarkerContent>
                <MarkerPopup closeButton>
                  <div style={{ fontFamily: 'Inter, sans-serif' }}>
                    <strong>Kantor {branch!.name}</strong><br />
                    Radius kantor: {officeRadius} m
                    {branch!.radiusM == null ? ' (default global)' : ' (khusus cabang ini)'}<br />
                    Time travel dihitung setelah keluar radius ini.
                  </div>
                </MarkerPopup>
              </MapMarker>
            )}
            {selectedOutlet && validCoords(selectedOutlet.latitude, selectedOutlet.longitude) && (
              <MapMarker longitude={selectedOutlet.longitude!} latitude={selectedOutlet.latitude!}>
                <MarkerContent>
                  <div style={{ width: 30, height: 30, borderRadius: '50%', backgroundColor: '#16A34A', border: '2.5px solid white', boxShadow: '0 3px 8px rgba(17,24,39,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                    <Icon name="storefront" size={16} />
                  </div>
                </MarkerContent>
                <MarkerPopup closeButton>
                  <div style={{ fontFamily: 'Inter, sans-serif' }}>
                    <strong>{selectedOutlet.name}</strong><br />
                    Radius kunjungan: {selectedOutlet.radiusM ?? outletDefault} m
                    {selectedOutlet.radiusM == null ? ' (default global)' : ' (khusus outlet ini)'}<br />
                    {selectedOutlet.address ?? ''}{selectedOutlet.city ? `, ${selectedOutlet.city}` : ''}
                  </div>
                </MarkerPopup>
              </MapMarker>
            )}
            {!branchId && (
              <div className="absolute inset-0 flex items-center justify-center bg-pure-white/70">
                <p className="font-body text-body-sm text-light-on-surface-variant px-6 text-center">Pilih cabang dulu untuk menggambar radius kantor dan outletnya.</p>
              </div>
            )}
          </MapView>
        </section>

        <div className="w-full xl:w-80 shrink-0 flex flex-col gap-4">
          <section aria-label="Radius Default Global" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-2.5">
            <h2 className="font-headline text-headline-md text-light-on-surface">Default Global</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Radius Outlet (m)</span>
                <input aria-label="Radius outlet default" inputMode="numeric" value={defaultOutletRadius} onChange={(e) => setDefaultOutletRadius(e.target.value)} className={inputCls} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Radius Kantor (m)</span>
                <input aria-label="Radius kantor default" inputMode="numeric" value={defaultOfficeRadius} onChange={(e) => setDefaultOfficeRadius(e.target.value)} className={inputCls} />
              </label>
            </div>
            <button type="button" onClick={saveDefaults} className={`${saveBtnCls} self-start`}>Simpan Default</button>
            <p className="font-body text-body-sm text-light-on-surface-variant">Berlaku untuk outlet/cabang tanpa radius khusus.</p>
          </section>

          <section aria-label="Radius Kantor Cabang" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-2.5">
            <h2 className="font-headline text-headline-md text-light-on-surface">Kantor Cabang</h2>
            {!branch ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">Pilih cabang dulu.</p>
            ) : (
              <>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {branch.name} — radius efektif {branch.radiusM ?? officeDefault} m{branch.radiusM == null ? ' (default global)' : ''}
                  {!officeValid ? ' Koordinat kantor belum valid, time travel tidak bisa dihitung dari radius kantor.' : ''}
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">Latitude Kantor</span>
                    <input aria-label="Latitude kantor" inputMode="decimal" value={branchLat} onChange={(e) => setBranchLat(e.target.value)} placeholder="-3.3186" className={inputCls} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">Longitude Kantor</span>
                    <input aria-label="Longitude kantor" inputMode="decimal" value={branchLng} onChange={(e) => setBranchLng(e.target.value)} placeholder="114.5944" className={inputCls} />
                  </label>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Radius Kantor Cabang (m, kosong = default {officeDefault})</span>
                  <div className="flex items-center gap-2">
                    <input
                      aria-label="Slider radius kantor cabang"
                      type="range"
                      min={10}
                      max={1000}
                      step={10}
                      value={officeRadiusPreview}
                      onChange={(e) => setBranchRadius(e.target.value)}
                      className="flex-1 min-w-24 accent-[#111827] cursor-pointer"
                    />
                    <input
                      aria-label="Radius kantor cabang dalam meter, bisa diketik"
                      type="number"
                      min={10}
                      max={5000}
                      step={10}
                      value={branchRadius}
                      onChange={(e) => setBranchRadius(e.target.value)}
                      onBlur={(e) => { if (e.target.value.trim() !== '' && parseRadius(e.target.value) == null) setBranchRadius(String(officeDefault)); }}
                      placeholder={String(officeDefault)}
                      className={`${inputCls} w-20 text-right`}
                    />
                    <span className="font-body text-body-sm text-light-on-surface-variant">m</span>
                  </div>
                  <span className="font-body text-body-sm tabular-nums text-light-on-surface-variant">Preview: {officeRadiusPreview} m (belum tersimpan)</span>
                </div>
                <button type="button" onClick={saveBranch} className={`${saveBtnCls} self-start`}>Simpan Kantor</button>
              </>
            )}
          </section>
        </div>
      </div>

      <section aria-label="Daftar Outlet Cabang" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-2">
        <h2 className="font-headline text-headline-md text-light-on-surface">Outlet Cabang Terpilih</h2>
        {!branchId && <p className="font-body text-body-sm text-light-on-surface-variant">Pilih cabang dulu — outlet tidak dimuat sebelum itu.</p>}
        {branchId && outlets.length === 0 && (
          <p className="font-body text-body-sm text-light-on-surface-variant">Tidak ada outlet yang cocok di cabang ini.</p>
        )}
        {outlets.map((o) => (
          <div key={o.id} className={`flex flex-wrap items-center gap-2 rounded-DEFAULT border px-2.5 py-1.5 ${o.id === selectedOutlet?.id ? 'border-obsidian-charcoal bg-map-ground' : 'border-light-outline-variant'}`}>
            <button
              type="button"
              onClick={() => setSelectedOutletId(o.id)}
              aria-label={`Pilih outlet ${o.name} di peta`}
              className="flex-1 min-w-40 text-left cursor-pointer"
            >
              <span className="block font-label text-label-md text-light-on-surface truncate">{o.name}</span>
              <span className="block font-body text-body-sm text-light-on-surface-variant truncate">
                {o.externalCode ?? '-'} • {o.city ?? '-'} • efektif {o.radiusM ?? outletDefault} m{o.radiusM == null ? ' (default)' : ''}
              </span>
            </button>
            <input
              aria-label={`Radius outlet ${o.name}`}
              inputMode="numeric"
              value={outletRadiusDrafts[o.id] ?? (o.radiusM != null ? String(o.radiusM) : '')}
              onChange={(e) => setOutletRadiusDrafts((d) => ({ ...d, [o.id]: e.target.value }))}
              placeholder={String(outletDefault)}
              className={`${inputCls} w-20`}
            />
            <span className="font-label text-label-sm text-light-on-surface-variant">m</span>
            <button type="button" onClick={() => saveOutlet(o)} className="min-h-10 px-3 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm hover:bg-map-ground cursor-pointer">
              Simpan
            </button>
          </div>
        ))}
        {branchId && (outletsData?.total ?? 0) > outlets.length && (
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Menampilkan {outlets.length} dari {outletsData?.total} outlet (batas 200). Persempit dengan pencarian.
          </p>
        )}
      </section>
    </main>
  );
}
