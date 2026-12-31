import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { api } from '../api';
import { formatDate, type UserRow } from '../types';

const roleBadge: Record<string, { bg: string; text: string }> = {
  superadmin: { bg: 'bg-obsidian-charcoal', text: 'text-electric-lime' },
  admin: { bg: 'bg-enterprise-blue', text: 'text-on-obsidian-charcoal' },
  supervisor: { bg: 'bg-warm-amber', text: 'text-on-warm-amber' },
  direksi: { bg: 'bg-royal-cobalt', text: 'text-on-obsidian-charcoal' },
  sales: { bg: 'bg-gps-verified', text: 'text-on-gps-verified' },
  officer: { bg: 'bg-enterprise-blue', text: 'text-on-obsidian-charcoal' },
  observer: { bg: 'bg-warm-amber-soft', text: 'text-on-warm-amber' },
};

const ROLES = [
  { value: 'superadmin', label: 'Super Admin', desc: 'Akses penuh sistem' },
  { value: 'admin', label: 'Admin', desc: 'Manajemen data master & akun' },
  { value: 'supervisor', label: 'Supervisor', desc: 'Kelola dokumen & sync mobile' },
  { value: 'direksi', label: 'Direksi', desc: 'Akses baca (read-only)' },
  { value: 'sales', label: 'Sales (Mobile)', desc: 'Pengguna aplikasi mobile' },
  { value: 'officer', label: 'Officer', desc: 'Legacy role, seperti supervisor' },
  { value: 'observer', label: 'Observer', desc: 'Hanya baca (read-only)' },
];

// Web pages whose access is assigned per jabatan from the dropdown matrix.
// Keys match the backend PAGE_KEYS (src/routes/master-data.ts); defaults come
// from GET /api/permissions, this list only carries the labels/icons.
const PAGES: Array<{ page: string; label: string; icon: string }> = [
  { page: 'dashboard', label: 'Dashboard', icon: 'space_dashboard' },
  { page: 'live-map', label: 'Live Tracking Map', icon: 'map' },
  { page: 'orders', label: 'Orders', icon: 'receipt_long' },
  { page: 'visits', label: 'Visits', icon: 'verified' },
  { page: 'call-plan', label: 'Call Plan', icon: 'cloud_sync' },
  { page: 'payments', label: 'Payments & AR', icon: 'receipt_long' },
  { page: 'approvals', label: 'Approval Center', icon: 'verified' },
  { page: 'invoice-verifications', label: 'Verifikasi Invoice', icon: 'verified' },
  { page: 'returns', label: 'Returns', icon: 'receipt_long' },
  { page: 'coverage-map', label: 'Peta Coverage', icon: 'map' },
  { page: 'outlets', label: 'Outlets', icon: 'inventory_2' },
  { page: 'sales', label: 'Sales', icon: 'inventory_2' },
  { page: 'products', label: 'Products', icon: 'inventory_2' },
  { page: 'principals', label: 'Principals', icon: 'inventory_2' },
  { page: 'territories', label: 'Territories', icon: 'map' },
  { page: 'route-assignments', label: 'Pembagian Jalur', icon: 'map' },
  { page: 'trade-promo', label: 'Trade Promo & Bonus', icon: 'verified' },
  { page: 'analytics', label: 'Analytics & Reports', icon: 'bar_chart' },
  { page: 'ar-aging', label: 'AR Aging', icon: 'bar_chart' },
  { page: 'targets', label: 'Target Bulanan', icon: 'bar_chart' },
  { page: 'users-rbac', label: 'Users & RBAC', icon: 'admin_panel_settings' },
  { page: 'audit-logs', label: 'Audit Logs', icon: 'admin_panel_settings' },
];
const LEVEL_OPTIONS = [
  { value: 'full', label: 'Penuh' },
  { value: 'read', label: 'Baca' },
  { value: 'none', label: 'Tidak ada' },
];

interface NewUserForm {
  username: string;
  fullName: string;
  password: string;
  role: string;
  salesCode: string;
  deviceId: string;
  positionId: number | null;
}

export default function UsersRBAC() {
  const [selected, setSelected] = useState<number | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [form, setForm] = useState<NewUserForm>({
    username: '', fullName: '', password: '', role: 'sales', salesCode: '', deviceId: '', positionId: null,
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();

  const { data } = useQuery<{ users: UserRow[] }>({
    queryKey: ['users'],
    queryFn: () => api.get('/api/users'),
  });

  const { data: permData } = useQuery<{ permissions: Record<string, Record<string, string>> }>({
    queryKey: ['page-permissions'],
    queryFn: () => api.get('/api/permissions'),
    staleTime: 60_000,
  });
  const [permError, setPermError] = useState<string | null>(null);
  const permMutation = useMutation({
    mutationFn: (v: { role: string; page: string; level: string }) => api.put('/api/permissions', v),
    onSuccess: () => {
      setPermError(null);
      queryClient.invalidateQueries({ queryKey: ['page-permissions'] });
    },
    onError: (err: any) => setPermError(err?.message ?? 'Izin gagal disimpan'),
  });

  const createMutation = useMutation({
    mutationFn: (user: NewUserForm) => api.post('/api/users', user),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowModal(false);
      setForm({ username: '', fullName: '', password: '', role: 'sales', salesCode: '', deviceId: '', positionId: null });
    },
    onError: (err: any) => setError(err?.message ?? 'Gagal membuat akun'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<NewUserForm> }) =>
      api.patch(`/api/users/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setEditing(null);
      setShowModal(false);
    },
    onError: (err: any) => setError(err?.message ?? 'Gagal memperbarui akun'),
  });

  // Esc closes the create/edit modal (keyboard path, R-32).
  useEffect(() => {
    if (!showModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowModal(false);
        setEditing(null);
        setError(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showModal]);

  const openCreate = () => {
    setForm({ username: '', fullName: '', password: '', role: 'sales', salesCode: '', deviceId: '', positionId: null });
    setEditing(null);
    setError(null);
    setShowModal(true);
  };

  const openEdit = (u: UserRow) => {
    setForm({ username: u.username, fullName: u.fullName ?? '', password: '', role: u.role, salesCode: u.salesCode ?? '', deviceId: u.deviceId ?? '', positionId: u.positionId ?? null });
    setEditing(u);
    setError(null);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.username.trim() || !form.role) {
      setError('Username dan role wajib diisi');
      return;
    }
    if (!editing && form.password.length < 8) {
      setError('Password minimal 8 karakter');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const { password, ...rest } = form;
        await updateMutation.mutateAsync({ id: editing.id, data: rest });
      } else {
        await createMutation.mutateAsync(form);
      }
    } finally {
      setSaving(false);
    }
  };

  const users = data?.users ?? [];
  const [acctSearch, setAcctSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const acctQuery = acctSearch.trim().toLowerCase();
  const filteredUsers = users.filter((u) =>
    (!roleFilter || u.role === roleFilter)
    && (!acctQuery || u.username.toLowerCase().includes(acctQuery) || (u.salesCode ?? '').toLowerCase().includes(acctQuery)));
  const selectedUser = users.find((u) => u.id === selected);

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Users & Granular RBAC Permissions"
        description="Kelola akun admin, supervisor, sales (mobile), direksi, dan supervisi role-based access"
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover transition-colors duration-state-change ease-state-change"
          >
            <Icon name="person_add" size={16} />
            <span>Tambah Akun</span>
          </button>
        }
      />

      <section aria-label="User Accounts and Permission Matrix" className="grid grid-cols-1 lg:grid-cols-[45fr_55fr] gap-4 items-start">
        {/* Left: account cards — own scroll area so the matrix never moves */}
        <div className="bg-pure-white rounded-lg border border-light-outline-variant p-4 flex flex-col gap-3 max-h-[calc(100vh-176px)] overflow-y-auto">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-headline text-headline-md text-light-on-surface">Admin &amp; Officer Accounts</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">{users.length} akun terdaftar</p>
          </div>

          <div className="flex flex-col gap-2 shrink-0">
            <div className="relative flex items-center">
              <Icon name="search" size={16} className="text-light-on-surface-variant absolute left-2.5 pointer-events-none" />
              <input
                type="search"
                aria-label="Cari akun"
                placeholder="Cari username / sales code..."
                value={acctSearch}
                onChange={(e) => setAcctSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:bg-pure-white focus:border-obsidian-charcoal focus:ring-0"
              />
            </div>
            <Select
              ariaLabel="Filter jabatan akun"
              value={roleFilter}
              onChange={setRoleFilter}
              options={[
                { value: '', label: 'Semua Jabatan' },
                ...ROLES.map((r) => ({ value: r.value, label: r.label })),
              ]}
            />
          </div>

          <div className="flex flex-col gap-3" role="listbox" aria-label="Admin and Officer Accounts">
            {filteredUsers.map((u) => (
              <button
                key={u.id}
                type="button"
                role="option"
                aria-selected={selected === u.id}
                onClick={() => setSelected(u.id)}
                className={`text-left w-full p-3.5 rounded-md transition-colors duration-state-change ease-state-change flex flex-col gap-2 ${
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
                      <span className="font-title text-title-md text-light-on-surface whitespace-nowrap">{u.fullName || u.username}</span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant truncate">
                        {u.fullName ? `${u.username} • ` : ''}Dibuat {formatDate(u.createdAt)}
                      </span>
                    </div>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-light-outline-variant shrink-0 ${u.active ? 'bg-gps-verified-soft text-on-gps-verified' : 'bg-crimson-red-soft text-crimson-red-deep'}`}>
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
                  {u.deviceId && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-gps-verified-soft text-light-on-surface border border-gps-verified font-mono text-mono-sm whitespace-nowrap" title="HP yang terkunci ke akun ini">
                      HP: {u.deviceId}
                    </span>
                  )}
                </div>
              </button>
            ))}
            {filteredUsers.length === 0 && (
              <p className="font-body text-body-sm text-light-on-surface-variant py-6 text-center">
                {users.length === 0 ? 'Belum ada akun.' : 'Tidak ada akun yang cocok.'}
              </p>
            )}
          </div>
        </div>

        {/* Right: permission matrix — own scroll area, stays put while the account list scrolls */}
        <div className="bg-pure-white rounded-lg border border-light-outline-variant p-4 flex flex-col gap-3 max-h-[calc(100vh-176px)] overflow-y-auto">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5 min-w-0">
              <h2 className="font-headline text-headline-md text-light-on-surface truncate">
                Matriks Permission{selectedUser ? `: ${selectedUser.username}` : ''}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Pilih izin per halaman untuk tiap jabatan. "Tidak ada" menyembunyikan halaman dari menu dan menolak URL-nya; superadmin selalu penuh.
              </p>
              {permError && <p className="font-body text-body-sm text-crimson-red" role="alert">{permError}</p>}
            </div>
            {selectedUser && (
              <button
                type="button"
                onClick={() => openEdit(selectedUser)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-light-outline-variant bg-pure-white text-light-on-surface font-label text-label-md hover:bg-map-ground transition-colors duration-state-change ease-state-change shrink-0"
              >
                <Icon name="edit" size={15} />
                Edit Akun
              </button>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2.5 pr-4 font-label text-label-sm uppercase tracking-wider">Halaman</th>
                  {ROLES.map((r) => (
                    <th key={r.value} className={`py-2.5 px-2 font-label text-label-sm uppercase tracking-wider ${selectedUser?.role === r.value ? 'text-light-on-surface bg-map-ground rounded-t-md' : ''}`}>
                      {r.label}{selectedUser?.role === r.value ? ' • akun terpilih' : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {PAGES.map((p) => (
                  <tr key={p.page}>
                    <td className="py-2 pr-4">
                      <span className="flex items-center gap-2 font-body text-body-sm text-light-on-surface whitespace-nowrap">
                        <Icon name={p.icon} size={16} className="text-light-on-surface-variant" />
                        {p.label}
                      </span>
                    </td>
                    {ROLES.map((r) => {
                      const level = permData?.permissions?.[r.value]?.[p.page] ?? 'full';
                      const highlighted = selectedUser?.role === r.value;
                      if (r.value === 'superadmin') {
                        return (
                          <td key={r.value} className="py-2 px-2">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm whitespace-nowrap bg-gps-verified-soft text-on-gps-verified border border-gps-verified">Penuh</span>
                          </td>
                        );
                      }
                      return (
                        <td key={r.value} className={`py-2 px-2 ${highlighted ? 'bg-map-ground/60' : ''}`}>
                          <Select
                            ariaLabel={`Izin ${p.label} untuk ${r.label}`}
                            value={level}
                            onChange={(v) => permMutation.mutate({ role: r.value, page: p.page, level: v })}
                            options={LEVEL_OPTIONS}
                            tone={level as 'full' | 'read' | 'none'}
                            className="w-28"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="font-body text-body-sm text-light-on-surface-variant">
            Perubahan langsung tersimpan per jabatan. Aksi tulis tetap mengikuti role guard backend; izin ini mengatur halaman mana yang bisa dibuka jabatan tersebut. Role sales = user mobile.
          </p>
        </div>
      </section>

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => { setShowModal(false); setEditing(null); setError(null); }}>
          <div className="bg-pure-white rounded-lg p-5 w-full max-w-md mx-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                {editing ? 'Edit Akun' : 'Tambah Akun Baru'}
              </h2>
              <button
                type="button"
                onClick={() => { setShowModal(false); setEditing(null); setError(null); }}
                className="text-light-on-surface-variant hover:text-light-on-surface"
              >
                <Icon name="close" size={24} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {error && (
                <div className="rounded-md bg-crimson-red-soft px-3 py-2 text-crimson-red-deep text-body-sm">
                  {error}
                </div>
              )}

              <div className="flex flex-col gap-2">
                <label className="font-label text-label-sm text-light-on-surface">Username <span className="text-crimson-red">*</span></label>
                <input
                  type="text"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder="username"
                  className="w-full rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant px-3 py-1.5 text-body-md text-light-on-surface outline-none focus:border-obsidian-charcoal"
                  disabled={!!editing}
                  autoFocus={!editing}
                  required
                />
              </div>

              {!editing && (
                <div className="flex flex-col gap-2">
                  <label className="font-label text-label-sm text-light-on-surface">Password <span className="text-crimson-red">*</span></label>
                  <input
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder="minimal 8 karakter"
                    className="w-full rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant px-3 py-2 text-body-md text-light-on-surface outline-none focus:border-obsidian-charcoal"
                    required
                    minLength={8}
                  />
                </div>
              )}

              <div className="flex flex-col gap-2">
                <span className="font-label text-label-sm text-light-on-surface">Role <span className="text-crimson-red">*</span></span>
                <Select
                  ariaLabel="Role"
                  value={form.role}
                  onChange={(v) => setForm({ ...form, role: v })}
                  options={ROLES.map((r) => ({ value: r.value, label: r.label, hint: r.desc }))}
                  className="w-full"
                />
              </div>

              <div className="flex flex-col gap-2">
                <label className="font-label text-label-sm text-light-on-surface">Nama Lengkap</label>
                <input
                  type="text"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="Nama manusia sales (opsional)"
                  className="w-full rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant px-3 py-2 text-body-md text-light-on-surface outline-none focus:border-obsidian-charcoal"
                />
              </div>

              <div className="flex flex-col gap-2">
                <label className="font-label text-label-sm text-light-on-surface">Sales Code</label>
                <input
                  type="text"
                  value={form.salesCode}
                  onChange={(e) => setForm({ ...form, salesCode: e.target.value })}
                  placeholder="SLS-001 (opsional)"
                  className="w-full rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant px-3 py-2 text-body-md text-light-on-surface outline-none focus:border-obsidian-charcoal"
                />
              </div>

              <div className="flex flex-col gap-2">
                <label className="font-label text-label-sm text-light-on-surface">Device ID (kunci HP sales)</label>
                <input
                  type="text"
                  value={form.deviceId}
                  onChange={(e) => setForm({ ...form, deviceId: e.target.value })}
                  placeholder="dev-xxxx (lihat di layar login HP sales)"
                  className="w-full rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant px-3 py-2 text-body-md text-light-on-surface outline-none focus:border-obsidian-charcoal"
                />
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Isi untuk mengunci akun sales ke satu HP. Kosongkan untuk membuka kunci.
                </span>
              </div>

              <div className="flex flex-col gap-2">
                <label className="font-label text-label-sm text-light-on-surface">Position ID (opsional)</label>
                <input
                  type="number"
                  value={form.positionId ?? ''}
                  onChange={(e) => setForm({ ...form, positionId: e.target.value ? Number(e.target.value) : null })}
                  placeholder="ID posisi sales"
                  className="w-full rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant px-3 py-2 text-body-md text-light-on-surface outline-none focus:border-obsidian-charcoal"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => { setShowModal(false); setEditing(null); setError(null); }}
                  className="flex-1 px-4 py-2.5 rounded-full border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-map-ground"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 px-4 py-2.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : (editing ? 'Simpan Perubahan' : 'Buat Akun')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
