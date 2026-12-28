import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { localDateISO } from '../types';

interface AlertRow { type: string; severity: string; salesman: string | null; outletName: string | null; message: string }
interface ExceptionsResponse { date: string; alerts: AlertRow[]; total: number }
interface CoverageResponse {
  totalOutlets: number; visitedOutlets: number;
  neverVisited: Array<{ id: number; name: string; city: string | null; routed: boolean }>;
  unrouted: Array<{ id: number; name: string; city: string | null }>;
  workload: Array<{ salesman: string; outlets: number }>;
}

const SEV_STYLE: Record<string, string> = {
  danger: 'border-crimson-red bg-crimson-red-soft text-crimson-red',
  warning: 'border-amber-600 bg-amber-50 text-amber-700',
};

export default function ExceptionsPage() {
  const [date, setDate] = useState(localDateISO());
  const { data, isError, refetch } = useQuery<ExceptionsResponse>({
    queryKey: ['exceptions', date],
    queryFn: () => api.get(`/api/reports/exceptions?date=${date}`),
  });
  const { data: coverage } = useQuery<CoverageResponse>({
    queryKey: ['coverage-analysis'],
    queryFn: () => api.get('/api/reports/coverage?days=30'),
  });

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Exception Center"
        description="Masalah hari ini yang butuh perhatian manager, plus analisis coverage rute"
        actions={
          <input
            type="date"
            aria-label="Tanggal exception"
            value={date}
            onChange={(e) => setDate(e.target.value || localDateISO())}
            className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-mono text-mono-md tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
          />
        }
      />
      {isError && <ErrorBanner message="Gagal memuat exception." onRetry={() => refetch()} />}

      <section aria-label="Alert Hari Ini" className="flex flex-col gap-2">
        <h2 className="font-headline text-headline-md text-light-on-surface">Alert • {date} ({data?.total ?? 0})</h2>
        {(data?.alerts ?? []).map((a, i) => (
          <div key={i} className={`border rounded-md px-3 py-2 font-body text-body-sm ${SEV_STYLE[a.severity] ?? SEV_STYLE.warning}`}>
            {a.message}
          </div>
        ))}
        {data && data.alerts.length === 0 && (
          <p className="font-body text-body-sm text-light-on-surface-variant bg-pure-white border border-light-outline-variant rounded-md p-4">Tidak ada exception pada tanggal ini.</p>
        )}
      </section>

      <section aria-label="Coverage Rute" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <h2 className="font-headline text-headline-md text-light-on-surface">Coverage Rute 30 Hari</h2>
        <p className="font-body text-body-sm tabular-nums text-light-on-surface-variant">
          {coverage?.visitedOutlets ?? 0} dari {coverage?.totalOutlets ?? 0} outlet dikunjungi • {coverage?.neverVisited.length ?? 0} tidak pernah • {coverage?.unrouted.length ?? 0} belum masuk rute
        </p>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div>
            <h3 className="font-label text-label-lg text-light-on-surface mb-1">Tidak Dikunjungi 30 Hari</h3>
            {(coverage?.neverVisited ?? []).slice(0, 10).map((o) => (
              <p key={o.id} className="font-body text-body-sm text-light-on-surface-variant">{o.name}{o.city ? ` • ${o.city}` : ''}{o.routed ? '' : ' • belum dirute'}</p>
            ))}
          </div>
          <div>
            <h3 className="font-label text-label-lg text-light-on-surface mb-1">Belum Masuk Rute</h3>
            {(coverage?.unrouted ?? []).slice(0, 10).map((o) => (
              <p key={o.id} className="font-body text-body-sm text-light-on-surface-variant">{o.name}{o.city ? ` • ${o.city}` : ''}</p>
            ))}
          </div>
          <div>
            <h3 className="font-label text-label-lg text-light-on-surface mb-1">Beban Rute per Salesman</h3>
            {(coverage?.workload ?? []).map((w) => (
              <p key={w.salesman} className="font-body text-body-sm tabular-nums text-light-on-surface-variant">{w.salesman} • {w.outlets} outlet</p>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
