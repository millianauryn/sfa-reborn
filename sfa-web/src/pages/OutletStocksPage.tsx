import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatDate } from '../types';

interface OutletRow { id: number; name: string }
interface StockRow {
  id: number; outletId: number; productId: number; productName: string | null;
  qty: number; updatedAt: string;
}

export default function OutletStocksPage() {
  const [outletId, setOutletId] = useState('');

  const { data: outletsData } = useQuery<{ outlets: OutletRow[] }>({
    queryKey: ['outlets'],
    queryFn: () => api.get('/api/outlets'),
    staleTime: 300_000,
  });
  const outlets = outletsData?.outlets ?? [];
  const activeOutletId = outletId || (outlets[0] ? String(outlets[0].id) : '');

  const { data, isError, refetch } = useQuery<{ stocks: StockRow[] }>({
    queryKey: ['outlet-stocks', activeOutletId],
    queryFn: () => api.get(`/api/outlet-stocks?outlet_id=${activeOutletId}`),
    enabled: activeOutletId !== '',
  });
  const stocks = data?.stocks ?? [];
  const totalQty = stocks.reduce((s, r) => s + r.qty, 0);

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Stock Outlet"
        description="Snapshot stock opname per outlet dari kunjungan sales"
      />
      {isError && <ErrorBanner message="Gagal memuat stock outlet." onRetry={() => refetch()} />}

      <section aria-label="Pilih Outlet" className="bg-pure-white border border-light-outline-variant rounded-md p-3 grid gap-2.5 grid-cols-1 sm:grid-cols-2">
        <Select
          ariaLabel="Pilih outlet"
          value={activeOutletId}
          onChange={setOutletId}
          options={outlets.map((o) => ({ value: String(o.id), label: o.name }))}
        />
        <div className="flex items-center justify-end gap-2 font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
          <span>{stocks.length} SKU • total qty {totalQty}</span>
        </div>
      </section>

      <section aria-label="Daftar Stock Outlet" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <h2 className="font-headline text-headline-md text-light-on-surface">Stock Tersimpan</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Produk</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Product ID</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Qty</th>
                <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider">Diperbarui</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {stocks.map((s) => (
                <tr key={s.id}>
                  <td className="py-2 pr-3 font-body text-body-md text-light-on-surface">{s.productName ?? `Produk #${s.productId}`}</td>
                  <td className="py-2 px-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{s.productId}</td>
                  <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{s.qty}</td>
                  <td className="py-2 pl-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">{formatDate(s.updatedAt)}</td>
                </tr>
              ))}
              {stocks.length === 0 && (
                <tr><td colSpan={4} className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">Belum ada stock opname untuk outlet ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
