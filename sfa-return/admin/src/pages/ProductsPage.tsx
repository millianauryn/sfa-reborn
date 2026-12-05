import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { format } from 'date-fns';
import {
  Plus, Search, Edit, Trash2, Loader2, DollarSign
} from 'lucide-react';

interface Product {
  id: number;
  name: string;
  principal_id: number;
  code: string;
  price_karton: number;
  price_box: number;
  price_pcs: number;
  is_active: boolean;
  created_at: string;
  principal_name: string;
}

export function ProductsPage() {
  const { hasPermission } = useAuthStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    principal_id: '',
    code: '',
    price_karton: 0,
    price_box: 0,
    price_pcs: 0,
    is_active: true,
  });
  const [principals, setPrincipals] = useState<Array<{id: number, name: string}>>([]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [productsRes, principalsRes] = await Promise.all([
        api.get('/admin/products'),
        api.get('/admin/principals'),
      ]);
      setProducts(productsRes);
      setPrincipals(principalsRes);
    } catch (error) {
      console.error('Failed to fetch products:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = (product?: Product) => {
    if (product) {
      setEditingProduct(product);
      setFormData({
        name: product.name,
        principal_id: product.principal_id.toString(),
        code: product.code,
        price_karton: product.price_karton,
        price_box: product.price_box,
        price_pcs: product.price_pcs,
        is_active: product.is_active,
      });
    } else {
      setEditingProduct(null);
      setFormData({
        name: '',
        principal_id: '',
        code: '',
        price_karton: 0,
        price_box: 0,
        price_pcs: 0,
        is_active: true,
      });
    }
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const data = { ...formData };
      data.principal_id = parseInt(data.principal_id);
      data.price_karton = parseFloat(data.price_karton);
      data.price_box = parseFloat(data.price_box);
      data.price_pcs = parseFloat(data.price_pcs);

      if (editingProduct) {
        await api.put(`/admin/products/${editingProduct.id}`, data);
      } else {
        await api.post('/admin/products', data);
      }
      setShowModal(false);
      fetchData();
    } catch (error) {
      console.error('Failed to save product:', error);
      alert('Gagal menyimpan data');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Yakin ingin menonaktifkan produk ini?')) return;
    try {
      await api.put(`/admin/products/${id}`, { is_active: false });
      fetchData();
    } catch (error) {
      console.error('Failed to delete product:', error);
      alert('Gagal menonaktifkan');
    }
  };

  const filteredProducts = products.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.code.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>;
  }

  const canCreate = useAuthStore.getState().hasPermission('products.create');
  const canEdit = useAuthStore.getState().hasPermission('products.edit');

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Data Produk</h1>
          <p className="text-gray-500">Kelola katalog produk dan harga</p>
        </div>
        {canCreate && (
          <button className="btn btn-primary" onClick={() => handleOpenModal()}>
            <Plus className="w-4 h-4" />
            <span>Tambah Produk</span>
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
                  placeholder="Cari produk (nama/kode)..."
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
                  <th>Nama Produk</th>
                  <th>Principal</th>
                  <th className="text-right">Harga Karton</th>
                  <th className="text-right">Harga Box</th>
                  <th className="text-right">Harga Pcs</th>
                  <th>Status</th>
                  <th>Dibuat</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono font-medium">{p.code}</td>
                    <td className="font-medium">{p.name}</td>
                    <td>{p.principal_name}</td>
                    <td className="text-right">Rp {p.price_karton.toLocaleString('id-ID')}</td>
                    <td className="text-right">Rp {p.price_box.toLocaleString('id-ID')}</td>
                    <td className="text-right">Rp {p.price_pcs.toLocaleString('id-ID')}</td>
                    <td>
                      <span className={`badge ${p.is_active ? 'badge-cash' : 'bg-gray-100 text-gray-500'}`}>
                        {p.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="text-sm text-gray-500">{format(new Date(p.created_at), 'dd MMM yyyy')}</td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        {canEdit && (
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleOpenModal(p)}
                            title="Edit"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={9} className="text-center py-8 text-gray-500">
                      {search ? 'Tidak ada produk yang cocok' : 'Belum ada data produk'}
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
              <h3 className="modal-title">{editingProduct ? 'Edit Produk' : 'Tambah Produk'}</h3>
              <button className="text-gray-400 hover:text-gray-600" onClick={() => setShowModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="modal-body space-y-4">
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Nama Produk</label>
                  <input
                    type="text"
                    className="input"
                    value={formData.name}
                    onChange={e => setFormData({...formData, name: e.target.value})}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Kode Produk</label>
                  <input
                    type="text"
                    className="input"
                    value={formData.code}
                    onChange={e => setFormData({...formData, code: e.target.value})}
                    required
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Principal</label>
                <select
                  className="input"
                  value={formData.principal_id}
                  onChange={e => setFormData({...formData, principal_id: e.target.value})}
                  required
                >
                  <option value="">Pilih Principal</option>
                  {principals.map(pr => (
                    <option key={pr.id} value={pr.id}>{pr.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Harga Karton (Rp)</label>
                  <input
                    type="number"
                    className="input"
                    value={formData.price_karton}
                    onChange={e => setFormData({...formData, price_karton: parseFloat(e.target.value) || 0})}
                    min="0"
                    step="100"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Harga Box (Rp)</label>
                  <input
                    type="number"
                    className="input"
                    value={formData.price_box}
                    onChange={e => setFormData({...formData, price_box: parseFloat(e.target.value) || 0})}
                    min="0"
                    step="100"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Harga Pcs (Rp)</label>
                  <input
                    type="number"
                    className="input"
                    value={formData.price_pcs}
                    onChange={e => setFormData({...formData, price_pcs: parseFloat(e.target.value) || 0})}
                    min="0"
                    step="100"
                    required
                  />
                </div>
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
                  {editingProduct ? 'Update' : 'Simpan'}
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