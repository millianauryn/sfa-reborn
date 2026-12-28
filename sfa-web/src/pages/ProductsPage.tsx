import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import MasterList, { type MasterRow } from './MasterList';
import Select from '../components/Select';
import { api } from '../api';

interface PrincipalRow { id: number; name: string; code: string | null }

export default function ProductsPage() {
  const [principalId, setPrincipalId] = useState('');
  const { data: principalsData } = useQuery<{ principals: PrincipalRow[] }>({
    queryKey: ['master-data-principals'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const principals = principalsData?.principals ?? [];

  return (
    <MasterList
      title="Products"
      description="Brand produk per principal (filter server-side)"
      icon="inventory_2"
      endpoint={principalId ? `/api/master-data?principal_id=${principalId}` : '/api/master-data'}
      dataKey={`master-data-brands-${principalId || 'all'}`}
      addLabel="Pembuatan brand"
      filter={
        <Select
          ariaLabel="Filter principal"
          value={principalId}
          onChange={setPrincipalId}
          options={[
            { value: '', label: 'Semua Principal' },
            ...principals.map((p) => ({ value: String(p.id), label: p.code ? `${p.code} • ${p.name}` : p.name })),
          ]}
        />
      }
      toRows={(data): MasterRow[] => {
        const byId = new Map<number, string>(
          (data.principals ?? []).map((p: any) => [p.id, p.code ? `${p.code} • ${p.name}` : p.name]),
        );
        return (data.brands ?? []).map((b: any) => ({
          id: b.id,
          title: b.name,
          subtitle: `${byId.get(b.principalId) ?? `principal #${b.principalId}`}${b.barcode ? ` • ${b.barcode}` : ''}`,
          chip: b.isActive ? 'Active' : 'Inactive',
        }));
      }}
    />
  );
}
