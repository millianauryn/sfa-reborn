import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
import { api } from '../api';
import { formatDate, type UserRow } from '../types';

const roleBadge: Record<string, { bg: string; text: string }> = {
  superadmin: { bg: 'bg-obsidian-charcoal', text: 'text-electric-lime' },
  officer: { bg: 'bg-enterprise-blue', text: 'text-on-obsidian-charcoal' },
  observer: { bg: 'bg-warm-amber-soft', text: 'text-on-warm-amber' },
};

// The permission matrix documents what the backend actually enforces today
// (src/app.ts role guards) — one row per module area.
const MODULES: Array<{ module: string; icon: string; observer: string; officer: string; superadmin: string }> = [
  { module: 'Dashboard & Analytics', icon: 'space_dashboard', observer: 'Read', officer: 'Read', superadmin: 'Read' },
  { module: 'Documents — Create/Update', icon: 'receipt_long', observer: '—', officer: 'Full', superadmin: 'Full' },
  { module: 'Documents — Finalize/Delete', icon: 'verified', observer: '—', officer: 'Full', superadmin: 'Full' },
  { module: 'Mobile Sync Batch', icon: 'cloud_sync', observer: '—', officer: 'Full', superadmin: 'Full' },
  { module: 'Users & Audit Logs', icon: 'admin_panel_settings', observer: '—', officer: '—', superadmin: 'Full' },
  { module: 'Master Data', icon: 'inventory_2', observer: 'Read', officer: 'Read', superadmin: 'Read' },
];

export default function UsersRBAC() {
  const [selected, setSelected] = useState<number | null>(null);
  const { data } = useQuery<{ users: UserRow[] }>({
    queryKey: ['users'],
    queryFn: () => api.get('/api/users'),
  });

  const users = data?.users ?? [];
  const selectedUser = users.find((u) => u.id === selected);

  return (
    <main className="flex-1 p-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h1 className="font-headline text-headline-lg text-light-on-surface">Users &amp; Granular RBAC Permissions</h1>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Manage admin accounts, territory scopes, dan module-level operational permissions
          </p>
        </div>
      </div>

      <section aria-label="User Accounts and Permission Matrix" className="grid grid-cols-1 lg:grid-cols-[45fr_55fr] gap-5 items-start">
        {/* Left: account cards */}
        <div className="bg-pure-white rounded-lg border border-light-outline-variant p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="font-headline text-headline-md text-light-on-surface">Admin &amp; Officer Accounts</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">{users.length} akun terdaftar</p>
            </div>
          </div>

          <div className="flex flex-col gap-3" role="listbox" aria-label="Admin and Officer Accounts">
            {users.map((u) => (
              <button
                key={u.id}
                type="button"
                role="option"
                aria-selected={selected === u.id}
                onClick={() => setSelected(u.id)}
                className={`text-left w-full p-4 rounded-md transition-colors duration-state-change ease-state-change flex flex-col gap-2.5 ${
                  selected === u.id
                    ? 'border-2 border-obsidian-charcoal bg-map-ground'
                    : 'border border-light-outline-variant bg-pure-white hover:bg-map-ground'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-8 h-8 rounded-full ${roleBadge[u.role]?.bg ?? 'bg-obsidian-charcoal'} ${roleBadge[u.role]?.text ?? 'text-on-obsidian-charcoal'} flex items-center justify-center shrink-0`}>
                      <span className="font-label text-label-md">{u.username.slice(0, 2).toUpperCase()}</span>
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="font-title text-title-md text-light-on-surface whitespace-nowrap">{u.username}</span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        Dibuat {formatDate(u.createdAt)}
                      </span>
                    </div>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-light-outline-variant shrink-0 ${u.active ? 'bg-gps-verified-soft text-on-gps-verified' : 'bg-crimson-red-soft text-crimson-red'}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${u.active ? 'bg-gps-verified' : 'bg-crimson-red'} shrink-0`} />
                    <span className="font-label text-label-sm whitespace-nowrap">{u.active ? 'Active' : 'Inactive'}</span>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full ${roleBadge[u.role]?.bg ?? ''} ${roleBadge[u.role]?.text ?? ''} font-label text-label-sm whitespace-nowrap`}>
                    {u.role}
                  </span>
                  {u.salesCode && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-map-ground text-light-on-surface-variant border border-light-outline-variant font-label text-label-sm whitespace-nowrap">
                      {u.salesCode}
                    </span>
                  )}
                </div>
              </button>
            ))}
            {users.length === 0 && (
              <p className="font-body text-body-sm text-light-on-surface-variant py-6 text-center">
                Belum ada akun (atau role Anda bukan superadmin).
              </p>
            )}
          </div>
        </div>

        {/* Right: permission matrix */}
        <div className="bg-pure-white rounded-lg border border-light-outline-variant p-5 flex flex-col gap-4">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Matriks Permission{selectedUser ? ` — ${selectedUser.username}` : ''}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Di-enforce langsung oleh role guard di backend (src/app.ts)
            </p>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2.5 pr-4 font-label text-label-sm uppercase tracking-wider">Modul</th>
                  <th className="py-2.5 px-4 font-label text-label-sm uppercase tracking-wider">Observer</th>
                  <th className="py-2.5 px-4 font-label text-label-sm uppercase tracking-wider">Officer</th>
                  <th className="py-2.5 pl-4 font-label text-label-sm uppercase tracking-wider">Super Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {MODULES.map((m) => (
                  <tr key={m.module}>
                    <td className="py-3 pr-4">
                      <span className="flex items-center gap-2 font-body text-body-sm text-light-on-surface whitespace-nowrap">
                        <Icon name={m.icon} size={16} className="text-light-on-surface-variant" />
                        {m.module}
                      </span>
                    </td>
                    {[m.observer, m.officer, m.superadmin].map((perm, i) => (
                      <td key={i} className="py-3 px-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${
                          perm === 'Full' ? 'bg-gps-verified-soft text-on-gps-verified border border-gps-verified'
                          : perm === 'Read' ? 'bg-map-ground text-light-on-surface-variant border border-light-outline-variant'
                          : 'bg-crimson-red-soft text-crimson-red border border-crimson-red'
                        }`}>
                          {perm}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="font-body text-body-sm text-light-on-surface-variant">
            shortcut: pembuatan/pengeditan akun dilakukan di database oleh admin sistem.
          </p>
        </div>
      </section>
    </main>
  );
}
