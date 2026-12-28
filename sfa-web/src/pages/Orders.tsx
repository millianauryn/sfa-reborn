import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { useAuthStore } from '../stores/auth';
import { formatIDR, formatDate, localDateISO, type DocumentRow, type DocumentDetail, type MasterData } from '../types';

interface DocumentsResponse { documents: DocumentRow[]; total: number }
interface TimeSessionLite {
  salesman: string | null;
  type: 'visit' | 'travel' | 'break';
  startedAt: string | number;
  endedAt: string | number | null;
}
type StatusFilter = 'all' | 'Draft' | 'Final';

export default function Orders() {
  const role = useAuthStore((s) => s.user?.role);
  const canMutate = role === 'superadmin' || role === 'officer';
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [salesFilter, setSalesFilter] = useState('all');
  const [territoryFilter, setTerritoryFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [pageSizeChoice, setPageSizeChoice] = useState('10');
  const [customSize, setCustomSize] = useState('10');

  useEffect(() => { setPage(1); }, [search, statusFilter, salesFilter, territoryFilter]);

  const { data, isError, refetch } = useQuery<DocumentsResponse>({
    queryKey: ['documents'],
    queryFn: () => api.get('/api/documents?limit=500'),
  });
  const { data: master } = useQuery<MasterData>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const { data: detailData } = useQuery<{ document: DocumentDetail }>({
    queryKey: ['document', selectedId],
    queryFn: () => api.get(`/api/documents/${selectedId}`),
    enabled: selectedId !== null,
  });

  // Active visits (moved from the Visits page): sales currently inside an outlet.
  const todayStr = localDateISO();
  const { data: sessionsData } = useQuery<{ sessions: TimeSessionLite[] }>({
    queryKey: ['time-sessions-live', todayStr],
    queryFn: () => api.get(`/api/tracking/time-sessions?date=${todayStr}`),
    refetchInterval: 30_000,
  });
  const activeVisits = (sessionsData?.sessions ?? [])
    .filter((s) => s.type === 'visit' && s.endedAt == null).length;

  // Per-sales today status: ordered / not ordered / not attended / day not ended.
  const { data: dayStatus } = useQuery<{
    totalSales: number; ordered: number; notOrdered: number;
    notAttended: number; notEndedDay: number;
    rows: Array<{ salesman: string; ordered: boolean; attended: boolean; endedDay: boolean }>;
  }>({
    queryKey: ['sales-day-status', todayStr],
    queryFn: () => api.get(`/api/reports/sales-day-status?date=${todayStr}`),
    refetchInterval: 60_000,
    retry: false,
  });
  const names = (fn: (r: NonNullable<typeof dayStatus>['rows'][number]) => boolean) =>
    (dayStatus?.rows ?? []).filter(fn).map((r) => r.salesman).join(', ') || '-';

  const docs = data?.documents ?? [];
  const salesmen = useMemo(
    () => Array.from(new Set(docs.map((d) => d.salesman).filter(Boolean))) as string[],
    [docs],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const branch = territoryFilter === 'all'
      ? null
      : (master?.branches ?? []).find((b) => String(b.id) === territoryFilter) ?? null;
    const territoryTerms = branch
      ? [branch.name, branch.city].filter(Boolean).map((v) => String(v).toLowerCase())
      : [];
    return docs.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (salesFilter !== 'all' && d.salesman !== salesFilter) return false;
      if (territoryTerms.length > 0) {
        const w = (d.wilayah ?? '').toLowerCase();
        if (!territoryTerms.some((term) => w.includes(term))) return false;
      }
      if (!q) return true;
      return [d.salesman, d.product, d.period, d.wilayah, `DOC-${d.id}`]
        .some((v) => v?.toLowerCase?.().includes(q));
    });
  }, [docs, search, statusFilter, salesFilter, territoryFilter, master]);

  const pageSize = pageSizeChoice === 'custom'
    ? Math.min(500, Math.max(1, Number(customSize.replace(/[^0-9]/g, '')) || 10))
    : Number(pageSizeChoice);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pagedDocs = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const doc = detailData?.document;

  const finalize = async (id: number) => {
    await api.post(`/api/documents/${id}/finalize`);
    queryClient.invalidateQueries({ queryKey: ['documents'] });
    queryClient.invalidateQueries({ queryKey: ['document', id] });
  };

  const exportCsv = () => {
    const header = 'Faktur,Salesman,Wilayah,Produk,Periode,Status,Total';
    const rows = filtered.map((d) =>
      [`DOC-${d.id}`, d.salesman ?? '', d.wilayah ?? '', d.product ?? '', d.period ?? '', d.status, d.grandTotal ?? 0]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sfa-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Field Orders"
        description="Real-time & offline-synced dokumen order"
        actions={
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover transition-colors duration-state-change ease-state-change"
          >
            <Icon name="download" size={16} />
            <span className="whitespace-nowrap">Export CSV / Excel</span>
          </button>
        }
      />

      {isError && <ErrorBanner message="Gagal memuat dokumen." onRetry={() => refetch()} />}

      {/* Sales today status + active visits (moved here from Visits) */}
      <section aria-label="Ringkasan Sales Hari Ini" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2.5">
        {[
          {
            label: 'Sudah Order',
            value: dayStatus?.ordered,
            hint: `dari ${dayStatus?.totalSales ?? '-'} sales`,
            names: names((r) => r.ordered),
          },
          {
            label: 'Belum Order',
            value: dayStatus?.notOrdered,
            hint: `dari ${dayStatus?.totalSales ?? '-'} sales`,
            names: names((r) => !r.ordered),
          },
          {
            label: 'Belum Absen',
            value: dayStatus?.notAttended,
            hint: 'belum ada aktivitas tercatat',
            names: names((r) => !r.attended),
          },
          {
            label: 'Belum End of Day',
            value: dayStatus?.notEndedDay,
            hint: 'hari belum ditutup',
            names: names((r) => !r.endedDay),
          },
          {
            label: 'Sedang Kunjungan',
            value: activeVisits,
            hint: 'sales di outlet sekarang',
            names: '',
          },
        ].map((c) => (
          <article
            key={c.label}
            title={c.names || undefined}
            className="bg-pure-white rounded-lg border border-light-outline-variant px-3.5 py-2.5 flex items-start justify-between gap-2"
          >
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="font-label text-label-sm text-light-on-surface-variant">{c.label}</span>
              <p className="font-headline text-headline-md text-light-on-surface tabular-nums">
                {c.value ?? '-'} <span className="font-body text-body-sm text-light-on-surface-variant">sales</span>
              </p>
              <span className="font-body text-body-sm text-light-on-surface-variant truncate">{c.hint}</span>
            </div>
            <span className="w-2 h-2 rounded-full bg-gps-verified animate-pulse shrink-0 mt-1" />
          </article>
        ))}
      </section>

      {/* Filter bar */}
      <section
        aria-label="Order Filters"
        className="bg-pure-white border border-light-outline-variant rounded-md p-3 grid gap-2.5 items-center grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Select
          ariaLabel="Filter by Sales Rep"
          value={salesFilter}
          onChange={setSalesFilter}
          options={[
            { value: 'all', label: 'All Sales Reps' },
            ...salesmen.map((s) => ({ value: s, label: s })),
          ]}
        />

        <Select
          ariaLabel="Filter by Territory"
          value={territoryFilter}
          onChange={setTerritoryFilter}
          options={[
            { value: 'all', label: 'All Territories' },
            ...(master?.branches ?? []).map((b) => ({ value: String(b.id), label: b.name })),
          ]}
        />

        <Select
          ariaLabel="Filter by Status"
          value={statusFilter}
          onChange={(v) => setStatusFilter(v as StatusFilter)}
          options={[
            { value: 'all', label: 'Status: All' },
            { value: 'Draft', label: 'Draft Only' },
            { value: 'Final', label: 'Final Only' },
          ]}
        />

        <div className="relative flex items-center">
          <Icon name="search" size={16} className="text-light-on-surface-variant absolute left-2.5 pointer-events-none" />
          <input
            type="search"
            aria-label="Search by Faktur or Wilayah"
            placeholder="Search Faktur No or Wilayah..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:bg-pure-white focus:border-obsidian-charcoal focus:ring-0"
          />
        </div>
      </section>

      {/* Table + drawer */}
      <div className="flex gap-4 items-start">
        <section aria-label="Field Orders Table" className="flex-1 min-w-0 bg-pure-white border border-light-outline-variant rounded-lg p-3 flex flex-col gap-3">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2.5 pr-1.5 font-label text-label-sm uppercase tracking-wider whitespace-nowrap">Faktur No</th>
                  <th className="py-2.5 px-1.5 font-label text-label-sm uppercase tracking-wider whitespace-nowrap">Time</th>
                  <th className="py-2.5 px-1.5 font-label text-label-sm uppercase tracking-wider whitespace-nowrap">Sales Rep</th>
                  <th className="py-2.5 px-1.5 font-label text-label-sm uppercase tracking-wider whitespace-nowrap">Wilayah</th>
                  <th className="py-2.5 px-1.5 font-label text-label-sm uppercase tracking-wider whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-1.5 font-label text-label-sm uppercase tracking-wider whitespace-nowrap">Produk</th>
                  <th className="py-2.5 px-1.5 font-label text-label-sm uppercase tracking-wider text-right whitespace-nowrap">Total</th>
                  <th className="py-2.5 pl-1.5 font-label text-label-sm uppercase tracking-wider text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {pagedDocs.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 pr-1.5">
                      <span className="font-mono text-mono-sm tabular-nums text-enterprise-blue whitespace-nowrap">DOC-{String(d.id).padStart(4, '0')}</span>
                    </td>
                    <td className="py-2 px-1.5">
                      <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">
                        {formatDate(d.updatedAt)}
                      </span>
                    </td>
                    <td className="py-2 px-1.5">
                      <span className="font-body text-body-sm text-light-on-surface whitespace-nowrap">{d.salesman ?? '-'}</span>
                    </td>
                    <td className="py-2 px-1.5">
                      <span className="font-label text-label-lg text-light-on-surface whitespace-nowrap">{d.wilayah ?? '-'}</span>
                    </td>
                    <td className="py-2 px-1.5">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border whitespace-nowrap ${
                        d.status === 'Final'
                          ? 'bg-gps-verified-soft border-gps-verified'
                          : 'bg-crimson-red-soft border-crimson-red'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${d.status === 'Final' ? 'bg-gps-verified' : 'bg-crimson-red'} shrink-0`} />
                        <span className="font-label text-label-sm text-light-on-surface whitespace-nowrap">{d.status}</span>
                      </span>
                      {!!d.nonPjp && (
                        <span className="ml-1 inline-flex items-center px-2 py-0.5 rounded-full border border-amber-600 bg-amber-50 whitespace-nowrap">
                          <span className="font-label text-label-sm text-amber-700 whitespace-nowrap">Non PJP</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-1.5">
                      <span className="font-body text-body-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">{d.product ?? '-'}</span>
                    </td>
                    <td className="py-3 px-1.5 text-right">
                      <span className="font-mono text-mono-sm tabular-nums text-light-on-surface whitespace-nowrap">{formatIDR(d.grandTotal)}</span>
                    </td>
                    <td className="py-2 pl-1.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {canMutate && d.status === 'Draft' && (
                          <button
                            type="button"
                            onClick={() => finalize(d.id)}
                            className="inline-flex items-center px-2.5 py-1 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal hover:bg-sidebar-hover transition-colors duration-state-change ease-state-change whitespace-nowrap"
                          >
                            <span className="font-label text-label-sm whitespace-nowrap">Finalisasi</span>
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Open line-item drawer for DOC-${d.id}`}
                          onClick={() => setSelectedId(d.id)}
                          className="w-6 h-6 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal inline-flex items-center justify-center hover:bg-sidebar-hover transition-colors duration-state-change ease-state-change shrink-0"
                        >
                          <Icon name="chevron_right" size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">
                      Tidak ada dokumen yang cocok.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3" aria-label="Pagination orders">
            <span className="font-body text-body-sm tabular-nums text-light-on-surface-variant">
              Menampilkan {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–{Math.min(filtered.length, safePage * pageSize)} dari {filtered.length} • Halaman {safePage} dari {pageCount}
            </span>
            <div className="flex items-center gap-2">
              <Select ariaLabel="Jumlah per halaman" value={pageSizeChoice} onChange={(v) => { setPageSizeChoice(v); setPage(1); }} options={[
                { value: '10', label: '10 / halaman' },
                { value: '25', label: '25 / halaman' },
                { value: '50', label: '50 / halaman' },
                { value: '100', label: '100 / halaman' },
                { value: 'custom', label: 'Custom...' },
              ]} />
              {pageSizeChoice === 'custom' && (
                <input type="number" aria-label="Jumlah custom per halaman" min={1} max={500} value={customSize} onChange={(e) => { setCustomSize(e.target.value); setPage(1); }} className="h-8 w-24 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal" />
              )}
              <button type="button" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="min-h-10 px-3 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm hover:bg-map-ground disabled:opacity-50">Sebelumnya</button>
              <button type="button" disabled={safePage >= pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))} className="min-h-10 px-3 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm hover:bg-map-ground disabled:opacity-50">Berikutnya</button>
            </div>
          </div>
        </section>

        {/* Line-item drawer */}
        {selectedId !== null && doc && (
          <article className="w-80 shrink-0 bg-pure-white rounded-xl p-4 hud-shadow border border-light-outline-variant flex flex-col gap-3 sticky top-4">
            <header className="flex flex-col items-start gap-2">
              <div className="flex flex-col gap-0.5 w-full">
                <h2 className="font-headline text-headline-md text-light-on-surface whitespace-nowrap">
                  DOC-{String(doc.id).padStart(4, '0')}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {doc.salesman ?? '-'} • {formatDate(doc.updatedAt)}
                </p>
              </div>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm ${
                doc.status === 'Final' ? 'bg-gps-verified text-on-gps-verified' : 'bg-crimson-red text-on-crimson-red'
              }`}>
                <Icon name={doc.status === 'Final' ? 'verified' : 'schedule'} size={14} />
                <span className="tabular-nums">{doc.status}</span>
              </span>
            </header>

            <div className="rounded-lg bg-map-ground p-3 border border-light-outline-variant flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Grand Total</span>
              <p className="font-label text-label-lg tabular-nums text-light-on-surface">{formatIDR(doc.grandTotal)}</p>
            </div>

            {doc.subtotal != null && (
              <div className="rounded-lg bg-map-ground p-3 border border-light-outline-variant flex flex-col gap-1 font-body text-body-sm tabular-nums">
                <div className="flex justify-between"><span className="text-light-on-surface-variant">Subtotal</span><span className="text-light-on-surface">{formatIDR(doc.subtotal)}</span></div>
                <div className="flex justify-between"><span className="text-light-on-surface-variant">Diskon</span><span className="text-crimson-red">-{formatIDR(doc.discountTotal ?? 0)}</span></div>
                <div className="flex justify-between"><span className="text-light-on-surface-variant">PPN {doc.taxRate ?? 0}%</span><span className="text-light-on-surface">{formatIDR(doc.taxTotal ?? 0)}</span></div>
                <div className="flex justify-between border-t border-light-outline-variant pt-1 font-label text-label-lg"><span className="text-light-on-surface">Grand Total</span><span className="text-light-on-surface">{formatIDR(doc.grandTotal ?? 0)}</span></div>
              </div>
            )}

            {(() => {
              const meta = (doc.kwitansi && typeof doc.kwitansi === 'object')
                ? doc.kwitansi as Record<string, any> : null;
              const entries = meta
                ? [
                    ['PONO', meta.pono],
                    ['TOP', meta.topDays != null ? `${meta.topDays} hari` : null],
                    ['Tgl Kirim', meta.deliveryDate],
                    ['Tipe Order', meta.orderType],
                    ['Split Invoice', meta.splitInvoice != null ? formatIDR(Number(meta.splitInvoice)) : null],
                  ].filter(([, v]) => v != null && v !== '')
                : [];
              if (entries.length === 0) return null;
              return (
                <div className="rounded-lg bg-map-ground p-3 border border-light-outline-variant grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {entries.map(([label, value]) => (
                    <div key={String(label)} className="flex flex-col">
                      <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">{String(label)}</span>
                      <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">{String(value)}</span>
                    </div>
                  ))}
                </div>
              );
            })()}

            {doc.photoUrl && (
              <a
                href={doc.photoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 self-start px-3 py-1.5 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-lg text-light-on-surface hover:bg-map-ground transition-colors duration-state-change ease-state-change"
              >
                Lihat foto kunjungan
              </a>
            )}

            {(doc.orderLines ?? []).length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Order Lines</span>
                {doc.orderLines.map((l) => (
                  <div key={l.id} className="flex justify-between items-baseline gap-3 text-body-sm bg-map-ground rounded-DEFAULT px-3 py-2">
                    <span className="text-light-on-surface truncate">
                      {l.productName ?? `Produk #${l.productId}`} • {l.uom ?? '-'}
                    </span>
                    <span className="text-light-on-surface-variant tabular-nums whitespace-nowrap">
                      {l.qty} x {formatIDR(l.unitPrice)} = {formatIDR(l.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <footer>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="w-full inline-flex items-center justify-between gap-3 px-4 py-2.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover transition-colors duration-state-change ease-state-change"
              >
                <span>Tutup Detail</span>
                <span className="w-6 h-6 rounded-full bg-pure-white text-obsidian-charcoal inline-flex items-center justify-center shrink-0">
                  <Icon name="close" size={16} />
                </span>
              </button>
            </footer>
          </article>
        )}
      </div>
    </main>
  );
}
