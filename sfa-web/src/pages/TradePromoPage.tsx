import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatIDR, type MasterData } from '../types';

interface BrandRow {
  id: number; name: string; principalId: number; promo: string | null;
  priceKarton: number | null; priceBox: number | null; pricePcs: number | null; isActive: number;
}
interface MasterWithPromo extends Omit<MasterData, 'brands'> { brands: BrandRow[] }

export default function TradePromoPage() {
  const { data, isError, refetch } = useQuery<MasterWithPromo>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const brands = data?.brands ?? [];
  const principalName = (id: number) => (data?.principals ?? []).find((p) => p.id === id)?.name ?? '-';
  const withPromo = brands.filter((b) => b.promo);
  const withoutPromo = brands.filter((b) => !b.promo);

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader title="Trade Promo & Bonus" description="Promo aktif per produk dan harga multi-unit" />
      {isError && <ErrorBanner message="Gagal memuat promo." onRetry={() => refetch()} />}

      <section aria-label="Ringkasan Promo" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <article className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">Produk Berpromo</span>
          <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">{withPromo.length}</span>
        </article>
        <article className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">Tanpa Promo</span>
          <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">{withoutPromo.length}</span>
        </article>
        <article className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">Total Produk</span>
          <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">{brands.length}</span>
        </article>
      </section>

      <section aria-label="Daftar Promo" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <h2 className="font-headline text-headline-md text-light-on-surface">Promo per Produk</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Produk</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Principal</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Promo</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Karton</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Box</th>
                <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider text-right">PCS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {brands.map((b) => (
                <tr key={b.id}>
                  <td className="py-2 pr-3 font-body text-body-md text-light-on-surface">{b.name}</td>
                  <td className="py-2 px-3 font-body text-body-sm text-light-on-surface-variant">{principalName(b.principalId)}</td>
                  <td className="py-2 px-3">
                    {b.promo
                      ? <span className="inline-flex px-2.5 py-0.5 rounded-full bg-electric-lime-soft border border-electric-lime font-label text-label-sm text-light-on-surface">{b.promo}</span>
                      : <span className="font-body text-body-sm text-light-on-surface-variant">-</span>}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(b.priceKarton)}</td>
                  <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(b.priceBox)}</td>
                  <td className="py-2 pl-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(b.pricePcs)}</td>
                </tr>
              ))}
              {brands.length === 0 && (
                <tr><td colSpan={6} className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">Belum ada produk.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
