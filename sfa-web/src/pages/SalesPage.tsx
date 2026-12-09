import MasterList, { type MasterRow } from './MasterList';

export default function SalesPage() {
  return (
    <MasterList
      title="Sales Force"
      description="Posisi BM / SPV / SALES beserta hierarki dan cabang"
      icon="badge"
      endpoint="/api/positions"
      dataKey="positions"
      addLabel="Pembuatan posisi"
      toRows={(data): MasterRow[] =>
        (data.positions ?? []).map((p: any) => ({
          id: p.id,
          title: p.name,
          subtitle: p.salesCode ? `SLS-${String(p.salesCode).padStart(3, '0')}` : `posisi #${p.id}`,
          badge: p.positionType,
          chip: p.branchId ? `cabang #${p.branchId}` : undefined,
        }))}
    />
  );
}
