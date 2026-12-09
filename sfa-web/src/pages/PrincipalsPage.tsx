import MasterList, { type MasterRow } from './MasterList';

export default function PrincipalsPage() {
  return (
    <MasterList
      title="Principals"
      description="Perusahaan principal beserta divisi dan kode"
      icon="factory"
      endpoint="/api/master-data"
      dataKey="master-data-principals"
      addLabel="Pembuatan principal"
      toRows={(data): MasterRow[] =>
        (data.principals ?? []).map((p: any) => ({
          id: p.id,
          title: p.name,
          subtitle: p.code ?? `principal #${p.id}`,
          badge: p.divisionId ? `divisi #${p.divisionId}` : undefined,
          chip: p.isActive ? 'Active' : 'Inactive',
        }))}
    />
  );
}
