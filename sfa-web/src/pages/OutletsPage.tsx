import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import MasterList, { type MasterRow } from './MasterList';
import Select from '../components/Select';
import { api } from '../api';
import { formatIDR } from '../types';

interface BranchRow { id: number; name: string; code: string | null }

export default function OutletsPage() {
  const [branchId, setBranchId] = useState('');
  const [area, setArea] = useState('');
  const { data: branchesData } = useQuery<{ branches: BranchRow[] }>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const branches = branchesData?.branches ?? [];
  const { data: areasData } = useQuery<{ areas: Array<{ area: string; name: string; named: boolean; outlets: number }> }>({
    queryKey: ['outlets-areas'],
    queryFn: () => api.get('/api/outlets/areas'),
    staleTime: 600_000,
  });
  const areas = areasData?.areas ?? [];

  const params = new URLSearchParams();
  if (branchId) params.set('branch_id', branchId);
  if (area) params.set('city', area);
  const qs = params.toString();

  return (
    <MasterList
      title="Outlets"
      description="Toko terdaftar dengan lokasi GPS dan limit kredit (klasifikasi cabang dan area)"
      icon="storefront"
      endpoint={qs ? `/api/outlets?${qs}` : '/api/outlets'}
      dataKey={`outlets-${branchId || 'all'}-${area || 'all'}`}
      addLabel="Registrasi outlet baru"
      filter={
        <div className="flex flex-col gap-2 w-56">
          <Select
            ariaLabel="Filter cabang"
            value={branchId}
            onChange={setBranchId}
            options={[
              { value: '', label: 'Semua Cabang' },
              ...branches.map((b) => ({ value: String(b.id), label: b.code ? `${b.code} • ${b.name}` : b.name })),
            ]}
          />
          <Select
            ariaLabel="Filter area"
            value={area}
            onChange={setArea}
            options={[
              { value: '', label: 'Semua Area' },
              ...areas.map((a) => ({ value: a.area, label: `${a.name}${a.name !== a.area ? ` (${a.area})` : ''} (${a.outlets})` })),
            ]}
          />
        </div>
      }
      toRows={(data): MasterRow[] =>
        (data.outlets ?? []).map((o: any) => ({
          id: o.id,
          title: o.name,
          subtitle: `${o.address ?? o.city ?? '-'} • ${Number(o.latitude).toFixed(4)}, ${Number(o.longitude).toFixed(4)}`,
          badge: o.creditLimit ? `Limit ${formatIDR(o.creditLimit)}` : undefined,
          chip: o.phone ?? undefined,
        }))}
    />
  );
}
