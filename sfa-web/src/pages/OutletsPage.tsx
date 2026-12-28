import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import MasterList, { type MasterRow } from './MasterList';
import Select from '../components/Select';
import { api } from '../api';
import { formatIDR } from '../types';

interface BranchRow { id: number; name: string; code: string | null }

export default function OutletsPage() {
  const [branchId, setBranchId] = useState('');
  const { data: branchesData } = useQuery<{ branches: BranchRow[] }>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const branches = branchesData?.branches ?? [];

  return (
    <MasterList
      title="Outlets"
      description="Toko terdaftar dengan lokasi GPS dan limit kredit (filter cabang server-side)"
      icon="storefront"
      endpoint={branchId ? `/api/outlets?branch_id=${branchId}` : '/api/outlets'}
      dataKey={`outlets-${branchId || 'all'}`}
      addLabel="Registrasi outlet baru"
      filter={
        <Select
          ariaLabel="Filter cabang"
          value={branchId}
          onChange={setBranchId}
          options={[
            { value: '', label: 'Semua Cabang' },
            ...branches.map((b) => ({ value: String(b.id), label: b.code ? `${b.code} • ${b.name}` : b.name })),
          ]}
        />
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
