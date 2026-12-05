import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { format } from 'date-fns';
import {
  ShoppingCart, Users, MapPin, TrendingUp, 
  DollarSign, ClipboardList, Loader2
} from 'lucide-react';

interface DashboardData {
  today_orders: number;
  today_visits: number;
  active_sales: number;
  total_sales: number;
  top_sales: Array<{
    sales_id: number;
    sales_name: string;
    total_orders: number;
    total_value: number;
  }>;
  orders_per_territory: Array<{
    territory_id: number;
    territory_name: string;
    order_count: number;
    total_value: number;
  }>;
  recent_orders: Array<{
    id: number;
    faktur_no: string;
    outlet_name: string;
    outlet_code: string;
    order_date: string;
    total_amount: number;
    payment_method: string;
    order_type: 'route' | 'non-route';
    sales_name: string;
  }>;
}

export function DashboardPage() {
  const { user, hasPermission } = useAuthStore();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchDashboard();
  }, []);

  const fetchDashboard = async () => {
    try {
      setLoading(true);
      const response = await api.get('/admin/dashboard');
      setData(response);
      setError('');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Gagal memuat dashboard');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 text-primary animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="card p-8 text-center">
        <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <AlertCircle className="w-8 h-8 text-red-600" />
        </div>
        <h2 className="text-xl font-bold text-gray-800 mb-2">Gagal Memuat Dashboard</h2>
        <p className="text-gray-600 mb-4">{error}</p>
        <button onClick={fetchDashboard} className="btn btn-primary">
          Coba Lagi
        </button>
      </div>
    );
  }

  if (!data) return null;

  const stats = [
    {
      label: 'Order Hari Ini',
      value: data.today_orders,
      icon: ShoppingCart,
      color: 'text-primary',
      bgColor: 'bg-primary/10',
    },
    {
      label: 'Kunjungan Hari Ini',
      value: data.today_visits,
      icon: MapPin,
      color: 'text-warning',
      bgColor: 'bg-warning/10',
    },
    {
      label: 'Sales Aktif',
      value: `${data.active_sales} / ${data.total_sales}`,
      icon: Users,
      color: 'text-success',
      bgColor: 'bg-success/10',
    },
    {
      label: 'Total Nilai Order',
      value: data.recent_orders.reduce((sum, o) => sum + o.total_amount, 0).toLocaleString('id-ID'),
      icon: DollarSign,
      color: 'text-primary',
      bgColor: 'bg-primary/10',
      prefix: 'Rp ',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="text-gray-500">Selamat datang, {user?.name}</p>
        </div>
        <div className="flex items-center gap-4">
          <button className="btn btn-secondary" onClick={fetchDashboard}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {stats.map((stat, index) => (
          <div key={index} className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="stat-label">{stat.label}</p>
                <p className="stat-value">
                  {stat.prefix || ''}{stat.value}
                </p>
              </div>
              <div className={`w-12 h-12 rounded-xl ${stat.bgColor} flex items-center justify-center`}>
                <stat.icon className={`w-6 h-6 ${stat.color}`} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Top Sales & Orders per Territory */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        {/* Top Sales */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Top Sales Hari Ini</h3>
          </div>
          <div className="card-body p-0">
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Sales</th>
                    <th className="text-right">Order</th>
                    <th className="text-right">Nilai</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top_sales.slice(0, 5).map((sales, idx) => (
                    <tr key={sales.sales_id}>
                      <td>
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 bg-primary/10 text-primary rounded-full flex items-center justify-center text-xs font-bold">
                            {idx + 1}
                          </span>
                          <span className="font-medium">{sales.sales_name}</span>
                        </div>
                      </td>
                      <td className="text-right">{sales.total_orders}</td>
                      <td className="text-right font-medium">
                        Rp {sales.total_value.toLocaleString('id-ID')}
                      </td>
                    </tr>
                  ))}
                  {data.top_sales.length === 0 && (
                    <tr>
                      <td colSpan={3} className="text-center py-8 text-gray-500">
                        Belum ada order hari ini
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Orders per Territory */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Order per Wilayah</h3>
          </div>
          <div className="card-body p-0">
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Wilayah</th>
                    <th className="text-right">Order</th>
                    <th className="text-right">Nilai</th>
                  </tr>
                </thead>
                <tbody>
                  {data.orders_per_territory.map((territory) => (
                    <tr key={territory.territory_id}>
                      <td className="font-medium">{territory.territory_name}</td>
                      <td className="text-right">{territory.order_count}</td>
                      <td className="text-right font-medium">
                        Rp {territory.total_value.toLocaleString('id-ID')}
                      </td>
                    </tr>
                  ))}
                  {data.orders_per_territory.length === 0 && (
                    <tr>
                      <td colSpan={3} className="text-center py-8 text-gray-500">
                        Tidak ada data
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Orders */}
      <div className="card">
        <div className="card-header">
          <div className="flex items-center justify-between">
            <h3 className="card-title">Order Terbaru</h3>
            <Link to="/orders" className="text-sm text-primary hover:underline">
              Lihat Semua
            </Link>
          </div>
        </div>
        <div className="card-body p-0">
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Faktur</th>
                  <th>Sales</th>
                  <th>Outlet</th>
                  <th>Waktu</th>
                  <th className="text-center">Tipe</th>
                  <th className="text-right">Total</th>
                  <th className="text-center">Bayar</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_orders.slice(0, 10).map((order) => (
                  <tr key={order.id}>
                    <td className="font-mono text-sm">{order.faktur_no}</td>
                    <td>{order.sales_name}</td>
                    <td>{order.outlet_name} <span className="text-gray-400 text-xs">({order.outlet_code})</span></td>
                    <td className="text-sm">{format(new Date(order.order_date), 'dd MMM HH:mm')}</td>
                    <td className="text-center">
                      <span className={`badge ${order.order_type === 'route' ? 'badge-route' : 'badge-non-route'}`}>
                        {order.order_type.toUpperCase()}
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
                  </tr>
                ))}
                {data.recent_orders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-gray-500">
                      Belum ada order hari ini
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

// Need to import Link
import { Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';