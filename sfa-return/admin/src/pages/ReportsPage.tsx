import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { format } from 'date-fns';
import {
  Download, Filter, Loader2, TrendingUp, Users,
  ShoppingCart, MapPin, DollarSign, Calendar
} from 'lucide-react';
import { saveAs } from 'file-saver';
import { Link } from 'react-router-dom';

interface SalesPerformance {
  sales_id: number;
  sales_name: string;
  principal_name: string;
  territory_name: string;
  call_plan_total: number;
  visit_route: number;
  visit_non_route: number;
  visit_total: number;
  visit_coverage: number;
  ec_total: number;
  ec_route: number;
  ec_non_route: number;
  ec_rate: number;
  total_value: number;
}

interface TerritoryReport {
  territory_id: number;
  territory_name: string;
  total_sales: number;
  total_outlets: number;
  call_plan_total: number;
  visit_total: number;
  visit_coverage: number;
  ec_total: number;
  total_value: number;
}

interface FilterState {
  start_date: string;
  end_date: string;
  sales_id: string;
  territory_id: string;
}

export function ReportsPage() {
  const { user, hasPermission } = useAuthStore();
  const [performance, setPerformance] = useState<SalesPerformance[]>([]);
  const [territoryReport, setTerritoryReport] = useState<TerritoryReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportLoading, setExportLoading] = useState(false);
  const [filters, setFilters] = useState<FilterState>({
    start_date: format(new Date(), 'yyyy-MM-dd'),
    end_date: format(new Date(), 'yyyy-MM-dd'),
    sales_id: '',
    territory_id: '',
  });
  const [sales, setSales] = useState<Array<{id: number, name: string}>>([]);
  const [territories, setTerritories] = useState<Array<{id: number, name: string}>>([]);
  const [activeTab, setActiveTab] = useState<'sales' | 'territory'>('sales');

  useEffect(() => {
    fetchData();
    fetchFilterOptions();
  }, [filters, activeTab]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.append(key, value);
      });

      if (activeTab === 'sales') {
        const response = await api.get('/admin/reports/performance', { params });
        setPerformance(response);
      } else {
        const response = await api.get('/admin/reports/territory', { params });
        setTerritoryReport(response);
      }
    } catch (error) {
      console.error('Failed to fetch reports:', error);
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

  const handleExport = async (format: 'csv' | 'excel') => {
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.append(key, value);
      });
      params.append('format', format);

      const endpoint = activeTab === 'sales' 
        ? '/admin/export/performance' 
        : '/admin/export/territory';

      const response = await api.exportGet(endpoint, { params });
      
      const blob = new Blob([response], { 
        type: format === 'csv' 
          ? 'text/csv;charset=utf-8' 
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      
      const dateStr = format(new Date(), 'yyyyMMdd');
      saveAs(blob, `${activeTab}-report-${format(new Date(filters.start_date), 'yyyyMMdd')}-${format(new Date(filters.end_date), 'yyyyMMdd')}.${format === 'csv' ? 'csv' : 'xlsx'}`);
    } catch (error) {
      console.error('Export failed:', error);
      alert('Gagal mengexport data');
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>;
  }

  const canExport = useAuthStore.getState().hasPermission('reports.export');

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Laporan Performa</h1>
          <p className="text-gray-500">Analisis performa sales dan wilayah</p>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/reports/export" className="btn btn-secondary">
            <Download className="w-4 h-4" />
            <span>Export Center</span>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="card mb-6">
        <div className="card-body">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="form-label">Tanggal Mulai</label>
              <input type="date" className="input" value={filters.start_date} onChange={e => setFilters({...filters, start_date: e.target.value})} />
            </div>
            <div>
              <label className="form-label">Tanggal Akhir</label>
              <input type="date" className="input" value={filters.end_date} onChange={e => setFilters({...filters, end_date: e.target.value})} />
            </div>
            <div>
              <label className="form-label">Sales</label>
              <select className="input w-48" value={filters.sales_id} onChange={e => setFilters({...filters, sales_id: e.target.value})}>
                <option value="">Semua Sales</option>
                {sales.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">Wilayah</label>
              <select className="input w-48" value={filters.territory_id} onChange={e => setFilters({...filters, territory_id: e.target.value})}>
                <option value="">Semua Wilayah</option>
                {territories.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <button className="btn btn-primary" onClick={fetchData}>
                <Filter className="w-4 h-4 mr-1" /> Terapkan
              </button>
              <button className="btn btn-secondary" onClick={() => setFilters({
                start_date: format(new Date(), 'yyyy-MM-dd'),
                end_date: format(new Date(), 'yyyy-MM-dd'),
                sales_id: '',
                territory_id: '',
              })}>
                Reset
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="card mb-6">
        <div className="border-b border-gray-100">
          <nav className="flex gap-8 px-6" aria-label="Report tabs">
            <button
              className={`py-4 px-1 border-b-2 font-medium text-sm ${activeTab === 'sales' ? 'border-primary text-primary' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
              onClick={() => setActiveTab('sales')}
            >
              <Users className="w-4 h-4 mr-1 inline" /> Performa Sales
            </button>
            <button
              className={`py-4 px-1 border-b-2 font-medium text-sm ${activeTab === 'territory' ? 'border-primary text-primary' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
              onClick={() => setActiveTab('territory')}
            >
              <MapPin className="w-4 h-4 mr-1 inline" /> Per Wilayah
            </button>
          </nav>
        </div>
      </div>

      {/* Sales Performance Table */}
      {activeTab === 'sales' && (
        <div className="card">
          <div className="card-header flex items-center justify-between">
            <h3 className="card-title">Performa Sales ({performance.length})</h3>
            <div className="flex items-center gap-2">
              <button className="btn btn-secondary btn-sm" onClick={() => handleExport('csv')}>
                <Download className="w-4 h-4" /> CSV
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => handleExport('excel')}>
                <Download className="w-4 h-4" /> Excel
              </button>
            </div>
          </div>
          <div className="card-body p-0">
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Sales</th>
                    <th>Principal</th>
                    <th>Wilayah</th>
                    <th className="text-center">Call Plan</th>
                    <th className="text-center">Visit Route</th>
                    <th className="text-center">Visit Non-Route</th>
                    <th className="text-center">Coverage %</th>
                    <th className="text-center">EC Route</th>
                    <th className="text-center">EC Non-Route</th>
                    <th className="text-center">EC Rate %</th>
                    <th className="text-right">Total Nilai</th>
                  </tr>
                </thead>
                <tbody>
                  {performance.map((p) => (
                    <tr key={p.sales_id}>
                      <td className="font-medium">{p.sales_name}</td>
                      <td>{p.principal_name}</td>
                      <td>{p.territory_name}</td>
                      <td className="text-center">{p.call_plan_total}</td>
                      <td className="text-center">{p.visit_route}</td>
                      <td className="text-center">{p.visit_non_route}</td>
                      <td className="text-center font-medium">{p.visit_coverage.toFixed(1)}%</td>
                      <td className="text-center">{p.ec_route}</td>
                      <td className="text-center">{p.ec_non_route}</td>
                      <td className="text-center font-medium">{p.ec_rate.toFixed(1)}%</td>
                      <td className="text-right font-medium">Rp {p.total_value.toLocaleString('id-ID')}</td>
                    </tr>
                  ))}
                  {performance.length === 0 && (
                    <tr>
                      <td colSpan={11} className="text-center py-8 text-gray-500">Tidak ada data</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Territory Report Table */}
      {activeTab === 'territory' && (
        <div className="card">
          <div className="card-header flex items-center justify-between">
            <h3 className="card-title">Laporan per Wilayah ({territoryReport.length})</h3>
            <div className="flex items-center gap-2">
              <button className="btn btn-secondary btn-sm" onClick={() => handleExport('csv')}>
                <Download className="w-4 h-4" /> CSV
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => handleExport('excel')}>
                <Download className="w-4 h-4" /> Excel
              </button>
            </div>
          </div>
          <div className="card-body p-0">
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Wilayah</th>
                    <th className="text-center">Total Sales</th>
                    <th className="text-center">Total Outlet</th>
                    <th className="text-center">Call Plan</th>
                    <th className="text-center">Visit</th>
                    <th className="text-center">Coverage %</th>
                    <th className="text-center">Total EC</th>
                    <th className="text-right">Total Nilai</th>
                  </tr>
                </thead>
                <tbody>
                  {territoryReport.map((t) => (
                    <tr key={t.territory_id}>
                      <td className="font-medium">{t.territory_name}</td>
                      <td className="text-center">{t.total_sales}</td>
                      <td className="text-center">{t.total_outlets}</td>
                      <td className="text-center">{t.call_plan_total}</td>
                      <td className="text-center">{t.visit_total}</td>
                      <td className="text-center font-medium">{t.visit_coverage.toFixed(1)}%</td>
                      <td className="text-center">{t.ec_total}</td>
                      <td className="text-right font-medium">Rp {t.total_value.toLocaleString('id-ID')}</td>
                    </tr>
                  ))}
                  {territoryReport.length === 0 && (
                    <tr>
                      <td colSpan={8} className="text-center py-8 text-gray-500">Tidak ada data</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}