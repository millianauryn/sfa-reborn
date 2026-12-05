import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { format } from 'date-fns';
import {
  Search, Filter, Download, ChevronDown, Loader2,
  Eye, MapPin, DollarSign
} from 'lucide-react';
import { saveAs } from 'file-saver';

interface Order {
  id: number;
  faktur_no: string;
  sales_name: string;
  outlet_name: string;
  outlet_code: string;
  territory_name: string;
  order_date: string;
  total_amount: number;
  payment_method: 'cash' | 'kredit';
  order_type: 'route' | 'non-route';
  sales_latitude: number | null;
  sales_longitude: number | null;
  customer_latitude: number | null;
  customer_longitude: number | null;
  items: Array<{
    product_name: string;
    qty_karton: number;
    qty_box: number;
    qty_pcs: number;
    subtotal: number;
  }>;
}

interface FilterState {
  search: string;
  sales_id: string;
  territory_id: string;
  start_date: string;
  end_date: string;
  order_type: string;
  payment_method: string;
}

export function OrdersPage() {
  const { hasPermission } = useAuthStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [sales, setSales] = useState<Array<{id: number, name: string}>>([]);
  const [territories, setTerritories] = useState<Array<{id: number, name: string}>>([]);
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    sales_id: '',
    territory_id: '',
    start_date: format(new Date(), 'yyyy-MM-dd'),
    end_date: format(new Date(), 'yyyy-MM-dd'),
    order_type: '',
    payment_method: '',
  });
  const [showFilters, setShowFilters] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [exportLoading, setExportLoading] = useState(false);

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
      const response = await api.get('/admin/orders', { params });
      setOrders(response);
    } catch (error) {
      console.error('Failed to fetch orders:', error);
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

      const response = await api.exportGet('/admin/export/orders', { params });
      
      const blob = new Blob([response], { 
        type: format === 'csv' 
          ? 'text/csv;charset=utf-8' 
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      
      const dateStr = format(new Date(), 'yyyyMMdd');
      saveAs(blob, `orders-${dateStr}.${format === 'csv' ? 'csv' : 'xlsx'}`);
    } catch (error) {
      console.error('Export failed:', error);
      alert('Gagal mengexport data');
    } finally {
      setExportLoading(false);
    }
  };

  const viewOrderDetail = (order: Order) => {
    setSelectedOrder(order);
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>;
  }

  const canExport = useAuthStore.getState().hasPermission('orders.export');

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Data Order (EC)</h1>
          <p className="text-gray-500">Kelola data order entry call dari sales</p>
        </div>
        <div className="flex items-center gap-3">
          {canExport && (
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
              <ChevronDown className={`w-4 h-4 ${showFilters ? 'rotate-180' : ''}`} />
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
                  placeholder="Faktur, Sales, Outlet..."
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
                <label className="form-label">Tipe Order</label>
                <select className="input" value={filters.order_type} onChange={e => handleFilterChange('order_type', e.target.value)}>
                  <option value="">Semua Tipe</option>
                  <option value="route">Route (Hitam)</option>
                  <option value="non-route">Non-Route (Merah)</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Pembayaran</label>
                <select className="input" value={filters.payment_method} onChange={e => handleFilterChange('payment_method', e.target.value)}>
                  <option value="">Semua</option>
                  <option value="cash">Tunai</option>
                  <option value="kredit">Kredit</option>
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
                  order_type: '', payment_method: ''
                })}>
                  Reset Filter
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Orders Table */}
      <div className="card">
        <div className="card-body p-0">
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Faktur</th>
                  <th>Sales</th>
                  <th>Outlet</th>
                  <th>Wilayah</th>
                  <th>Waktu</th>
                  <th className="text-center">Tipe</th>
                  <th className="text-right">Total</th>
                  <th className="text-center">Bayar</th>
                  <th className="text-center">Lokasi</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="font-mono text-sm">{order.faktur_no}</td>
                    <td>{order.sales_name}</td>
                    <td>
                      <div>
                        <div className="font-medium">{order.outlet_name}</div>
                        <div className="text-sm text-gray-400">{order.outlet_code}</div>
                      </div>
                    </td>
                    <td>{order.territory_name}</td>
                    <td className="text-sm">{format(new Date(order.order_date), 'dd MMM yyyy HH:mm')}</td>
                    <td className="text-center">
                      <span className={`badge ${order.order_type === 'route' ? 'badge-route' : 'badge-non-route'}`}>
                        {order.order_type === 'route' ? 'ROUTE' : 'NON-ROUTE'}
                      </span>
                    </td>
                    <td className="text-right font-medium">
                      Rp {order.total_amount.toLocaleString('id-ID')}
                    </td>
                    <td className="text-center">
                      <span className={`badge ${order.payment_method === 'cash' ? 'badge-cash' : 'badge-kredit'}`}>
                        {order.payment_method.toUpperCase()}
                      </span>
                    </td>
                    <td className="text-center">
                      {order.sales_latitude && order.sales_longitude && (
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => window.open(
                            `https://www.google.com/maps/dir/${order.sales_latitude},${order.sales_longitude}/${order.customer_latitude},${order.customer_longitude}`,
                            '_blank'
                          )}
                        >
                          <MapPin className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                    <td className="text-right">
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => viewOrderDetail(order)}
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
                {orders.length === 0 && (
                  <tr>
                    <td colSpan={10} className="text-center py-8 text-gray-500">
                      Tidak ada data order
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="modal-overlay" onClick={() => setSelectedOrder(null)}>
          <div className="modal max-w-3xl" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Detail Order: {selectedOrder.faktur_no}</h3>
              <button onClick={() => setSelectedOrder(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="modal-body space-y-6">
              {/* Order Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-500">No Faktur</p>
                  <p className="font-mono font-medium">{selectedOrder.faktur_no}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Sales</p>
                  <p className="font-medium">{selectedOrder.sales_name}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Outlet</p>
                  <p className="font-medium">{selectedOrder.outlet_name}</p>
                  <p className="text-sm text-gray-400">{selectedOrder.outlet_code}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Wilayah</p>
                  <p className="font-medium">{selectedOrder.territory_name}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Waktu Order</p>
                  <p className="font-medium">{format(new Date(selectedOrder.order_date), 'dd MMMM yyyy HH:mm')}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Tipe Order</p>
                  <p>
                    <span className={`badge ${selectedOrder.order_type === 'route' ? 'badge-route' : 'badge-non-route'}`}>
                      {selectedOrder.order_type === 'route' ? 'ROUTE' : 'NON-ROUTE'}
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Pembayaran</p>
                  <p>
                    <span className={`badge ${selectedOrder.payment_method === 'cash' ? 'badge-cash' : 'badge-kredit'}`}>
                      {selectedOrder.payment_method.toUpperCase()}
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Total</p>
                  <p className="text-xl font-bold text-primary">
                    Rp {selectedOrder.total_amount.toLocaleString('id-ID')}
                  </p>
                </div>
              </div>

              {/* Items */}
              <div>
                <h4 className="font-semibold text-gray-800 mb-3">Detail Produk</h4>
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Produk</th>
                        <th className="text-center">Karton</th>
                        <th className="text-center">Box</th>
                        <th className="text-center">Pcs</th>
                        <th className="text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedOrder.items.map((item, idx) => (
                        <tr key={idx}>
                          <td>{item.product_name}</td>
                          <td className="text-center">{item.qty_karton}</td>
                          <td className="text-center">{item.qty_box}</td>
                          <td className="text-center">{item.qty_pcs}</td>
                          <td className="text-right font-medium">
                            Rp {item.subtotal.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* GPS Locations */}
              {(selectedOrder.sales_latitude && selectedOrder.customer_latitude) && (
                <div>
                  <h4 className="font-semibold text-gray-800 mb-3">Lokasi GPS</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-4 bg-gray-50 rounded-lg">
                      <p className="text-sm text-gray-500 mb-1">Lokasi Sales</p>
                      <p className="font-mono text-sm">{selectedOrder.sales_latitude?.toFixed(6)}, {selectedOrder.sales_longitude?.toFixed(6)}</p>
                      <button className="btn btn-secondary btn-sm mt-2" onClick={() => window.open(
                        `https://maps.google.com/?q=${selectedOrder.sales_latitude},${selectedOrder.sales_longitude}`, '_blank'
                      )}>
                        <MapPin className="w-4 h-4 mr-1" /> Buka di Maps
                      </button>
                    </div>
                    <div className="p-4 bg-gray-50 rounded-lg">
                      <p className="text-sm text-gray-500 mb-1">Lokasi Customer</p>
                      <p className="font-mono text-sm">{selectedOrder.customer_latitude?.toFixed(6)}, {selectedOrder.customer_longitude?.toFixed(6)}</p>
                      <button className="btn btn-secondary btn-sm mt-2" onClick={() => window.open(
                        `https://maps.google.com/?q=${selectedOrder.customer_latitude},${selectedOrder.customer_longitude}`, '_blank'
                      )}>
                        <MapPin className="w-4 h-4 mr-1" /> Buka di Maps
                      </button>
                    </div>
                  </div>
                  <button className="btn btn-primary mt-4" onClick={() => window.open(
                    `https://www.google.com/maps/dir/${selectedOrder.sales_latitude},${selectedOrder.sales_longitude}/${selectedOrder.customer_latitude},${selectedOrder.customer_longitude}`, '_blank'
                  )}>
                    <MapPin className="w-4 h-4 mr-1" /> Lihat Rute (Sales → Customer)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Need to import Link and X
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';