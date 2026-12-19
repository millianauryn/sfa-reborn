import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { localDateISO } from '../types';

interface SessionRow {
  salesman: string | null;
  type: 'visit' | 'travel' | 'break';
  outletName: string | null;
  startedAt: number | string;
  endedAt: number | string | null;
  durationMs: number;
}
interface SessionsResponse { sessions: SessionRow[] }

const TYPE_LABEL: Record<string, string> = { visit: 'Kunjungan', travel: 'Perjalanan', break: 'Istirahat' };

function duration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h ? `${h}j` : '', `${m}m`, `${s}d`].filter(Boolean).join(' ');
}

function clock(value: number | string | null): string {
  if (value == null) return '-';
  const d = new Date(value);
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export default function VisitHistoryPage() {
  const [date, setDate] = useState(localDateISO());
  const { data, isError, refetch } = useQuery<SessionsResponse>({
    queryKey: ['visit-history', date],
    queryFn: () => api.get(`/api/tracking/time-sessions?date=${date}`),
  });
  const rows = data?.sessions ?? [];
  const total = rows.reduce((s, r) => s + (r.durationMs ?? 0), 0);

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader title="History of Visit" description="Rekam jejak kunjungan, perjalanan, dan istirahat salesman" />
      {isError && <ErrorBanner message="Gagal memuat riwayat kunjungan." onRetry={() => refetch()} />}

      <section aria-label="Filter Tanggal" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          <span className="font-label text-label-md text-light-on-surface-variant">Tanggal</span>
          <input
            type="date"
            aria-label="Tanggal riwayat"
            value={date}
            onChange={(e) => setDate(e.target.value || localDateISO())}
            className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-mono text-mono-md tabular-nums text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
          />
        </label>
        <span className="ml-auto font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
          {rows.length} sesi • total {duration(total)}
        </span>
      </section>

      <section aria-label="Daftar Riwayat" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Salesman</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Tipe</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Outlet</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Mulai</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Selesai</th>
                <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider text-right">Durasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="py-2 pr-3 font-label text-label-md text-light-on-surface whitespace-nowrap">{r.salesman ?? '-'}</td>
                  <td className="py-2 px-3 font-label text-label-md text-light-on-surface">{TYPE_LABEL[r.type] ?? r.type}</td>
                  <td className="py-2 px-3 font-body text-body-sm text-light-on-surface">{r.outletName ?? '-'}</td>
                  <td className="py-2 px-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{clock(r.startedAt)}</td>
                  <td className="py-2 px-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{clock(r.endedAt)}</td>
                  <td className="py-2 pl-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{duration(r.durationMs ?? 0)}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={6} className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">Belum ada riwayat pada tanggal ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
