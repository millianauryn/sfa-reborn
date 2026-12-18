import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import { Icon } from '../components/Icon';
import PageHeader from '../components/PageHeader';
import { ErrorBanner, LoadingRows } from '../components/Feedback';
import { api } from '../api';
import { useAuthStore } from '../stores/auth';
import {
  formatIDR, formatIDRShort, localDateISO, type DocumentRow, type MasterData,
} from '../types';

interface DocumentsResponse { documents: DocumentRow[]; total: number }
interface SyncQueueResponse { pending: number }
interface PositionsResponse { positions: Array<{ id: number; name: string; positionType: string }> }
interface TimeSessionLite {
  salesman: string | null;
  type: string; // visit | travel | break
  startedAt: string | number;
  endedAt: string | number | null;
}

type LiveStatusKey = 'order' | 'visit' | 'jalan' | 'istirahat' | 'offline';
const STATUS_META: Array<{ key: LiveStatusKey; label: string; color: string; icon: string }> = [
  { key: 'order', label: 'Order', color: '#16A34A', icon: 'receipt_long' },
  { key: 'visit', label: 'Visit', color: '#2563EB', icon: 'location_on' },
  { key: 'jalan', label: 'Jalan', color: '#D97706', icon: 'directions_car' },
  { key: 'istirahat', label: 'Istirahat', color: '#7C3AED', icon: 'local_cafe' },
  { key: 'offline', label: 'Offline', color: '#94A3B8', icon: 'location_off' },
];

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false });

export default function Dashboard() {
  const role = useAuthStore((s) => s.user?.role);
  const todayStr = localDateISO();

  const { data: docData, isError, isLoading, refetch } = useQuery<DocumentsResponse>({
    queryKey: ['documents'],
    queryFn: () => api.get('/api/documents?limit=500'),
  });
  const { data: master } = useQuery<MasterData>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const { data: sync } = useQuery<SyncQueueResponse>({
    queryKey: ['sync-queue'],
    queryFn: () => api.get('/api/sync/queue'),
    staleTime: 60_000,
    retry: false,
  });
  const { data: positions } = useQuery<PositionsResponse>({
    queryKey: ['positions'],
    queryFn: () => api.get('/api/positions'),
    staleTime: 600_000,
  });
  const { data: sessionsData, isError: sessionsError, refetch: refetchSessions } = useQuery<{ sessions: TimeSessionLite[] }>({
    queryKey: ['time-sessions-live', todayStr],
    queryFn: () => api.get(`/api/tracking/time-sessions?date=${todayStr}`),
    refetchInterval: 30_000,
  });

  const docs = docData?.documents ?? [];
  const now = new Date();

  const monthDocs = docs.filter((d) => {
    const dt = new Date(d.updatedAt);
    return dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear();
  });
  const revenueMtd = monthDocs
    .filter((d) => d.status === 'Final')
    .reduce((sum, d) => sum + (d.insentifTotal ?? 0), 0);
  const finalRate = docs.length > 0
    ? (docs.filter((d) => d.status === 'Final').length / docs.length) * 100
    : 0;
  const todayDocs = docs.filter((d) => localDateISO(new Date(d.updatedAt)) === todayStr);
  const pendingBatches = sync?.pending ?? 0;

  // Field pulse: latest geofence session per sales today, same status language
  // as the Live Tracking Map (visit + document today = Order).
  const sessions = sessionsData?.sessions ?? [];
  const latestByName = new Map<string, TimeSessionLite>();
  for (const s of sessions) {
    const name = s.salesman ?? '';
    if (!name) continue;
    const prev = latestByName.get(name);
    if (!prev || new Date(s.startedAt).getTime() > new Date(prev.startedAt).getTime()) {
      latestByName.set(name, s);
    }
  }
  const salesWithDoc = new Set(todayDocs.map((d) => d.salesman).filter(Boolean));

  const statusOf = (name: string): LiveStatusKey => {
    const s = latestByName.get(name);
    if (!s) return 'offline';
    if (s.type === 'break') return 'istirahat';
    if (s.type === 'travel') return 'jalan';
    if (s.type === 'visit') return salesWithDoc.has(name) ? 'order' : 'visit';
    return 'offline';
  };

  const salesNames = Array.from(new Set([
    ...(positions?.positions ?? []).filter((p) => p.positionType === 'SALES').map((p) => p.name),
    ...latestByName.keys(),
  ]));
  const statusCounts: Record<LiveStatusKey, number> = { order: 0, visit: 0, jalan: 0, istirahat: 0, offline: 0 };
  for (const name of salesNames) statusCounts[statusOf(name)] += 1;
  const totalSales = salesNames.length;
  const onlineSales = totalSales - statusCounts.offline;
  const activeVisits = sessions.filter((s) => s.type === 'visit' && s.endedAt == null).length;

  // Insentif per divisi (MTD)
  const divisionNames = new Map<number, string>(
    (master?.divisions ?? []).map((d) => [d.id, d.name]),
  );
  const byDivision = Object.values(
    monthDocs.reduce<Record<string, { division: string; insentif: number; docs: number }>>((acc, d) => {
      const key = divisionNames.get(d.divisionId ?? -1) ?? (d.divisi ?? 'Tanpa Divisi');
      acc[key] ??= { division: key, insentif: 0, docs: 0 };
      acc[key].insentif += d.insentifTotal ?? 0;
      acc[key].docs += 1;
      return acc;
    }, {}),
  ).sort((a, b) => b.insentif - a.insentif);

  const shortcuts = [
    { to: '/live-map', icon: 'location_searching', label: 'Live Map', desc: 'GPS real-time' },
    { to: '/visits', icon: 'where_to_vote', label: 'Visits', desc: 'Audit kunjungan' },
    { to: '/orders', icon: 'receipt_long', label: 'Orders', desc: 'Dokumen incentive' },
    { to: '/sales-reports', icon: 'bar_chart', label: 'Sales Reports', desc: 'Performa sales' },
    { to: '/export-center', icon: 'ios_share', label: 'Export', desc: 'CSV / Excel' },
    ...(role === 'superadmin'
      ? [{ to: '/users-rbac', icon: 'admin_panel_settings', label: 'Users & RBAC', desc: 'Akun & akses' }]
      : []),
  ];

  const kpis = [
    {
      label: 'Total Insentif (MTD)',
      icon: 'payments',
      iconBg: 'bg-cool-alabaster border border-light-outline-variant',
      iconColor: 'text-enterprise-blue',
      value: formatIDR(revenueMtd),
      valueColor: 'text-enterprise-blue',
      badge: <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-label-sm tabular-nums whitespace-nowrap">
        {monthDocs.filter((d) => d.status === 'Final').length} dokumen Final
      </span>,
    },
    {
      label: 'Finalisasi Rate',
      icon: 'check_circle',
      iconBg: 'bg-cool-alabaster border border-light-outline-variant',
      iconColor: 'text-obsidian-charcoal',
      value: `${finalRate.toFixed(1)}%`,
      valueColor: 'text-light-on-surface',
      progress: finalRate,
    },
    {
      label: 'Dokumen Hari Ini',
      icon: 'my_location',
      iconBg: 'bg-cool-alabaster border border-light-outline-variant',
      iconColor: 'text-obsidian-charcoal',
      value: `${todayDocs.length} / ${monthDocs.length}`,
      valueColor: 'text-light-on-surface',
      sub: `${docs.length} dokumen total`,
    },
    {
      label: 'Offline Batch Sync Queue',
      icon: 'cloud_sync',
      iconBg: 'bg-warm-amber-soft',
      iconColor: 'text-on-warm-amber',
      value: `${pendingBatches} Batch Pending`,
      valueColor: 'text-light-on-surface',
      badge: <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-warm-amber text-on-warm-amber font-label text-label-sm tabular-nums whitespace-nowrap">
        10 records/batch
      </span>,
    },
  ];

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Dashboard"
        description="Ringkasan insentif dan aktivitas lapangan"
      />

      {(isError || sessionsError) && (
        <ErrorBanner
          message="Gagal memuat data dashboard."
          onRetry={() => { refetch(); refetchSessions(); }}
        />
      )}

      {/* Field pulse: who is working right now */}
      <section aria-label="Status Sales Hari Ini" className="bg-pure-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-headline text-headline-md text-light-on-surface">Status Sales Hari Ini</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Dari session geofence hari ini, diperbarui tiap 30 detik
            </p>
          </div>
          <Link
            to="/live-map"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-md hover:bg-sidebar-hover transition-colors duration-state-change ease-state-change"
          >
            <Icon name="location_searching" size={14} className="text-electric-lime" />
            Buka Live Map
          </Link>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <span className="flex items-baseline gap-2">
            <span className="font-headline text-headline-lg tabular-nums text-gps-verified">{onlineSales}</span>
            <span className="font-label text-label-md text-light-on-surface-variant">online</span>
          </span>
          <span className="flex items-baseline gap-2">
            <span className="font-headline text-headline-lg tabular-nums text-light-on-surface-variant">{statusCounts.offline}</span>
            <span className="font-label text-label-md text-light-on-surface-variant">offline</span>
          </span>
          <span className="flex items-baseline gap-2">
            <span className="font-headline text-headline-lg tabular-nums text-light-on-surface">{activeVisits}</span>
            <span className="font-label text-label-md text-light-on-surface-variant">kunjungan aktif</span>
          </span>
          <span className="ml-auto font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
            {totalSales} sales terdaftar
          </span>
        </div>

        <div
          role="img"
          aria-label={`Distribusi status sales: ${STATUS_META.map((s) => `${s.label} ${statusCounts[s.key]}`).join(', ')}`}
          className="w-full h-2.5 rounded-full bg-map-block-light overflow-hidden flex"
        >
          {STATUS_META.map((s) => statusCounts[s.key] > 0 && (
            <span
              key={s.key}
              style={{ width: `${(statusCounts[s.key] / Math.max(totalSales, 1)) * 100}%`, backgroundColor: s.color }}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {STATUS_META.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
              <span className="w-4 h-4 rounded-full flex items-center justify-center text-white shrink-0" style={{ backgroundColor: s.color }}>
                <Icon name={s.icon} size={9} />
              </span>
              {s.label}
              <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">{statusCounts[s.key]}</span>
            </span>
          ))}
        </div>
      </section>

      {/* Shortcuts to the pages used most */}
      <section aria-label="Akses Cepat" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {shortcuts.map((sc) => (
          <Link
            key={sc.to}
            to={sc.to}
            className="bg-pure-white border border-light-outline-variant rounded-lg p-3 flex items-center gap-2.5 hover:border-obsidian-charcoal hover:bg-map-ground transition-colors duration-state-change ease-state-change"
          >
            <span className="w-8 h-8 rounded-DEFAULT bg-obsidian-charcoal text-electric-lime flex items-center justify-center shrink-0">
              <Icon name={sc.icon} size={16} />
            </span>
            <span className="flex flex-col min-w-0">
              <span className="font-title text-title-md text-light-on-surface truncate">{sc.label}</span>
              <span className="font-label text-label-sm text-light-on-surface-variant truncate">{sc.desc}</span>
            </span>
          </Link>
        ))}
      </section>

      {/* KPI row */}
      <section aria-label="Key Performance Indicators" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        {kpis.map((kpi) => (
          <article key={kpi.label} className="bg-pure-white border border-light-outline-variant rounded-lg p-4 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">{kpi.label}</span>
              <span className={`w-7 h-7 rounded-DEFAULT flex items-center justify-center ${kpi.iconBg} ${kpi.iconColor} shrink-0`}>
                <Icon name={kpi.icon} size={16} />
              </span>
            </div>
            <div className="flex flex-col items-start gap-2">
              <p className={`font-headline text-headline-lg tabular-nums ${kpi.valueColor} whitespace-nowrap`}>{kpi.value}</p>
              {kpi.progress !== undefined && (
                <div className="w-full h-2 rounded-full bg-map-block-light overflow-hidden" role="progressbar" aria-valuenow={kpi.progress} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-electric-lime" style={{ width: `${Math.min(kpi.progress, 100)}%` }} />
                </div>
              )}
              {kpi.badge}
              {kpi.sub && <p className="font-body text-body-sm tabular-nums text-light-on-surface-variant">{kpi.sub}</p>}
            </div>
          </article>
        ))}
      </section>

      {/* Division chart */}
      <section aria-label="Pencapaian Divisi">
        <article className="bg-pure-white border border-light-outline-variant rounded-lg p-4 flex flex-col justify-between gap-3">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <h2 className="font-headline text-headline-md text-light-on-surface">Insentif per Divisi</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Total insentif dokumen bulan berjalan (MTD) berdasarkan divisi
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-royal-cobalt" />
                <span className="font-label text-label-md text-light-on-surface-variant">Insentif</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-electric-lime" />
                <span className="font-label text-label-md text-light-on-surface-variant">Jumlah Dokumen</span>
              </span>
            </div>
          </header>

          {byDivision.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant py-10 text-center">
              Belum ada dokumen bulan ini.
            </p>
          ) : (
            <div className="w-full h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byDivision}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="division" tick={{ fontSize: 12, fill: '#3E4852', fontFamily: 'Source Sans 3' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#3E4852', fontFamily: 'Source Sans 3' }} tickFormatter={(v: number) => formatIDRShort(v)} width={70} />
                  <Tooltip formatter={((value: any, name: any) => name === 'insentif' ? formatIDR(value) : value) as never} />
                  <Legend formatter={(v: string) => (v === 'insentif' ? 'Insentif (Rp)' : 'Dokumen')} />
                  <Bar dataKey="insentif" name="insentif" fill="#2563EB" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="docs" name="docs" fill="#84CC16" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>
      </section>

      {/* Activity feed */}
      <section aria-label="Live Field Activity Feed" className="bg-pure-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-3">
        <header className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-headline text-headline-md text-light-on-surface">Live Field Activity Feed</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Dokumen incentive terbaru, Draft dan Final tersinkron
            </p>
          </div>
          <Link
            to="/orders"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover transition-colors duration-state-change ease-state-change"
          >
            <Icon name="receipt_long" size={16} className="text-electric-lime" />
            <span className="whitespace-nowrap">Lihat Semua Orders</span>
          </Link>
        </header>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 pr-4 font-label text-label-sm uppercase tracking-wider">Time</th>
                <th className="py-2 px-4 font-label text-label-sm uppercase tracking-wider">Salesman</th>
                <th className="py-2 px-4 font-label text-label-sm uppercase tracking-wider">Wilayah</th>
                <th className="py-2 px-4 font-label text-label-sm uppercase tracking-wider">Status</th>
                <th className="py-2 px-4 font-label text-label-sm uppercase tracking-wider">Produk</th>
                <th className="py-2 pl-4 font-label text-label-sm uppercase tracking-wider text-right">Insentif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {isLoading && (
                <tr>
                  <td colSpan={6}><LoadingRows label="Memuat dokumen" /></td>
                </tr>
              )}
              {docs.slice(0, 6).map((d) => (
                <tr key={d.id}>
                  <td className="py-2 pr-4">
                    <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
                      {timeOf(d.updatedAt)}
                    </span>
                  </td>
                  <td className="py-2 px-4">
                    <span className="font-label text-label-lg text-light-on-surface">{d.salesman ?? '-'}</span>
                  </td>
                  <td className="py-2 px-4">
                    <span className="font-body text-body-sm text-light-on-surface">{d.wilayah ?? '-'}</span>
                  </td>
                  <td className="py-2 px-4">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border whitespace-nowrap ${
                      d.status === 'Final'
                        ? 'bg-gps-verified-soft border-gps-verified'
                        : 'bg-crimson-red-soft border-crimson-red'
                    }`}>
                      <span className={`w-2 h-2 rounded-full ${d.status === 'Final' ? 'bg-gps-verified' : 'bg-crimson-red'}`} />
                      <span className="font-label text-label-sm text-light-on-surface">{d.status}</span>
                    </span>
                  </td>
                  <td className="py-2 px-4">
                    <span className="font-body text-body-sm tabular-nums text-light-on-surface-variant">{d.product ?? '-'}</span>
                  </td>
                  <td className="py-2 pl-4 text-right">
                    <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">{formatIDR(d.insentifTotal)}</span>
                  </td>
                </tr>
              ))}
              {docs.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={6} className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">
                    Belum ada dokumen. Buat dokumen pertama dari halaman Orders atau aplikasi mobile.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
