import React, { useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { format } from 'date-fns';
import {
  Download, FileSpreadsheet, FileText, Calendar, 
  ShoppingCart, ClipboardList, BarChart3, MapPin,
  Loader2, AlertCircle, CheckCircle
} from 'lucide-react';
import { saveAs } from 'file-saver';

interface ExportConfig {
  endpoint: string;
  label: string;
  icon: React.ReactNode;
  description: string;
  filters: Record<string, string>;
}

const EXPORT_CONFIGS: ExportConfig[] = [
  {
    endpoint: '/admin/export/orders',
    label: 'Data Order (EC)',
    icon: <ShoppingCart className="w-5 h-5" />,
    description: 'Export data order entry call dari sales',
    filters: {
      start_date: '',
      end_date: '',
      sales_id: '',
      territory_id: '',
      order_type: '',
      payment_method: '',
    },
  },
  {
    endpoint: '/admin/export/visits',
    label: 'Data Kunjungan (Visit)',
    icon: <ClipboardList className="w-5 h-5" />,
    description: 'Export data kunjungan sales ke outlet (termasuk foto)',
    filters: {
      start_date: '',
      end_date: '',
      sales_id: '',
      territory_id: '',
      visit_type: '',
      has_photo: '',
    },
  },
  {
    endpoint: '/admin/export/performance',
    label: 'Laporan Performa Sales',
    icon: <BarChart3 className="w-5 h-5" />,
    description: 'Export rekap performa sales (EC rate, coverage, dll)',
    filters: {
      start_date: '',
      end_date: '',
      sales_id: '',
      territory_id: '',
    },
  },
  {
    endpoint: '/admin/export/territory',
    label: 'Laporan per Wilayah',
    icon: <MapPin className="w-5 h-5" />,
    description: 'Export rekap order dan kunjungan per wilayah',
    filters: {
      start_date: '',
      end_date: '',
      territory_id: '',
    },
  },
];

export function ExportCenterPage() {
  const { hasPermission } = useAuthStore();
  const [selectedExport, setSelectedExport] = useState<ExportConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [sales, setSales] = useState<Array<{id: number, name: string}>>([]);
  const [territories, setTerritories] = useState<Array<{id: number, name: string}>>([]);

  const canExportOrders = hasPermission('orders.export');
  const canExportVisits = hasPermission('visits.export');
  const canExportReports = hasPermission('reports.export');

  const availableExports = EXPORT_CONFIGS.filter(exp => {
    if (exp.endpoint.includes('/orders')) return canExportOrders;
    if (exp.endpoint.includes('/visits')) return canExportVisits;
    if (exp.endpoint.includes('/performance') || exp.endpoint.includes('/territory')) return canExportReports;
    return false;
  });

  const handleExport = async (config: ExportConfig, format: 'csv' | 'excel') => {
    setExportLoading(config.endpoint);
    setMessage(null);
    
    try {
      const params = new URLSearchParams();
      Object.entries(config.filters).forEach(([key, value]) => {
        if (value) params.append(key, value);
      });
      params.append('format', format);

      const response = await api.exportGet(config.endpoint, { params });
      
      const blob = new Blob([response], { 
        type: format === 'csv' 
          ? 'text/csv;charset=utf-8' 
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      
      const dateStr = format(new Date(), 'yyyyMMdd');
      const filename = `${config.label.toLowerCase().replace(/\s+/g, '-')}-${dateStr}.${format === 'csv' ? 'csv' : 'xlsx'}`;
      saveAs(blob, filename);
      
      setMessage({ type: 'success', text: `Berhasil export ${config.label} (${format.toUpperCase()})` });
    } catch (error: any) {
      console.error('Export failed:', error);
      setMessage({ 
        type: 'error', 
        text: error.response?.data?.error || `Gagal export ${config.label}` 
      });
    } finally {
      setExportLoading(null);
    }
  };

  const openExportModal = (config: ExportConfig) => {
    setSelectedExport({ ...config, filters: { ...config.filters } });
  };

  const closeModal = () => {
    setSelectedExport(null);
    setMessage(null);
  };

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Export Center</h1>
          <p className="text-gray-500">Download data dalam format CSV atau Excel</p>
        </div>
      </div>

      {/* Export Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {availableExports.map((exp) => (
          <div key={exp.endpoint} className="card hover:shadow-md transition-shadow cursor-pointer" onClick={() => openExportModal(exp)}>
            <div className="card-body">
              <div className="flex items-start justify-between mb-4">
                <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center text-primary">
                  {exp.icon}
                </div>
              </div>
              <h3 className="font-semibold text-gray-800 mb-2">{exp.label}</h3>
              <p className="text-sm text-gray-500 mb-4">{exp.description}</p>
              <div className="flex items-center gap-2">
                <button 
                  className="btn btn-primary btn-sm flex-1" 
                  onClick={(e) => { e.stopPropagation(); handleExport(exp, 'csv'); }}
                  disabled={loading}
                >
                  <FileText className="w-4 h-4 mr-1" /> CSV
                </button>
                <button 
                  className="btn btn-secondary btn-sm flex-1" 
                  onClick={(e) => { e.stopPropagation(); handleExport(exp, 'excel'); }}
                  disabled={loading}
                >
                  <FileSpreadsheet className="w-4 h-4 mr-1" /> Excel
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Export Buttons */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Quick Export (Hari Ini)</h3>
        </div>
        <div className="card-body">
          <div className="flex flex-wrap gap-4">
            {canExportOrders && (
              <button className="btn btn-primary" onClick={() => handleExport(EXPORT_CONFIGS[0], 'csv')}>
                <Download className="w-4 h-4 mr-1" /> Export Order Hari Ini (CSV)
              </button>
            )}
            {canExportOrders && (
              <button className="btn btn-secondary" onClick={() => handleExport(EXPORT_CONFIGS[0], 'excel')}>
                <Download className="w-4 h-4 mr-1" /> Export Order Hari Ini (Excel)
              </button>
            )}
            {canExportVisits && (
              <button className="btn btn-primary" onClick={() => handleExport(EXPORT_CONFIGS[1], 'csv')}>
                <Download className="w-4 h-4 mr-1" /> Export Visit Hari Ini (CSV)
              </button>
            )}
            {canExportVisits && (
              <button className="btn btn-secondary" onClick={() => handleExport(EXPORT_CONFIGS[1], 'excel')}>
                <Download className="w-4 h-4 mr-1" /> Export Visit Hari Ini (Excel)
              </button>
            )}
            {canExportReports && (
              <button className="btn btn-primary" onClick={() => handleExport(EXPORT_CONFIGS[2], 'excel')}>
                <Download className="w-4 h-4 mr-1" /> Export Performa Sales (Excel)
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Export History / Logs */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Panduan Export</h3>
        </div>
        <div className="card-body space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h4 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
                <FileText className="w-5 h-5 text-primary" /> Format CSV
              </h4>
              <ul className="space-y-2 text-sm text-gray-600">
                <li>• Cocok untuk import ke Excel, Google Sheets, database</li>
                <li>• Ukuran file lebih kecil</li>
                <li>• Kompatibel dengan semua tools analisis data</li>
                <li>• Encoding UTF-8 (support karakter Indonesia)</li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-green-600" /> Format Excel (.xlsx)
              </h4>
              <ul className="space-y-2 text-sm text-gray-600">
                <li>• Siap presentasi dengan formatting otomatis</li>
                <li>• Multi-sheet untuk laporan kompleks</li>
                <li>• Support filter, sorting, pivot table</li>
                <li>• Format rupiah, tanggal, persen otomatis</li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-warning" /> Tips Filter Tanggal
              </h4>
              <ul className="space-y-2 text-sm text-gray-600">
                <li>• Gunakan rentang tanggal yang spesifik untuk performa lebih cepat</li>
                <li>• Format: YYYY-MM-DD (contoh: 2026-01-15)</li>
                <li>• Kosongkan untuk export semua data</li>
                <li>• Filter sales/wilayah untuk data spesifik tim</li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-red-500" /> Catatan Penting
              </h4>
              <ul className="space-y-2 text-sm text-gray-600">
                <li>• Export data besar (>10k baris) butuh waktu beberapa detik</li>
                <li>• Data foto tidak di-export (hanya URL foto)</li>
                <li>• Pastikan koneksi internet stabil saat export</li>
                <li>• Data real-time dari database (bukan cache)</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Need to import X
import { X } from 'lucide-react';