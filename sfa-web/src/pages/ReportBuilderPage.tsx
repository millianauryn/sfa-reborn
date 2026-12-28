import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatDate, type DocumentRow } from '../types';

interface ColumnDef { key: string; label: string; get: (d: DocumentRow) => string }

const COLUMNS: ColumnDef[] = [
  { key: 'faktur', label: 'Faktur', get: (d) => `DOC-${String(d.id).padStart(4, '0')}` },
  { key: 'salesman', label: 'Salesman', get: (d) => d.salesman ?? '' },
  { key: 'outletId', label: 'Outlet ID', get: (d) => (d as any).outletId != null ? String((d as any).outletId) : '' },
  { key: 'wilayah', label: 'Wilayah', get: (d) => d.wilayah ?? '' },
  { key: 'produk', label: 'Produk', get: (d) => d.product ?? '' },
  { key: 'periode', label: 'Periode', get: (d) => d.period ?? '' },
  { key: 'status', label: 'Status', get: (d) => d.status },
  { key: 'total', label: 'Total (Rp)', get: (d) => String(d.grandTotal ?? 0) },
  { key: 'nonPjp', label: 'Non-PJP', get: (d) => ((d as any).nonPjp ? 'Ya' : '') },
  { key: 'dibuat', label: 'Dibuat', get: (d) => formatDate(d.createdAt) },
  { key: 'diubah', label: 'Diubah', get: (d) => formatDate(d.updatedAt) },
];

export default function ReportBuilderPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState<string[]>(COLUMNS.map((c) => c.key));

  const { data, isError, refetch } = useQuery<{ documents: DocumentRow[] }>({
    queryKey: ['documents-report-builder'],
    queryFn: () => api.get('/api/documents?limit=500'),
  });
  const docs = data?.documents ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (status !== 'all' && d.status !== status) return false;
      if (!q) return true;
      return [d.salesman, d.product, d.period, d.wilayah, `DOC-${d.id}`]
        .some((v) => v?.toLowerCase?.().includes(q));
    });
  }, [docs, search, status]);

  const activeCols = COLUMNS.filter((c) => selected.includes(c.key));

  const toggleCol = (key: string) => {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const exportCsv = () => {
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      activeCols.map((c) => esc(c.label)).join(','),
      ...filtered.map((d) => activeCols.map((c) => esc(c.get(d))).join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sfa-report-builder.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Report Builder"
        description="Pilih kolom, filter, preview, lalu export CSV"
        actions={
          <button type="button" onClick={exportCsv} disabled={filtered.length === 0 || activeCols.length === 0} className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover disabled:opacity-50">
            Export CSV ({filtered.length} baris)
          </button>
        }
      />
      {isError && <ErrorBanner message="Gagal memuat dokumen." onRetry={() => refetch()} />}

      <section aria-label="Filter dan Kolom" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-3">
        <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2">
          <input
            type="search"
            aria-label="Cari report"
            placeholder="Cari salesman, produk, wilayah, faktur..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 rounded-DEFAULT border border-light-outline-variant px-3 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
          />
          <Select ariaLabel="Filter status" value={status} onChange={setStatus} options={[
            { value: 'all', label: 'Semua Status' },
            { value: 'Draft', label: 'Draft' },
            { value: 'Final', label: 'Final' },
          ]} />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Pilih kolom">
          {COLUMNS.map((c) => {
            const on = selected.includes(c.key);
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => toggleCol(c.key)}
                aria-pressed={on}
                className={`min-h-10 px-3 rounded-full border font-label text-label-sm ${on ? 'bg-obsidian-charcoal text-on-obsidian-charcoal border-obsidian-charcoal' : 'bg-pure-white text-light-on-surface border-light-outline-variant hover:bg-map-ground'}`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-label="Preview Report" className="bg-pure-white border border-light-outline-variant rounded-md p-4 overflow-auto" style={{ maxHeight: '55vh' }}>
        <table className="w-full text-left border-collapse min-w-[720px]">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              {activeCols.map((c) => (
                <th key={c.key} className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider whitespace-nowrap">{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {filtered.slice(0, 100).map((d) => (
              <tr key={d.id}>
                {activeCols.map((c) => (
                  <td key={c.key} className="py-2 pr-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">{c.get(d)}</td>
                ))}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={Math.max(activeCols.length, 1)} className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">Tidak ada baris cocok dengan filter.</td></tr>
            )}
          </tbody>
        </table>
        <p className="font-body text-body-sm text-light-on-surface-variant mt-2">Preview dibatasi 100 baris pertama. Export CSV berisi seluruh {filtered.length} baris hasil filter.</p>
      </section>
    </main>
  );
}
