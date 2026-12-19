import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { formatDate, formatIDR } from '../types';

interface ApprovalRow {
  id: number;
  type: 'outlet' | 'attendance' | 'deposit';
  status: 'pending' | 'approved' | 'rejected';
  payload: Record<string, any>;
  requestedBy: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
  createdAt: string;
}
interface ApprovalsResponse { approvals: ApprovalRow[]; pending: number }

const TYPE_LABEL: Record<string, string> = {
  outlet: 'Outlet Baru (NOO)',
  attendance: 'Absensi',
  deposit: 'Setoran Bank',
};

function payloadSummary(a: ApprovalRow): string {
  const p = a.payload ?? {};
  if (a.type === 'outlet') {
    return [p.name, p.ownerName, p.city, p.latitude != null ? `${p.latitude}, ${p.longitude}` : null]
      .filter(Boolean).join(' • ');
  }
  if (a.type === 'attendance') {
    return [`Absen ${p.action === 'out' ? 'pulang' : 'masuk'}`,
      p.latitude != null ? `${p.latitude}, ${p.longitude}` : null].filter(Boolean).join(' • ');
  }
  return [p.amount != null ? formatIDR(Number(p.amount)) : null, p.bankName, p.reference]
    .filter(Boolean).join(' • ');
}

const statusClass = (s: string) =>
  s === 'approved' ? 'bg-gps-verified-soft border-gps-verified'
    : s === 'rejected' ? 'bg-crimson-red-soft border-crimson-red'
      : 'bg-warm-amber-soft border-warm-amber';

export default function ApprovalsPage() {
  const queryClient = useQueryClient();
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [note, setNote] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isError, refetch } = useQuery<ApprovalsResponse>({
    queryKey: ['approvals', typeFilter, statusFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (typeFilter !== 'all') qs.set('type', typeFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      return api.get(`/api/approvals?${qs.toString()}`);
    },
  });

  const decide = async (a: ApprovalRow, status: 'approved' | 'rejected') => {
    setBusyId(a.id);
    setActionError(null);
    try {
      await api.post(`/api/approvals/${a.id}/decide`, { status, note: note.trim() || undefined });
      setNote('');
      queryClient.invalidateQueries({ queryKey: ['approvals'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    } catch (e: any) {
      setActionError(e?.message ?? 'Keputusan gagal disimpan.');
    } finally {
      setBusyId(null);
    }
  };

  const rows = data?.approvals ?? [];

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Approval Center"
        description="Antrian persetujuan outlet baru, absensi, dan setoran bank"
      />

      {isError && <ErrorBanner message="Gagal memuat antrian approval." onRetry={() => refetch()} />}
      {actionError && <ErrorBanner message={actionError} />}

      <section aria-label="Filter Approval" className="bg-pure-white border border-light-outline-variant rounded-md p-3 grid gap-2.5 grid-cols-1 sm:grid-cols-3">
        <Select
          ariaLabel="Filter tipe approval"
          value={typeFilter}
          onChange={setTypeFilter}
          options={[
            { value: 'all', label: 'Semua Tipe' },
            { value: 'outlet', label: 'Outlet Baru' },
            { value: 'attendance', label: 'Absensi' },
            { value: 'deposit', label: 'Setoran' },
          ]}
        />
        <Select
          ariaLabel="Filter status approval"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'pending', label: 'Pending' },
            { value: 'approved', label: 'Approved' },
            { value: 'rejected', label: 'Rejected' },
            { value: 'all', label: 'Semua Status' },
          ]}
        />
        <input
          type="text"
          aria-label="Catatan keputusan"
          placeholder="Catatan keputusan (opsional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-body text-body-md text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
        />
      </section>

      <section aria-label="Daftar Approval" className="bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
        <header className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-headline-md text-light-on-surface">Antrian</h2>
          <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{rows.length} baris</span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 pr-3 font-label text-label-sm uppercase tracking-wider">Tipe</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Ringkasan</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Diajukan</th>
                <th className="py-2 px-3 font-label text-label-sm uppercase tracking-wider">Status</th>
                <th className="py-2 pl-3 font-label text-label-sm uppercase tracking-wider text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {rows.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 pr-3 font-label text-label-md text-light-on-surface whitespace-nowrap">{TYPE_LABEL[a.type] ?? a.type}</td>
                  <td className="py-2 px-3 font-body text-body-sm text-light-on-surface">{payloadSummary(a)}</td>
                  <td className="py-2 px-3 font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">
                    {a.requestedBy ?? '-'}
                    <span className="block">{formatDate(a.createdAt)}</span>
                  </td>
                  <td className="py-2 px-3">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border whitespace-nowrap ${statusClass(a.status)}`}>
                      <span className="font-label text-label-sm text-light-on-surface">{a.status}</span>
                    </span>
                    {a.decidedBy && <span className="block mt-0.5 font-mono text-mono-sm text-light-on-surface-variant">oleh {a.decidedBy}</span>}
                  </td>
                  <td className="py-2 pl-3 text-right whitespace-nowrap">
                    {a.status === 'pending' ? (
                      <span className="inline-flex gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === a.id}
                          onClick={() => decide(a, 'approved')}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-sm hover:bg-sidebar-hover disabled:opacity-50 transition-colors duration-state-change ease-state-change"
                        >
                          <Icon name="check" size={14} /> Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === a.id}
                          onClick={() => decide(a, 'rejected')}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm text-light-on-surface hover:bg-map-ground disabled:opacity-50 transition-colors duration-state-change ease-state-change"
                        >
                          <Icon name="close" size={14} /> Reject
                        </button>
                      </span>
                    ) : (
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">{a.decidedAt ? formatDate(a.decidedAt) : '-'}</span>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">
                    Tidak ada pengajuan pada filter ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
