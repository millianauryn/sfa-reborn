import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatDate, type MasterData } from '../types';

interface StockRow {
  id: number; stockType: 'warehouse' | 'van'; branchId: number | null; salesman: string | null;
  productId: number; productName: string | null; qty: number; updatedAt: string;
}
interface StockRequestRow {
  id: number; requestedBy: string | null; salesman: string | null; status: string;
  items: Array<{ productId: number; productName: string | null; qty: number }>;
  createdAt: string;
}

export default function LocationStocksPage() {
  const queryClient = useQueryClient();
  const [stockType, setStockType] = useState<'warehouse' | 'van'>('warehouse');
  const [branchId, setBranchId] = useState('');
  const [salesman, setSalesman] = useState('sales1');
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { data: master } = useQuery<MasterData>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const branches = master?.branches ?? [];
  const brands = master?.brands ?? [];
  const activeBranchId = branchId || (branches[0] ? String(branches[0].id) : '');

  const params = useMemo(() => {
    const qs = new URLSearchParams({ type: stockType });
    if (stockType === 'warehouse' && activeBranchId) qs.set('branch_id', activeBranchId);
    if (stockType === 'van' && salesman) qs.set('salesman', salesman);
    return qs.toString();
  }, [stockType, activeBranchId, salesman]);

  const { data, isError, refetch } = useQuery<{ stocks: StockRow[] }>({
    queryKey: ['location-stocks', params],
    queryFn: () => api.get(`/api/location-stocks?${params}`),
  });
  const stocks = data?.stocks ?? [];

  const { data: requestsData, refetch: refetchRequests } = useQuery<{ requests: StockRequestRow[] }>({
    queryKey: ['stock-requests'],
    queryFn: () => api.get('/api/stock-requests?status=pending'),
  });
  const requests = requestsData?.requests ?? [];
  const decide = async (id: number, status: 'approved' | 'rejected') => {
    await api.post(`/api/stock-requests/${id}/decide`, { status });
    refetchRequests();
    queryClient.invalidateQueries({ queryKey: ['location-stocks'] });
  };

  const save = async () => {
    setError(null);
    const product = brands.find((b) => String(b.id) === productId);
    if (!product) return setError('Pilih produk.');
    if (qty.trim() === '' || !Number.isFinite(Number(qty))) return setError('Qty wajib angka.');
    setSaving(true);
    try {
      await api.put('/api/location-stocks', {
        stockType,
        branchId: stockType === 'warehouse' ? Number(activeBranchId) : null,
        salesman: stockType === 'van' ? salesman : null,
        productId: product.id,
        productName: product.name,
        qty: Number(qty),
      });
      setQty('');
      queryClient.invalidateQueries({ queryKey: ['location-stocks'] });
    } catch (e: any) {
      setError(e?.message ?? 'Gagal menyimpan stock.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader title="Stock Gudang & Van" description="Stock opname gudang cabang dan mobil sales" />
      {isError && <ErrorBanner message="Gagal memuat stock." onRetry={() => refetch()} />}

      <section aria-label="Filter Stock" className="bg-pure-white border border-light-outline-variant rounded-md p-3 grid gap-2.5 grid-cols-1 sm:grid-cols-3">
        <Select
          ariaLabel="Tipe stock"
          value={stockType}
          onChange={(v) => setStockType(v as 'warehouse' | 'van')}
          options={[{ value: 'warehouse', label: 'Gudang Cabang' }, { value: 'van', label: 'Van Sales' }]}
        />
        {stockType === 'warehouse' ? (
          <Select
            ariaLabel="Pilih cabang"
            value={activeBranchId}
            onChange={setBranchId}
            options={branches.map((b) => ({ value: String(b.id), label: b.name }))}
          />
        ) : (
          <input
            type="text"
            aria-label="Salesman"
            value={salesman}
            onChange={(e) => setSalesman(e.target.value)}
            className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-body text-body-md text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
          />
        )}
        <span className="flex items-center justify-end font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
          {stocks.length} SKU • total qty {stocks.reduce((s, r) => s + r.qty, 0)}
        </span>
      </section>

      <section aria-label="Input Stock" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <h2 className="font-headline text-headline-md text-light-on-surface">Set Stock</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Select
            ariaLabel="Pilih produk"
            value={productId}
            onChange={setProductId}
            options={[{ value: '', label: 'Pilih produk' }, ...brands.map((b) => ({ value: String(b.id), label: b.name }))]}
          />
          <input
            type="text"
            inputMode="numeric"
            aria-label="Qty stock"
            placeholder="Qty"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-mono text-mono-md tabular-nums text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
          />
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="h-8 px-4 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover disabled:opacity-50 transition-colors duration-state-change ease-state-change"
          >
            {saving ? 'Menyimpan...' : 'Simpan Stock'}
          </button>
        </div>
        {error && <p role="alert" className="font-body text-body-sm text-crimson-red">{error}</p>}
      </section>

      <section aria-label="Daftar Stock" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <h2 className="font-headline text-headline-md text-light-on-surface">Stock Tersimpan</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Produk</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Tipe</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Lokasi</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Qty</th>
                <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider">Diperbarui</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {stocks.map((s) => (
                <tr key={s.id}>
                  <td className="py-2 pr-3 font-body text-body-md text-light-on-surface">{s.productName ?? `Produk #${s.productId}`}</td>
                  <td className="py-2 px-3 font-label text-label-md text-light-on-surface">{s.stockType === 'warehouse' ? 'Gudang' : 'Van'}</td>
                  <td className="py-2 px-3 font-body text-body-sm text-light-on-surface-variant">{s.stockType === 'warehouse' ? `Cabang #${s.branchId ?? '-'}` : s.salesman ?? '-'}</td>
                  <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{s.qty}</td>
                  <td className="py-2 pl-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">{formatDate(s.updatedAt)}</td>
                </tr>
              ))}
              {stocks.length === 0 && (
                <tr><td colSpan={5} className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">Belum ada stock untuk lokasi ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      {requests.length > 0 && (
        <section aria-label="Request Stock Van" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
          <h2 className="font-headline text-headline-md text-light-on-surface">Request Stock Van ({requests.length})</h2>
          {requests.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border border-light-outline-variant rounded-DEFAULT px-3 py-2">
              <div className="flex flex-col">
                <span className="font-label text-label-md text-light-on-surface">{r.requestedBy ?? r.salesman}</span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  {r.items.map((i) => `${i.productName ?? `#${i.productId}`} x${i.qty}`).join(', ')}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant">{formatDate(r.createdAt)}</span>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => decide(r.id, 'approved')} className="h-7 px-3 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-sm hover:bg-sidebar-hover">Approve</button>
                <button type="button" onClick={() => decide(r.id, 'rejected')} className="h-7 px-3 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm text-crimson-red hover:bg-map-ground">Reject</button>
              </div>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
