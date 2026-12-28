import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner, LoadingRows } from '../components/Feedback';
import { api } from '../api';
import { formatIDR, formatDate } from '../types';

interface OutletRow { id: number; name: string; city: string | null; creditLimit: number | null }
interface OutletsResponse { outlets: OutletRow[] }
interface ArInvoice {
  id: number; faktur: string; salesman: string | null; period: string | null;
  amount: number; paid: number; open: number; createdAt: string;
}
interface ArResponse {
  outlet: { id: number; name: string; creditLimit: number };
  invoicedTotal: number; paidTotal: number; outstanding: number; utilization: number;
  invoices: ArInvoice[];
}
interface PaymentRow {
  id: number; outletId: number | null; documentId: number | null;
  amount: number; method: string | null; note: string | null;
  tenders?: Array<{ method: string; amount: number; reference: string | null }> | null;
  dueDate?: string | null; materai?: number | null; proofUrl?: string | null;
  createdAt: string; outletName: string | null;
}
interface PaymentsResponse { payments: PaymentRow[]; total: number }

const PAYMENT_METHODS = ['Tunai', 'Transfer', 'Cheq', 'Giro', 'QRIS'];

export default function PaymentsPage() {
  const queryClient = useQueryClient();
  const [outletId, setOutletId] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [method, setMethod] = useState('Tunai');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSizeChoice, setPageSizeChoice] = useState('10');
  const [customSize, setCustomSize] = useState('10');

  const { data: outletsData, isError: outletsError, refetch: refetchOutlets } = useQuery<OutletsResponse>({
    queryKey: ['outlets'],
    queryFn: () => api.get('/api/outlets'),
    staleTime: 300_000,
  });
  const outlets = outletsData?.outlets ?? [];
  const activeOutletId = outletId || (outlets[0] ? String(outlets[0].id) : '');

  const { data: ar, isError: arError, refetch: refetchAr } = useQuery<ArResponse>({
    queryKey: ['ar', activeOutletId],
    queryFn: () => api.get(`/api/ar?outlet_id=${activeOutletId}`),
    enabled: activeOutletId !== '',
  });
  const { data: history, isError: historyError, refetch: refetchHistory } = useQuery<PaymentsResponse>({
    queryKey: ['payments', activeOutletId],
    queryFn: () => api.get(`/api/payments?outlet_id=${activeOutletId}&limit=50`),
    enabled: activeOutletId !== '',
  });

  useEffect(() => { setPage(1); }, [activeOutletId]);

  const allPayments = history?.payments ?? [];
  const payPageSize = pageSizeChoice === 'custom'
    ? Math.min(500, Math.max(1, Number(customSize.replace(/[^0-9]/g, '')) || 10))
    : Number(pageSizeChoice);
  const payPageCount = Math.max(1, Math.ceil(allPayments.length / payPageSize));
  const safePayPage = Math.min(page, payPageCount);
  const pagedPayments = allPayments.slice((safePayPage - 1) * payPageSize, safePayPage * payPageSize);

  const openInvoices = useMemo(
    () => (ar?.invoices ?? []).filter((i) => i.open > 0),
    [ar],
  );
  const selectedInvoice = openInvoices.find((i) => String(i.id) === documentId);

  const submit = async () => {
    setFormError(null);
    const parsed = Number(amount.replace(/[^0-9]/g, ''));
    if (!activeOutletId) return setFormError('Pilih outlet dulu.');
    if (!selectedInvoice) return setFormError('Pilih faktur terbuka.');
    if (!Number.isFinite(parsed) || parsed <= 0) return setFormError('Nominal harus lebih dari 0.');
    if (parsed > selectedInvoice.open) return setFormError(`Nominal melebihi sisa tagihan (${formatIDR(selectedInvoice.open)}).`);
    setSaving(true);
    try {
      await api.post('/api/payments', {
        outletId: Number(activeOutletId),
        documentId: selectedInvoice.id,
        amount: parsed,
        method,
        note: note.trim() || null,
      });
      setAmount('');
      setNote('');
      setDocumentId('');
      queryClient.invalidateQueries({ queryKey: ['ar', activeOutletId] });
      queryClient.invalidateQueries({ queryKey: ['payments', activeOutletId] });
    } catch (e: any) {
      setFormError(e?.message ?? 'Pembayaran gagal disimpan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Payments & AR"
        description="Penagihan piutang, limit kredit, dan riwayat pembayaran outlet"
      />

      {(outletsError || arError || historyError) && (
        <ErrorBanner
          message="Gagal memuat data pembayaran."
          onRetry={() => { refetchOutlets(); refetchAr(); refetchHistory(); }}
        />
      )}

      <section aria-label="Pilih Outlet" className="bg-pure-white border border-light-outline-variant rounded-md p-3 grid gap-2.5 grid-cols-1 sm:grid-cols-2">
        <Select
          ariaLabel="Pilih outlet"
          value={activeOutletId}
          onChange={(v) => { setOutletId(v); setDocumentId(''); setAmount(''); }}
          options={outlets.map((o) => ({ value: String(o.id), label: o.name }))}
        />
        <div className="flex items-center justify-end gap-2 font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
          <Icon name="account_balance_wallet" size={16} />
          <span>Limit {formatIDR(ar?.outlet.creditLimit ?? 0)} • Terpakai {formatIDR(ar?.outstanding ?? 0)}</span>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {/* AR summary + open invoices */}
        <section aria-label="Ringkasan AR" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-headline-md text-light-on-surface">Sisa Tagihan</h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-label-sm tabular-nums">
              {(ar?.utilization ?? 0).toFixed(1)}% limit
            </span>
          </header>
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <span className="flex items-baseline gap-2">
              <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">{formatIDR(ar?.outstanding ?? 0)}</span>
              <span className="font-label text-label-md text-light-on-surface-variant">outstanding</span>
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
              {formatIDR(ar?.paidTotal ?? 0)} dari {formatIDR(ar?.invoicedTotal ?? 0)} terbayar
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-map-block-light overflow-hidden" role="progressbar" aria-valuenow={ar?.utilization ?? 0} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-electric-lime" style={{ width: `${Math.min(ar?.utilization ?? 0, 100)}%` }} />
          </div>

          <h3 className="font-label text-label-md text-light-on-surface-variant uppercase tracking-wider">Faktur Terbuka</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Faktur</th>
                  <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Nilai</th>
                  <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Terbayar</th>
                  <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider text-right">Terbuka</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {openInvoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2 pr-3 font-mono text-mono-sm text-light-on-surface">{inv.faktur}
                      <span className="block font-body text-body-sm text-light-on-surface-variant">{inv.salesman ?? '-'} • {inv.period ?? '-'}</span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums">{formatIDR(inv.amount)}</td>
                    <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{formatIDR(inv.paid)}</td>
                    <td className="py-2 pl-3 text-right font-mono text-mono-sm tabular-nums text-crimson-red">{formatIDR(inv.open)}</td>
                  </tr>
                ))}
                {openInvoices.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                      Tidak ada faktur terbuka untuk outlet ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Record payment */}
        <section aria-label="Catat Pembayaran" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
          <h2 className="font-headline text-headline-md text-light-on-surface">Catat Pembayaran</h2>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Faktur</span>
            <Select
              ariaLabel="Pilih faktur"
              value={documentId}
              onChange={(v) => {
                setDocumentId(v);
                const inv = openInvoices.find((i) => String(i.id) === v);
                setAmount(inv ? String(inv.open) : '');
              }}
              options={[
                { value: '', label: 'Pilih faktur terbuka' },
                ...openInvoices.map((i) => ({ value: String(i.id), label: `${i.faktur} • ${formatIDR(i.open)}` })),
              ]}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Metode</span>
            <Select
              ariaLabel="Metode pembayaran"
              value={method}
              onChange={setMethod}
              options={PAYMENT_METHODS.map((m) => ({ value: m, label: m }))}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Nominal (Rp)</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Nominal pembayaran"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-mono text-mono-md tabular-nums text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Catatan</span>
            <input
              type="text"
              aria-label="Catatan pembayaran"
              placeholder="Opsional"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-body text-body-md text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
            />
          </label>

          {formError && <p role="alert" className="font-body text-body-sm text-crimson-red">{formError}</p>}

          <button
            type="button"
            onClick={submit}
            disabled={saving || !selectedInvoice}
            className="inline-flex items-center justify-center gap-2 h-8 px-4 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover disabled:opacity-50 disabled:pointer-events-none transition-colors duration-state-change ease-state-change"
          >
            <Icon name="payments" size={16} />
            {saving ? 'Menyimpan...' : 'Simpan Pembayaran'}
          </button>
        </section>
      </div>

      {/* Payment history */}
      <section aria-label="Riwayat Pembayaran" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <header className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-headline-md text-light-on-surface">Riwayat Pembayaran</h2>
          <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{history?.total ?? 0} pembayaran</span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Tanggal</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Outlet</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Faktur</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Metode</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider text-right">Nominal</th>
                <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {pagedPayments.map((p) => (
                <tr key={p.id}>
                  <td className="py-2 pr-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">{formatDate(p.createdAt)}</td>
                  <td className="py-2 px-3 font-body text-body-sm text-light-on-surface">{p.outletName ?? '-'}</td>
                  <td className="py-2 px-3 font-mono text-mono-sm text-light-on-surface-variant">{p.documentId != null ? `DOC-${String(p.documentId).padStart(4, '0')}` : '-'}</td>
                  <td className="py-2 px-3 font-label text-label-md text-light-on-surface">
                    {p.tenders?.length
                      ? p.tenders.map((t) => `${t.method} ${formatIDR(t.amount)}${t.reference ? ` (${t.reference})` : ''}`).join(' + ')
                      : p.method ?? 'Tunai'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(p.amount)}</td>
                  <td className="py-2 pl-3 font-body text-body-sm text-light-on-surface-variant max-w-[280px]">
                    <span className="truncate block">{p.note ?? '-'}</span>
                    {p.proofUrl && (
                      <a href={p.proofUrl} target="_blank" rel="noreferrer" className="font-label text-label-sm text-enterprise-blue underline underline-offset-2">
                        Lihat bukti bayar
                      </a>
                    )}
                  </td>
                </tr>
              ))}
              {history && history.payments.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                    Belum ada pembayaran untuk outlet ini.
                  </td>
                </tr>
              )}
              {!history && (
                <tr>
                  <td colSpan={6}><LoadingRows label="Memuat pembayaran" /></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3" aria-label="Pagination riwayat pembayaran">
          <span className="font-body text-body-sm tabular-nums text-light-on-surface-variant">
            Menampilkan {allPayments.length === 0 ? 0 : (safePayPage - 1) * payPageSize + 1}–{Math.min(allPayments.length, safePayPage * payPageSize)} dari {allPayments.length} • Halaman {safePayPage} dari {payPageCount}
          </span>
          <div className="flex items-center gap-2">
            <Select ariaLabel="Jumlah per halaman" value={pageSizeChoice} onChange={(v) => { setPageSizeChoice(v); setPage(1); }} options={[
              { value: '10', label: '10 / halaman' },
              { value: '25', label: '25 / halaman' },
              { value: '50', label: '50 / halaman' },
              { value: 'custom', label: 'Custom...' },
            ]} />
            {pageSizeChoice === 'custom' && (
              <input type="number" aria-label="Jumlah custom per halaman" min={1} max={500} value={customSize} onChange={(e) => { setCustomSize(e.target.value); setPage(1); }} className="h-8 w-24 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal" />
            )}
            <button type="button" disabled={safePayPage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="min-h-10 px-3 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm hover:bg-map-ground disabled:opacity-50">Sebelumnya</button>
            <button type="button" disabled={safePayPage >= payPageCount} onClick={() => setPage((p) => Math.min(payPageCount, p + 1))} className="min-h-10 px-3 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm hover:bg-map-ground disabled:opacity-50">Berikutnya</button>
          </div>
        </div>
      </section>
    </main>
  );
}
