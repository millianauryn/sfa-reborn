import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { format } from 'date-fns';
import {
  Search, Filter, Download, Loader2, Eye, Image, MapPin,
  Camera, X, AlertCircle
} from 'lucide-react';
import { saveAs } from 'file-saver';

interface Visit {
  id: number;
  sales_name: string;
  outlet_name: string;
  outlet_code: string;
  territory_name: string;
  visit_date: string;
  visit_type: 'actual-route' | 'actual-non-route' | 'non-territory';
  has_order: boolean;
  photo_url: string | null;
  reason: string | null;
  latitude: number | null;
  longitude: number | null;
  order_id: number | null;
}

interface FilterState {
  search: string;
  sales_id: string;
  territory_id: string;
  start_date: string;
  end_date: string;
  visit_type: string;
  has_photo: string;
}

export function VisitsPage() {
  const { hasPermission } = useAuthStore();
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true);
  const [sales, setSales] = useState<Array<{id: number, name: string}>>([]);
  const [territories, setTerritories] = useState<Array<{id: number, name: string}>>([]);
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    sales_id: '',
    territory_id: '',
    start_date: format(new Date(), 'yyyy-MM-dd'),
    end_date: format(new Date(), 'yyyy-MM-dd'),
    visit_type: '',
    has_photo: '',
  });
  const [showFilters, setShowFilters] = useState(false);
  const [selectedVisit, setSelectedVisit] = useState<Visit | null>(null);
  const [exportLoading, setExportLoading] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
    fetchFilterOptions();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.append(key, value);
      });
      const response = await api.get('/admin/visits', { params });
      setVisits(response);
    } catch (error) {
      console.error('Failed to fetch visits:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchFilterOptions = async () => {
    try {
      const [salesRes, territoriesRes] = await Promise.all([
        api.get('/admin/sales'),
        api.get('/admin/territories'),
      ]);
      setSales(salesRes);
      setTerritories(territoriesRes);
    } catch (error) {
      console.error('Failed to fetch filter options:', error);
    }
  };

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  const handleExport = async (format: 'csv' | 'excel') => {
    setExportLoading(true);
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.append(key, value);
      });
      params.append('format', format);

      const response = await api.exportGet('/admin/export/visits', { params });
      
      const blob = new Blob([response], { 
        type: format === 'csv' 
          ? 'text/csv;charset=utf-8' 
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      
      const dateStr = format(new Date(), 'yyyyMMdd');
      saveAs(blob, `visits-${dateStr}.${format === 'csv' ? 'csv' : 'xlsx'}`);
    } catch (error) {
      console.error('Export failed:', error);
      alert('Gagal mengexport data');
    } finally {
      setExportLoading(false);
    }
  };

  const viewVisitDetail = (visit: Visit) => {
    setSelectedVisit(visit);
  };

  const openImagePreview = (url: string) => {
    setImagePreview(url);
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>;
  }

  const canExport = useAuthStore.getState().hasPermission('visits.export');

  const getVisitTypeBadge = (type: string) => {
    switch (type) {
      case 'actual-route':
        return <span className="badge badge-route">ACTUAL ROUTE</span>;
      case 'actual-non-route':
        return <span className="badge badge-non-route">ACTUAL NON-ROUTE</span>;
      case 'non-territory':
        return <span className="badge bg-red-600 text-white">NON-TERRITORY</span>;
      default:
        return <span className="badge bg-gray-300 text-gray-700">{type}</span>;
    }
  };

  const getHasOrderBadge = (hasOrder: boolean, orderId: number | null) => {
    if (hasOrder && orderId) {
      return <span className="badge badge-cash">ADA ORDER</span>;
    }
    return <span className="badge bg-gray-300 text-gray-700">TANPA ORDER</span>;
  }

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>;
  }

  const canExportVisits = useAuthStore.getState().hasPermission('visits.export');

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Data Kunjungan (Visit)</h1>
          <p className="text-gray-500">Monitoring kunjungan sales ke outlet</p>
        </div>
        <div className="flex items-center gap-3">
          {canExportVisits && (
            <div className="flex items-center gap-2">
              <button 
                className="btn btn-secondary btn-sm" 
                onClick={() => handleExport('csv')}
                disabled={exportLoading}
              >
                <Download className="w-4 h-4" />
                <span>CSV</span>
              </button>
              <button 
                className="btn btn-secondary btn-sm" 
                onClick={() => handleExport('excel')}
                disabled={exportLoading}
              >
                <Download className="w-4 h-4" />
                <span>Excel</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="card">
        <div className="card-header">
          <div className="flex items-center justify-between">
            <h3 className="card-title">Filter</h3>
            <button
              className={`btn btn-secondary btn-sm ${showFilters ? 'bg-primary text-white' : ''}`}
              onClick={() => setShowFilters(!showFilters)}
            >
              <Filter className="w-4 h-4" />
              <span>{showFilters ? 'Sembunyikan' : 'Tampilkan'} Filter</span>
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="card-body space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="form-group">
                <label className="form-label">Pencarian</label>
                <input
                  type="text"
                  className="input"
                  placeholder="Sales, Outlet, Alasan..."
                  value={filters.search}
                  onChange={(e) => handleFilterChange('search', e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Sales</label>
                <select className="input" value={filters.sales_id} onChange={e => handleFilterChange('sales_id', e.target.value)}>
                  <option value="">Semua Sales</option>
                  {sales.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Wilayah</label>
                <select className="input" value={filters.territory_id} onChange={e => handleFilterChange('territory_id', e.target.value)}>
                  <option value="">Semua Wilayah</option>
                  {territories.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Tipe Kunjungan</label>
                <select className="input" value={filters.visit_type} onChange={e => handleFilterChange('visit_type', e.target.value)}>
                  <option value="">Semua</option>
                  <option value="actual-route">Actual Route</option>
                  <option value="actual-non-route">Actual Non-Route</option>
                  <option value="non-territory">Non-Territory</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Foto</label>
                <select className="input" value={filters.has_photo} onChange={e => handleFilterChange('has_photo', e.target.value)}>
                  <option value="">Semua</option>
                  <option value="true">Ada Foto</option>
                  <option value="false">Tanpa Foto</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Tanggal Mulai</label>
                <input type="date" className="input" value={filters.start_date} onChange={e => handleFilterChange('start_date', e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Tanggal Akhir</label>
                <input type="date" className="input" value={filters.end_date} onChange={e => handleFilterChange('end_date', e.target.value)} />
              </div>
              <div className="form-group">
                <button className="btn btn-secondary" onClick={() => setFilters({
                  search: '', sales_id: '', territory_id: '', 
                  start_date: format(new Date(), 'yyyy-MM-dd'),
                  end_date: format(new Date(), 'yyyy-MM-dd'),
                  visit_type: '', has_photo: ''
                })}>
                  Reset Filter
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="stat-card">
          <p className="stat-label">Total Kunjungan</p>
          <p className="stat-value">{visits.length}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Ada Foto</p>
          <p className="stat-value">{visits.filter(v => v.photo_url).length}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Tanpa Order</p>
          <p className="stat-value">{visits.filter(v => !v.has_order).length}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Non-Territory</p>
          <p className="stat-value">{visits.filter(v => v.visit_type === 'non-territory').length}</p>
        </div>
      </div>

      {/* Visits Table */}
      <div className="card">
        <div className="card-body p-0">
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Sales</th>
                  <th>Outlet</th>
                  <th>Wilayah</th>
                  <th className="text-center">Tipe</th>
                  <th className="text-center">Order</th>
                  <th className="text-center">Foto</th>
                  <th>Alasan</th>
                  <th className="text-center">Lokasi</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {visits.map((visit) => (
                  <tr key={visit.id}>
                    <td className="text-sm">{format(new Date(visit.visit_date), 'dd MMM yyyy HH:mm')}</td>
                    <td>{visit.sales_name}</td>
                    <td>
                      <div className="font-medium">{visit.outlet_name}</div>
                      <div className="text-sm text-gray-400">{visit.outlet_code}</div>
                    </td>
                    <td>{visit.territory_name}</td>
                    <td className="text-center">{getVisitTypeBadge(visit.visit_type)}</td>
                    <td className="text-center">{getHasOrderBadge(visit.has_order, visit.order_id)}</td>
                    <td className="text-center">
                      {visit.photo_url ? (
                        <button 
                          className="btn btn-secondary btn-sm"
                          onClick={() => openImagePreview(visit.photo_url!)}
                        >
                          <Image className="w-4 h-4" />
                        </button>
                      ) : (
                        <span className="text-gray-400 text-sm">-</span>
                      )}
                    </td>
                    <td className="max-w-xs truncate text-sm text-gray-600">
                      {visit.reason || '-'}
                    </td>
                    <td className="text-center">
                      {visit.latitude && visit.longitude && (
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => window.open(
                            `https://maps.google.com/?q=${visit.latitude},${visit.longitude}`, '_blank'
                          )}
                        >
                          <MapPin className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                    <td className="text-right">
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => viewVisitDetail(visit)}
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
                {visits.length === 0 && (
                  <tr>
                    <td colSpan={10} className="text-center py-8 text-gray-500">
                      Tidak ada data kunjungan
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Visit Detail Modal */}
      {selectedVisit && (
        <div className="modal-overlay" onClick={() => setSelectedVisit(null)}>
          <div className="modal max-w-2xl" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Detail Kunjungan: {selectedVisit.outlet_name}</h3>
              <button onClick={() => setSelectedVisit(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="modal-body space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-500">Sales</p>
                  <p className="font-medium">{selectedVisit.sales_name}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Outlet</p>
                  <p className="font-medium">{selectedVisit.outlet_name}</p>
                  <p className="text-sm text-gray-400">{selectedVisit.outlet_code}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Wilayah</p>
                  <p className="font-medium">{selectedVisit.territory_name}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Tanggal</p>
                  <p className="font-medium">{format(new Date(selectedVisit.visit_date), 'dd MMMM yyyy HH:mm')}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Tipe Kunjungan</p>
                  <p>{getVisitTypeBadge(selectedVisit.visit_type)}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Status Order</p>
                  <p>{getHasOrderBadge(selectedVisit.has_order, selectedVisit.order_id)}</p>
                </div>
              </div>

              {/* Photo */}
              {selectedVisit.photo_url && (
                <div>
                  <h4 className="font-semibold text-gray-800 mb-3">Foto Kunjungan</h4>
                  <div className="relative max-w-md mx-auto">
                    <img 
                      src={selectedVisit.photo_url} 
                      alt="Visit photo" 
                      className="w-full rounded-lg shadow"
                    />
                  </div>
                </div>
              )}

              {/* Reason */}
              {selectedVisit.reason && (
                <div>
                  <h4 className="font-semibold text-gray-800 mb-3">Alasan</h4>
                  <div className="p-4 bg-gray-50 rounded-lg border-l-4 border-primary">
                    <p className="text-gray-700">{selectedVisit.reason}</p>
                  </div>
                </div>
              )}

              {/* GPS Location */}
              {selectedVisit.latitude && selectedVisit.longitude && (
                <div>
                  <h4 className="font-semibold text-gray-800 mb-3">Lokasi GPS</h4>
                  <div className="flex items-center gap-4">
                    <div className="p-4 bg-gray-50 rounded-lg">
                      <p className="font-mono text-sm">{selectedVisit.latitude?.toFixed(6)}, {selectedVisit.longitude?.toFixed(6)}</p>
                    </div>
                    <button 
                      className="btn btn-primary"
                      onClick={() => window.open(
                        `https://maps.google.com/?q=${selectedVisit.latitude},${selectedVisit.longitude}`, '_blank'
                      )}
                    >
                      <MapPin className="w-4 h-4 mr-1" /> Buka di Google Maps
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Image Preview Modal */}
      {imagePreview && (
        <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center" onClick={() => setImagePreview(null)}>
          <img src={imagePreview} alt="Preview" className="max-w-full max-h-[80vh] rounded" />
        </div>
      )}
    </div>
  );
}

// Need to import MapPin
import { MapPin } from 'lucide-react';