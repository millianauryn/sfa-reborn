import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { format } from 'date-fns';
import {
  Plus, Search, Edit, Trash2, Loader2, Map
} from 'lucide-react';

interface Territory {
  id: number;
  name: string;
  code: string;
  created_at: string;
  sales_count: number;
  outlet_count: number;
}

export function TerritoriesPage() {
  const { hasPermission } = useAuthStore();
  const [territories, setTerritories] = useState<Territory[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingTerritory, setEditingTerritory] = useState<Territory | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    code: '',
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const response = await api.get('/admin/territories');
      // Add counts
      const territoriesWithCounts = await Promise.all(
        response.map(async (t: any) => {
          const [salesRes, outletsRes] = await Promise.all([
            api.get(`/admin/sales?territory_id=${t.id}`),
            api.get(`/admin/outlets?territory_id=${t.id}`),
          ]);
          return {
            ...t,
            sales_count: salesRes.length,
            outlet_count: outletsRes.length,
          };
        })
      );
      setTerritories(territoriesWithCounts);
    } catch (error) {
      console.error('Failed to fetch territories:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = (territory?: Territory) => {
    if (territory) {
      setEditingTerritory(territory);
      setFormData({
        name: territory.name,
        code: territory.code,
      });
    } else {
      setEditingTerritory(null);
      setFormData({
        name: '',
        code: '',
      });
    }
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const data = { ...formData };
      data.code = data.code.toUpperCase();

      if (editingTerritory) {
        await api.put(`/admin/territories/${editingTerritory.id}`, data);
      } else {
        await api.post('/admin/territories', data);
      }
      setShowModal(false);
      fetchData();
    } catch (error) {
      console.error('Failed to save territory:', error);
      alert('Gagal menyimpan data');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Yakin ingin menghapus wilayah ini? Sales dan outlet terkait akan terpengaruh.')) return;
    try {
      await api.delete(`/admin/territories/${id}`);
      fetchData();
    } catch (error) {
      console.error('Failed to delete territory:', error);
      alert('Gagal menghapus');
    }
  };

  const filteredTerritories = territories.filter(t =>
    t.name.toLowerCase().includes(search.toLowerCase()) ||
    t.code.toLowerCase().includes(search.toLowerCase())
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
          <h1 className="page-title">Data Wilayah</h1>
          <p className="text-gray-500">Kelola wilayah/area penjualan</p>
        </div>
        <button className="btn btn-primary" onClick={() => handleOpenModal()}>
          <Plus className="w-4 h-4" />
          <span>Tambah Wilayah</span>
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
                  placeholder="Cari wilayah (nama/kode)..."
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
                  <th>Kode</th>
                  <th>Nama Wilayah</th>
                  <th className="text-center">Jumlah Sales</th>
                  <th className="text-center">Jumlah Outlet</th>
                  <th>Dibuat</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredTerritories.map((t) => (
                  <tr key={t.id}>
                    <td className="font-mono font-medium">{t.code}</td>
                    <td className="font-medium">{t.name}</td>
                    <td className="text-center">{t.sales_count}</td>
                    <td className="text-center">{t.outlet_count}</td>
                    <td className="text-sm text-gray-500">{format(new Date(t.created_at), 'dd MMM yyyy')}</td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleOpenModal(t)}
                          title="Edit"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          className="btn btn-secondary btn-sm text-red-600 hover:bg-red-50"
                          onClick={() => handleDelete(t.id)}
                          title="Hapus"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredTerritories.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-gray-500">
                      {search ? 'Tidak ada wilayah yang cocok' : 'Belum ada data wilayah'}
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
              <h3 className="modal-title">{editingTerritory ? 'Edit Wilayah' : 'Tambah Wilayah'}</h3>
              <button className="text-gray-400 hover:text-gray-600" onClick={() => setShowModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="modal-body space-y-4">
              <div className="form-group">
                <label className="form-label">Nama Wilayah</label>
                <input
                  type="text"
                  className="input"
                  value={formData.name}
                  onChange={e => setFormData({...formData, name: e.target.value})}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Kode (2-10 karakter)</label>
                <input
                  type="text"
                  className="input"
                  value={formData.code}
                  onChange={e => setFormData({...formData, code: e.target.value.toUpperCase()})}
                  required
                  maxLength={10}
                />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingTerritory ? 'Update' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

// Need to import X
import { X } from 'lucide-react';