import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import MasterList, { type MasterRow } from './MasterList';
import Select from '../components/Select';
import { Map as MapView, MapControls, MapMarker, MarkerContent, MarkerPopup } from '../components/ui/map';
import { Icon } from '../components/Icon';
import { api } from '../api';
import { LIGHT_POI_STYLE } from '../lib/basemap';
import { formatIDR } from '../types';

interface BranchRow { id: number; name: string; code: string | null; latitude: number | null; longitude: number | null }
interface OutletRow { id: number; name: string; city: string | null; branchId: number | null; latitude: number | null; longitude: number | null; openHour?: string | null; closeHour?: string | null }

const FALLBACK_POINT = { latitude: -3.3186, longitude: 114.5944 };
const inputCls = 'h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal bg-pure-white';

function validCoords(lat: number | null | undefined, lng: number | null | undefined): lat is number {
  return lat != null && lng != null && Math.abs(Number(lat)) > 0.0001 && Math.abs(Number(lng)) > 0.0001;
}

export default function OutletsPage() {
  const queryClient = useQueryClient();
  const [branchId, setBranchId] = useState('');
  const [area, setArea] = useState('');
  const { data: branchesData } = useQuery<{ branches: BranchRow[]; regions: Array<{ id: number; name: string }> }>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const branches = branchesData?.branches ?? [];
  const regions = branchesData?.regions ?? [];
  const { data: areasData } = useQuery<{ areas: Array<{ area: string; name: string; named: boolean; outlets: number }> }>({
    queryKey: ['outlets-areas'],
    queryFn: () => api.get('/api/outlets/areas'),
    staleTime: 600_000,
  });
  const areas = areasData?.areas ?? [];

  // Location assignment: move an existing outlet's pin, or pin a new outlet.
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [pickerQ, setPickerQ] = useState('');
  const [selectedOutletId, setSelectedOutletId] = useState('');
  const pickerParams = new URLSearchParams({ limit: '100' });
  if (branchId) pickerParams.set('branch_id', branchId);
  if (pickerQ.trim()) pickerParams.set('q', pickerQ.trim());
  const { data: pickerData } = useQuery<{ outlets: OutletRow[] }>({
    queryKey: ['outlets-picker', branchId, pickerQ],
    queryFn: () => api.get(`/api/outlets?${pickerParams.toString()}`),
    staleTime: 60_000,
  });
  const pickerOutlets = pickerData?.outlets ?? [];

  const [name, setName] = useState('');
  const [owner, setOwner] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [newBranchId, setNewBranchId] = useState('');
  const [nbName, setNbName] = useState('');
  const [nbCode, setNbCode] = useState('');
  const [nbRegion, setNbRegion] = useState('');

  const [latStr, setLatStr] = useState('');
  const [lngStr, setLngStr] = useState('');
  const [openHour, setOpenHour] = useState('');
  const [closeHour, setCloseHour] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mapRef = useRef<any>(null);

  const selectedOutlet = pickerOutlets.find((o) => String(o.id) === selectedOutletId)
    ?? (pickerData?.outlets ?? []).find((o) => String(o.id) === selectedOutletId);
  useEffect(() => {
    if (mode !== 'existing' || !selectedOutlet) return;
    setLatStr(validCoords(selectedOutlet.latitude, selectedOutlet.longitude) ? String(selectedOutlet.latitude) : '');
    setLngStr(validCoords(selectedOutlet.latitude, selectedOutlet.longitude) ? String(selectedOutlet.longitude) : '');
    setOpenHour(selectedOutlet.openHour ?? '');
    setCloseHour(selectedOutlet.closeHour ?? '');
    setMsg(null); setError(null);
  }, [selectedOutletId, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Recenter the (persistent) map on the newly picked outlet; the marker syncs
  // to the same coords via its own effect. Remounting via key instead raced
  // the lat/lng state update and stranded the pin off-screen.
  useEffect(() => {
    if (mode !== 'existing') return;
    const target = selectedOutlet && validCoords(selectedOutlet.latitude, selectedOutlet.longitude)
      ? { center: [selectedOutlet.longitude!, selectedOutlet.latitude!] as [number, number], zoom: 16 }
      : null;
    if (!target) return;
    const jump = () => mapRef.current?.jumpTo(target);
    jump();
    const t = setTimeout(jump, 600); // map instance may not be ready on first pick
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedOutletId, mode]);

  const parsedLat = Number(latStr);
  const parsedLng = Number(lngStr);
  const pinValid = validCoords(parsedLat, parsedLng) && latStr.trim() !== '' && lngStr.trim() !== '';
  const pinPoint = pinValid ? { latitude: parsedLat, longitude: parsedLng } : FALLBACK_POINT;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handler = (e: any) => {
      if (!e?.lngLat) return;
      setLatStr(e.lngLat.lat.toFixed(6));
      setLngStr(e.lngLat.lng.toFixed(6));
      setMsg(null);
    };
    map.on('click', handler);
    return () => { map.off('click', handler); };
  }, [mode, selectedOutletId]);

  const invalidateOutlets = () => {
    queryClient.invalidateQueries({ queryKey: ['outlets'] });
    queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? '').startsWith('outlets-') });
    queryClient.invalidateQueries({ queryKey: ['master-data'] });
  };

  const saveExistingLocation = async () => {
    setMsg(null); setError(null);
    if (!selectedOutletId) return setError('Pilih outlet dulu.');
    if (!pinValid) return setError('Titik lokasi belum valid: klik peta atau seret pin outletnya.');
    setBusy(true);
    try {
      const body: Record<string, unknown> = { latitude: parsedLat, longitude: parsedLng };
      if (mode === 'existing') {
        body.openHour = openHour.trim() || null;
        body.closeHour = closeHour.trim() || null;
      }
      await api.patch(`/api/outlets/${selectedOutletId}`, body);
      setMsg('Lokasi outlet tersimpan.');
      invalidateOutlets();
    } catch (e: any) {
      setError(e?.message ?? 'Lokasi gagal disimpan.');
    } finally { setBusy(false); }
  };

  const saveNewOutlet = async () => {
    setMsg(null); setError(null);
    if (!name.trim()) return setError('Nama outlet wajib diisi.');
    if (!pinValid) return setError('Titik lokasi belum valid: klik peta atau seret pinnya ke lokasi outlet.');
    setBusy(true);
    try {
      let branchForOutlet: number | null = newBranchId && newBranchId !== '__new' ? Number(newBranchId) : null;
      if (newBranchId === '__new') {
        if (!nbName.trim()) return setError('Nama cabang baru wajib diisi.');
        const res = await api.post<{ id: number }>('/api/master-data/branches', {
          name: nbName.trim(), code: nbCode.trim() || null,
          regionId: nbRegion ? Number(nbRegion) : null, isActive: 1,
        });
        branchForOutlet = res.id;
        setNewBranchId(String(res.id));
      }
      await api.post('/api/outlets', {
        name: name.trim(), ownerName: owner.trim() || null, phone: phone.trim() || null,
        address: address.trim() || null, city: city.trim() || null,
        branchId: branchForOutlet, latitude: parsedLat, longitude: parsedLng,
        openHour: openHour.trim() || null, closeHour: closeHour.trim() || null,
      });
      setMsg('Outlet baru tersimpan.');
      setName(''); setOwner(''); setPhone(''); setAddress(''); setCity(''); setOpenHour(''); setCloseHour('');
      invalidateOutlets();
    } catch (e: any) {
      setError(e?.message ?? 'Outlet gagal disimpan.');
    } finally { setBusy(false); }
  };

  const params = new URLSearchParams();
  if (branchId) params.set('branch_id', branchId);
  if (area) params.set('city', area);
  const qs = params.toString();

  return (
    <MasterList
      title="Outlets"
      description="Toko terdaftar dengan lokasi GPS dan limit kredit (klasifikasi cabang dan area)"
      icon="storefront"
      endpoint={qs ? `/api/outlets?${qs}` : '/api/outlets'}
      dataKey={`outlets-${branchId || 'all'}-${area || 'all'}`}
      addLabel="Registrasi outlet baru"
      filter={
        <div className="flex flex-col gap-2 w-56">
          <Select
            ariaLabel="Filter cabang"
            value={branchId}
            onChange={setBranchId}
            options={[
              { value: '', label: 'Semua Cabang' },
              ...branches.map((b) => ({ value: String(b.id), label: b.code ? `${b.code} • ${b.name}` : b.name })),
            ]}
          />
          <Select
            ariaLabel="Filter area"
            value={area}
            onChange={setArea}
            options={[
              { value: '', label: 'Semua Area' },
              ...areas.map((a) => ({ value: a.area, label: `${a.name}${a.name !== a.area ? ` (${a.area})` : ''} (${a.outlets})` })),
            ]}
          />
        </div>
      }
      aboveList={
        <section aria-label="Lokasi Outlet di Peta" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-headline text-headline-md text-light-on-surface mr-auto">Lokasi Outlet di Peta</h2>
            <div className="flex gap-1" role="group" aria-label="Mode lokasi outlet">
              <button type="button" onClick={() => setMode('existing')} aria-pressed={mode === 'existing'}
                className={`min-h-10 px-3 rounded-full border font-label text-label-sm cursor-pointer ${mode === 'existing' ? 'bg-obsidian-charcoal text-on-obsidian-charcoal border-obsidian-charcoal' : 'border-light-outline-variant bg-pure-white text-light-on-surface hover:bg-map-ground'}`}>
                Geser Lokasi Outlet
              </button>
              <button type="button" onClick={() => setMode('new')} aria-pressed={mode === 'new'}
                className={`min-h-10 px-3 rounded-full border font-label text-label-sm cursor-pointer ${mode === 'new' ? 'bg-obsidian-charcoal text-on-obsidian-charcoal border-obsidian-charcoal' : 'border-light-outline-variant bg-pure-white text-light-on-surface hover:bg-map-ground'}`}>
                Outlet Baru
              </button>
            </div>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Klik di peta atau seret pin untuk menunjuk lokasi outletnya, lalu simpan. Koordinat juga bisa diketik manual.
          </p>

          {mode === 'existing' ? (
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Outlet</span>
              <Select
                ariaLabel="Pilih outlet"
                value={selectedOutletId}
                onChange={setSelectedOutletId}
                onSearchChange={setPickerQ}
                placeholder="Ketik untuk mencari outlet..."
                options={pickerOutlets.map((o) => ({
                  value: String(o.id),
                  label: o.name,
                  hint: validCoords(o.latitude, o.longitude) ? `${Number(o.latitude).toFixed(4)}, ${Number(o.longitude).toFixed(4)}` : 'belum ada titik',
                }))}
              />
            </div>
          ) : (
            <>
              <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Nama Outlet *</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Toko Sumber Rejeki" className={inputCls} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Pemilik</span>
                  <input value={owner} onChange={(e) => setOwner(e.target.value)} className={inputCls} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Telepon</span>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Alamat</span>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Area (kode kota)</span>
                  <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="01" className={inputCls} />
                </label>
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Cabang</span>
                  <Select
                    ariaLabel="Cabang outlet baru"
                    value={newBranchId}
                    onChange={setNewBranchId}
                    placeholder="Pilih cabang..."
                    options={[
                      ...branches.map((b) => ({ value: String(b.id), label: b.code ? `${b.code} • ${b.name}` : b.name })),
                      { value: '__new', label: '+ Buat Cabang Baru...' },
                    ]}
                  />
                </div>
              </div>
              {newBranchId === '__new' && (
                <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-3 rounded-md border border-light-outline-variant bg-map-ground p-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">Nama Cabang Baru *</span>
                    <input value={nbName} onChange={(e) => setNbName(e.target.value)} placeholder="PT. Cabang Baru" className={inputCls} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">Kode</span>
                    <input value={nbCode} onChange={(e) => setNbCode(e.target.value)} placeholder="BJM" className={inputCls} />
                  </label>
                  <div className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">Region</span>
                    <Select ariaLabel="Region cabang baru" value={nbRegion} onChange={setNbRegion} options={[
                      { value: '', label: 'Tanpa region' },
                      ...regions.map((r) => ({ value: String(r.id), label: r.name })),
                    ]} />
                  </div>
                </div>
              )}
            </>
          )}

          <div className="relative rounded-md overflow-hidden border border-light-outline-variant" style={{ height: 320 }}>
            <MapView
              ref={mapRef}
              center={[pinPoint.longitude, pinPoint.latitude]}
              zoom={pinValid ? 16 : 13}
              minZoom={3}
              maxZoom={19}
              theme="light"
              styles={{ light: LIGHT_POI_STYLE }}
              className="absolute inset-0"
              scrollZoom
            >
              <MapControls position="bottom-right" showZoom showCompass showLocate showFullscreen />
              <MapMarker
                longitude={pinPoint.longitude}
                latitude={pinPoint.latitude}
                draggable
                onDrag={({ lng, lat }) => { setLatStr(lat.toFixed(6)); setLngStr(lng.toFixed(6)); setMsg(null); }}
                onDragEnd={() => setMsg(null)}
              >
                <MarkerContent>
                  <div style={{ width: 30, height: 30, borderRadius: '50%', backgroundColor: '#111827', border: '2.5px solid white', boxShadow: '0 3px 8px rgba(17,24,39,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                    <Icon name="storefront" size={16} />
                  </div>
                </MarkerContent>
                <MarkerPopup closeButton>
                  <div style={{ fontFamily: 'Inter, sans-serif' }}>
                    <strong>{mode === 'existing' ? (selectedOutlet?.name ?? 'Outlet belum dipilih') : (name.trim() || 'Outlet baru')}</strong><br />
                    {pinPoint.latitude.toFixed(6)}, {pinPoint.longitude.toFixed(6)}
                    {!pinValid ? <><br />Seret pin ini (atau klik peta) ke lokasi outlet sebenarnya.</> : null}
                  </div>
                </MarkerPopup>
              </MapMarker>
            </MapView>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Latitude</span>
              <input value={latStr} onChange={(e) => setLatStr(e.target.value)} inputMode="decimal" placeholder="-3.3186" className={`${inputCls} w-36`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Longitude</span>
              <input value={lngStr} onChange={(e) => setLngStr(e.target.value)} inputMode="decimal" placeholder="114.5944" className={`${inputCls} w-36`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Jam Buka</span>
              <input type="time" value={openHour} onChange={(e) => setOpenHour(e.target.value)} className={`${inputCls} w-32`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Jam Tutup</span>
              <input type="time" value={closeHour} onChange={(e) => setCloseHour(e.target.value)} className={`${inputCls} w-32`} />
            </label>
            <button
              type="button"
              onClick={mode === 'existing' ? saveExistingLocation : saveNewOutlet}
              disabled={busy}
              className="min-h-10 px-3.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-sm hover:bg-sidebar-hover disabled:opacity-60 cursor-pointer self-end"
            >
              {busy ? 'Menyimpan...' : mode === 'existing' ? 'Simpan Lokasi Outlet' : 'Simpan Outlet Baru'}
            </button>
            {msg && <span className="font-body text-body-sm text-on-gps-verified" role="status">{msg}</span>}
            {error && <span className="font-body text-body-sm text-crimson-red" role="alert">{error}</span>}
          </div>
        </section>
      }
      toRows={(data): MasterRow[] =>
        (data.outlets ?? []).map((o: any) => ({
          id: o.id,
          title: o.name,
          subtitle: `${o.address ?? o.city ?? '-'} • ${Number(o.latitude).toFixed(4)}, ${Number(o.longitude).toFixed(4)}`,
          badge: o.creditLimit ? `Limit ${formatIDR(o.creditLimit)}` : undefined,
          chip: o.phone ?? undefined,
        }))}
    />
  );
}
