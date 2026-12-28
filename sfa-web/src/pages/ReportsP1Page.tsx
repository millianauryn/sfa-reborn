import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
import PageHeader from '../components/PageHeader';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatIDR, localDateISO } from '../types';

interface P1Report {
  sales: { documents: number; final: number; draft: number; totalValue: number };
  collection: { payments: number; total: number; byMethod: Record<string, number> };
  callPlan: { planned: number; visited: number; pjp: number; nonPjp: number };
}

export default function ReportsP1Page() {
  const [period, setPeriod] = useState(localDateISO().slice(0, 7));
  const [date, setDate] = useState(localDateISO());

  const { data, isError, refetch } = useQuery<P1Report>({
    queryKey: ['reports-p1', period, date],
    queryFn: () => api.get(`/api/reports/p1?period=${period}&date=${date}`),
  });

  const { data: digest } = useQuery<{ date: string; rows: Array<{ salesman: string; planned: number; visited: number; pjp: number; ec: number; collection: number; nonPjpOrders: number }> }>({
    queryKey: ['supervisor-digest', date],
    queryFn: () => api.get(`/api/reports/supervisor-digest?date=${date}`),
  });

  const ec = data && data.callPlan.planned > 0
    ? (data.callPlan.visited / data.callPlan.planned) * 100 : 0;

  const cards = data ? [
    {
      title: 'Penjualan',
      icon: 'receipt_long',
      main: formatIDR(data.sales.totalValue),
      lines: [
        `${data.sales.documents} dokumen • ${data.sales.final} final • ${data.sales.draft} draft`,
      ],
      pct: data.sales.documents > 0 ? (data.sales.final / data.sales.documents) * 100 : 0,
      pctLabel: 'finalisasi',
    },
    {
      title: 'Collection',
      icon: 'payments',
      main: formatIDR(data.collection.total),
      lines: [
        `${data.collection.payments} pembayaran`,
        ...Object.entries(data.collection.byMethod).map(([m, v]) => `${m}: ${formatIDR(v)}`),
      ],
      pct: null,
      pctLabel: '',
    },
    {
      title: 'PJP / Effective Call',
      icon: 'event_note',
      main: `${ec.toFixed(1)}% EC`,
      lines: [
        `${data.callPlan.visited}/${data.callPlan.planned} kunjungan`,
        `PJP ${data.callPlan.pjp} • Non-PJP ${data.callPlan.nonPjp}`,
      ],
      pct: ec,
      pctLabel: 'EC',
    },
  ] : [];

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Reports P1"
        description="Ringkasan penjualan, collection, dan PJP/EC"
      />
      {isError && <ErrorBanner message="Gagal memuat report." onRetry={() => refetch()} />}

      <section aria-label="Filter Report" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          <span className="font-label text-label-md text-light-on-surface-variant">Periode</span>
          <input
            type="month"
            aria-label="Periode report"
            value={period}
            onChange={(e) => setPeriod(e.target.value || localDateISO().slice(0, 7))}
            className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-mono text-mono-md tabular-nums text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
          />
        </label>
        <label className="flex items-center gap-2">
          <span className="font-label text-label-md text-light-on-surface-variant">Tanggal Call Plan</span>
          <input
            type="date"
            aria-label="Tanggal call plan report"
            value={date}
            onChange={(e) => setDate(e.target.value || localDateISO())}
            className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-mono text-mono-md tabular-nums text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
          />
        </label>
      </section>

      <section aria-label="Kartu Report" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => (
          <article key={c.title} className="bg-pure-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-light-on-surface-variant">{c.title}</span>
              <span className="w-7 h-7 rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant flex items-center justify-center text-enterprise-blue">
                <Icon name={c.icon} size={16} />
              </span>
            </div>
            <p className="font-headline text-headline-lg tabular-nums text-light-on-surface">{c.main}</p>
            {c.pct !== null && (
              <div className="w-full h-2 rounded-full bg-map-block-light overflow-hidden" role="progressbar" aria-valuenow={Math.min(c.pct ?? 0, 100)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-electric-lime" style={{ width: `${Math.min(c.pct ?? 0, 100)}%` }} />
              </div>
            )}
            {c.lines.map((l) => (
              <p key={l} className="font-body text-body-sm tabular-nums text-light-on-surface-variant">{l}</p>
            ))}
          </article>
        ))}
      </section>

      <section aria-label="Digest Supervisor" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <h2 className="font-headline text-headline-md text-light-on-surface">
          Digest Supervisor • {digest?.date ?? date}
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Salesman</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Visited</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">EC / PJP</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Non-PJP Order</th>
                <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider text-right">Collection</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {(digest?.rows ?? []).map((r) => (
                <tr key={r.salesman}>
                  <td className="py-2 pr-3 font-label text-label-lg text-light-on-surface">{r.salesman}</td>
                  <td className="py-2 px-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{r.visited}/{r.planned}</td>
                  <td className="py-2 px-3 font-mono text-mono-sm tabular-nums text-light-on-surface">{r.ec}/{r.pjp}</td>
                  <td className="py-2 px-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{r.nonPjpOrders}</td>
                  <td className="py-2 pl-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(r.collection)}</td>
                </tr>
              ))}
              {digest && digest.rows.length === 0 && (
                <tr><td colSpan={5} className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">Belum ada salesman aktif.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Ringkasan yang sama dikirim sebagai notifikasi ke supervisor/admin saat salesman menutup hari (End of Day).
        </p>
      </section>
    </main>
  );
}
