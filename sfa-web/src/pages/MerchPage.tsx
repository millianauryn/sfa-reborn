import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatDate } from '../types';

interface MerchRow {
  id: number; salesman: string | null; outletId: number | null; outletName: string | null;
  photoUrl: string | null; posmInstalled: string | null;
  competitorActivity: string | null; competitorNote: string | null; createdAt: string;
}
interface MerchResponse { merch: MerchRow[]; total: number }
interface OutletRow { id: number; name: string }

export default function MerchPage() {
  const [outletId, setOutletId] = useState('');

  const { data: outletsData } = useQuery<{ outlets: OutletRow[] }>({
    queryKey: ['outlets'],
    queryFn: () => api.get('/api/outlets'),
    staleTime: 300_000,
  });
  const outlets = outletsData?.outlets ?? [];

  const { data, isError, refetch } = useQuery<MerchResponse>({
    queryKey: ['visit-merch', outletId],
    queryFn: () => api.get(`/api/visit-merch?limit=100${outletId ? `&outlet_id=${outletId}` : ''}`),
  });
  const rows = data?.merch ?? [];

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Merchandising Kunjungan"
        description="Bukti foto rak, POSM, dan aktivitas kompetitor dari kunjungan sales"
      />
      {isError && <ErrorBanner message="Gagal memuat bukti merchandising." onRetry={() => refetch()} />}

      <section aria-label="Filter Outlet" className="bg-pure-white border border-light-outline-variant rounded-md p-3 grid gap-2.5 grid-cols-1 sm:grid-cols-2">
        <Select
          ariaLabel="Pilih outlet"
          value={outletId}
          onChange={setOutletId}
          options={[
            { value: '', label: 'Semua Outlet' },
            ...outlets.map((o) => ({ value: String(o.id), label: o.name })),
          ]}
        />
        <div className="flex items-center justify-end font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
          <span>{rows.length} bukti tercatat</span>
        </div>
      </section>

      <section aria-label="Daftar Bukti" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {rows.map((r) => (
          <article key={r.id} className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-2">
            {r.photoUrl ? (
              <a href={r.photoUrl} target="_blank" rel="noreferrer" aria-label={`Foto rak ${r.outletName ?? 'outlet'}`}>
                <img src={r.photoUrl} alt={`Foto rak ${r.outletName ?? 'outlet'}`} className="w-full h-40 object-cover rounded-DEFAULT border border-light-outline-variant" loading="lazy" />
              </a>
            ) : (
              <div className="w-full h-40 rounded-DEFAULT border border-light-outline-variant bg-map-ground flex items-center justify-center font-body text-body-sm text-light-on-surface-variant">Tanpa foto</div>
            )}
            <p className="font-label text-label-lg text-light-on-surface">{r.outletName ?? `Outlet #${r.outletId}`}</p>
            <p className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{r.salesman ?? '-'} • {formatDate(r.createdAt)}</p>
            {r.posmInstalled && <p className="font-body text-body-sm text-light-on-surface"><span className="font-label">POSM: </span>{r.posmInstalled}</p>}
            {r.competitorActivity && <p className="font-body text-body-sm text-light-on-surface"><span className="font-label">Kompetitor: </span>{r.competitorActivity}</p>}
            {r.competitorNote && <p className="font-body text-body-sm text-light-on-surface-variant">{r.competitorNote}</p>}
          </article>
        ))}
        {rows.length === 0 && (
          <p className="font-body text-body-sm text-light-on-surface-variant py-10 text-center md:col-span-2 xl:col-span-3">Belum ada bukti merchandising pada filter ini.</p>
        )}
      </section>
    </main>
  );
}
