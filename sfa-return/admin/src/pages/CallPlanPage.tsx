import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { Loader2, Plus, Search, CheckSquare, MinusSquare, Loader2 as Loader } from 'lucide-react';

interface Sales {
  id: number;
  name: string;
  principal_name: string;
  territory_name: string;
}

interface Outlet {
  id: number;
  name: string;
  code: string;
  isCallPlan: boolean;
}

interface CallPlanItem {
  sales_id: number;
  outlet_id: number;
}

export function CallPlanPage() {
  const { hasPermission } = useAuthStore();
  const [salesList, setSalesList] = useState<Sales[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [selectedSalesId, setSelectedSalesId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [salesRes, callPlanRes] = await Promise.all([
        api.get('/admin/sales'),
        api.get('/admin/call-plan'),
      ]);
      setSalesList(salesRes);
      
      // Process call plan data
      const callPlanData = callPlanRes as CallPlanItem[];
      const outletIds = [...new Set(callPlanData.map(cp => cp.outlet_id))];
      
      if (outletIds.length > 0) {
        const outletsRes = await api.get('/admin/outlets');
        const outletsData = (outletsRes as any[]).map(outlet => ({
          ...outlet,
          isCallPlan: outletIds.includes(outlet.id),
        }));
        setOutlets(outletsData);
      }
    } catch (error) {
      console.error('Failed to fetch call plan data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCallPlan = async () => {
    const salesId = parseInt(selectedSalesId);
    if (!salesId) {
      alert('Pilih sales terlebih dahulu');
      return;
    }

    const selectedOutletIds = outlets
      .filter(o => o.isCallPlan)
      .map(o => o.id);

    setSaving(true);
    try {
      await api.post('/admin/call-plan/bulk', { sales_id: salesId, outlet_ids: selectedOutletIds });
      alert('Call plan berhasil disimpan');
    } catch (error) {
      console.error('Failed to save call plan:', error);
      alert('Gagal menyimpan call plan');
    } finally {
      setSaving(false);
    }
  };

  const handleSelectAll = (checked: boolean) => {
    const filteredOutlets = outlets.filter(o => 
      o.name.toLowerCase().includes(search.toLowerCase()) ||
      o.code.toLowerCase().includes(search.toLowerCase())
    );
    setOutlets(outlets.map(o => 
      filteredOutlets.includes(o) ? { ...o, isCallPlan: checked } : o
    ));
  };

  const filteredOutlets = outlets.filter(o => 
    o.name.toLowerCase().includes(search.toLowerCase()) ||
    o.code.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader className="w-8 h-8 text-primary animate-spin" /></div>;
  }

  const canManage = useAuthStore.getState().hasPermission('callplan.manage');

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Manajemen Call Plan</h1>
          <p className="text-gray-500">Atur outlet yang harus dikunjungi oleh setiap sales</p>
        </div>
      </div>

      {/* Sales Selector */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Pilih Sales</h3>
        </div>
        <div className="card-body">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex-1 max-w-md">
              <select
                className="input"
                value={selectedSalesId}
                onChange={(e) => {
                  setSelectedSalesId(e.target.value);
                  fetchData();
                }}
              >
                <option value="">-- Pilih Sales --</option>
                {salesList.map(s => (
                  <option key={s.id} value={s.id.toString()}>
                    {s.name} ({s.principal_name} - {s.territory_name})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {selectedSalesId && (
        <>
          {/* Search & Actions */}
          <div className="card mb-4">
            <div className="card-body">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex-1 max-w-md">
                  <input
                    type="text"
                    className="input"
                    placeholder="Cari outlet..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2">
                  {canManage && (
                    <>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleSelectAll(true)}
                        disabled={filteredOutlets.every(o => o.isCallPlan)}
                      >
                        <CheckSquare className="w-4 h-4 mr-1" />
                        Pilih Semua
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleSelectAll(false)}
                        disabled={filteredOutlets.every(o => !o.isCallPlan)}
                      >
                        <MinusSquare className="w-4 h-4 mr-1" />
                        Batal Semua
                      </button>
                    </>
                  }
                  <div className="flex items-center gap-2 ml-auto">
                    <span className="text-sm text-gray-500">
                      Dipilih: <span className="font-medium">{outlets.filter(o => o.isCallPlan).length}</span> outlet
                    </span>
                    {canManage && (
                      <button
                        className="btn btn-primary"
                        onClick={handleSaveCallPlan}
                        disabled={saving}
                      >
                        <Loader className="w-4 h-4 animate-spin mr-1" />
                        Simpan Call Plan
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Outlets List */}
          <div className="card">
            <div className="card-body p-0">
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: '50px' }}>
                        <input
                          type="checkbox"
                          checked={filteredOutlets.length > 0 && filteredOutlets.every(o => o.isCallPlan)}
                          onChange={(e) => handleSelectAll(e.target.checked)}
                          disabled={!canManage}
                        />
                      </th>
                      <th>Kode</th>
                      <th>Nama Outlet</th>
                      <th>Alamat</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOutlets.map((outlet) => (
                      <tr key={outlet.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={outlet.isCallPlan}
                            onChange={(e) => setOutlets(outlets.map(o => 
                              o.id === outlet.id ? { ...o, isCallPlan: e.target.checked } : o
                            ))}
                            disabled={!canManage}
                          />
                        </td>
                        <td className="font-mono font-medium">{outlet.code}</td>
                        <td className="font-medium">{outlet.name}</td>
                        <td className="max-w-xs truncate">{outlet.address || '-'}</td>
                        <td>
                          <span className={`badge ${outlet.isCallPlan ? 'badge-route' : 'bg-gray-100 text-gray-600'}`}>
                            {outlet.isCallPlan ? 'ROUTE' : 'NON-ROUTE'}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {outlets.length === 0 && (
                      <tr>
                        <td colSpan={5} className="text-center py-8 text-gray-500">
                          Belum ada data outlet
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}