import { useQuery } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
import { api } from '../api';
import { formatDate, type DocumentRow } from '../types';

interface DocumentsResponse { documents: DocumentRow[]; total: number }

const csvOf = (name: string, header: string[], rows: string[][]) => {
  const blob = new Blob([[header.join(','), ...rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(','))].join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
};

export default function ExportCenter() {
  const { data } = useQuery<DocumentsResponse>({
    queryKey: ['documents'],
    queryFn: () => api.get('/api/documents?limit=500'),
  });
  const { data: master } = useQuery<any>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });

  const docs = data?.documents ?? [];

  const exports = [
    {
      label: 'Orders / Dokumen Incentive',
      desc: `${docs.length} dokumen — Faktur, salesman, wilayah, status, insentif`,
      icon: 'receipt_long',
      run: () => csvOf('sfa-documents',
        ['Faktur', 'Salesman', 'Wilayah', 'Produk', 'Periode', 'Status', 'Insentif', 'Diubah'],
        docs.map((d) => [`DOC-${String(d.id).padStart(4, '0')}`, d.salesman ?? '', d.wilayah ?? '', d.product ?? '', d.period ?? '', d.status, String(d.insentifTotal ?? 0), formatDate(d.updatedAt)])),
    },
    {
      label: 'Sales Performance',
      desc: 'Insentif per salesman — ringkasan dokumen dan finalisasi',
      icon: 'bar_chart',
      run: () => {
        const per = Object.values(docs.reduce<Record<string, { salesman: string; docs: number; final: number; insentif: number }>>((acc, d) => {
          const key = d.salesman ?? '(tanpa salesman)';
          acc[key] ??= { salesman: key, docs: 0, final: 0, insentif: 0 };
          acc[key].docs += 1;
          if (d.status === 'Final') acc[key].final += 1;
          acc[key].insentif += d.insentifTotal ?? 0;
          return acc;
        }, {}));
        csvOf('sfa-sales-performance',
          ['Salesman', 'Dokumen', 'Final', 'TotalInsentif'],
          per.map((s) => [s.salesman, String(s.docs), String(s.final), String(s.insentif)]));
      },
    },
    {
      label: 'Territory Report',
      desc: 'Insentif per wilayah',
      icon: 'map',
      run: () => {
        const per = Object.values(docs.reduce<Record<string, { wilayah: string; docs: number; insentif: number }>>((acc, d) => {
          const key = d.wilayah?.trim() || '(tanpa wilayah)';
          acc[key] ??= { wilayah: key, docs: 0, insentif: 0 };
          acc[key].docs += 1;
          acc[key].insentif += d.insentifTotal ?? 0;
          return acc;
        }, {}));
        csvOf('sfa-territory-report',
          ['Wilayah', 'Dokumen', 'TotalInsentif'],
          per.map((w) => [w.wilayah, String(w.docs), String(w.insentif)]));
      },
    },
    {
      label: 'Master Data',
      desc: 'Divisi, principal, brand, region, cabang',
      icon: 'inventory_2',
      run: () => csvOf('sfa-master-data',
        ['Tipe', 'ID', 'Nama', 'Kode/Catatan'],
        [
          ...(master?.divisions ?? []).map((d: any) => ['Division', String(d.id), d.name, d.code ?? '']),
          ...(master?.principals ?? []).map((p: any) => ['Principal', String(p.id), p.name, p.code ?? '']),
          ...(master?.brands ?? []).map((b: any) => ['Brand', String(b.id), b.name, `principal #${b.principalId}`]),
          ...(master?.regions ?? []).map((r: any) => ['Region', String(r.id), r.name, '']),
          ...(master?.branches ?? []).map((b: any) => ['Branch', String(b.id), b.name, `${b.city ?? ''} ${b.code ?? ''}`]),
        ]),
    },
  ];

  return (
    <main className="flex-1 p-6 flex flex-col gap-5">
      <div className="flex flex-col gap-0.5">
        <h1 className="font-headline text-headline-lg text-light-on-surface">Export Center</h1>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Unduh data operasional dalam format CSV (siap dibuka di Excel)
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {exports.map((exp) => (
          <article key={exp.label} className="bg-pure-white border border-light-outline-variant rounded-lg p-5 flex items-center gap-4">
            <span className="w-11 h-11 rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant flex items-center justify-center text-enterprise-blue shrink-0">
              <Icon name={exp.icon} size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <span className="font-title text-title-md text-light-on-surface block">{exp.label}</span>
              <span className="font-body text-body-sm text-light-on-surface-variant block">{exp.desc}</span>
            </div>
            <button
              type="button"
              onClick={exp.run}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-md hover:bg-sidebar-hover transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
            >
              <Icon name="download" size={16} />
              Export
            </button>
          </article>
        ))}
      </div>
    </main>
  );
}
