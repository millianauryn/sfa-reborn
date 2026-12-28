import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatDate, formatIDR, type DocumentRow } from '../types';

interface VerificationRow {
  id: number;
  documentId: number;
  status: 'pending' | 'verified' | 'rejected';
  note: string | null;
  requestedBy: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  document: { id: number; salesman: string | null; period: string | null; grandTotal: number | null; status: string; wilayah: string | null } | null;
}
interface VerificationsResponse { verifications: VerificationRow[] }
interface DocumentsResponse { documents: DocumentRow[] }

const STATUS_LABEL: Record<string, string> = {
  pending: 'Menunggu', verified: 'Terverifikasi', rejected: 'Ditolak',
};
const statusClass = (s: string) =>
  s === 'verified' ? 'bg-gps-verified-soft border-gps-verified'
    : s === 'rejected' ? 'bg-crimson-red-soft border-crimson-red'
      : 'bg-warm-amber-soft border-warm-amber';

export default function InvoiceVerificationsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('pending');
  const [documentId, setDocumentId] = useState('');
  const [newNote, setNewNote] = useState('');
  const [decisionNote, setDecisionNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, isError, refetch } = useQuery<VerificationsResponse>({
    queryKey: ['invoice-verifications', statusFilter],
    queryFn: () => api.get(`/api/invoice-verifications${statusFilter === 'all' ? '' : `?status=${statusFilter}`}`),
  });
  const { data: docsData } = useQuery<DocumentsResponse>({
    queryKey: ['documents'],
    queryFn: () => api.get('/api/documents?limit=500'),
  });

  const finalDocs = useMemo(
    () => (docsData?.documents ?? []).filter((d) => d.status === 'Final'),
    [docsData],
  );
  const rows = data?.verifications ?? [];

  const create = async () => {
    setError(null);
    if (!documentId) return setError('Pilih dokumen final.');
    try {
      await api.post('/api/invoice-verifications', { documentId: Number(documentId), note: newNote.trim() || null });
      setDocumentId('');
      setNewNote('');
      queryClient.invalidateQueries({ queryKey: ['invoice-verifications'] });
    } catch (e: any) {
      setError(e?.message ?? 'Gagal mengirim verifikasi.');
    }
  };

  const decide = async (row: VerificationRow, status: 'verified' | 'rejected') => {
    setBusyId(row.id);
    setError(null);
    try {
      await api.post(`/api/invoice-verifications/${row.id}/decide`, { status, note: decisionNote.trim() || undefined });
      setDecisionNote('');
      queryClient.invalidateQueries({ queryKey: ['invoice-verifications'] });
    } catch (e: any) {
      setError(e?.message ?? 'Keputusan gagal disimpan.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader title="Verifikasi Invoice" description="Supervisor memverifikasi faktur final sebelum diproses" />
      {isError && <ErrorBanner message="Gagal memuat verifikasi." onRetry={() => refetch()} />}
      {error && <ErrorBanner message={error} />}

      <section aria-label="Ajukan Verifikasi" className="bg-pure-white border border-light-outline-variant rounded-md p-3 grid gap-2.5 grid-cols-1 sm:grid-cols-4 items-end">
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="font-label text-label-sm text-light-on-surface-variant">Dokumen Final</span>
          <Select
            ariaLabel="Pilih dokumen final"
            value={documentId}
            onChange={setDocumentId}
            options={[{ value: '', label: 'Pilih dokumen' }, ...finalDocs.map((d) => ({ value: String(d.id), label: `DOC-${String(d.id).padStart(4, '0')} • ${d.salesman ?? '-'} • ${formatIDR(d.grandTotal)}` }))]}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">Catatan (opsional)</span>
          <input
            type="text"
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder="Catatan verifikasi"
            className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-body text-body-md text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
          />
        </label>
        <button
          type="button"
          onClick={create}
          className="h-8 px-4 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover transition-colors duration-state-change ease-state-change"
        >
          Kirim Verifikasi
        </button>
      </section>

      <section aria-label="Daftar Verifikasi" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            {(['pending', 'verified', 'rejected', 'all'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`h-7 px-3 rounded-full border font-label text-label-sm transition-colors duration-state-change ease-state-change ${
                  statusFilter === s
                    ? 'bg-obsidian-charcoal text-on-obsidian-charcoal border-obsidian-charcoal'
                    : 'bg-pure-white text-light-on-surface-variant border-light-outline-variant hover:text-light-on-surface'
                }`}
              >
                {s === 'all' ? 'Semua' : STATUS_LABEL[s]}
              </button>
            ))}
          </div>
          <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{rows.length} baris</span>
        </header>

        <div className="flex flex-col gap-2">
          {rows.map((row) => (
            <article key={row.id} className="rounded-lg border border-light-outline-variant p-3 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-label text-label-lg text-light-on-surface">
                  DOC-{String(row.documentId).padStart(4, '0')} • {row.document?.salesman ?? '-'}
                </span>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border font-label text-label-sm text-light-on-surface ${statusClass(row.status)}`}>
                  {STATUS_LABEL[row.status]}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
                <span>Periode {row.document?.period ?? '-'}</span>
                <span>Nilai {formatIDR(row.document?.grandTotal ?? 0)}</span>
                <span>Diminta {row.requestedBy ?? '-'} • {formatDate(row.createdAt)}</span>
                {row.decidedBy && <span>Diputuskan {row.decidedBy}</span>}
              </div>
              {row.note && <p className="font-body text-body-sm text-light-on-surface">{row.note}</p>}
              {row.status === 'pending' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                    placeholder="Catatan keputusan"
                    aria-label="Catatan keputusan"
                    className="h-8 flex-1 min-w-[160px] rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-body text-body-md text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
                  />
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => decide(row, 'verified')}
                    className="h-8 px-4 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover disabled:opacity-50 transition-colors duration-state-change ease-state-change"
                  >
                    Verifikasi
                  </button>
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => decide(row, 'rejected')}
                    className="h-8 px-4 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-lg text-crimson-red hover:bg-map-ground disabled:opacity-50 transition-colors duration-state-change ease-state-change"
                  >
                    Tolak
                  </button>
                </div>
              )}
            </article>
          ))}
          {rows.length === 0 && (
            <p className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">
              Tidak ada verifikasi pada filter ini.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
