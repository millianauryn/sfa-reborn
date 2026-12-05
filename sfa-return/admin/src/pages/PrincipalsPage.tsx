import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { format } from 'date-fns';
import {
  Plus, Search, Edit, Trash2, Loader2, Building2
} from 'lucide-react';

interface Principal {
  id: number;
  name: string;
  code: string;
  created_at: string;
  product_count: number;
}

export function PrincipalsPage() {
  const { hasPermission } = useAuthStore();
  const [principals, setPrincipals] = useState<Principal[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingPrincipal, setEditingPrincipal] = useState<Principal | null>(null);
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
      const response = await api.get('/admin/principals');
      // Add product count manually
      const principalsWithCount = await Promise.all(
        response.map(async (p: any) => {
          const productsRes = await api.get(`/admin/products?principal_id=${p.id}`);
          return {
            ...p,
            product_count: productsRes.length,
          };
        })
      );
      setPrincipals(principalsWithCount);
    } catch (error) {
      console.error('Failed to fetch principals:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = (principal?: Principal) => {
    if (principal) {
      setEditingPrincipal(principal);
      setFormData({
        name: principal.name,
        code: principal.code,
      });
    } else {
      setEditingPrincipal(null);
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

      if (editingPrincipal) {
        await api.put(`/admin/principals/${editingPrincipal.id}`, data);
      } else {
        await api.post('/admin/principals', data);
      }
      setShowModal(false);
      fetchData();
    } catch (error) {
      console.error('Failed to save principal:', error);
      alert('Gagal menyimpan data');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Yakin ingin menghapus principal ini? Produk terkait juga akan terpengaruh.')) return;
    try {
      await api.delete(`/admin/principals/${id}`);
      fetchData();
    } catch (error) {
      console.error('Failed to delete principal:', error);
      alert('Gagal menghapus');
    }
  };

  const filteredPrincipals = principals.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.code.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>;
  }

  const canCreate = useAuthStore.getState().hasPermission('products.create'); // Using products permission
  const canEdit = useAuthStore.getState().hasPermission('products.edit');
  const canDelete = useAuthStore.getState().hasPermission('products.delete');

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Data Principal</h1>
          <p className="text-gray-500">Kelola brand/principal produk</p>
        </div>
        <div className="flex items-center gap-3">
          <button className="btn btn-primary" onClick={() => handleOpenModal()}>
            <Plus className="w-4 h-4" />
            <span>Tambah Principal</span>
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-body p-0">
          <div className="p-4 border-b border-gray-100">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex-1 max-w-md">
                <input
                  type="text"
                  className="input"
                  placeholder="Cari principal (nama/kode)..."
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
                  <th>Nama Principal</th>
                  <th>Jumlah Produk</th>
                  <th>Dibuat</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredPrincipals.map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono font-medium">{p.code}</td>
                    <td className="font-medium">{p.name}</td>
                    <td className="text-center">{p.product_count}</td>
                    <td className="text-sm text-gray-500">{format(new Date(p.created_at), 'dd MMM yyyy')}</td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleOpenModal(p)}
                          title="Edit"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          className="btn btn-secondary btn-sm text-red-600 hover:bg-red-50"
                          onClick={() => handleDelete(p.id)}
                          title="Hapus"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredPrincipals.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-center py-8 text-gray-500">
                      {search ? 'Tidak ada principal yang cocok' : 'Belum ada data principal'}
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
              <h3 className="modal-title">{editingPrincipal ? 'Edit Principal' : 'Tambah Principal'}</h3>
              <button className="text-gray-400 hover:text-gray-600" onClick={() => setShowModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="modal-body space-y-4">
              <div className="form-group">
                <label className="form-label">Nama Principal</label>
                <input
                  type="text"
                  className="input"
                  value={formData.name}
                  onChange={e => setFormData({...formData, name: e.target.value})}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Kode (2-5 karakter)</label>
                <input
                  type="text"
                  className="input"
                  value={formData.code}
                  onChange={e => setFormData({...formData, code: e.target.value.toUpperCase()})}
                  required
                  maxLength={5}
                />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingPrincipal ? 'Update' : 'Simpan'}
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