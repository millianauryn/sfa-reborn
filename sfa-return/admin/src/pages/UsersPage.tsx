import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { format } from 'date-fns';
import {
  Plus, Search, Edit, Trash2, Loader2, UserPlus,
  Shield, User, MapPin, ShieldCheck, ShieldAlert
} from 'lucide-react';

interface AdminUser {
  id: number;
  name: string;
  email: string;
  role: 'super_admin' | 'supervisor';
  is_active: boolean;
  created_at: string;
  territories: number[];
  territory_names: string[];
  permissions: string[];
}

const PERMISSION_CATEGORIES = [
  { key: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard' },
  { key: 'sales', label: 'Sales', icon: 'Users' },
  { key: 'outlets', label: 'Outlets', icon: 'Store' },
  { key: 'callplan', label: 'Call Plan', icon: 'MapPin' },
  { key: 'products', label: 'Products', icon: 'Package' },
  { key: 'orders', label: 'Orders', icon: 'ShoppingCart' },
  { key: 'visits', label: 'Visits', icon: 'ClipboardList' },
  { key: 'reports', label: 'Reports', icon: 'BarChart3' },
];

interface Permission {
  id: number;
  code: string;
  name: string;
  category: string;
}

export function UsersPage() {
  const { user: currentUser, hasPermission } = useAuthStore();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'supervisor' as 'super_admin' | 'supervisor',
    is_active: true,
    territories: [] as number[],
    permissions: [] as string[],
  });
  const [allPermissions, setAllPermissions] = useState<Permission[]>([]);
  const [allTerritories, setAllTerritories] = useState<Array<{id: number, name: string}>>([]);

  useEffect(() => {
    fetchData();
    fetchPermissions();
    fetchTerritories();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const response = await api.get('/admin/users');
      setUsers(response);
    } catch (error) {
      console.error('Failed to fetch users:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchPermissions = async () => {
    try {
      const response = await api.get('/admin/permissions');
      setAllPermissions(response);
    } catch (error) {
      console.error('Failed to fetch permissions:', error);
    }
  };

  const fetchTerritories = async () => {
    try {
      const response = await api.get('/admin/territories');
      setAllTerritories(response);
    } catch (error) {
      console.error('Failed to fetch territories:', error);
    }
  };

  const handleOpenModal = (userItem?: AdminUser) => {
    if (userItem) {
      setEditingUser(userItem);
      setFormData({
        name: userItem.name,
        email: userItem.email,
        password: '',
        role: userItem.role,
        is_active: userItem.is_active,
        territories: userItem.territories,
        permissions: userItem.permissions,
      });
    } else {
      setEditingUser(null);
      setFormData({
        name: '',
        email: '',
        password: '',
        role: 'supervisor',
        is_active: true,
        territories: [],
        permissions: [],
      });
    }
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const data = { ...formData };
      data.territories = formData.territories.map(t => typeof t === 'string' ? parseInt(t) : t);
      data.permissions = formData.permissions.map(p => typeof p === 'string' ? p : p);

      if (editingUser) {
        await api.put(`/admin/users/${editingUser.id}`, data);
      } else {
        await api.post('/admin/users', data);
      }
      setShowModal(false);
      fetchData();
    } catch (error: any) {
      console.error('Failed to save user:', error);
      alert(error.response?.data?.error || 'Gagal menyimpan data');
    }
  };

  const handleDelete = async (id: number) => {
    if (id === useAuthStore.getState().user?.id) {
      alert('Tidak bisa menghapus akun sendiri');
      return;
    }
    if (!confirm('Yakin ingin menonaktifkan user ini?')) return;
    try {
      await api.delete(`/admin/users/${id}`);
      fetchData();
    } catch (error) {
      console.error('Failed to delete user:', error);
      alert('Gagal menonaktifkan');
    }
  };

  const filteredUsers = users.filter(u =>
    u.name.toLowerCase().includes(search.toLowerCase()) ||
    u.email.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>;
  }

  const canManage = useAuthStore.getState().hasPermission('sales.create'); // Super admin only

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Manajemen User Admin</h1>
          <p className="text-gray-500">Kelola akun supervisor dan super admin</p>
        </div>
        <button className="btn btn-primary" onClick={() => handleOpenModal()}>
          <UserPlus className="w-4 h-4" />
          <span>Tambah User</span>
        </button>
      </div>

      <div className="card">
        <div className="card-body p-0">
          <div className="p-4 border-b border-gray-100">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex-1 max-w-md">
                <input
                  type="text"
                  className="input"
                  placeholder="Cari user (nama/email)..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Wilayah</th>
                  <th>Permission</th>
                  <th>Status</th>
                  <th>Dibuat</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="font-medium">{u.name}</td>
                    <td>{u.email}</td>
                    <td>
                      <span className={`badge ${u.role === 'super_admin' ? 'bg-purple-600 text-white' : 'bg-blue-600 text-white'}`}>
                        {u.role.replace('_', ' ').toUpperCase()}
                      </span>
                    </td>
                    <td>
                      {u.territory_names.length > 0 ? (
                        <span className="text-sm">{u.territory_names.join(', ')}</span>
                      ) : (
                        <span className="text-gray-400 text-sm">Semua / Tidak ada</span>
                      )}
                    </td>
                    <td>
                      <span className="text-sm text-gray-600">{u.permissions.length} permission</span>
                    </td>
                    <td>
                      <span className={`badge ${u.is_active ? 'badge-cash' : 'bg-gray-100 text-gray-500'}`}>
                        {u.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="text-sm text-gray-500">{format(new Date(u.created_at), 'dd MMM yyyy')}</td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleOpenModal(u)}
                          title="Edit"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        {(u.id !== useAuthStore.getState().user?.id) && (
                          <button
                            className="btn btn-secondary btn-sm text-red-600 hover:bg-red-50"
                            onClick={() => handleDelete(u.id)}
                            title="Nonaktifkan"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-gray-500">
                      {search ? 'Tidak ada user yang cocok' : 'Belum ada data user'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal max-w-2xl" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{editingUser ? 'Edit User' : 'Tambah User'}</h3>
              <button className="text-gray-400 hover:text-gray-600" onClick={() => setShowModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="modal-body space-y-4">
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Nama Lengkap</label>
                  <input
                    type="text"
                    className="input"
                    value={formData.name}
                    onChange={e => setFormData({...formData, name: e.target.value})}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Email</label>
                  <input
                    type="email"
                    className="input"
                    value={formData.email}
                    onChange={e => setFormData({...formData, email: e.target.value})}
                    required
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">
                  Password {editingUser ? '(Kosongkan jika tidak diubah)' : ''}
                </label>
                <input
                  type="password"
                  className="input"
                  value={formData.password}
                  onChange={e => setFormData({...formData, password: e.target.value})}
                  required={!editingUser}
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Role</label>
                  <select
                    className="input"
                    value={formData.role}
                    onChange={e => setFormData({...formData, role: e.target.value as any})}
                    required
                  >
                    <option value="supervisor">Supervisor</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                </div>
                <div className="form-group flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="is_active"
                    checked={formData.is_active}
                    onChange={e => setFormData({...formData, is_active: e.target.checked})}
                    className="w-4 h-4 text-primary rounded border-gray-300"
                  />
                  <label htmlFor="is_active" className="text-sm font-medium">Aktif</label>
                </div>
              </div>

              {/* Territories */}
              <div>
                <label className="form-label">Wilayah (untuk Supervisor)</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto p-2 border border-gray-200 rounded-lg">
                  {allTerritories.map(t => (
                    <label key={t.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={formData.territories.includes(t.id)}
                        onChange={e => setFormData({
                          ...formData,
                          territories: e.target.checked
                            ? [...formData.territories, t.id]
                            : formData.territories.filter((id: number) => id !== t.id)
                        })}
                      />
                      <span>{t.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Permissions */}
              <div>
                <label className="form-label">Permissions</label>
                <div className="space-y-3 max-h-60 overflow-y-auto p-2 border border-gray-200 rounded-lg">
                  {PERMISSION_CATEGORIES.map(cat => {
                    const catPerms = allPermissions.filter(p => p.category === cat.key);
                    if (catPerms.length === 0) return null;
                    return (
                      <div key={cat.key} className="border-b border-gray-100 pb-2">
                        <h5 className="font-medium text-sm text-gray-700 mb-2 capitalize">{cat.label}</h5>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {catPerms.map(p => (
                            <label key={p.id} className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={formData.permissions.includes(p.code)}
                                onChange={e => setFormData({
                                  ...formData,
                                  permissions: e.target.checked
                                    ? [...formData.permissions, p.code]
                                    : formData.permissions.filter((code: string) => code !== p.code)
                                })}
                              />
                              <span>{p.name}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingUser ? 'Update' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

// Need to import X and Permission type
import { X } from 'lucide-react';
import type { Permission } from '../services/api';