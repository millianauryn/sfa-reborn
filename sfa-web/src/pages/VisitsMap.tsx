import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../components/Icon';
import { api } from '../api';
import { formatIDR, formatDate, type DocumentRow, type MasterData } from '../types';

// Visits & Photo Audit — matches the Stitch design, adapted to real data:
// time_sessions (visit/travel/break) from the geofence engine + outlets +
// documents. No photo upload endpoint exists yet, so the Foto column shows
// order summaries when a document matches; otherwise an honest dash.

interface TimeSession {
  id: number;
  salesman: string | null;
  type: string; // visit | travel | break
  outletId: number | null;
  outletName: string | null;
  date: string; // YYYY-MM-DD
  startedAt: string | number;
  endedAt: string | number | null;
  durationMs: number;
}
interface TimeSessionsResponse {
  sessions: TimeSession[];
  totals: {
    bySalesman: Array<{ salesman: string; visit: number; travel: number; break: number; sessions: number }>;
    byOutlet: Array<{ outlet: string; visitMs: number; visits: number }>;
    sessions: number;
  };
}
interface OutletRow {
  id: number; name: string; city: string | null; address: string | null;
  phone: string | null; branchId: number | null; latitude: number | null; longitude: number | null;
}
interface DocumentsResponse { documents: DocumentRow[]; total: number }
interface PositionsResponse { positions: Array<{ id: number; name: string; positionType: string }> }

type Tanda = 'all' | 'live' | 'paused' | 'continued' | 'completed' | 'break';

const fmtClock = (v: string | number | null | undefined): string => {
  if (v == null) return '—';
  const d = new Date(v as any);
  return Number.isNaN(d.getTime())
    ? String(v)
    : d.toLocaleTimeString('id-ID', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

const fmtDur = (ms: number | null | undefined): string => {
  if (!ms || ms <= 0) return '00:00:00';
  const s = Math.floor(ms / 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
};

const TANDA_META: Record<string, { label: string; cls: string }> = {
  live: { label: '● Sedang Visit (Live)', cls: 'bg-gps-verified-soft text-on-gps-verified' },
  paused: { label: '⏸ Di-Pause • Menunggu Lanjut', cls: 'bg-warm-amber-soft text-on-warm-amber' },
  continued: { label: '▶ Lanjut Visit (Continued)', cls: 'bg-gps-verified-soft text-on-gps-verified' },
  completed: { label: '✓ Selesai Kunjungan', cls: 'bg-gps-verified-soft text-on-gps-verified' },
  break: { label: '☕ Istirahat', cls: 'bg-enterprise-blue/10 text-enterprise-blue' },
};

interface VisitRow {
  session: TimeSession;
  outlet?: OutletRow;
  territory: string;
  tanda: string[]; // any of live/paused/continued/completed/break
  primaryTanda: keyof typeof TANDA_META;
  minuteOutletMs: number;
  travelMs: number;
  pauseMs: number;
  breakMs: number;
  backAt: string | number | null;
  doc?: DocumentRow;
}

export default function VisitsMap() {
  const [dateRange, setDateRange] = useState<'today' | '7d' | 'mtd'>('today');
  const [salesman, setSalesman] = useState('all');
  const [territory, setTerritory] = useState('all');
  const [search, setSearch] = useState('');
  const [tanda, setTanda] = useState<Tanda>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [verified, setVerified] = useState<Set<number>>(new Set());

  const todayStr = new Date().toISOString().slice(0, 10);
  const rangeDays = dateRange === 'today' ? 0 : dateRange === '7d' ? 6 : 30;

  const { data: sessionsData } = useQuery<TimeSessionsResponse>({
    queryKey: ['time-sessions', salesman],
    queryFn: () => api.get(`/api/tracking/time-sessions${salesman !== 'all' ? `?salesman=${encodeURIComponent(salesman)}` : ''}`),
    refetchInterval: 60_000,
  });
  const { data: outletsData } = useQuery<{ outlets: OutletRow[] }>({
    queryKey: ['outlets'],
    queryFn: () => api.get('/api/outlets'),
    staleTime: 600_000,
  });
  const { data: master } = useQuery<MasterData>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const { data: docsData } = useQuery<DocumentsResponse>({
    queryKey: ['documents'],
    queryFn: () => api.get('/api/documents?limit=500'),
    staleTime: 60_000,
  });
  const { data: positions } = useQuery<PositionsResponse>({
    queryKey: ['positions'],
    queryFn: () => api.get('/api/positions'),
    staleTime: 600_000,
  });

  const salesOptions = (positions?.positions ?? [])
    .filter((p) => p.positionType === 'SALES')
    .map((p) => p.name);

  const rows = useMemo<VisitRow[]>(() => {
    const all = sessionsData?.sessions ?? [];
    const cutoff = new Date(`${todayStr}T00:00:00`).getTime() - rangeDays * 86_400_000;
    const inRange = all.filter((s) => new Date(s.date).getTime() >= cutoff);

    const outletsById = new Map((outletsData?.outlets ?? []).map((o) => [o.id, o]));
    const branchNames = new Map((master?.branches ?? []).map((b) => [b.id, b.name]));
    const docs = docsData?.documents ?? [];

    const bySalesmanDay = new Map<string, TimeSession[]>();
    for (const s of inRange) {
      const key = `${s.salesman ?? ''}|${s.date}`;
      const list = bySalesmanDay.get(key) ?? [];
      list.push(s);
      bySalesmanDay.set(key, list);
    }

    const travelBefore = (list: TimeSession[], ref: TimeSession) =>
      list
        .filter((x) => x.type === 'travel' && new Date(x.startedAt).getTime() < new Date(ref.startedAt).getTime())
        .reduce((sum, x) => sum + (x.durationMs ?? 0), 0);
    const breakMsOf = (list: TimeSession[]) =>
      list.filter((x) => x.type === 'break').reduce((sum, x) => sum + (x.durationMs ?? 0), 0);

    return inRange
      .filter((s) => s.type === 'visit')
      .map((s) => {
        const list = (bySalesmanDay.get(`${s.salesman ?? ''}|${s.date}`) ?? []).slice()
          .sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime());
        const outlet = s.outletId != null ? outletsById.get(s.outletId) : undefined;
        const territoryName = outlet?.branchId != null
          ? (branchNames.get(outlet.branchId) ?? '-')
          : (outlet?.city ?? '-');
        const open = s.endedAt == null;
        const breaks = list.filter((x) => x.type === 'break');
        const breakBefore = breaks.some((b) => b.endedAt != null && new Date(b.endedAt).getTime() <= new Date(s.startedAt).getTime());
        const breakAfter = breaks.some((b) => new Date(b.startedAt).getTime() >= new Date(s.startedAt).getTime());
        const tandaList: string[] = [];
        let primary: keyof typeof TANDA_META = 'completed';
        if (open) { tandaList.push('live'); primary = 'live'; }
        else if (breakBefore) { tandaList.push('continued'); primary = 'continued'; }
        else if (breakAfter) { tandaList.push('paused'); primary = 'paused'; }
        else tandaList.push('completed');
        if (breaks.length > 0) tandaList.push('break');

        const preceding = list.filter((x) => new Date(x.startedAt).getTime() < new Date(s.startedAt).getTime());
        const backAt = preceding.length > 0 ? preceding[preceding.length - 1].endedAt : null;

        const period = s.date.slice(0, 7);
        const doc = docs.find((d) =>
          d.salesman === s.salesman && d.period === period
          && (!outlet?.city || !d.wilayah || d.wilayah.toLowerCase().includes(outlet.city.toLowerCase())));

        return {
          session: s,
          outlet,
          territory: territoryName,
          tanda: tandaList,
          primaryTanda: primary,
          minuteOutletMs: s.durationMs ?? 0,
          travelMs: travelBefore(list, s),
          pauseMs: breakAfter && !breakBefore ? breakMsOf(list) : 0,
          breakMs: breakMsOf(list),
          backAt,
          doc,
        };
      })
      .sort((a, b) => new Date(b.session.startedAt).getTime() - new Date(a.session.startedAt).getTime());
  }, [sessionsData, outletsData, master, docsData, rangeDays, todayStr]);

  const filtered = rows.filter((r) => {
    if (territory !== 'all' && r.territory !== territory) return false;
    if (tanda !== 'all' && !r.tanda.includes(tanda)) return false;
    const q = search.trim().toLowerCase();
    if (q && !String(r.session.outletId ?? '').includes(q) && !(r.session.outletName ?? '').toLowerCase().includes(q)) return false;
    return true;
  });

  const totals = sessionsData?.totals;
  const liveCount = rows.filter((r) => r.tanda.includes('live')).length;
  const pausedCount = rows.filter((r) => r.tanda.includes('paused')).length;
  const completedDocs = (docsData?.documents ?? []).filter((d) => d.status === 'Final').length;
  const breakSales = totals?.bySalesman.filter((s) => s.break > 0).length ?? 0;
  const avgBreakMs = (totals?.bySalesman.length ?? 0) > 0 && breakSales > 0
    ? totals!.bySalesman.reduce((a, s) => a + s.break, 0) / breakSales
    : 0;

  const territories = Array.from(new Set(rows.map((r) => r.territory).filter((t) => t && t !== '-')));
  const selected = filtered.find((r) => r.session.id === selectedId) ?? filtered[0];

  const tandaBtn = (value: Tanda, label: string) => (
    <button
      key={value}
      type="button"
      onClick={() => setTanda(value)}
      className={`px-3 py-1 rounded-full font-label text-label-sm whitespace-nowrap ${
        tanda === value
          ? 'bg-obsidian-charcoal text-on-obsidian-charcoal'
          : 'bg-cool-alabaster border border-light-outline-variant text-light-on-surface hover:bg-map-ground'
      }`}
    >
      {label}
    </button>
  );

  return (
    <main className="flex-1 p-5 flex flex-col gap-4 min-w-0">
      {/* Page title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h1 className="font-headline text-headline-lg text-light-on-surface">Visits &amp; Time Audit</h1>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Real-time stopwatch audit kunjungan sales, tanda kunjungan, waktu istirahat, dan verifikasi isi orderan
          </p>
        </div>
        <span className="font-mono text-mono-sm text-light-on-surface-variant px-3 py-1 rounded-full bg-pure-white border border-light-outline-variant whitespace-nowrap">
          {new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })} • WITA (24H)
        </span>
      </div>

      {/* Summary strip */}
      <section aria-label="Ringkasan Status Kunjungan" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <article className="bg-pure-white rounded-lg border border-light-outline-variant px-4 py-3 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm text-light-on-surface-variant">Sedang Kunjungan (Active Visit)</span>
            <span className="w-2.5 h-2.5 rounded-full bg-gps-verified animate-pulse shrink-0" />
          </div>
          <p className="font-headline text-headline-md text-light-on-surface tabular-nums">{liveCount} Sales di Outlet</p>
        </article>
        <article className="bg-pure-white rounded-lg border border-light-outline-variant px-4 py-3 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm text-light-on-surface-variant">Kunjungan Di-Pause (Skipped)</span>
            <Icon name="pause_circle" size={16} className="text-on-warm-amber" />
          </div>
          <p className="font-headline text-headline-md text-on-warm-amber tabular-nums">{pausedCount} Outlet Menunggu Lanjut</p>
        </article>
        <article className="bg-pure-white rounded-lg border border-light-outline-variant px-4 py-3 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm text-light-on-surface-variant">Selesai Kunjungan (Completed)</span>
            <Icon name="check_circle" size={16} className="text-on-gps-verified" />
          </div>
          <p className="font-headline text-headline-md text-light-on-surface tabular-nums">{completedDocs} Order • {rows.length} Kunjungan Tercatat</p>
        </article>
        <article className="bg-pure-white rounded-lg border border-light-outline-variant px-4 py-3 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm text-light-on-surface-variant">Sales Sedang Istirahat (Break)</span>
            <Icon name="local_cafe" size={16} className="text-enterprise-blue" />
          </div>
          <p className="font-headline text-headline-md text-enterprise-blue tabular-nums">
            {breakSales} Sales • Avg {fmtDur(avgBreakMs)}
          </p>
        </article>
      </section>

      {/* Filter card */}
      <section aria-label="Filter Kunjungan & Tanda Kunjungan" className="bg-pure-white border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="filter-date-range" className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Date Range</label>
            <select
              id="filter-date-range"
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as 'today' | '7d' | 'mtd')}
              className="w-full rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface py-1.5 px-2.5 focus:border-obsidian-charcoal focus:ring-0"
            >
              <option value="today">Hari Ini</option>
              <option value="7d">7 Hari Terakhir</option>
              <option value="mtd">December 2026 (MTD)</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="filter-sales" className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Sales Rep</label>
            <select
              id="filter-sales"
              value={salesman}
              onChange={(e) => setSalesman(e.target.value)}
              className="w-full rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface py-1.5 px-2.5 focus:border-obsidian-charcoal focus:ring-0"
            >
              <option value="all">Semua Sales Rep</option>
              {salesOptions.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="filter-territory" className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Territory</label>
            <select
              id="filter-territory"
              value={territory}
              onChange={(e) => setTerritory(e.target.value)}
              className="w-full rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface py-1.5 px-2.5 focus:border-obsidian-charcoal focus:ring-0"
            >
              <option value="all">Semua Territory</option>
              {territories.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="filter-search" className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Search Outlet ID / Name</label>
            <div className="relative flex items-center">
              <Icon name="search" size={16} className="text-light-on-surface-variant absolute left-2.5 pointer-events-none" />
              <input
                id="filter-search"
                type="search"
                placeholder="Contoh: 10043 atau Warung..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:bg-pure-white focus:border-obsidian-charcoal focus:ring-0"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-light-outline-variant" role="tablist" aria-label="Filter Tanda Kunjungan">
          <span className="font-label text-label-sm text-light-on-surface-variant mr-1">Tanda Kunjungan:</span>
          {tandaBtn('all', 'Semua')}
          {tandaBtn('live', '● Sedang Visit')}
          {tandaBtn('paused', '⏸ Di-Pause')}
          {tandaBtn('continued', '▶ Lanjut Visit (Back)')}
          {tandaBtn('completed', '✓ Selesai')}
          {tandaBtn('break', '☕ Istirahat')}
        </div>
      </section>

      {/* Table + inspector */}
      <div className="flex flex-col xl:flex-row items-start gap-4 min-w-0">
        <section aria-label="Tabel Audit Kunjungan 12 Kolom" className="flex-1 w-full min-w-0 bg-pure-white border border-light-outline-variant rounded-lg overflow-hidden">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-map-ground border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 pl-3 pr-1.5 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">Lokasi</th>
                  <th className="py-2 px-1.5 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">Outlet ID</th>
                  <th className="py-2 px-1.5 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">Name Outlet &amp; Tanda Kunjungan</th>
                  <th className="py-2 px-1.5 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">Start</th>
                  <th className="py-2 px-1.5 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">End</th>
                  <th className="py-2 px-1.5 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">Back</th>
                  <th className="py-2 px-1.5 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">Minute per Outlet</th>
                  <th className="py-2 px-1.5 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">Time Travel</th>
                  <th className="py-2 px-1.5 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">Time Pause</th>
                  <th className="py-2 px-1.5 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">Order Qty</th>
                  <th className="py-2 px-1.5 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">Canvas Qty</th>
                  <th className="py-2 pl-1.5 pr-3 font-label text-label-sm uppercase tracking-wide whitespace-nowrap">Foto / Isi Orderan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {filtered.map((r) => {
                  const s = r.session;
                  const meta = TANDA_META[r.primaryTanda];
                  const isSelected = selected?.session.id === s.id;
                  return (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedId(s.id)}
                      className={`hover:bg-cool-alabaster cursor-pointer transition-colors duration-state-change ease-state-change ${isSelected ? 'bg-cool-alabaster' : 'bg-pure-white'}`}
                    >
                      <td className="py-2 pl-3 pr-1.5 align-top">
                        <div className="flex items-center gap-1.5">
                          <Link
                            to="/live-map"
                            title="Buka GPS Pin"
                            className="w-5 h-5 rounded-full bg-obsidian-charcoal text-electric-lime inline-flex items-center justify-center shrink-0"
                          >
                            <Icon name="location_on" size={12} />
                          </Link>
                          <span className="font-body text-body-sm text-light-on-surface whitespace-nowrap">{r.territory}</span>
                        </div>
                      </td>
                      <td className="py-2 px-1.5 align-top">
                        <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">
                          {s.outletId ?? '-'}
                        </span>
                      </td>
                      <td className="py-2 px-1.5 align-top">
                        <div className="flex flex-col items-start gap-1">
                          <span className="font-label text-label-md text-light-on-surface whitespace-nowrap">
                            {s.outletName ?? r.outlet?.name ?? '-'}
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            <span className={`font-label text-label-sm inline-flex items-center px-2 py-0.5 rounded-full whitespace-nowrap ${meta.cls}`}>
                              {meta.label}
                            </span>
                            {r.tanda.includes('break') && (
                              <span className="font-label text-label-sm tabular-nums inline-flex items-center px-2 py-0.5 rounded-full bg-enterprise-blue/10 text-enterprise-blue whitespace-nowrap">
                                ☕ Istirahat {fmtDur(r.breakMs)}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-1.5 align-top">
                        <span className="font-mono text-mono-sm tabular-nums text-light-on-surface whitespace-nowrap">{fmtClock(s.startedAt)}</span>
                      </td>
                      <td className="py-2 px-1.5 align-top">
                        {s.endedAt == null
                          ? <span className="font-label text-label-sm text-on-gps-verified whitespace-nowrap">Live...</span>
                          : <span className="font-mono text-mono-sm tabular-nums text-light-on-surface whitespace-nowrap">{fmtClock(s.endedAt)}</span>}
                      </td>
                      <td className="py-2 px-1.5 align-top">
                        {r.backAt != null
                          ? <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm bg-warm-amber-soft text-on-warm-amber">
                              <span className="font-mono text-mono-sm tabular-nums whitespace-nowrap">{fmtClock(r.backAt)}</span>
                            </span>
                          : <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">—</span>}
                      </td>
                      <td className="py-2 px-1.5 align-top">
                        <span className="font-mono text-mono-sm tabular-nums text-light-on-surface whitespace-nowrap">{fmtDur(r.minuteOutletMs)}</span>
                      </td>
                      <td className="py-2 px-1.5 align-top">
                        <span className="font-mono text-mono-sm tabular-nums text-light-on-surface whitespace-nowrap">{fmtDur(r.travelMs)}</span>
                      </td>
                      <td className="py-2 px-1.5 align-top">
                        <div className="flex flex-col">
                          <span className={`font-mono text-mono-sm tabular-nums whitespace-nowrap ${r.pauseMs > 0 ? 'text-on-warm-amber' : 'text-light-on-surface-variant'}`}>
                            {fmtDur(r.pauseMs)}
                          </span>
                          {r.breakMs > 0 && (
                            <span className="font-label text-label-sm text-enterprise-blue whitespace-nowrap">Istirahat: {fmtDur(r.breakMs)}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-1.5 align-top">
                        <span className="font-mono text-mono-sm tabular-nums text-light-on-surface whitespace-nowrap">
                          {r.doc ? (r.doc.product ?? '-') : '0'}
                        </span>
                      </td>
                      <td className="py-2 px-1.5 align-top">
                        <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">—</span>
                      </td>
                      <td className="py-2 pl-1.5 pr-3 align-top">
                        <div className="flex items-center justify-between gap-2 min-w-[165px]">
                          <span className="font-body text-body-sm text-light-on-surface leading-tight">
                            {r.doc
                              ? `${r.doc.product ?? '-'} • ${formatIDR(r.doc.insentifTotal)}`
                              : '—'}
                          </span>
                          <span className="w-6 h-6 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal inline-flex items-center justify-center shrink-0">
                            <Icon name="chevron_right" size={14} />
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={12} className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">
                      Belum ada kunjungan tercatat pada filter ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Inspector card */}
        {selected && (
          <aside className="w-full xl:w-80 shrink-0 bg-pure-white border border-light-outline-variant rounded-xl p-5 flex flex-col gap-3.5 xl:sticky xl:top-5">
            <div className="flex flex-col gap-0.5">
              <h2 className="font-label text-label-md text-light-on-surface-variant">
                Outlet ID: {selected.session.outletId ?? '-'} • {selected.session.outletName ?? selected.outlet?.name ?? '-'}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {selected.session.salesman ?? '-'} • {selected.territory}
              </p>
            </div>

            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm w-fit ${
              selected.primaryTanda === 'paused' ? 'bg-warm-amber text-on-warm-amber' : 'bg-gps-verified text-on-gps-verified'
            }`}>
              <Icon name="verified" size={14} />
              <span className="tabular-nums">
                {TANDA_META[selected.primaryTanda].label.replace(/^[●⏸▶✓]\s*/, '')}
                {selected.tanda.includes('break') ? ` • Istirahat ${fmtDur(selected.breakMs)}` : ''}
              </span>
            </span>

            <div className="rounded-lg bg-map-ground p-3 border border-light-outline-variant flex flex-col gap-1.5">
              <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Timeline</span>
              <p className="font-mono text-mono-sm tabular-nums text-light-on-surface">
                Start {fmtClock(selected.session.startedAt)}
                {selected.backAt != null ? ` → Back ${fmtClock(selected.backAt)}` : ''}
                {selected.session.endedAt != null ? ` → End ${fmtClock(selected.session.endedAt)}` : ' → Live...'}
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Minute per Outlet {fmtDur(selected.minuteOutletMs)} • Travel {fmtDur(selected.travelMs)} • Pause {fmtDur(selected.pauseMs)}
              </p>
            </div>

            {selected.outlet?.address && (
              <div className="rounded-lg bg-map-ground p-3 border border-light-outline-variant flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Alamat Outlet</span>
                <p className="font-body text-body-sm text-light-on-surface">
                  {selected.outlet.address}{selected.outlet.city ? `, ${selected.outlet.city}` : ''}
                  {selected.outlet.phone ? ` • ${selected.outlet.phone}` : ''}
                </p>
              </div>
            )}

            {selected.doc ? (
              <div className="rounded-lg bg-map-ground p-3 border border-light-outline-variant flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Isi Orderan</span>
                <p className="font-body text-body-sm text-light-on-surface">
                  {selected.doc.product ?? '-'} • {formatIDR(selected.doc.insentifTotal)} • {selected.doc.status}
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Dokumen terakhir diperbarui {formatDate(selected.doc.updatedAt)}
                </p>
              </div>
            ) : (
              <div className="rounded-lg bg-map-ground p-3 border border-light-outline-variant flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Foto / Orderan</span>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Belum ada dokumen order untuk kunjungan ini. Foto verifikasi tampil setelah endpoint upload tersedia.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setVerified((prev) => new Set(prev).add(selected.session.id))}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover transition-colors duration-state-change ease-state-change"
            >
              <Icon name="verified" size={16} className="text-electric-lime" />
              <span>{verified.has(selected.session.id) ? 'Audit Verified ✓' : 'Verify Audit'}</span>
            </button>
          </aside>
        )}
      </div>
    </main>
  );
}
