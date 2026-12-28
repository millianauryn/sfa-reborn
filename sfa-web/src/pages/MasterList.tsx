import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner, LoadingRows } from '../components/Feedback';
import { api } from '../api';

export interface MasterRow {
  id: number;
  title: string;
  subtitle: string;
  badge?: string;
  chip?: string;
}

/** Shared master-data page: header + search + tile list, per the Stitch design. */
export default function MasterList({
  title, description, icon, endpoint, dataKey, toRows, addLabel, filter, aboveList,
}: {
  title: string;
  description: string;
  icon: string;
  endpoint: string;
  dataKey: string;
  toRows: (data: any) => MasterRow[];
  addLabel?: string;
  filter?: ReactNode;
  aboveList?: ReactNode;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSizeChoice, setPageSizeChoice] = useState('10');
  const [customSize, setCustomSize] = useState('10');

  useEffect(() => { setPage(1); }, [search, endpoint]);

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: [dataKey],
    queryFn: () => api.get(endpoint),
    staleTime: 600_000,
  });

  const rows = useMemo(() => {
    const all = data ? toRows(data) : [];
    const q = search.trim().toLowerCase();
    return all.filter((r) => !q
      || r.title.toLowerCase().includes(q)
      || r.subtitle.toLowerCase().includes(q));
  }, [data, search, toRows]);

  const pageSize = pageSizeChoice === 'custom'
    ? Math.min(500, Math.max(1, Number(customSize.replace(/[^0-9]/g, '')) || 10))
    : Number(pageSizeChoice);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pagedRows = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title={title}
        description={description}
        actions={
          <div className="flex items-center gap-2">
            {filter}
            <div className="relative flex items-center w-64">
            <Icon name="search" size={16} className="text-light-on-surface-variant absolute left-2.5 pointer-events-none" />
            <input
              type="search"
              aria-label={`Search ${title}`}
              placeholder={`Cari ${title.toLowerCase()}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:bg-pure-white focus:border-obsidian-charcoal focus:ring-0"
            />
            </div>
          </div>
        }
      />

      {isError && <ErrorBanner message={`Gagal memuat ${title.toLowerCase()}.`} onRetry={() => refetch()} />}
      {isLoading && <LoadingRows label={`Memuat ${title.toLowerCase()}`} />}

      {aboveList}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {pagedRows.map((r) => (
          <article key={r.id} className="bg-pure-white border border-light-outline-variant rounded-lg p-4 flex items-center gap-3">
            <span className="w-9 h-9 rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant flex items-center justify-center text-obsidian-charcoal shrink-0">
              <Icon name={icon} size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <span className="font-title text-title-md text-light-on-surface block truncate">{r.title}</span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant block truncate">{r.subtitle}</span>
              {(r.badge || r.chip) && (
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  {r.badge && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-obsidian-charcoal text-electric-lime font-label text-label-sm whitespace-nowrap">
                      {r.badge}
                    </span>
                  )}
                  {r.chip && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-map-ground text-light-on-surface-variant border border-light-outline-variant font-label text-label-sm whitespace-nowrap">
                      {r.chip}
                    </span>
                  )}
                </div>
              )}
            </div>
          </article>
        ))}
        {!isLoading && !isError && rows.length === 0 && (
          <div className="bg-pure-white border border-light-outline-variant rounded-lg p-10 text-center font-body text-body-sm text-light-on-surface-variant md:col-span-2 xl:col-span-3">
            Tidak ada data yang cocok.
          </div>
        )}
      </div>

      {addLabel && (
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Penambahan data ({addLabel.toLowerCase()}) dilakukan langsung di database oleh admin sistem.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3" aria-label="Pagination">
        <span className="font-body text-body-sm tabular-nums text-light-on-surface-variant">
          Menampilkan {rows.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–{Math.min(rows.length, safePage * pageSize)} dari {rows.length} data • Halaman {safePage} dari {pageCount}
        </span>
        <div className="flex items-center gap-2">
          <Select
            ariaLabel="Jumlah data per halaman"
            value={pageSizeChoice}
            onChange={(v) => { setPageSizeChoice(v); setPage(1); }}
            options={[
              { value: '10', label: '10 / halaman' },
              { value: '25', label: '25 / halaman' },
              { value: '50', label: '50 / halaman' },
              { value: '100', label: '100 / halaman' },
              { value: 'custom', label: 'Custom...' },
            ]}
          />
          {pageSizeChoice === 'custom' && (
            <input
              type="number"
              aria-label="Jumlah custom per halaman"
              min={1}
              max={500}
              value={customSize}
              onChange={(e) => { setCustomSize(e.target.value); setPage(1); }}
              className="h-8 w-24 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
            />
          )}
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="min-h-10 px-3 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm hover:bg-map-ground disabled:opacity-50"
          >
            Sebelumnya
          </button>
          <button
            type="button"
            disabled={safePage >= pageCount}
            onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
            className="min-h-10 px-3 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm hover:bg-map-ground disabled:opacity-50"
          >
            Berikutnya
          </button>
        </div>
      </div>
    </main>
  );
}
