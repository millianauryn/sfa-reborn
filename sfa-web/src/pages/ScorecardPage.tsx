import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatIDR, localDateISO } from '../types';

interface ScoreRow {
  salesman: string; planned: number; visited: number; pjp: number; ec: number; ecPct: number;
  documents: number; final: number; salesValue: number; dropSize: number;
  collection: number; nonPjpOrders: number; activeDays: number;
}
interface ForecastRow { salesman: string; achievement: number; projected: number; target: number | null; projectedPct: number | null }

export default function ScorecardPage() {
  const [period, setPeriod] = useState(localDateISO().slice(0, 7));
  const { data, isError, refetch } = useQuery<{ period: string; rows: ScoreRow[] }>({
    queryKey: ['scorecard', period],
    queryFn: () => api.get(`/api/reports/scorecard?period=${period}`),
  });
  const { data: forecast } = useQuery<{ period: string; daysInMonth: number; dayOfMonth: number; rows: ForecastRow[] }>({
    queryKey: ['forecast', period],
    queryFn: () => api.get(`/api/reports/forecast?period=${period}`),
  });

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Scorecard Salesman"
        description="EC, collection, drop size, dan kepatuhan rute per salesman"
        actions={
          <input
            type="month"
            aria-label="Periode scorecard"
            value={period}
            onChange={(e) => setPeriod(e.target.value || localDateISO().slice(0, 7))}
            className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-mono text-mono-md tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
          />
        }
      />
      {isError && <ErrorBanner message="Gagal memuat scorecard." onRetry={() => refetch()} />}

      <section aria-label="Scorecard" className="bg-pure-white border border-light-outline-variant rounded-md p-4 overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[900px]">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              {['Salesman', 'Visited', 'EC / PJP', 'EC %', 'Final', 'Drop Size', 'Collection', 'Non-PJP', 'Hari Aktif'].map((h) => (
                <th key={h} className={`py-2 px-2 font-label text-label-sm uppercase tracking-wider ${h === 'Salesman' ? 'text-left' : 'text-right'}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {(data?.rows ?? []).map((r) => (
              <tr key={r.salesman}>
                <td className="py-2 px-2 font-label text-label-lg text-light-on-surface">{r.salesman}</td>
                <td className="py-2 px-2 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{r.visited}/{r.planned}</td>
                <td className="py-2 px-2 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{r.ec}/{r.pjp}</td>
                <td className="py-2 px-2 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{r.ecPct}%</td>
                <td className="py-2 px-2 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{r.final}</td>
                <td className="py-2 px-2 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{formatIDR(r.dropSize)}</td>
                <td className="py-2 px-2 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(r.collection)}</td>
                <td className="py-2 px-2 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{r.nonPjpOrders}</td>
                <td className="py-2 px-2 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{r.activeDays}</td>
              </tr>
            ))}
            {data && data.rows.length === 0 && (
              <tr><td colSpan={9} className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">Belum ada salesman aktif.</td></tr>
            )}
          </tbody>
        </table>
      </section>

      <section aria-label="Proyeksi Akhir Bulan" className="bg-pure-white border border-light-outline-variant rounded-md p-4 overflow-x-auto">
        <h2 className="font-headline text-headline-md text-light-on-surface mb-2">
          Proyeksi Akhir Bulan • hari ke-{forecast?.dayOfMonth ?? '-'} dari {forecast?.daysInMonth ?? '-'}
        </h2>
        <table className="w-full text-left border-collapse min-w-[640px]">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Salesman</th>
              <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Realisasi</th>
              <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Proyeksi</th>
              <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Target</th>
              <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider text-right">Proyeksi vs Target</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {(forecast?.rows ?? []).map((r) => (
              <tr key={r.salesman}>
                <td className="py-2 pr-3 font-label text-label-lg text-light-on-surface">{r.salesman}</td>
                <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{formatIDR(r.achievement)}</td>
                <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(r.projected)}</td>
                <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{r.target != null ? formatIDR(r.target) : '-'}</td>
                <td className="py-2 pl-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{r.projectedPct != null ? `${r.projectedPct}%` : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="font-body text-body-sm text-light-on-surface-variant mt-2">Proyeksi = realisasi × (hari dalam bulan ÷ hari berjalan). Target diambil dari halaman Target Bulanan.</p>
      </section>
    </main>
  );
}
