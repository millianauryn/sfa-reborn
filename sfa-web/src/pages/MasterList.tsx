import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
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
  title, description, icon, endpoint, dataKey, toRows, addLabel,
}: {
  title: string;
  description: string;
  icon: string;
  endpoint: string;
  dataKey: string;
  toRows: (data: any) => MasterRow[];
  addLabel?: string;
}) {
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery<any>({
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

  return (
    <main className="flex-1 p-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h1 className="font-headline text-headline-lg text-light-on-surface">{title}</h1>
          <p className="font-body text-body-sm text-light-on-surface-variant">{description}</p>
        </div>
        <div className="relative flex items-center w-72">
          <Icon name="search" size={17} className="text-light-on-surface-variant absolute left-3 pointer-events-none" />
          <input
            type="search"
            aria-label={`Search ${title}`}
            placeholder={`Cari ${title.toLowerCase()}...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:bg-pure-white focus:border-obsidian-charcoal focus:ring-0"
          />
        </div>
      </div>

      {isLoading && (
        <p className="font-body text-body-sm text-light-on-surface-variant">Memuat…</p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {rows.map((r) => (
          <article key={r.id} className="bg-pure-white border border-light-outline-variant rounded-lg p-5 flex items-center gap-4">
            <span className="w-10 h-10 rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant flex items-center justify-center text-obsidian-charcoal shrink-0">
              <Icon name={icon} size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <span className="font-title text-title-md text-light-on-surface block truncate">{r.title}</span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant block truncate">{r.subtitle}</span>
              {(r.badge || r.chip) && (
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {r.badge && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-obsidian-charcoal text-electric-lime font-label text-label-sm whitespace-nowrap">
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
        {!isLoading && rows.length === 0 && (
          <div className="bg-pure-white border border-light-outline-variant rounded-lg p-10 text-center font-body text-body-sm text-light-on-surface-variant md:col-span-2 xl:col-span-3">
            Tidak ada data yang cocok.
          </div>
        )}
      </div>

      {addLabel && (
        <p className="font-body text-body-sm text-light-on-surface-variant">
          shortcut: {addLabel} dilakukan langsung di database oleh admin sistem.
        </p>
      )}
    </main>
  );
}
