import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
} from 'recharts';
import { api } from '../api';
import PageHeader from '../components/PageHeader';
import { formatIDR, type DocumentRow, type MasterData } from '../types';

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
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Territory Performance Reports"
        description="Distribusi dokumen dan insentif per wilayah / cabang"
      />

      <section className="bg-pure-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-3">
        {perWilayah.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant py-10 text-center">
            Belum ada dokumen dengan wilayah.
          </p>
        ) : (
          <div className="w-full h-36">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perWilayah} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <XAxis
                  dataKey="wilayah"
                  tick={{ fontSize: 11, fill: '#3E4852', fontFamily: 'Inter' }}
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                />
                <YAxis hide />
                <Tooltip
                  cursor={{ fill: 'transparent' }}
                  contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12, fontFamily: 'Inter' }}
                  formatter={((value: any) => formatIDR(value)) as never}
                />
                <Bar dataKey="insentif" name="Insentif" fill="#84CC16" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Cabang summary cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {(master?.branches ?? []).map((b) => {
          const docsInBranch = docs.filter((d) => d.wilayah?.toLowerCase().includes((b.city ?? b.name).toLowerCase()));
          return (
            <article key={b.id} className="bg-pure-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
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
