import MasterList, { type MasterRow } from './MasterList';

export default function ProductsPage() {
  return (
    <MasterList
      title="Products"
      description="Brand produk per principal"
      icon="inventory_2"
      endpoint="/api/master-data"
      dataKey="master-data-brands"
      addLabel="Pembuatan brand"
      toRows={(data): MasterRow[] =>
        (data.brands ?? []).map((b: any) => ({
          id: b.id,
          title: b.name,
          subtitle: `principal #${b.principalId}${b.barcode ? ` • ${b.barcode}` : ''}`,
          chip: b.isActive ? 'Active' : 'Inactive',
        }))}
    />
  );
}
