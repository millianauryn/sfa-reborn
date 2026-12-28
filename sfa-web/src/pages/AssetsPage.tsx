import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatDate } from '../types';

interface AssetRow {
  id: number; name: string; type: string; category: string | null;
  outletName: string | null; salesman: string | null; status: string;
  photoUrl: string | null; createdAt: string;
}
interface AssetsResponse { assets: AssetRow[]; total: number }

const STATUS_LABEL: Record<string, string> = {
  gudang: 'Di Gudang', dipinjam: 'Dipinjam', di_outlet: 'Di Outlet', kembali: 'Kembali', rusak: 'Rusak',
};
const STATUSES = Object.keys(STATUS_LABEL);

export default function AssetsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('all');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const { data, isError, refetch } = useQuery<AssetsResponse>({
    queryKey: ['assets', statusFilter],
    queryFn: () => api.get(`/api/assets${statusFilter === 'all' ? '' : `?status=${statusFilter}`}`),
  });
  const assets = data?.assets ?? [];

  const createAsset = async () => {
    setCreateError(null);
    if (!name.trim()) return setCreateError('Nama aset wajib diisi.');
    setCreating(true);
    try {
      await api.post('/api/assets', { name: name.trim(), category: category.trim() || null });
      setName(''); setCategory('');
      queryClient.invalidateQueries({ queryKey: ['assets'] });
    } catch (e: any) {
      setCreateError(e?.message ?? 'Aset gagal dibuat.');
    } finally {
      setCreating(false);
    }
  };

  const setStatus = async (id: number, status: string) => {
    await api.patch(`/api/assets/${id}`, { status });
    queryClient.invalidateQueries({ queryKey: ['assets'] });
  };

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Aset & POSM"
        description="Custody display/POSM: gudang, dipinjam, di outlet, kembali, rusak"
      />
      {isError && <ErrorBanner message="Gagal memuat aset." onRetry={() => refetch()} />}

      <section aria-label="Tambah Aset" className="bg-pure-white border border-light-outline-variant rounded-md p-3 grid gap-2.5 grid-cols-1 sm:grid-cols-4 items-end">
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">Nama Aset</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Display rak A" className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">Kategori</span>
          <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="POSM / display (opsional)" className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal" />
        </label>
        <Select ariaLabel="Filter status" value={statusFilter} onChange={setStatusFilter} options={[
          { value: 'all', label: 'Semua Status' },
          ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
        ]} />
        <button type="button" onClick={createAsset} disabled={creating} className="h-8 px-3.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover disabled:opacity-60">
          {creating ? 'Menyimpan...' : 'Tambah Aset'}
        </button>
        {createError && <p className="font-body text-body-sm text-crimson-red sm:col-span-4">{createError}</p>}
      </section>

      <section aria-label="Daftar Aset" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <h2 className="font-headline text-headline-md text-light-on-surface">Daftar Aset ({assets.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Nama</th>
                <th className="py-2 px-2 font-label text-label-sm uppercase tracking-wider">Tipe</th>
                <th className="py-2 px-2 font-label text-label-sm uppercase tracking-wider">Status</th>
                <th className="py-2 px-2 font-label text-label-sm uppercase tracking-wider">Lokasi</th>
                <th className="py-2 px-2 font-label text-label-sm uppercase tracking-wider">Penanggung Jawab</th>
                <th className="py-2 pl-2 font-label text-label-sm uppercase tracking-wider text-right">Ubah Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {assets.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 pr-3 font-label text-label-lg text-light-on-surface">{a.name}</td>
                  <td className="py-2 px-2 font-mono text-mono-sm text-light-on-surface-variant">{a.type}{a.category ? ` • ${a.category}` : ''}</td>
                  <td className="py-2 px-2"><span className="font-label text-label-sm text-light-on-surface">{STATUS_LABEL[a.status] ?? a.status}</span></td>
                  <td className="py-2 px-2 font-body text-body-sm text-light-on-surface-variant">{a.outletName ?? '-'}</td>
                  <td className="py-2 px-2 font-body text-body-sm text-light-on-surface-variant">{a.salesman ?? '-'}</td>
                  <td className="py-2 pl-2 text-right">
                    <Select ariaLabel={`Ubah status ${a.name}`} value={a.status} onChange={(v) => setStatus(a.id, v)} options={STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
                  </td>
                </tr>
              ))}
              {assets.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">Belum ada aset pada filter ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
          Terakhir dibuat/diperbarui mengikuti urutan daftar. Foto aset tampil bila sales melampirkannya.
        </p>
        {assets.some((a) => a.photoUrl) && (
          <p className="font-body text-body-sm text-light-on-surface-variant">{formatDate(assets[0]?.createdAt ?? new Date().toISOString())}</p>
        )}
      </section>
    </main>
  );
}
