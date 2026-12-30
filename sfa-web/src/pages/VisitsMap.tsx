import { Fragment, useEffect, useMemo, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Map as MapView, MapControls, MapMarker, MarkerContent, MarkerPopup, MapGeoJSON, useMap,
} from '@/components/ui/map';
import type { LngLatBoundsLike } from 'maplibre-gl';
import { Icon } from '../components/Icon';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import DatePicker from '../components/DatePicker';
import { api } from '../api';
import { LIGHT_POI_STYLE } from '../lib/basemap';
import { formatIDR, formatDate, localDateISO, type DocumentRow, type MasterData } from '../types';

// Visits & Photo Audit: matches the Stitch design, adapted to real data:
// time_sessions (visit/travel/break) from the geofence engine + outlets +
// documents. No photo upload endpoint exists yet, so the Foto column shows
// order summaries when a document matches; otherwise an honest dash.

interface TimeSession {
  id: number | string;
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
  radiusM: number | null;
}
interface DocumentsResponse { documents: DocumentRow[]; total: number }
interface TrackPointLite {
  id: number;
  salesman: string | null;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  source: string;
  label: string | null;
  createdAt: string;
  outlet: { id: number; name: string; latitude: number; longitude: number; distanceM: number; inRadius: boolean } | null;
}
interface TrackingResponse { points: TrackPointLite[]; total: number }
interface QtyRow { salesman: string | null; outletId: number | null; date: string; qty: number; items: number }
interface QtyResponse { rows: QtyRow[] }
interface CallPlanLite { salesman: string; outletId: number | null; isPjp: number; status: string }
interface CallPlansResponse { plans: CallPlanLite[] }
interface EcLine { productName: string; uom: string; qty: number; unitPrice: number; amount: number }
interface EcPayment { amount: number; method: string | null; tenders: Array<{ method?: string; amount?: number; reference?: string }> | null; reference: string | null; proofUrl: string | null }
interface EcDocument {
  id: number; status: string; period: string | null; grandTotal: number; photoUrl: string | null;
  kwitansi: { noOrderReason?: string } | null; lines: EcLine[]; payments: EcPayment[];
}
interface EcDetailResponse { documents: EcDocument[] }

const OUTLET_RADIUS_M = 100;

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

function circleRing(lng: number, lat: number, radiusM: number, steps = 48): [number, number][] {
  const earthR = 6371000;
  const d = radiusM / earthR;
  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const bearing = (i / steps) * 2 * Math.PI;
    const lat2 = Math.asin(Math.sin(latRad) * Math.cos(d) + Math.cos(latRad) * Math.sin(d) * Math.cos(bearing));
    const lng2 = lngRad + Math.atan2(
      Math.sin(bearing) * Math.sin(d) * Math.cos(latRad),
      Math.cos(d) - Math.sin(latRad) * Math.sin(lat2),
    );
    pts.push([(lng2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }
  return pts;
}

// Fit the GPS popup map to outlet + input point
function FitBoth({ coords }: { coords: [number, number][] }) {
  const { map, isLoaded } = useMap();
  useEffect(() => {
    if (!map || !isLoaded || coords.length === 0) return;
    const lngs = coords.map((c) => c[0]);
    const lats = coords.map((c) => c[1]);
    const bounds: LngLatBoundsLike = [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ] as LngLatBoundsLike;
    const t = setTimeout(() => map.fitBounds(bounds, { padding: 64, maxZoom: 17, duration: 600 }), 100);
    return () => clearTimeout(t);
  }, [map, isLoaded, coords]);
  return null;
}
interface PositionsResponse { positions: Array<{ id: number; name: string; positionType: string; branchId: number | null }> }

const fmtClock = (v: string | number | null | undefined): string => {
  if (v == null) return '-';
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
  qty: number;
  items: number;
  hasOrder: boolean;
  travelLegMs: number;
  pauseLegMs: number;
  onRoute: boolean;
  isPjpRoute: boolean;
}

export default function VisitsMap() {
  const todayStr = localDateISO();
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [regionId, setRegionId] = useState('all');
  const [branchId, setBranchId] = useState('all');
  const [salesman, setSalesman] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | string | null>(null);
  const [gpsRow, setGpsRow] = useState<VisitRow | null>(null);
  const [ecPop, setEcPop] = useState<VisitRow | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const queryClient = useQueryClient();
  const [showBranchForm, setShowBranchForm] = useState(false);
  const [nbName, setNbName] = useState('');
  const [nbCode, setNbCode] = useState('');
  const [nbCity, setNbCity] = useState('');
  const [nbRegion, setNbRegion] = useState('');
  const [nbLat, setNbLat] = useState('');
  const [nbLng, setNbLng] = useState('');
  const [nbError, setNbError] = useState<string | null>(null);
  const [nbSaving, setNbSaving] = useState(false);
  const saveNewBranch = async () => {
    setNbError(null);
    if (!nbName.trim()) { setNbError('Nama cabang wajib diisi.'); return; }
    setNbSaving(true);
    try {
      const res = await api.post<{ id: number }>('/api/master-data/branches', {
        name: nbName.trim(),
        code: nbCode.trim() || null,
        city: nbCity.trim() || null,
        regionId: nbRegion ? Number(nbRegion) : null,
        latitude: nbLat.trim() ? Number(nbLat) : null,
        longitude: nbLng.trim() ? Number(nbLng) : null,
        isActive: 1,
      });
      await queryClient.invalidateQueries({ queryKey: ['master-data'] });
      setShowBranchForm(false);
      setNbName(''); setNbCode(''); setNbCity(''); setNbRegion(''); setNbLat(''); setNbLng('');
      if (nbRegion) setRegionId(nbRegion);
      setBranchId(String(res.id));
      setSalesman('all');
    } catch (e: any) {
      setNbError(e?.message ?? 'Cabang gagal disimpan.');
    } finally {
      setNbSaving(false);
    }
  };

  const { data: sessionsData } = useQuery<TimeSessionsResponse>({
    queryKey: ['time-sessions', salesman],
    queryFn: () => api.get(`/api/tracking/time-sessions${salesman !== 'all' ? `?salesman=${encodeURIComponent(salesman)}` : ''}`),
    refetchInterval: 60_000,
  });
  const { data: outletsData } = useQuery<{ outlets: OutletRow[] }>({
    queryKey: ['outlets-map'],
    queryFn: () => api.get('/api/outlets?fields=map'),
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
  const { data: salesUsersData } = useQuery<{ salesUsers: Array<{ username: string; positionId: number | null; salesCode: string | null }> }>({
    queryKey: ['sales-users'],
    queryFn: () => api.get('/api/sales-users'),
    staleTime: 600_000,
    retry: false,
  });
  // GPS popup: salesman's tracking points, matched to the selected visit
  const { data: gpsTracking } = useQuery<TrackingResponse>({
    queryKey: ['tracking-gps', gpsRow?.session.salesman],
    queryFn: () => api.get(`/api/tracking?salesman=${encodeURIComponent(gpsRow?.session.salesman ?? '')}`),
    enabled: !!gpsRow?.session.salesman,
  });

  // Order qty/items per salesman-outlet-day (ESKA Order Qty / Item columns)
  const { data: qtyData } = useQuery<QtyResponse>({
    queryKey: ['visit-order-qty', startDate, endDate],
    queryFn: () => api.get(`/api/reports/visit-order-qty?from=${startDate}&to=${endDate}`),
    staleTime: 60_000,
  });
  // Daily PJP plans for every date in the selected range (max 31 days)
  const rangeDates = useMemo(() => {
    const out: string[] = [];
    const cur = new Date(`${startDate}T00:00:00`);
    const end = new Date(`${endDate}T00:00:00`);
    while (cur <= end && out.length < 31) {
      out.push(localDateISO(cur));
      cur.setDate(cur.getDate() + 1);
    }
    return out;
  }, [startDate, endDate]);
  const plansQueries = useQueries({
    queries: rangeDates.map((d) => ({
      queryKey: ['call-plans-range', d, salesman],
      queryFn: () => api.get<CallPlansResponse>(`/api/call-plans?date=${d}${salesman !== 'all' ? `&salesman=${encodeURIComponent(salesman)}` : ''}`),
      staleTime: 60_000,
    })),
  });
  // All recent GPS points, for the KM 1 distance per salesman-day
  const { data: allPointsData } = useQuery<TrackingResponse>({
    queryKey: ['tracking-all-points'],
    queryFn: () => api.get('/api/tracking?limit=1000'),
    staleTime: 60_000,
  });

  // EC popover detail: order lines, payments, no-order reason/photo for the clicked visit
  const { data: ecDetail, isLoading: ecLoading } = useQuery<EcDetailResponse>({
    queryKey: ['visit-order-detail', ecPop?.session.salesman, ecPop?.session.outletId, ecPop?.session.date],
    queryFn: () => api.get(`/api/reports/visit-order-detail?salesman=${encodeURIComponent(ecPop?.session.salesman ?? '')}&outlet_id=${ecPop?.session.outletId}&date=${ecPop?.session.date}`),
    enabled: !!ecPop && ecPop.session.outletId != null,
  });
  useEffect(() => {
    if (!ecPop) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setEcPop(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ecPop]);

  // Cascading filter options: Region -> Cabang (in region) -> Sales (in cabang)
  const regionOptions = master?.regions ?? [];
  const branchOptions = (master?.branches ?? []).filter(
    (b) => regionId === 'all' || String(b.regionId) === regionId,
  );
  // Strict cascade: no region -> no cabang options; no cabang -> no sales.
  // Branch/region/position links let a salesman resolve to a branch/region.
  const branchById = useMemo(
    () => new Map((master?.branches ?? []).map((b) => [b.id, b] as const)),
    [master],
  );
  const posById = useMemo(() => {
    const m = new Map<number, { id: number; branchId: number | null }>();
    for (const p of (positions?.positions ?? [])) m.set(Number(p.id), { id: Number(p.id), branchId: p.branchId == null ? null : Number(p.branchId) });
    return m;
  }, [positions]);
  const userByPos = useMemo(() => {
    const m = new Map<number, string>();
    for (const u of (salesUsersData?.salesUsers ?? [])) {
      if (u.positionId != null) m.set(Number(u.positionId), u.username);
    }
    return m;
  }, [salesUsersData]);
  const salesOptions = useMemo(() => {
    if (regionId === 'all') return [];
    if (branchId === 'all') return [];
    // Username is the real key: positions may carry a different display name.
    const branchOf = (name: string): number | null => {
      const posId = (salesUsersData?.salesUsers ?? []).find((u) => u.username === name)?.positionId;
      if (posId == null) return null;
      const pos = posById.get(Number(posId));
      return pos?.branchId ?? null;
    };
    const regionOfBranch = (b: number | null): number | null => {
      if (b == null) return null;
      const br = branchById.get(b);
      return br != null && br.regionId != null ? br.regionId : null;
    };
    const fromUsers = (salesUsersData?.salesUsers ?? []).map((u) => u.username);
    const fromPositions = Array.from(userByPos.values());
    const fromSessions = (sessionsData?.sessions ?? []).map((s) => s.salesman).filter(Boolean) as string[];
    const fromDocs = (docsData?.documents ?? []).map((d) => d.salesman).filter(Boolean) as string[];
    // A salesman stays only when their position resolves to the selected
    // region+branch, or has no position link at all (unknown origin).
    const keep = (name: string): boolean => {
      const b = branchOf(name);
      if (b != null && String(b) !== branchId) return false;
      const r = regionOfBranch(b);
      if (b != null && r != null && String(r) !== regionId) return false;
      return true;
    };
    const all: string[] = [...new Set<string>([...fromUsers, ...fromPositions, ...fromSessions, ...fromDocs])];
    return all.filter(keep);
  }, [salesUsersData, sessionsData, docsData, posById, branchById, userByPos, branchId, regionId]);

  const rows = useMemo<VisitRow[]>(() => {
    const all = sessionsData?.sessions ?? [];
    const inRange = all.filter((s) => s.date >= startDate && s.date <= endDate);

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

    // Which outlets are on this salesman's route (call plan) per day, split
    // by PJP vs non-PJP plan rows for name coloring and summary counts.
    const planOutlets = new Map<string, Set<number>>();
    const planPjpOutlets = new Map<string, Set<number>>();
    rangeDates.forEach((d, i) => {
      for (const p of plansQueries[i]?.data?.plans ?? []) {
        if (p.outletId == null) continue;
        const key = `${p.salesman}|${d}`;
        const set = planOutlets.get(key) ?? new Set<number>();
        set.add(p.outletId);
        planOutlets.set(key, set);
        if (p.isPjp) {
          const pset = planPjpOutlets.get(key) ?? new Set<number>();
          pset.add(p.outletId);
          planPjpOutlets.set(key, pset);
        }
      }
    });

    // Order qty/items keyed by salesman|outletId|date
    const qtyByKey = new Map<string, { qty: number; items: number }>();
    for (const q of qtyData?.rows ?? []) {
      const key = `${q.salesman ?? ''}|${q.outletId}|${q.date}`;
      const acc = qtyByKey.get(key) ?? { qty: 0, items: 0 };
      acc.qty += q.qty ?? 0;
      acc.items += q.items ?? 0;
      qtyByKey.set(key, acc);
    }

    // One salesman visits an outlet at most once a day: repeated geofence
    // fragments at the same outlet (GPS jitter, mock walks, re-entries after
    // classification) collapse into a single visit row — first start, last
    // end (open if any fragment is open), summed duration.
    const mergedVisits: TimeSession[] = [];
    {
      const groups = new Map<string, TimeSession[]>();
      for (const s of inRange) {
        if (s.type !== 'visit') continue;
        const key = `${s.salesman ?? ''}|${s.date}|${s.outletId ?? `null-${s.id}`}`;
        const list = groups.get(key) ?? [];
        list.push(s);
        groups.set(key, list);
      }
      for (const frags of groups.values()) {
        const sorted = frags.slice().sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime());
        const first = sorted[0];
        const anyOpen = sorted.some((f) => f.endedAt == null);
        mergedVisits.push({
          ...first,
          startedAt: first.startedAt,
          endedAt: anyOpen ? null : sorted[sorted.length - 1].endedAt,
          durationMs: sorted.reduce((sum, f) => sum + (f.durationMs ?? 0), 0),
        });
      }
    }

    return mergedVisits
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

        const agg = qtyByKey.get(`${s.salesman ?? ''}|${s.outletId}|${s.date}`);
        // Leg travel: every travel segment since the previous visit ended
        // (or since the day started), so detail legs sum to the summary total.
        const startMs = new Date(s.startedAt).getTime();
        const prevVisit = list.filter((x) => x.type === 'visit' && new Date(x.startedAt).getTime() < startMs)
          .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())[0];
        const prevEndMs = prevVisit?.endedAt != null ? new Date(prevVisit.endedAt).getTime() : -Infinity;
        const travelLegMs = list
          .filter((x) => x.type === 'travel' && new Date(x.startedAt).getTime() >= prevEndMs && new Date(x.startedAt).getTime() < startMs)
          .reduce((sum, x) => sum + (x.durationMs ?? 0), 0);
        // Leg pause: a break between this visit's end and the next visit's start.
        const endMs = s.endedAt != null ? new Date(s.endedAt).getTime() : Infinity;
        const nextVisit = list.filter((x) => x.type === 'visit' && new Date(x.startedAt).getTime() > startMs)
          .sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime())[0];
        const nextStartMs = nextVisit ? new Date(nextVisit.startedAt).getTime() : Infinity;
        const pauseLegMs = list
          .filter((x) => x.type === 'break' && new Date(x.startedAt).getTime() >= endMs && new Date(x.startedAt).getTime() < nextStartMs)
          .reduce((sum, x) => sum + (x.durationMs ?? 0), 0);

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
          qty: agg?.qty ?? 0,
          items: agg?.items ?? 0,
          hasOrder: (agg?.qty ?? 0) > 0 || (agg?.items ?? 0) > 0,
          travelLegMs,
          pauseLegMs,
          onRoute: s.outletId != null && (planOutlets.get(`${s.salesman ?? ''}|${s.date}`)?.has(s.outletId) ?? false),
          isPjpRoute: s.outletId != null && (planPjpOutlets.get(`${s.salesman ?? ''}|${s.date}`)?.has(s.outletId) ?? false),
        };
      })
      .sort((a, b) => new Date(b.session.startedAt).getTime() - new Date(a.session.startedAt).getTime());
  }, [sessionsData, outletsData, master, docsData, qtyData, plansQueries, rangeDates, startDate, endDate]);

  const filtered = rows.filter((r) => {
    // Cascading: region -> cabang -> salesman. Row filtering follows the same
    // salesman position links as the sales dropdown; rows without a linked
    // position stay visible (unknown origin).
    if (branchId !== 'all' || regionId !== 'all') {
      const name = r.session.salesman ?? '';
      const posId = (salesUsersData?.salesUsers ?? []).find((u) => u.username === name)?.positionId;
      const pos = posId != null ? posById.get(Number(posId)) : undefined;
      const b = pos?.branchId ?? null;
      const br = b != null ? branchById.get(b) : undefined;
      if (branchId !== 'all' && b != null && String(b) !== branchId) return false;
      if (regionId !== 'all' && br != null && br.regionId != null && String(br.regionId) !== regionId) return false;
    }
    const q = search.trim().toLowerCase();
    if (q && !String(r.session.outletId ?? '').includes(q) && !(r.session.outletName ?? '').toLowerCase().includes(q)) return false;
    return true;
  });

  const selected = filtered.find((r) => r.session.id === selectedId) ?? filtered[0];

  // ESKA format: one summary row per salesman per day, expandable to the
  // numbered per-outlet detail rows underneath it.
  const dayGroups = useMemo(() => {
    // PJP plan aggregates per salesman-day
    const planAgg = new Map<string, { pjp: number; pjpVisited: number; nonPjpVisited: number; pjpOutlets: Set<number> }>();
    rangeDates.forEach((d, i) => {
      for (const p of plansQueries[i]?.data?.plans ?? []) {
        const key = `${p.salesman}|${d}`;
        const acc = planAgg.get(key) ?? { pjp: 0, pjpVisited: 0, nonPjpVisited: 0, pjpOutlets: new Set<number>() };
        if (p.isPjp) {
          acc.pjp += 1;
          if (p.outletId != null) acc.pjpOutlets.add(p.outletId);
          if (p.status === 'visited') acc.pjpVisited += 1;
        } else if (p.status === 'visited') acc.nonPjpVisited += 1;
        planAgg.set(key, acc);
      }
    });
    // KM 1 per salesman-day from recorded GPS points
    const kmMap = new Map<string, number>();
    const pointsByKey = new Map<string, TrackPointLite[]>();
    for (const pt of allPointsData?.points ?? []) {
      const day = String(pt.createdAt ?? '').slice(0, 10);
      if (day < startDate || day > endDate) continue;
      const key = `${pt.salesman ?? ''}|${day}`;
      const list = pointsByKey.get(key) ?? [];
      list.push(pt);
      pointsByKey.set(key, list);
    }
    for (const [key, pts] of pointsByKey) {
      const sorted = pts.slice().sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      let meters = 0;
      for (let i = 1; i < sorted.length; i++) {
        meters += haversineM(sorted[i - 1].latitude, sorted[i - 1].longitude, sorted[i].latitude, sorted[i].longitude);
      }
      kmMap.set(key, Math.round((meters / 1000) * 1000) / 1000);
    }
    // Session totals per salesman-day (travel/break are not outlet-bound)
    const sessByKey = new Map<string, TimeSession[]>();
    for (const s of sessionsData?.sessions ?? []) {
      if (s.date < startDate || s.date > endDate) continue;
      const key = `${s.salesman ?? ''}|${s.date}`;
      const list = sessByKey.get(key) ?? [];
      list.push(s);
      sessByKey.set(key, list);
    }
    const posByName = new Map((positions?.positions ?? []).map((p) => [p.name, p.id]));

    const groups = new Map<string, VisitRow[]>();
    for (const r of filtered) {
      const key = `${r.session.date}|${r.session.salesman ?? ''}`;
      const list = groups.get(key) ?? [];
      list.push(r);
      groups.set(key, list);
    }

    const dayLabel = (iso: string) => {
      const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const d = new Date(`${iso}T00:00:00`);
      const p = (n: number) => String(n).padStart(2, '0');
      return `${names[d.getDay()]}, ${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
    };

    return Array.from(groups.entries()).map(([key, visits]) => {
      const [date, salesmanName] = [key.slice(0, 10), key.slice(11)];
      const asc = visits.slice().sort((a, b) => new Date(a.session.startedAt).getTime() - new Date(b.session.startedAt).getTime());
      const sess = sessByKey.get(`${salesmanName}|${date}`) ?? [];
      const starts = sess.map((s) => new Date(s.startedAt).getTime()).filter((n) => !Number.isNaN(n));
      const ends = sess.filter((s) => s.endedAt != null).map((s) => new Date(s.endedAt as any).getTime()).filter((n) => !Number.isNaN(n));
      const plan = planAgg.get(`${salesmanName}|${date}`);
      // ESKA Effective Call: every visited outlet with an order (PJP + non-PJP).
      const ecVisits = asc.filter((v) => v.hasOrder);
      const qty = asc.reduce((sum, v) => sum + v.qty, 0);
      const items = asc.reduce((sum, v) => sum + v.items, 0);
      return {
        key,
        date,
        label: dayLabel(date),
        salesman: salesmanName || '-',
        salesId: posByName.get(salesmanName) ?? '-',
        visits: asc,
        firstStart: starts.length ? Math.min(...starts) : null,
        lastEnd: ends.length ? Math.max(...ends) : null,
        backAt: asc.length ? asc[asc.length - 1].backAt : null,
        // Summary time columns are the sum of the detail rows below them.
        visitMs: asc.reduce((sum, v) => sum + v.minuteOutletMs, 0),
        travelMs: asc.reduce((sum, v) => sum + v.travelLegMs, 0),
        breakMs: asc.reduce((sum, v) => sum + v.pauseLegMs, 0),
        qty,
        items,
        ecCount: ecVisits.length,
        itemPerEc: ecVisits.length > 0 ? (items / ecVisits.length).toFixed(2) : '0',
        pjp: plan?.pjp ?? 0,
        // Visit counts come from the detail rows themselves (one salesman
        // visits an outlet at most once a day): black names below are the
        // PJP visits, red names are the non-PJP visits — counts always match.
        pjpVisited: new Set(asc.filter((v) => v.isPjpRoute).map((v) => v.session.outletId)).size,
        nonPjpVisited: new Set(asc.filter((v) => !v.isPjpRoute).map((v) => v.session.outletId)).size,
        km1: kmMap.get(`${salesmanName}|${date}`) ?? 0,
      };
    }).sort((a, b) => (a.date === b.date ? a.salesman.localeCompare(b.salesman) : a.date.localeCompare(b.date)));
  }, [filtered, sessionsData, plansQueries, rangeDates, allPointsData, positions, startDate, endDate]);

  const toggleGroup = (key: string) => setExpanded((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4 min-w-0">
      <PageHeader
        title="Visits"
        description="Kunjungan sales dan verifikasi isi orderan"
        actions={
          <span className="font-mono text-mono-sm text-light-on-surface-variant px-3 py-1 rounded-full bg-pure-white border border-light-outline-variant whitespace-nowrap">
            {new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })} • WITA (24H)
          </span>
        }
      />

      {/* Filter card: date from/to, then cascading Region -> Cabang -> Sales */}
      <section aria-label="Filter Kunjungan" className="bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <DatePicker
            id="filter-date-from"
            label="Tanggal Dari"
            value={startDate}
            max={endDate}
            onChange={(v) => { setStartDate(v); if (endDate < v) setEndDate(v); }}
          />
          <DatePicker
            id="filter-date-to"
            label="Tanggal Akhir"
            value={endDate}
            min={startDate}
            max={endDate}
            onChange={(v) => {
              setEndDate(v);
              // The start date can never sit after the new end date.
              if (v < startDate) setStartDate(v);
            }}
          />
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Region</span>
            <Select
              ariaLabel="Filter by Region"
              value={regionId}
              onChange={(v) => { setRegionId(v); setBranchId('all'); setSalesman('all'); }}
              options={[
                { value: 'all', label: 'Pilih Region dulu' },
                ...regionOptions.map((r) => ({ value: String(r.id), label: r.name })),
              ]}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Cabang</span>
            <Select
              ariaLabel="Filter by Cabang"
              value={regionId === 'all' ? '' : branchId}
              onChange={(v) => { setBranchId(v); setSalesman('all'); }}
              options={regionId === 'all'
                ? [{ value: '', label: 'Pilih Region dulu' }]
                : [
                    { value: 'all', label: 'Semua Cabang' },
                    ...branchOptions.map((b) => ({ value: String(b.id), label: b.name })),
                  ]}
            />
            <button
              type="button"
              onClick={() => { setShowBranchForm((v) => !v); setNbError(null); }}
              className="text-left font-label text-label-sm text-obsidian-charcoal hover:underline cursor-pointer"
            >
              + Buat Cabang Baru
            </button>
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Sales Rep</span>
            <Select
              ariaLabel="Filter by Sales"
              value={regionId === 'all' || branchId === 'all' ? '' : salesman}
              onChange={setSalesman}
              options={
                regionId === 'all'
                  ? [{ value: '', label: 'Pilih Region dulu' }]
                  : branchId === 'all'
                    ? [{ value: '', label: 'Pilih Cabang dulu' }]
                    : [
                        { value: 'all', label: 'Semua Sales Rep' },
                        ...salesOptions.map((s) => ({
                          value: s,
                          label: s,
                          hint: (salesUsersData?.salesUsers ?? []).find((u) => u.username === s)?.salesCode ?? undefined,
                        })),
                      ]
              }
            />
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

        {showBranchForm && (
          <section aria-label="Buat Cabang Baru" className="rounded-md border border-light-outline-variant bg-map-ground p-3 flex flex-col gap-2.5">
            <span className="font-headline text-headline-md text-light-on-surface">Buat Cabang Baru</span>
            <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Nama Cabang *</span>
                <input value={nbName} onChange={(e) => setNbName(e.target.value)} placeholder="PT. Cabang Baru" className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal bg-pure-white" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Kode</span>
                <input value={nbCode} onChange={(e) => setNbCode(e.target.value)} placeholder="BJM" className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal bg-pure-white" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Kota / Area</span>
                <input value={nbCity} onChange={(e) => setNbCity(e.target.value)} placeholder="Banjarmasin" className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal bg-pure-white" />
              </label>
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Region</span>
                <Select ariaLabel="Region cabang baru" value={nbRegion} onChange={setNbRegion} options={[
                  { value: '', label: 'Tanpa region' },
                  ...regionOptions.map((r) => ({ value: String(r.id), label: r.name })),
                ]} />
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Latitude Kantor</span>
                <input value={nbLat} onChange={(e) => setNbLat(e.target.value)} inputMode="decimal" placeholder="-3.3186" className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal bg-pure-white" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Longitude Kantor</span>
                <input value={nbLng} onChange={(e) => setNbLng(e.target.value)} inputMode="decimal" placeholder="114.5944" className="h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal bg-pure-white" />
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={saveNewBranch} disabled={nbSaving} className="h-8 px-3.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover disabled:opacity-60 cursor-pointer">
                {nbSaving ? 'Menyimpan...' : 'Simpan Cabang'}
              </button>
              <button type="button" onClick={() => setShowBranchForm(false)} className="h-8 px-3.5 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-lg text-light-on-surface hover:bg-map-ground cursor-pointer">
                Batal
              </button>
              {nbError && <p className="font-body text-body-sm text-crimson-red" role="alert">{nbError}</p>}
            </div>
          </section>
        )}
      </section>

      {/* ESKA format: summary per salesman-day, expandable to per-outlet detail */}
      <div className="flex flex-col min-w-0">
        <section aria-label="Tabel Kunjungan" className="w-full min-w-0 bg-pure-white border border-light-outline-variant rounded-lg overflow-hidden">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                {/* Two-row header: group band over wrapped labels, so columns
                    stay narrow and the table fits without wide scrolling. */}
                <tr className="bg-cool-alabaster border-b border-light-outline-variant text-light-on-surface-variant">
                  <th colSpan={3} className="py-1 px-1 font-label text-[10px] leading-tight uppercase tracking-wider text-left">Salesman</th>
                  <th colSpan={3} className="py-1 px-1 font-label text-[10px] leading-tight uppercase tracking-wider text-left">Outlet</th>
                  <th colSpan={6} className="py-1 px-1 font-label text-[10px] leading-tight uppercase tracking-wider text-left">Waktu</th>
                  <th colSpan={4} className="py-1 px-1 pr-2 font-label text-[10px] leading-tight uppercase tracking-wider text-right">Order</th>
                </tr>
                <tr className="bg-map-ground border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-1 pl-2 pr-0.5 font-label text-[11px] leading-[1.15] w-7"></th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15]">Salesman ID</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15]">Salesman Name</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15]">Map</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15]">Outlet ID</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15] min-w-36">Outlet Name</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15]">Start</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15]">End</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15]">Back</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15]">Minute per Outlet</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15]">Time Travel</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15]">Time Pause</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15] text-right">Order Qty</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15] text-right">Canvas Qty</th>
                  <th className="py-1 px-1 font-label text-[11px] leading-[1.15] text-center">Effective Call</th>
                  <th className="py-1 pl-1 pr-2 font-label text-[11px] leading-[1.15] text-right">Item/EC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {dayGroups.length === 0 && (
                  <tr>
                    <td colSpan={16} className="py-6 text-center font-body text-body-sm text-light-on-surface-variant">
                      Belum ada kunjungan tercatat pada filter ini.
                    </td>
                  </tr>
                )}
                {dayGroups.map((g, gi) => {
                  const showDetail = salesman !== 'all' || expanded.has(g.key);
                  const isOpen = salesman !== 'all' || expanded.has(g.key);
                  const th = 'py-1 px-1 align-top font-mono text-[11px] leading-tight tabular-nums text-light-on-surface whitespace-nowrap';
                  return (
                    <Fragment key={g.key}>
                      <tr className="bg-enterprise-blue/10">
                        <td colSpan={16} className="py-1 px-2 font-label text-[11px] leading-tight text-light-on-surface">{g.label}</td>
                      </tr>
                      {salesman === 'all' && (
                        <tr className={`${gi % 2 ? 'bg-map-ground' : 'bg-pure-white'} hover:bg-cool-alabaster`}>
                          <td className="py-1 pl-2 pr-0.5 align-top">
                            <button
                              type="button"
                              onClick={() => toggleGroup(g.key)}
                              aria-label={isOpen ? `Tutup rincian ${g.salesman}` : `Buka rincian ${g.salesman}`}
                              aria-expanded={isOpen}
                              className="w-5 h-5 rounded-full bg-enterprise-blue text-pure-white inline-flex items-center justify-center font-label text-label-md shrink-0"
                            >
                              {isOpen ? '−' : '+'}
                            </button>
                          </td>
                          <td className="py-1 px-1 align-top font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">{g.salesId}</td>
                          <td className="py-1 px-1 align-top font-label text-[11px] leading-tight text-light-on-surface whitespace-nowrap">{g.salesman}</td>
                          <td className="py-1 px-1 align-top">
                            {g.visits[0] ? (
                              <button
                                type="button"
                                title="Buka Peta GPS kunjungan pertama"
                                onClick={() => setGpsRow(g.visits[0])}
                                className="w-5 h-5 rounded-full bg-obsidian-charcoal text-electric-lime inline-flex items-center justify-center shrink-0"
                              >
                                <Icon name="location_on" size={12} />
                              </button>
                            ) : <span className="font-mono text-mono-sm text-light-on-surface-variant">-</span>}
                          </td>
                          <td className="py-1 px-1 align-top font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">-</td>
                          <td className="py-1 px-1 align-top font-body text-[11px] leading-tight text-light-on-surface-variant">
                            PJP: <span className="tabular-nums text-light-on-surface">{g.pjp}</span>{'  '}
                            PJP Visit: <span className="tabular-nums text-light-on-surface">{g.pjpVisited}</span>{'  '}
                            Non PJP: <span className="tabular-nums text-light-on-surface">{g.nonPjpVisited}</span>{'  '}
                            KM 1: <span className="tabular-nums text-light-on-surface">{g.km1}</span>
                          </td>
                          <td className={th}>{fmtClock(g.firstStart)}</td>
                          <td className={th}>{fmtClock(g.lastEnd)}</td>
                          <td className={th}>{fmtClock(g.backAt)}</td>
                          <td className={th}>{fmtDur(g.visitMs)}</td>
                          <td className={th}>{fmtDur(g.travelMs)}</td>
                          <td className={th}>{fmtDur(g.breakMs)}</td>
                          <td className={`${th} text-right`}>{g.qty}</td>
                          <td className={`${th} text-right`}>0</td>
                          <td className={`${th} text-center`}>{g.ecCount}</td>
                          <td className={`${th} text-right pr-3`}>{g.itemPerEc}</td>
                        </tr>
                      )}
                      {showDetail && g.visits.map((r, i) => {
                        const s = r.session;
                        const meta = TANDA_META[r.primaryTanda];
                        const isSelected = selected?.session.id === s.id;
                        return (
                          <tr
                            key={s.id}
                            onClick={() => setSelectedId(s.id)}
                            className={`cursor-pointer transition-colors duration-state-change ease-state-change ${isSelected ? 'bg-cool-alabaster' : i % 2 ? 'bg-map-ground' : 'bg-pure-white'} hover:bg-cool-alabaster`}
                          >
                            <td className="py-1 pl-2 pr-0.5 align-top font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">{i + 1}.</td>
                            <td className="py-1 px-1 align-top font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">-</td>
                            <td className="py-1 px-1 align-top font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">-</td>
                            <td className="py-1 px-1 align-top">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  title="Buka Peta GPS"
                                  onClick={(e) => { e.stopPropagation(); setGpsRow(r); }}
                                  className="w-5 h-5 rounded-full bg-obsidian-charcoal text-electric-lime inline-flex items-center justify-center shrink-0"
                                >
                                  <Icon name="location_on" size={12} />
                                </button>
                                <span title={r.primaryTanda === 'paused' ? undefined : meta.label} className={`w-2 h-2 rounded-full shrink-0 ${r.primaryTanda === 'live' ? 'bg-gps-verified animate-pulse' : r.primaryTanda === 'paused' ? 'bg-warm-amber' : r.primaryTanda === 'break' ? 'bg-enterprise-blue' : 'bg-gps-verified'}`} />
                              </div>
                            </td>
                            <td className="py-1 px-1 align-top">
                              <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant whitespace-nowrap">{s.outletId ?? '-'}</span>
                            </td>
                            <td className="py-1 px-1 align-top">
                              <div className="flex flex-col items-start gap-0.5">
                                <span title={s.outletName ?? r.outlet?.name ?? '-'} className={`font-label text-[11px] leading-tight whitespace-nowrap truncate max-w-[220px] ${r.isPjpRoute ? 'text-light-on-surface' : 'text-crimson-red'}`}>
                                  {s.outletName ?? r.outlet?.name ?? '-'}
                                </span>
                              </div>
                            </td>
                            <td className={th}>{fmtClock(s.startedAt)}</td>
                            <td className={th}>
                              {s.endedAt == null
                                ? <span className="font-label text-label-sm text-on-gps-verified whitespace-nowrap">Live...</span>
                                : fmtClock(s.endedAt)}
                            </td>
                            <td className={th}>{fmtClock(r.backAt)}</td>
                            <td className={th}>{fmtDur(r.minuteOutletMs)}</td>
                            <td className={th}>{fmtDur(r.travelLegMs)}</td>
                            <td className={`${th} ${r.pauseLegMs > 0 ? 'text-on-warm-amber' : ''}`}>{fmtDur(r.pauseLegMs)}</td>
                            <td className={`${th} text-right`}>{r.qty}</td>
                            <td className={`${th} text-right`}>0</td>
                            <td className={`${th} text-center`}>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setEcPop(r); }}
                                aria-label={r.onRoute
                                  ? (r.hasOrder ? 'Lihat rincian order effective call' : 'Lihat alasan tidak order')
                                  : 'Lihat keterangan bukan rute Anda'}
                                title={r.onRoute
                                  ? (r.hasOrder ? 'Effective call: ada order, klik untuk rincian' : 'Tidak ada order, klik untuk alasan')
                                  : 'Bukan rute Anda, klik untuk keterangan'}
                                className={`inline-flex w-5 h-5 rounded-full items-center justify-center text-[11px] font-bold cursor-pointer ${!r.onRoute
                                  ? 'bg-enterprise-blue text-pure-white'
                                  : r.hasOrder ? 'bg-gps-verified text-on-gps-verified' : 'bg-crimson-red text-on-crimson-red'}`}
                              >
                                {!r.onRoute ? '!' : r.hasOrder ? '✓' : '✗'}
                              </button>
                            </td>
                            <td className={`${th} text-right pr-3`}>{r.items}</td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* GPS popup: independent map, outlet vs sales input point */}
        {gpsRow && (() => {
          const outlet = gpsRow.outlet;
          const points = gpsTracking?.points ?? [];
          const startMs = new Date(gpsRow.session.startedAt as any).getTime();
          const sameOutlet = points.filter((p) => p.outlet?.id === gpsRow.session.outletId);
          const pool = sameOutlet.length > 0 ? sameOutlet : points;
          const inputPoint = pool.length > 0
            ? pool.reduce((best, p) =>
                Math.abs(new Date(p.createdAt).getTime() - startMs) < Math.abs(new Date(best.createdAt).getTime() - startMs) ? p : best,
                pool[0])
            : undefined;
          const distM = outlet && inputPoint
            ? haversineM(outlet.latitude ?? 0, outlet.longitude ?? 0, inputPoint.latitude, inputPoint.longitude)
            : null;
          const outletRadius = outlet?.radiusM ?? OUTLET_RADIUS_M;
          const inRadius = distM != null && distM <= outletRadius;
          // Every input point the salesman recorded that day, matched or not:
          // the popup map shows the full trail, with the matched input marked.
          const dayPoints = points.filter((p) => String(p.createdAt).slice(0, 10) === gpsRow.session.date);
          const allDayPoints = dayPoints.length > 0 ? dayPoints : points;
          const pointsGeo = {
            type: 'FeatureCollection' as const,
            features: allDayPoints.map((p) => ({
              type: 'Feature' as const,
              geometry: { type: 'Polygon' as const, coordinates: [circleRing(p.longitude, p.latitude, inputPoint && p.id === inputPoint.id ? 20 : 12)] },
              properties: { matched: inputPoint != null && p.id === inputPoint.id },
            })),
          };
          const coords: [number, number][] = [];
          if (outlet?.latitude != null && outlet?.longitude != null) coords.push([outlet.longitude, outlet.latitude]);
          if (inputPoint) coords.push([inputPoint.longitude, inputPoint.latitude]);
          for (const p of allDayPoints) coords.push([p.longitude, p.latitude]);
          const outletName = gpsRow.session.outletName ?? outlet?.name ?? 'Outlet';
          return (
            <div className="fixed inset-0 z-50 bg-obsidian-charcoal/60 flex items-center justify-center p-4" onClick={() => setGpsRow(null)}>
              <div
                className="bg-pure-white rounded-xl w-full max-w-3xl overflow-hidden hud-shadow"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3 p-5 pb-3">
                  <div className="flex flex-col gap-1">
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      {outletName}: Peta GPS Kunjungan
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {gpsRow.session.salesman ?? '-'} • Start {fmtClock(gpsRow.session.startedAt)}
                      {inputPoint ? ` • Input ${formatDate(inputPoint.createdAt)}` : ''}
                      {` • ${allDayPoints.length} titik inputan hari ini`}
                    </p>
                    {distM != null ? (
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm w-fit tabular-nums ${
                        inRadius ? 'bg-gps-verified text-on-gps-verified' : 'bg-crimson-red text-on-crimson-red'
                      }`}>
                        <Icon name={inRadius ? 'verified' : 'error'} size={14} />
                        {inRadius
                          ? `Dalam radius outlet • ${distM} m`
                          : `Di luar radius outlet • ${distM} m > ${outletRadius} m`}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm w-fit bg-warm-amber-soft text-on-warm-amber">
                        <Icon name="location_off" size={14} />
                        Titik input GPS tidak ditemukan untuk kunjungan ini
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Tutup peta GPS"
                    onClick={() => setGpsRow(null)}
                    className="w-8 h-8 rounded-full bg-map-ground border border-light-outline-variant flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface shrink-0"
                  >
                    <Icon name="close" size={18} />
                  </button>
                </div>

                <div className="relative h-[420px] w-full">
                  <MapView
                    center={coords[0] ?? [114.5944, -3.3186]}
                    zoom={15}
                    minZoom={3}
                    maxZoom={19}
                    theme="light"
                    styles={{ light: LIGHT_POI_STYLE }}
                    className="absolute inset-0"
                    scrollZoom
                  >
                    <MapControls position="bottom-right" showZoom showCompass showLocate showFullscreen />

                    {/* Radius circle around outlet */}
                    {outlet?.latitude != null && outlet?.longitude != null && (
                      <MapGeoJSON
                        id="outlet-radius"
                        data={{
                          type: 'Feature',
                          geometry: { type: 'Polygon', coordinates: [circleRing(outlet.longitude, outlet.latitude, outletRadius)] },
                          properties: {},
                        }}
                        fillPaint={{ 'fill-color': '#16A34A', 'fill-opacity': 0.10 }}
                        linePaint={{ 'line-color': '#16A34A', 'line-width': 1.5, 'line-dasharray': [4, 3] }}
                      />
                    )}

                    {/* All of today's sales input points (matched highlighted) */}
                    {pointsGeo.features.length > 0 && (
                      <MapGeoJSON
                        id="sales-input-points"
                        data={pointsGeo as any}
                        fillPaint={{
                          'fill-color': ['match', ['get', 'matched'], true, '#111827', '#2563EB'],
                          'fill-opacity': 0.85,
                        } as any}
                        linePaint={{
                          'line-color': ['match', ['get', 'matched'], true, '#FFFFFF', '#FFFFFF'],
                          'line-width': 1,
                        } as any}
                      />
                    )}

                    {/* Deviation line: input point -> outlet (only when outside radius) */}
                    {inputPoint && outlet?.latitude != null && outlet?.longitude != null && distM != null && !inRadius && (
                      <MapGeoJSON
                        id="deviation-line"
                        data={{
                          type: 'Feature',
                          geometry: {
                            type: 'LineString',
                            coordinates: [
                              [inputPoint.longitude, inputPoint.latitude],
                              [outlet.longitude, outlet.latitude],
                            ],
                          },
                          properties: {},
                        }}
                        linePaint={{ 'line-color': '#DC2626', 'line-width': 2.5, 'line-dasharray': [6, 8], 'line-opacity': 0.9 }}
                        fillPaint={false}
                      />
                    )}

                    {/* Accuracy circle on input point */}
                    {inputPoint && inputPoint.accuracy != null && inputPoint.accuracy > 0 && (
                      <MapGeoJSON
                        id="input-accuracy"
                        data={{
                          type: 'Feature',
                          geometry: { type: 'Polygon', coordinates: [circleRing(inputPoint.longitude, inputPoint.latitude, inputPoint.accuracy)] },
                          properties: {},
                        }}
                        fillPaint={{ 'fill-color': inRadius ? '#16A34A' : '#DC2626', 'fill-opacity': 0.08 }}
                        linePaint={false}
                      />
                    )}

                    {/* Outlet marker (fixed) */}
                    {outlet?.latitude != null && outlet?.longitude != null && (
                      <MapMarker longitude={outlet.longitude} latitude={outlet.latitude}>
                        <MarkerContent>
                          <div style={{ width: 30, height: 30, borderRadius: '50%', backgroundColor: '#16A34A', border: '2.5px solid white', boxShadow: '0 3px 8px rgba(17,24,39,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                            <Icon name="storefront" size={16} />
                          </div>
                        </MarkerContent>
                        <MarkerPopup closeButton>
                          <div style={{ fontFamily: 'Inter, sans-serif' }}>
                            <strong style={{ color: '#16A34A' }}>{outletName}</strong><br />
                            Lokasi outlet (tetap) • radius {OUTLET_RADIUS_M} m<br />
                            <span style={{ color: '#475569' }}>{outlet.address ?? ''}{outlet.city ? `, ${outlet.city}` : ''}</span>
                          </div>
                        </MarkerPopup>
                      </MapMarker>
                    )}

                    {/* Sales input marker */}
                    {inputPoint && (
                      <MapMarker longitude={inputPoint.longitude} latitude={inputPoint.latitude}>
                        <MarkerContent>
                          <div style={{ width: 30, height: 30, borderRadius: '50%', backgroundColor: inRadius ? '#111827' : '#DC2626', border: '2.5px solid white', boxShadow: '0 3px 8px rgba(17,24,39,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                            <Icon name={inRadius ? 'person_pin_circle' : 'flag'} size={16} />
                          </div>
                        </MarkerContent>
                        <MarkerPopup closeButton>
                          <div style={{ fontFamily: 'Inter, sans-serif' }}>
                            <strong style={{ color: inRadius ? '#16A34A' : '#DC2626' }}>
                              Input {gpsRow.session.salesman ?? '-'}
                            </strong><br />
                            {inputPoint.label ?? inputPoint.source} • {formatDate(inputPoint.createdAt)}<br />
                            GPS ±{Math.round(inputPoint.accuracy ?? 0)}m
                            {distM != null ? ` • ${distM} m dari outlet` : ''}
                          </div>
                        </MarkerPopup>
                      </MapMarker>
                    )}

                    <FitBoth coords={coords} />
                  </MapView>
                </div>

                <div className="flex flex-wrap items-center gap-4 px-5 py-3 border-t border-light-outline-variant">
                  <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant">
                    <span className="w-3 h-3 rounded-full bg-gps-verified border border-white shadow" /> Outlet (tetap)
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant">
                    <span className="w-3 h-3 rounded-full bg-obsidian-charcoal border border-white shadow" /> Input sales, dalam radius
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant">
                    <span className="w-3 h-3 rounded-full bg-crimson-red border border-white shadow" /> Input sales, di luar radius
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant">
                    <span className="w-3 h-3 rounded-full bg-enterprise-blue border border-white shadow" /> Titik inputan hari ini ({allDayPoints.length})
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant">
                    <span className="w-3 h-3 rounded-full bg-obsidian-charcoal border border-white shadow" /> Terdekat ke kunjungan ini
                  </span>
                  <span className="ml-auto font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
                    {distM != null ? `Jarak input→outlet: ${distM} m` : ''}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* EC popover: order summary (green/blue) or no-order reason (red) */}
      {ecPop && (
        <div className="fixed inset-0 z-50 bg-obsidian-charcoal/60 flex items-center justify-center p-4" onClick={() => setEcPop(null)}>
          <div
            className="bg-pure-white rounded-xl w-full max-w-xl max-h-[85vh] overflow-y-auto hud-shadow"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Rincian kunjungan"
          >
            <div className="flex items-start justify-between gap-3 p-4 pb-2 sticky top-0 bg-pure-white border-b border-light-outline-variant">
              <div className="flex flex-col gap-0.5 min-w-0">
                <h2 className="font-headline text-headline-md text-light-on-surface truncate">
                  {ecPop.session.outletName ?? ecPop.outlet?.name ?? '-'}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {ecPop.session.salesman ?? '-'} • {ecPop.session.date} • {fmtClock(ecPop.session.startedAt)}–{fmtClock(ecPop.session.endedAt)}
                </p>
                <span className={`inline-flex w-fit mt-1 items-center px-2 py-0.5 rounded-full font-label text-label-sm ${
                  !ecPop.onRoute
                    ? 'bg-enterprise-blue/10 text-enterprise-blue'
                    : ecPop.hasOrder ? 'bg-gps-verified-soft text-on-gps-verified' : 'bg-crimson-red-soft text-on-crimson-red'
                }`}>
                  {!ecPop.onRoute ? 'Bukan Rute Anda' : ecPop.hasOrder ? 'Effective Call (Ada Order)' : 'Tidak Ada Order'}
                </span>
              </div>
              <button
                type="button"
                aria-label="Tutup rincian"
                onClick={() => setEcPop(null)}
                className="w-8 h-8 rounded-full bg-map-ground border border-light-outline-variant flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface shrink-0 cursor-pointer"
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            <div className="p-4 flex flex-col gap-4">
              {!ecPop.onRoute && (
                <p className="font-body text-body-sm text-enterprise-blue bg-enterprise-blue/10 rounded-DEFAULT px-3 py-2">
                  Outlet ini bukan rute salesman pada tanggal tersebut (di luar call plan hari itu).
                </p>
              )}
              {ecLoading && (
                <p className="font-body text-body-sm text-light-on-surface-variant">Memuat rincian…</p>
              )}
              {!ecLoading && (ecDetail?.documents ?? []).length === 0 && (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Tidak ada dokumen order pada kunjungan ini.{ecPop.hasOrder ? '' : ' Alasan tidak order: - (tidak tercatat).'}
                </p>
              )}
              {(ecDetail?.documents ?? []).map((doc) => (
                <section key={doc.id} aria-label={`Dokumen ${doc.id}`} className="flex flex-col gap-2">
                  {doc.lines.length > 0 && (
                  <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-mono-sm tabular-nums text-enterprise-blue">DOC-{String(doc.id).padStart(4, '0')}</span>
                    <span className="font-body text-body-sm text-light-on-surface-variant">{doc.status}{doc.period ? ` • ${doc.period}` : ''}</span>
                    <span className="font-label text-label-lg tabular-nums text-light-on-surface">{formatIDR(doc.grandTotal)}</span>
                  </div>

                  {doc.lines.length > 0 && (
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-map-ground border-b border-light-outline-variant text-light-on-surface-variant">
                          <th className="py-1.5 px-1.5 font-label text-label-sm uppercase tracking-wider">Produk</th>
                          <th className="py-1.5 px-1.5 font-label text-label-sm uppercase tracking-wider text-right">Qty</th>
                          <th className="py-1.5 px-1.5 font-label text-label-sm uppercase tracking-wider text-right">Harga</th>
                          <th className="py-1.5 px-1.5 font-label text-label-sm uppercase tracking-wider text-right">Jumlah</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant">
                        {doc.lines.map((l, i) => (
                          <tr key={i}>
                            <td className="py-1.5 px-1.5 font-body text-body-sm text-light-on-surface">{l.productName}{l.uom ? ` (${l.uom})` : ''}</td>
                            <td className="py-1.5 px-1.5 font-mono text-mono-sm tabular-nums text-right text-light-on-surface">{l.qty}</td>
                            <td className="py-1.5 px-1.5 font-mono text-mono-sm tabular-nums text-right text-light-on-surface-variant">{formatIDR(l.unitPrice)}</td>
                            <td className="py-1.5 px-1.5 font-mono text-mono-sm tabular-nums text-right text-light-on-surface">{formatIDR(l.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  {doc.lines.length > 0 && (
                    <div className="flex flex-col gap-1">
                      <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">Jenis Pembayaran</span>
                      {doc.payments.length === 0 ? (
                        <span className="font-body text-body-sm text-light-on-surface-variant">Belum ada pembayaran tercatat untuk order ini.</span>
                      ) : doc.payments.map((p, pi) => (
                        <div key={pi} className="flex flex-col gap-0.5">
                          {(p.tenders ?? []).length > 0
                            ? (p.tenders ?? []).map((t, ti) => (
                              <p key={ti} className="font-body text-body-sm text-light-on-surface">
                                {t.method ?? p.method ?? 'Tunai'} • <span className="tabular-nums">{formatIDR(t.amount ?? 0)}</span>
                                {t.reference ? <span className="text-light-on-surface-variant"> • {t.reference}</span> : null}
                              </p>
                            ))
                            : (
                              <p className="font-body text-body-sm text-light-on-surface">
                                {p.method ?? 'Tunai'} • <span className="tabular-nums">{formatIDR(p.amount)}</span>
                                {p.reference ? <span className="text-light-on-surface-variant"> • {p.reference}</span> : null}
                              </p>
                            )}
                          {p.proofUrl && (
                            <a href={p.proofUrl} target="_blank" rel="noreferrer" className="font-label text-label-sm text-enterprise-blue underline w-fit">
                              Lihat bukti bayar
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  </>
                  )}

                  {doc.lines.length === 0 && (
                    <div className="flex flex-col gap-2">
                      <p className="font-body text-body-sm text-light-on-surface">
                        Alasan tidak order: <span className="font-label text-label-md">{doc.kwitansi?.noOrderReason ?? '-'}</span>
                      </p>
                      {doc.photoUrl ? (
                        <img src={doc.photoUrl} alt="Foto kunjungan tidak order" width={640} height={360} className="w-full max-h-56 object-cover rounded-DEFAULT border border-light-outline-variant" />
                      ) : (
                        <p className="font-body text-body-sm text-light-on-surface-variant">Tidak ada foto bukti.</p>
                      )}
                    </div>
                  )}
                </section>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
