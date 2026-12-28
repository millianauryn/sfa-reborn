import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import MasterList, { type MasterRow } from './MasterList';
import Select from '../components/Select';
import { api } from '../api';

interface RegionRow { id: number; name: string }
interface MasterResponse { regions: RegionRow[]; branches: any[] }

export default function TerritoriesPage() {
  const queryClient = useQueryClient();
  const { data: master } = useQuery<MasterResponse>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const regions = master?.regions ?? [];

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
      }
    />
  );
}
