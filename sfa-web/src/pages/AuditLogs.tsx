import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
import PageHeader from '../components/PageHeader';
import { ErrorBanner, LoadingRows } from '../components/Feedback';
import { api } from '../api';
import { formatDate } from '../types';

interface AuditLog {
  id: number;
  actorId: number;
  action: string;
  entityType: string;
  entityId: string;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
}

const actionIcon = (action: string): { icon: string; cls: string } => {
  if (action.includes('failed')) return { icon: 'error', cls: 'text-crimson-red' };
  if (action.includes('login') || action.includes('logout')) return { icon: 'login', cls: 'text-enterprise-blue' };
  if (action.includes('finalize')) return { icon: 'verified', cls: 'text-gps-verified' };
  if (action.includes('delete')) return { icon: 'delete', cls: 'text-crimson-red' };
  if (action.includes('sync')) return { icon: 'cloud_sync', cls: 'text-warm-amber' };
  if (action.includes('seed')) return { icon: 'database', cls: 'text-obsidian-charcoal' };
  return { icon: 'edit_document', cls: 'text-obsidian-charcoal' };
};

const PAGE = 20;

export default function AuditLogs() {
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState('');

  const { data, isLoading, isError, refetch } = useQuery<{ logs: AuditLog[]; total: number }>({
    queryKey: ['audit-logs', page],
    queryFn: () => api.get(`/api/audit-logs?limit=${PAGE}&offset=${page * PAGE}`),
  });

  const logs = (data?.logs ?? []).filter((l) =>
    !filter || l.action.toLowerCase().includes(filter.toLowerCase())
      || l.entityType.toLowerCase().includes(filter.toLowerCase())
      || l.entityId.toLowerCase().includes(filter.toLowerCase()),
  );
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Security Audit Logs"
        description="Jejak audit authentication, dokumen, sync, dan perubahan data"
        actions={
          <div className="relative flex items-center w-64">
            <Icon name="search" size={16} className="text-light-on-surface-variant absolute left-2.5 pointer-events-none" />
            <input
              type="search"
              aria-label="Filter audit logs"
              placeholder="Filter action / entity..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:bg-pure-white focus:border-obsidian-charcoal focus:ring-0"
            />
          </div>
        }
      />

      {isError && <ErrorBanner message="Gagal memuat audit logs." onRetry={() => refetch()} />}

      <section className="bg-pure-white border border-light-outline-variant rounded-lg p-3 flex flex-col gap-3">
        {isLoading && <LoadingRows label="Memuat audit logs" />}
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2.5 pr-4 font-label text-label-sm uppercase tracking-wider">Time</th>
                <th className="py-2.5 px-4 font-label text-label-sm uppercase tracking-wider">Actor</th>
                <th className="py-2.5 px-4 font-label text-label-sm uppercase tracking-wider">Action</th>
                <th className="py-2.5 px-4 font-label text-label-sm uppercase tracking-wider">Entity</th>
                <th className="py-2.5 pl-4 font-label text-label-sm uppercase tracking-wider">New Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {logs.map((l) => {
                const meta = actionIcon(l.action);
                return (
                  <tr key={l.id}>
                    <td className="py-2 pr-4">
                      <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">
                        {formatDate(l.createdAt)}
                      </span>
                    </td>
                    <td className="py-2 px-4">
                      <span className="font-label text-label-lg text-light-on-surface whitespace-nowrap">
                        {l.actorId === 0 ? 'system' : `user #${l.actorId}`}
                      </span>
                    </td>
                    <td className="py-2 px-4">
                      <span className={`flex items-center gap-2 font-body text-body-sm whitespace-nowrap ${meta.cls}`}>
                        <Icon name={meta.icon} size={16} />
                        {l.action}
                      </span>
                    </td>
                    <td className="py-2 px-4">
                      <span className="font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                        {l.entityType} #{l.entityId}
                      </span>
                    </td>
                    <td className="py-2 pl-4">
                      <span className="font-mono text-mono-sm text-light-on-surface-variant truncate block max-w-xs">
                        {l.newValue ?? '-'}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">
                    Tidak ada log yang cocok (atau role Anda bukan superadmin).
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between">
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {total} log • halaman {page + 1} / {pages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="px-3 h-8 rounded-sm border border-light-outline text-body-sm disabled:opacity-40 hover:bg-map-ground"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={page >= pages - 1}
              onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}
              className="px-3 h-8 rounded-sm border border-light-outline text-body-sm disabled:opacity-40 hover:bg-map-ground"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
