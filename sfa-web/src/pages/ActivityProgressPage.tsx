import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { localDateISO } from '../types';

interface SessionRow { type: 'visit' | 'travel' | 'break'; durationMs: number; endedAt: number | string | null }
interface SessionsResponse { sessions: SessionRow[] }

const TYPE_META = [
  { key: 'visit' as const, label: 'Kunjungan', color: 'bg-gps-verified' },
  { key: 'travel' as const, label: 'Perjalanan', color: 'bg-warm-amber' },
  { key: 'break' as const, label: 'Istirahat', color: 'bg-royal-cobalt' },
];

function duration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h ? `${h}j ${m}m` : `${m}m`;
}

export default function ActivityProgressPage() {
  const today = localDateISO();
  const { data, isError, refetch } = useQuery<SessionsResponse>({
    queryKey: ['activity-progress', today],
    queryFn: () => api.get(`/api/tracking/time-sessions?date=${today}`),
    refetchInterval: 60_000,
  });
  const sessions = data?.sessions ?? [];
  const activeVisits = sessions.filter((s) => s.type === 'visit' && s.endedAt == null).length;
  const totalMs = sessions.reduce((s, r) => s + (r.durationMs ?? 0), 0);

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader title="Activity Progress" description="Aktivitas lapangan hari ini dari session geofence" />
      {isError && <ErrorBanner message="Gagal memuat aktivitas." onRetry={() => refetch()} />}

      <section aria-label="Ringkasan Aktivitas" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <article className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">Kunjungan Aktif</span>
          <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">{activeVisits}</span>
        </article>
        <article className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">Total Sesi</span>
          <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">{sessions.length}</span>
        </article>
        <article className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">Waktu Tercatat</span>
          <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">{duration(totalMs)}</span>
        </article>
        <article className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">Tanggal</span>
          <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">{today}</span>
        </article>
      </section>

      <section aria-label="Per Tipe Aktivitas" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <h2 className="font-headline text-headline-md text-light-on-surface">Per Tipe Aktivitas</h2>
        {TYPE_META.map((meta) => {
          const rows = sessions.filter((s) => s.type === meta.key);
          const ms = rows.reduce((s, r) => s + (r.durationMs ?? 0), 0);
          const pct = totalMs > 0 ? (ms / totalMs) * 100 : 0;
          return (
            <div key={meta.key} className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 font-label text-label-md">
                <span className="text-light-on-surface">{meta.label}</span>
                <span className="tabular-nums text-light-on-surface-variant">{rows.length} sesi • {duration(ms)} • {pct.toFixed(1)}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-map-block-light overflow-hidden" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                <div className={`h-full rounded-full ${meta.color}`} style={{ width: `${Math.min(pct, 100)}%` }} />
              </div>
            </div>
          );
        })}
      </section>
    </main>
  );
}
