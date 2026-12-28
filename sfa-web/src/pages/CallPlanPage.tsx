import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatDate, localDateISO } from '../types';

interface OutletRow { id: number; name: string }

interface PlanRow {
  id: number; salesman: string; planDate: string; outletId: number | null;
  outletName: string | null; isPjp: number; status: 'planned' | 'visited' | 'skipped';
  visitedAt: string | null; pauseReason?: string | null;
}
interface PlansResponse {
  plans: PlanRow[];
  summary: Record<string, { planned: number; visited: number; pjp: number; nonPjp: number }>;
}

const STATUS_LABEL: Record<string, string> = { planned: 'Terencana', visited: 'Dikunjungi', skipped: 'Dilewati' };

export default function CallPlanPage() {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(localDateISO());
  const [newSalesman, setNewSalesman] = useState('');
  const [newOutletId, setNewOutletId] = useState('');
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const { data: outletsData } = useQuery<{ outlets: OutletRow[] }>({
    queryKey: ['outlets'],
    queryFn: () => api.get('/api/outlets'),
    staleTime: 300_000,
  });
  const outlets = outletsData?.outlets ?? [];
  const { data, isError, refetch } = useQuery<PlansResponse>({
    queryKey: ['call-plans', date],
    queryFn: () => api.get(`/api/call-plans?date=${date}`),
  });

  const setStatus = async (plan: PlanRow, status: PlanRow['status']) => {
    await api.patch(`/api/call-plans/${plan.id}`, { status });
    queryClient.invalidateQueries({ queryKey: ['call-plans', date] });
    queryClient.invalidateQueries({ queryKey: ['reports-p1'] });
  };

  // Supervisor assigns which outlet a salesman visits on a date.
  const assignPlan = async () => {
    setAssignError(null);
    if (!newSalesman.trim()) return setAssignError('Nama salesman wajib diisi.');
    if (!newOutletId) return setAssignError('Pilih outlet.');
    setAssigning(true);
    try {
      await api.post('/api/call-plans', {
        salesman: newSalesman.trim(),
        planDate: date,
        outletId: Number(newOutletId),
      });
      setNewOutletId('');
      queryClient.invalidateQueries({ queryKey: ['call-plans', date] });
    } catch (e: any) {
      setAssignError(e?.message ?? 'Rencana gagal disimpan.');
    } finally {
      setAssigning(false);
    }
  };

  const summary = Object.entries(data?.summary ?? {});
  const totalPlanned = summary.reduce((s, [, v]) => s + v.planned, 0);
  const totalVisited = summary.reduce((s, [, v]) => s + v.visited, 0);
  const ec = totalPlanned > 0 ? (totalVisited / totalPlanned) * 100 : 0;

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Call Plan (PJP)"
        description="Rute permanen per salesman; daftar PJP harian dibuat otomatis dan reset tiap hari"
      />
      {isError && <ErrorBanner message="Gagal memuat call plan." onRetry={() => refetch()} />}

      <section aria-label="Filter Tanggal" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          <span className="font-label text-label-md text-light-on-surface-variant">Tanggal</span>
          <input
            type="date"
            aria-label="Tanggal call plan"
            value={date}
            onChange={(e) => setDate(e.target.value || localDateISO())}
            className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-mono text-mono-md tabular-nums text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
          />
        </label>
        <span className="ml-auto font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
          {totalPlanned} rencana • {totalVisited} dikunjungi • EC {ec.toFixed(1)}%
        </span>
      </section>

      <section aria-label="Assign Rencana" className="bg-pure-white border border-light-outline-variant rounded-md p-3 grid gap-2.5 grid-cols-1 sm:grid-cols-4 items-end">
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">Salesman</span>
          <input
            type="text"
            value={newSalesman}
            onChange={(e) => setNewSalesman(e.target.value)}
            placeholder="username salesman"
            className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-body text-body-md text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">Outlet</span>
          <Select
            ariaLabel="Pilih outlet untuk rencana"
            value={newOutletId}
            onChange={setNewOutletId}
            options={[{ value: '', label: 'Pilih outlet' }, ...outlets.map((o) => ({ value: String(o.id), label: o.name }))]}
          />
        </label>
        <button
          type="button"
          onClick={assignPlan}
          disabled={assigning}
          className="h-8 px-4 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover disabled:opacity-50 transition-colors duration-state-change ease-state-change"
        >
          {assigning ? 'Menyimpan...' : 'Assign Rencana'}
        </button>
        {assignError && <p role="alert" className="font-body text-body-sm text-crimson-red sm:col-span-4">{assignError}</p>}
      </section>

      <section aria-label="Ringkasan per Salesman" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {summary.map(([salesman, s]) => (
          <article key={salesman} className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant truncate">{salesman}</span>
            <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">
              {s.visited}/{s.planned}
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
              PJP {s.pjp} • Non-PJP {s.nonPjp}
            </span>
          </article>
        ))}
        {summary.length === 0 && (
          <p className="col-span-full font-body text-body-sm text-light-on-surface-variant">
            Belum ada rencana pada tanggal ini.
          </p>
        )}
      </section>

      <section aria-label="Daftar Call Plan" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <h2 className="font-headline text-headline-md text-light-on-surface">Rencana Kunjungan</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Salesman</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Outlet</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Rute</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Status</th>
                <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {(data?.plans ?? []).map((p) => (
                <tr key={p.id}>
                  <td className="py-2 pr-3 font-label text-label-md text-light-on-surface">{p.salesman}</td>
                  <td className="py-2 px-3 font-body text-body-sm text-light-on-surface">{p.outletName ?? `Outlet #${p.outletId}`}</td>
                  <td className="py-2 px-3">
                    <span className={`inline-flex px-2.5 py-0.5 rounded-full border font-label text-label-sm whitespace-nowrap ${p.isPjp ? 'bg-gps-verified-soft border-gps-verified' : 'bg-warm-amber-soft border-warm-amber'}`}>
                      {p.isPjp ? 'PJP' : 'Non-PJP'}
                    </span>
                  </td>
                  <td className="py-2 px-3 font-label text-label-md text-light-on-surface whitespace-nowrap">
                    {STATUS_LABEL[p.status]}
                    {p.pauseReason && <span className="block font-mono text-mono-sm text-light-on-surface-variant">{p.pauseReason}</span>}
                    {p.visitedAt && <span className="block font-mono text-mono-sm text-light-on-surface-variant">{formatDate(p.visitedAt)}</span>}
                  </td>
                  <td className="py-2 pl-3 text-right whitespace-nowrap">
                    <span className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setStatus(p, 'visited')}
                        disabled={p.status === 'visited'}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-sm hover:bg-sidebar-hover disabled:opacity-40 transition-colors duration-state-change ease-state-change"
                      >
                        <Icon name="check" size={14} /> Visit
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatus(p, 'skipped')}
                        disabled={p.status === 'skipped'}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm text-light-on-surface hover:bg-map-ground disabled:opacity-40 transition-colors duration-state-change ease-state-change"
                      >
                        Skip
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
              {(data?.plans ?? []).length === 0 && (
                <tr><td colSpan={5} className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">Belum ada rencana kunjungan.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
