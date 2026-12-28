import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatIDR, localDateISO } from '../types';

interface TargetRow { id: number; period: string; salesman: string; branchId: number; targetAmount: number }
interface BranchRow { id: number; name: string }

export default function TargetsPage() {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(localDateISO().slice(0, 7));
  const [salesman, setSalesman] = useState('');
  const [branchId, setBranchId] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: branchesData } = useQuery<{ branches: BranchRow[] }>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 300_000,
  });
  const branches = branchesData?.branches ?? [];

  const { data, isError, refetch } = useQuery<{ targets: TargetRow[] }>({
    queryKey: ['targets', period],
    queryFn: () => api.get(`/api/targets?period=${period}`),
  });
  const targets = data?.targets ?? [];
  const branchName = (id: number) => (id === 0 ? 'Semua cabang' : (branches.find((b) => b.id === id)?.name ?? `Cabang #${id}`));

  const save = async () => {
    setError(null);
    const parsed = Number(amount.replace(/[^0-9]/g, ''));
    if (!(parsed > 0)) return setError('Nominal target harus lebih dari 0.');
    setSaving(true);
    try {
      await api.post('/api/targets', {
        period,
        salesman: salesman.trim(),
        branchId: branchId ? Number(branchId) : 0,
        targetAmount: parsed,
      });
      setAmount('');
      queryClient.invalidateQueries({ queryKey: ['targets', period] });
      queryClient.invalidateQueries({ queryKey: ['forecast', period] });
      queryClient.invalidateQueries({ queryKey: ['target-achievement'] });
    } catch (e: any) {
      setError(e?.message ?? 'Target gagal disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: number) => {
    await api.delete(`/api/targets/${id}`);
    queryClient.invalidateQueries({ queryKey: ['targets', period] });
  };

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Target Bulanan"
        description="Target rupiah per salesman/cabang per bulan (salesman kosong = level cabang)"
      />
      {isError && <ErrorBanner message="Gagal memuat target." onRetry={() => refetch()} />}

      <section aria-label="Form Target" className="bg-pure-white border border-light-outline-variant rounded-md p-3 grid gap-2.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 items-end">
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">Periode</span>
          <input type="month" value={period} onChange={(e) => setPeriod(e.target.value || localDateISO().slice(0, 7))} className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-mono text-mono-md tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">Salesman (username, kosong = cabang)</span>
          <input value={salesman} onChange={(e) => setSalesman(e.target.value)} placeholder="sales1" className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal" />
        </label>
        <Select ariaLabel="Cabang" value={branchId} onChange={setBranchId} options={[
          { value: '', label: 'Semua cabang' },
          ...branches.map((b) => ({ value: String(b.id), label: b.name })),
        ]} placeholder="Cabang" />
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">Target (Rp)</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" placeholder="50.000.000" className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal" />
        </label>
        <button type="button" onClick={save} disabled={saving} className="h-8 px-3.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover disabled:opacity-60">
          {saving ? 'Menyimpan...' : 'Simpan Target'}
        </button>
        {error && <p className="font-body text-body-sm text-crimson-red sm:col-span-2 xl:col-span-5">{error}</p>}
      </section>

      <section aria-label="Daftar Target" className="bg-pure-white border border-light-outline-variant rounded-md p-4 overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[640px]">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Periode</th>
              <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Salesman</th>
              <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Cabang</th>
              <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Target</th>
              <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {targets.map((t) => (
              <tr key={t.id}>
                <td className="py-2 pr-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{t.period}</td>
                <td className="py-2 px-3 font-label text-label-lg text-light-on-surface">{t.salesman || '(cabang)'}</td>
                <td className="py-2 px-3 font-body text-body-sm tabular-nums text-light-on-surface-variant">{branchName(t.branchId)}</td>
                <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(t.targetAmount)}</td>
                <td className="py-2 pl-3 text-right">
                  <button type="button" onClick={() => remove(t.id)} className="font-label text-label-sm text-crimson-red hover:underline underline-offset-2">Hapus</button>
                </td>
              </tr>
            ))}
            {targets.length === 0 && (
              <tr><td colSpan={5} className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">Belum ada target pada periode ini.</td></tr>
            )}
          </tbody>
        </table>
        <p className="font-body text-body-sm text-light-on-surface-variant mt-2">Menyimpan target yang sama (periode + salesman + cabang) akan menimpa nilai sebelumnya. Dashboard mobile memakai target salesman yang login pada periode berjalan.</p>
      </section>
    </main>
  );
}
