import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { api } from '../api';
import { formatIDR, formatIDRShort, type DocumentRow, type MasterData } from '../types';

interface DocumentsResponse { documents: DocumentRow[]; total: number }

export default function TerritoryReports() {
  const { data } = useQuery<DocumentsResponse>({
    queryKey: ['documents'],
    queryFn: () => api.get('/api/documents?limit=500'),
  });
  const { data: master } = useQuery<MasterData>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });

  const docs = data?.documents ?? [];

  const perWilayah = Object.values(
    docs.reduce<Record<string, { wilayah: string; insentif: number; docs: number }>>((acc, d) => {
      const key = d.wilayah?.trim() || '(tanpa wilayah)';
      acc[key] ??= { wilayah: key, insentif: 0, docs: 0 };
      acc[key].insentif += d.insentifTotal ?? 0;
      acc[key].docs += 1;
      return acc;
    }, {}),
  ).sort((a, b) => b.insentif - a.insentif);

  return (
    <main className="flex-1 p-6 flex flex-col gap-5">
      <div className="flex flex-col gap-0.5">
        <h1 className="font-headline text-headline-lg text-light-on-surface">Territory Performance Reports</h1>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Distribusi dokumen dan insentif per wilayah / cabang
        </p>
      </div>

      <section className="bg-pure-white border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
        {perWilayah.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant py-10 text-center">
            Belum ada dokumen dengan wilayah.
          </p>
        ) : (
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perWilayah}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="wilayah" tick={{ fontSize: 12, fill: '#3E4852', fontFamily: 'Source Sans 3' }} />
                <YAxis tick={{ fontSize: 12, fill: '#3E4852', fontFamily: 'Source Sans 3' }} tickFormatter={(v: number) => formatIDRShort(v)} width={70} />
                <Tooltip formatter={((value: any) => formatIDR(value)) as never} />
                <Bar dataKey="insentif" name="Insentif (Rp)" fill="#84CC16" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Cabang summary cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {(master?.branches ?? []).map((b) => {
          const docsInBranch = docs.filter((d) => d.wilayah?.toLowerCase().includes((b.city ?? b.name).toLowerCase()));
          return (
            <article key={b.id} className="bg-pure-white border border-light-outline-variant rounded-lg p-5 flex flex-col gap-2">
              <span className="font-title text-title-md text-light-on-surface">{b.name}</span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant">{b.city ?? '-'} • {b.code ?? '-'}</span>
              <span className="font-label text-label-lg tabular-nums text-light-on-surface">
                {docsInBranch.length} dokumen • {formatIDR(docsInBranch.reduce((s, d) => s + (d.insentifTotal ?? 0), 0))}
              </span>
            </article>
          );
        })}
      </section>
    </main>
  );
}
