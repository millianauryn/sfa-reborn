import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { format } from 'date-fns';
import {
  Plus, Search, MoreVertical, Edit, Trash2, Loader2,
  MapPin, Building, Mail, Phone, Eye
} from 'lucide-react';
import { Link } from 'react-router-dom';

interface Sales {
  id: number;
  name: string;
  email: string;
  principal_id: number;
  territory_id: number;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  principal_name: string;
  territory_name: string;
}

export function SalesPage() {
  const { hasPermission } = useAuthStore();
  const [sales, setSales] = useState<Sales[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingSales, setEditingSales] = useState<Sales | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    principal_id: '',
    territory_id: '',
    phone: '',
    is_active: true,
  });
  const [principals, setPrincipals] = useState<Array<{id: number, name: string}>>([]);
  const [territories, setTerritories] = useState<Array<{id: number, name: string}>>([]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [salesRes, principalsRes, territoriesRes] = await Promise.all([
        api.get('/admin/sales'),
        api.get('/admin/principals'),
        api.get('/admin/territories'),
      ]);
      setSales(salesRes);
      setPrincipals(principalsRes);
      setTerritories(territoriesRes);
    } catch (error) {
      console.error('Failed to fetch sales:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = (salesItem?: Sales) => {
    if (salesItem) {
      setEditingSales(salesItem);
      setFormData({
        name: salesItem.name,
        email: salesItem.email,
        password: '',
        principal_id: salesItem.principal_id.toString(),
        territory_id: salesItem.territory_id.toString(),
        phone: salesItem.phone || '',
        is_active: salesItem.is_active,
      });
    } else {
      setEditingSales(null);
      setFormData({
        name: '',
        email: '',
        password: '',
        principal_id: '',
        territory_id: '',
        phone: '',
        is_active: true,
      });
    }
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const data = { ...formData };
      if (!data.password) delete data.password;
      data.principal_id = parseInt(data.principal_id);
      data.territory_id = parseInt(data.territory_id);

      if (editingSales) {
        await api.put(`/admin/sales/${editingSales.id}`, data);
      } else {
        await api.post('/admin/sales', data);
      }
      setShowModal(false);
      fetchData();
    } catch (error) {
      console.error('Failed to save sales:', error);
      alert('Gagal menyimpan data');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Yakin ingin menonaktifkan sales ini?')) return;
    try {
      await api.delete(`/admin/sales/${id}`);
      fetchData();
    } catch (error) {
      console.error('Failed to delete sales:', error);
      alert('Gagal menonaktifkan');
    }
  };

  const filteredSales = sales.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    s.email.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>;
  }

  const canCreate = useAuthStore.getState().hasPermission('sales.create');
  const canEdit = useAuthStore.getState().hasPermission('sales.edit');
  const canDelete = useAuthStore.getState().hasPermission('sales.delete');

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Data Sales</h1>
          <p className="text-gray-500">Kelola data sales force</p>
        </div>
        {canCreate && (
          <button className="btn btn-primary" onClick={() => handleOpenModal()}>
            <Plus className="w-4 h-4" />
            <span>Tambah Sales</span>
          </button>
        )}
      </div>

      <div className="card">
        <div className="card-body p-0">
          <div className="p-4 border-b border-gray-100">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex-1 max-w-md">
                <input
                  type="text"
                  className="input"
                  placeholder="Cari sales..."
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
                  <th>Principal</th>
                  <th>Wilayah</th>
                  <th>Telepon</th>
                  <th>Status</th>
                  <th>Dibuat</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredSales.map((s) => (
                  <tr key={s.id}>
                    <td className="font-medium">{s.name}</td>
                    <td>{s.email}</td>
                    <td>{s.principal_name}</td>
                    <td>{s.territory_name}</td>
                    <td>{s.phone || '-'}</td>
                    <td>
                      <span className={`badge ${s.is_active ? 'badge-cash' : 'bg-gray-100 text-gray-500'}`}>
                        {s.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="text-sm text-gray-500">{format(new Date(s.created_at), 'dd MMM yyyy')}</td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        {canEdit && (
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleOpenModal(s)}
                            title="Edit"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && s.is_active && (
                          <button
                            className="btn btn-secondary btn-sm text-red-600 hover:bg-red-50"
                            onClick={() => handleDelete(s.id)}
                            title="Nonaktifkan"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredSales.length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-gray-500">
                      {search ? 'Tidak ada sales yang cocok' : 'Belum ada data sales'}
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
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{editingSales ? 'Edit Sales' : 'Tambah Sales'}</h3>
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
                  Password {editingSales ? '(Kosongkan jika tidak diubah)' : ''}
                </label>
                <input
                  type="password"
                  className="input"
                  value={formData.password}
                  onChange={e => setFormData({...formData, password: e.target.value})}
                  required={!editingSales}
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Principal</label>
                  <select
                    className="input"
                    value={formData.principal_id}
                    onChange={e => setFormData({...formData, principal_id: e.target.value})}
                    required
                  >
                    <option value="">Pilih Principal</option>
                    {principals.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Wilayah</label>
                  <select
                    className="input"
                    value={formData.territory_id}
                    onChange={e => setFormData({...formData, territory_id: e.target.value})}
                    required
                  >
                    <option value="">Pilih Wilayah</option>
                    {territories.map(t => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Telepon</label>
                <input
                  type="text"
                  className="input"
                  value={formData.phone}
                  onChange={e => setFormData({...formData, phone: e.target.value})}
                />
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
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingSales ? 'Update' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}