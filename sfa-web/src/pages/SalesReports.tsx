import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { api } from '../api';
import { formatIDR, formatIDRShort, type DocumentRow } from '../types';

interface DocumentsResponse { documents: DocumentRow[]; total: number }

interface TimeSessionRow {
  id: string; salesman: string | null; type: 'visit' | 'travel' | 'break';
  outletName: string | null; date: string; durationMs: number;
}
interface TimeSessionsResponse {
  sessions: TimeSessionRow[];
  totals: {
    bySalesman: Array<{ salesman: string; visit: number; travel: number; break: number; sessions: number }>;
    byOutlet: Array<{ outlet: string; visitMs: number; visits: number }>;
    sessions: number;
  };
}

function fmtMs(ms: number): string {
  const t = Math.floor(ms / 1000);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function SalesReports() {
  const { data } = useQuery<DocumentsResponse>({
    queryKey: ['documents'],
    queryFn: () => api.get('/api/documents?limit=500'),
  });
  const { data: timeData } = useQuery<TimeSessionsResponse>({
    queryKey: ['time-sessions'],
    queryFn: () => api.get('/api/tracking/time-sessions'),
  });

  const docs = data?.documents ?? [];

  const perSalesman = Object.values(
    docs.reduce<Record<string, { salesman: string; insentif: number; docs: number; final: number }>>((acc, d) => {
      const key = d.salesman ?? '(tanpa salesman)';
      acc[key] ??= { salesman: key, insentif: 0, docs: 0, final: 0 };
      acc[key].insentif += d.insentifTotal ?? 0;
      acc[key].docs += 1;
      if (d.status === 'Final') acc[key].final += 1;
      return acc;
    }, {}),
  ).sort((a, b) => b.insentif - a.insentif);

  return (
    <main className="flex-1 p-6 flex flex-col gap-5">
      <div className="flex flex-col gap-0.5">
        <h1 className="font-headline text-headline-lg text-light-on-surface">Sales Performance Reports</h1>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Total insentif dan finalisasi per salesman
        </p>
      </div>

      <section className="bg-pure-white border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
        {perSalesman.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant py-10 text-center">
            Belum ada dokumen.
          </p>
        ) : (
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perSalesman}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="salesman" tick={{ fontSize: 12, fill: '#3E4852', fontFamily: 'Source Sans 3' }} />
                <YAxis tick={{ fontSize: 12, fill: '#3E4852', fontFamily: 'Source Sans 3' }} tickFormatter={(v: number) => formatIDRShort(v)} width={70} />
                <Tooltip formatter={((value: any) => formatIDR(value)) as never} />
                <Bar dataKey="insentif" name="Insentif (Rp)" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section className="bg-pure-white border border-light-outline-variant rounded-lg p-5">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              <th className="py-2.5 pr-4 font-label text-label-sm uppercase tracking-wider">Salesman</th>
              <th className="py-2.5 px-4 font-label text-label-sm uppercase tracking-wider">Dokumen</th>
              <th className="py-2.5 px-4 font-label text-label-sm uppercase tracking-wider">Final</th>
              <th className="py-2.5 pl-4 font-label text-label-sm uppercase tracking-wider text-right">Total Insentif</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {perSalesman.map((s) => (
              <tr key={s.salesman}>
                <td className="py-3 pr-4 font-label text-label-lg text-light-on-surface">{s.salesman}</td>
                <td className="py-3 px-4 font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{s.docs}</td>
                <td className="py-3 px-4 font-mono text-mono-sm tabular-nums text-gps-verified">{s.final}</td>
                <td className="py-3 pl-4 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(s.insentif)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Geofence time tracking — synced automatically from the mobile app */}
      <section className="bg-pure-white border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-headline text-headline-sm text-light-on-surface">Time Tracking (Geofence)</h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {(timeData?.totals.sessions ?? 0)} sesi · otomatis dari aplikasi lapangan
          </span>
        </div>
        {(timeData?.totals.bySalesman.length ?? 0) === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant py-6 text-center">
            Belum ada sesi terkirim. Stopwatch geofence di aplikasi mobile mengirim data ini otomatis.
          </p>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2.5 pr-4 font-label text-label-sm uppercase tracking-wider">Salesman</th>
                  <th className="py-2.5 px-4 font-label text-label-sm uppercase tracking-wider text-right">Kunjungan</th>
                  <th className="py-2.5 px-4 font-label text-label-sm uppercase tracking-wider text-right">Travel</th>
                  <th className="py-2.5 pl-4 font-label text-label-sm uppercase tracking-wider text-right">Istirahat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {timeData!.totals.bySalesman.map((s) => (
                  <tr key={s.salesman}>
                    <td className="py-3 pr-4 font-label text-label-lg text-light-on-surface">{s.salesman}</td>
                    <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums text-gps-verified">{fmtMs(s.visit)}</td>
                    <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{fmtMs(s.travel)}</td>
                    <td className="py-3 pl-4 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{fmtMs(s.break)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2.5 pr-4 font-label text-label-sm uppercase tracking-wider">Outlet</th>
                  <th className="py-2.5 px-4 font-label text-label-sm uppercase tracking-wider text-right">Kunjungan</th>
                  <th className="py-2.5 pl-4 font-label text-label-sm uppercase tracking-wider text-right">Sesi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {timeData!.totals.byOutlet.slice(0, 10).map((o) => (
                  <tr key={o.outlet}>
                    <td className="py-3 pr-4 font-label text-label-lg text-light-on-surface">{o.outlet}</td>
                    <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums text-gps-verified">{fmtMs(o.visitMs)}</td>
                    <td className="py-3 pl-4 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">{o.visits}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
