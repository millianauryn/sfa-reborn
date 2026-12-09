import MasterList, { type MasterRow } from './MasterList';

export default function TerritoriesPage() {
  return (
    <MasterList
      title="Territories"
      description="Cabang beserta region dan kota"
      icon="map"
      endpoint="/api/master-data"
      dataKey="master-data-branches"
      addLabel="Pembuatan cabang"
      toRows={(data): MasterRow[] => {
        const regions = new Map<number, string>((data.regions ?? []).map((r: any) => [r.id, r.name]));
        return (data.branches ?? []).map((b: any) => ({
          id: b.id,
          title: b.name,
          subtitle: `${b.city ?? '-'} • ${b.code ?? '-'}`,
          badge: regions.get(b.regionId ?? -1),
          chip: b.isActive ? 'Active' : 'Inactive',
        }));
      }}
    />
  );
}
