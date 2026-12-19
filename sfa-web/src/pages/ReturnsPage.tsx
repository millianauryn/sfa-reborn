import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import { ErrorBanner, LoadingRows } from '../components/Feedback';
import { api } from '../api';
import { formatDate, formatIDR } from '../types';

interface ReturnRow {
  id: number;
  outletName: string | null;
  salesman: string | null;
  product: string | null;
  reason: string;
  amount: number;
  note: string | null;
  createdAt: string;
}
interface ReturnsResponse { returns: ReturnRow[]; total: number }

export default function ReturnsPage() {
  const { data, isError, isLoading, refetch } = useQuery<ReturnsResponse>({
    queryKey: ['returns'],
    queryFn: () => api.get('/api/returns?limit=200'),
  });
  const rows = data?.returns ?? [];
  const totalAmount = rows.reduce((s, r) => s + r.amount, 0);

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Returns"
        description="Retur penjualan dari mobile beserta alasan"
      />
      {isError && <ErrorBanner message="Gagal memuat retur." onRetry={() => refetch()} />}

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3" aria-label="Ringkasan Retur">
        <article className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">Total Retur</span>
          <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">{rows.length}</span>
        </article>
        <article className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">Nilai Retur</span>
          <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">{formatIDR(totalAmount)}</span>
        </article>
        <article className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">Alasan Terbanyak</span>
          <span className="font-headline text-headline-lg text-light-on-surface">
            {rows.length === 0 ? '-' : Object.entries(rows.reduce<Record<string, number>>((acc, r) => {
              acc[r.reason] = (acc[r.reason] ?? 0) + 1;
              return acc;
            }, {})).sort((a, b) => b[1] - a[1])[0][0]}
          </span>
        </article>
      </section>

      <section aria-label="Daftar Retur" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <h2 className="font-headline text-headline-md text-light-on-surface">Riwayat Retur</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Tanggal</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Outlet</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Salesman</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Produk</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Alasan</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Nilai</th>
                <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {isLoading && <tr><td colSpan={7}><LoadingRows label="Memuat retur" /></td></tr>}
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">{formatDate(r.createdAt)}</td>
                  <td className="py-2 px-3 font-body text-body-sm text-light-on-surface">{r.outletName ?? '-'}</td>
                  <td className="py-2 px-3 font-body text-body-sm text-light-on-surface">{r.salesman ?? '-'}</td>
                  <td className="py-2 px-3 font-body text-body-sm text-light-on-surface">{r.product ?? '-'}</td>
                  <td className="py-2 px-3 font-label text-label-md text-light-on-surface">{r.reason}</td>
                  <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(r.amount)}</td>
                  <td className="py-2 pl-3 font-body text-body-sm text-light-on-surface-variant max-w-[260px] truncate">{r.note ?? '-'}</td>
                </tr>
              ))}
              {!isLoading && rows.length === 0 && (
                <tr><td colSpan={7} className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">Belum ada retur.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
