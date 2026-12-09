import MasterList, { type MasterRow } from './MasterList';
import { formatIDR } from '../types';

export default function OutletsPage() {
  return (
    <MasterList
      title="Outlets"
      description="Toko terdaftar dengan lokasi GPS dan limit kredit"
      icon="storefront"
      endpoint="/api/outlets"
      dataKey="outlets"
      addLabel="Registrasi outlet baru"
      toRows={(data): MasterRow[] =>
        (data.outlets ?? []).map((o: any) => ({
          id: o.id,
          title: o.name,
          subtitle: `${o.address ?? o.city ?? '-'} • ${o.latitude.toFixed(4)}, ${o.longitude.toFixed(4)}`,
          badge: o.creditLimit ? `Limit ${formatIDR(o.creditLimit)}` : undefined,
          chip: o.phone ?? undefined,
        }))}
    />
  );
}
