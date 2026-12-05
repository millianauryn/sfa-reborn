import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { format } from 'date-fns';
import {
  Plus, Search, MoreVertical, Edit, Trash2, Loader2,
  MapPin, Map, Eye
} from 'lucide-react';
import { Link } from 'react-router-dom';

interface Outlet {
  id: number;
  name: string;
  code: string;
  address: string | null;
  territory_id: number;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  territory_name: string;
}

export function OutletsPage() {
  const { hasPermission } = useAuthStore();
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingOutlet, setEditingOutlet] = useState<Outlet | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    address: '',
    territory_id: '',
    latitude: '',
    longitude: '',
  });
  const [territories, setTerritories] = useState<Array<{id: number, name: string}>>([]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [outletsRes, territoriesRes] = await Promise.all([
        api.get('/admin/outlets'),
        api.get('/admin/territories'),
      ]);
      setOutlets(outletsRes);
      setTerritories(territoriesRes);
    } catch (error) {
      console.error('Failed to fetch outlets:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = (outlet?: Outlet) => {
    if (outlet) {
      setEditingOutlet(outlet);
      setFormData({
        name: outlet.name,
        code: outlet.code,
        address: outlet.address || '',
        territory_id: outlet.territory_id.toString(),
        latitude: outlet.latitude?.toString() || '',
        longitude: outlet.longitude?.toString() || '',
      });
    } else {
      setEditingOutlet(null);
      setFormData({
        name: '',
        code: '',
        address: '',
        territory_id: '',
        latitude: '',
        longitude: '',
      });
    }
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const data = { ...formData };
      data.territory_id = parseInt(data.territory_id);
      data.latitude = data.latitude ? parseFloat(data.latitude) : null;
      data.longitude = data.longitude ? parseFloat(data.longitude) : null;

      if (editingOutlet) {
        await api.put(`/admin/outlets/${editingOutlet.id}`, data);
      } else {
        await api.post('/admin/outlets', data);
      }
      setShowModal(false);
      fetchData();
    } catch (error) {
      console.error('Failed to save outlet:', error);
      alert('Gagal menyimpan data');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Yakin ingin menghapus outlet ini?')) return;
    try {
      await api.delete(`/admin/outlets/${id}`);
      fetchData();
    } catch (error) {
      console.error('Failed to delete outlet:', error);
      alert('Gagal menghapus');
    }
  };

  const filteredOutlets = outlets.filter(o =>
    o.name.toLowerCase().includes(search.toLowerCase()) ||
    o.code.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>;
  }

  const canCreate = useAuthStore.getState().hasPermission('outlets.create');
  const canEdit = useAuthStore.getState().hasPermission('outlets.edit');
  const canDelete = useAuthStore.getState().hasPermission('outlets.delete');

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Data Outlet</h1>
          <p className="text-gray-500">Kelola data outlet/toko</p>
        </div>
        {canCreate && (
          <button className="btn btn-primary" onClick={() => handleOpenModal()}>
            <Plus className="w-4 h-4" />
            <span>Tambah Outlet</span>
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
                  placeholder="Cari outlet (nama/kode)..."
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
                  <th>Nama Outlet</th>
                  <th>Alamat</th>
                  <th>Wilayah</th>
                  <th>Koordinat</th>
                  <th>Dibuat</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredOutlets.map((o) => (
                  <tr key={o.id}>
                    <td className="font-mono font-medium">{o.code}</td>
                    <td className="font-medium">{o.name}</td>
                    <td className="max-w-xs truncate">{o.address || '-'}</td>
                    <td>{o.territory_name}</td>
                    <td>
                      {o.latitude && o.longitude ? (
                        <span className="font-mono text-xs">
                          {o.latitude.toFixed(4)}, {o.longitude.toFixed(4)}
                        </span>
                      ) : (
                        <span className="text-gray-400 text-sm">-</span>
                      )}
                    </td>
                    <td className="text-sm text-gray-500">{format(new Date(o.created_at), 'dd MMM yyyy')}</td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        {canEdit && (
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleOpenModal(o)}
                            title="Edit"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                        )}
                        {canEdit && (
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => window.open(
                              `https://maps.google.com/?q=${o.latitude},${o.longitude}`, '_blank'
                            )}
                            title="Lihat di Maps"
                          >
                            <MapPin className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            className="btn btn-secondary btn-sm text-red-600 hover:bg-red-50"
                            onClick={() => handleDelete(o.id)}
                            title="Hapus"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredOutlets.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-gray-500">
                      {search ? 'Tidak ada outlet yang cocok' : 'Belum ada data outlet'}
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
              <h3 className="modal-title">{editingOutlet ? 'Edit Outlet' : 'Tambah Outlet'}</h3>
              <button className="text-gray-400 hover:text-gray-600" onClick={() => setShowModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="modal-body space-y-4">
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Nama Outlet</label>
                  <input
                    type="text"
                    className="input"
                    value={formData.name}
                    onChange={e => setFormData({...formData, name: e.target.value})}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Kode Outlet</label>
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
                <label className="form-label">Alamat</label>
                <textarea
                  className="input"
                  rows={3}
                  value={formData.address}
                  onChange={e => setFormData({...formData, address: e.target.value})}
                />
              </div>
              <div className="form-row">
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
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Latitude</label>
                  <input
                    type="number"
                    step="any"
                    className="input"
                    value={formData.latitude}
                    onChange={e => setFormData({...formData, latitude: e.target.value})}
                    placeholder="-6.234567"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Longitude</label>
                  <input
                    type="number"
                    step="any"
                    className="input"
                    value={formData.longitude}
                    onChange={e => setFormData({...formData, longitude: e.target.value})}
                    placeholder="106.876543"
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingOutlet ? 'Update' : 'Simpan'}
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