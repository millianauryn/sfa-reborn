import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatIDR } from '../types';

interface AgingRow {
  documentId: number; faktur: string; salesman: string | null;
  outletName: string | null; phone: string | null;
  open: number; dueDate: string; overdueDays: number; bucket: string;
}
interface AgingResponse {
  buckets: { current: number; d1_7: number; d8_30: number; over30: number };
  rows: AgingRow[]; totalOpen: number;
}

const BUCKET_LABEL: Array<[keyof AgingResponse['buckets'], string]> = [
  ['current', 'Belum Jatuh Tempo'],
  ['d1_7', 'Lewat 1-7 Hari'],
  ['d8_30', 'Lewat 8-30 Hari'],
  ['over30', 'Lewat >30 Hari'],
];

export default function ArAgingPage() {
  const { data, isError, refetch } = useQuery<AgingResponse>({
    queryKey: ['ar-aging'],
    queryFn: () => api.get('/api/reports/ar-aging'),
  });

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="AR Aging & Daftar Tagih"
        description="Piutang terbuka per umur jatuh tempo untuk ditagih follow-up"
      />
      {isError && <ErrorBanner message="Gagal memuat AR aging." onRetry={() => refetch()} />}

      <section aria-label="Ringkasan Umur Piutang" className="grid grid-cols-2 xl:grid-cols-5 gap-3">
        {BUCKET_LABEL.map(([key, label]) => (
          <article key={key} className="bg-pure-white border border-light-outline-variant rounded-md p-3">
            <p className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">{label}</p>
            <p className="font-headline text-headline-md tabular-nums text-light-on-surface mt-1">{formatIDR(data?.buckets[key] ?? 0)}</p>
          </article>
        ))}
        <article className="bg-pure-white border border-light-outline-variant rounded-md p-3">
          <p className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Total Terbuka</p>
          <p className="font-headline text-headline-md tabular-nums text-light-on-surface mt-1">{formatIDR(data?.totalOpen ?? 0)}</p>
        </article>
      </section>

      <section aria-label="Daftar Tagihan" className="bg-pure-white border border-light-outline-variant rounded-md p-4 overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[860px]">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Faktur</th>
              <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Outlet</th>
              <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Salesman</th>
              <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Jatuh Tempo</th>
              <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Lewat</th>
              <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Sisa</th>
              <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider">Telepon</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {(data?.rows ?? []).map((r) => (
              <tr key={r.documentId}>
                <td className="py-2 pr-3 font-mono text-mono-sm tabular-nums text-enterprise-blue">{r.faktur}</td>
                <td className="py-2 px-3 font-body text-body-sm text-light-on-surface">{r.outletName ?? '-'}</td>
                <td className="py-2 px-3 font-body text-body-sm text-light-on-surface-variant">{r.salesman ?? '-'}</td>
                <td className="py-2 px-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{r.dueDate}</td>
                <td className="py-2 px-3 font-mono text-mono-sm tabular-nums text-light-on-surface">{r.overdueDays > 0 ? `${r.overdueDays} hari` : '-'}</td>
                <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(r.open)}</td>
                <td className="py-2 pl-3 font-body text-body-sm">
                  {r.phone ? <a href={`tel:${r.phone}`} className="text-enterprise-blue underline underline-offset-2">{r.phone}</a> : '-'}
                </td>
              </tr>
            ))}
            {data && data.rows.length === 0 && (
              <tr><td colSpan={7} className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">Tidak ada piutang terbuka.</td></tr>
            )}
          </tbody>
        </table>
        <p className="font-body text-body-sm text-light-on-surface-variant mt-2">Jatuh tempo dihitung dari tanggal faktur order + TOP di dokumen (default 30 hari bila tidak diisi).</p>
      </section>
    </main>
  );
}
