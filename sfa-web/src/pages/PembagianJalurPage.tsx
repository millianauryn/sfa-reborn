import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { Icon } from '../components/Icon';
import { api } from '../api';

interface SalesUser { username: string; fullName?: string | null; positionId: number | null; salesCode: string | null }
interface SummaryRow { salesman: string; total: number; pjp: number }
interface AssignmentRow { id: number; salesman: string; outletId: number; outletName: string | null; outletCity: string | null; isPjp: number; visitDays: string | null; principalId: number | null }
interface OutletLite { id: number; name: string; city: string | null }

const DAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const inputCls = 'h-8 rounded-DEFAULT border border-light-outline-variant px-2.5 font-body text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal bg-pure-white';

/** Pembagian Jalur: permanent salesman <-> outlet routes (+ beat days and an
 *  optional principal scope). Daily PJP plans are generated from these. */
export default function PembagianJalurPage() {
  const queryClient = useQueryClient();
  const [salesman, setSalesman] = useState('');
  const [salesSearch, setSalesSearch] = useState('');
  const [branchId, setBranchId] = useState('');
  const [zone, setZone] = useState('');
  const [outletQ, setOutletQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [beat, setBeat] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [principalId, setPrincipalId] = useState('');
  const [isPjp, setIsPjp] = useState(true);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(outletQ.trim()), 300);
    return () => clearTimeout(t);
  }, [outletQ]);

  const { data: salesUsers } = useQuery<{ salesUsers: SalesUser[] }>({
    queryKey: ['sales-users'],
    queryFn: () => api.get('/api/sales-users'),
    staleTime: 300_000,
  });
  const { data: summary } = useQuery<{ summary: SummaryRow[] }>({
    queryKey: ['route-summary'],
    queryFn: () => api.get('/api/route-assignments/summary'),
    staleTime: 30_000,
  });
  const { data: master } = useQuery<any>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
  const { data: areasData } = useQuery<{ areas: Array<{ area: string; name: string; outlets: number }> }>({
    queryKey: ['outlets-areas'],
    queryFn: () => api.get('/api/outlets/areas'),
    staleTime: 600_000,
  });
  const branches = master?.branches ?? [];
  const principals = master?.principals ?? [];
  const summaryByName = useMemo(() => new Map((summary?.summary ?? []).map((s) => [s.salesman, s])), [summary]);

  // Default selection: the salesman with the most assigned outlets, else the first user.
  useEffect(() => {
    if (salesman) return;
    const top = summary?.summary?.[0]?.salesman;
    const first = salesUsers?.salesUsers?.[0]?.username;
    if (top ?? first) setSalesman(top ?? first ?? '');
  }, [summary, salesUsers, salesman]);

  const { data: assignmentsData, refetch: refetchAssignments } = useQuery<{ assignments: AssignmentRow[]; total: number }>({
    queryKey: ['route-assignments', salesman],
    queryFn: () => api.get(`/api/route-assignments?salesman=${encodeURIComponent(salesman)}&limit=1000`),
    enabled: salesman !== '',
    staleTime: 30_000,
  });
  const assignments = assignmentsData?.assignments ?? [];

  // Seed the checklist + beat from the salesman's current assignments.
  useEffect(() => {
    if (!salesman) return;
    setPicked(new Set(assignments.map((a) => a.outletId)));
    const days = assignments
      .flatMap((a) => String(a.visitDays ?? '').split(',').map((s) => Number(s.trim())))
      .filter((n) => n >= 1 && n <= 7);
    if (days.length > 0) setBeat(Array.from(new Set(days)).sort());
    const pr = assignments.find((a) => a.principalId != null)?.principalId;
    setPrincipalId(pr != null ? String(pr) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salesman, assignmentsData]);

  const outletParams = useMemo(() => {
    const p = new URLSearchParams({ limit: '100', fields: 'points' });
    if (branchId) p.set('branch_id', branchId);
    if (zone) p.set('city', zone);
    if (debouncedQ) p.set('q', debouncedQ);
    return p.toString();
  }, [branchId, zone, debouncedQ]);
  const { data: outletsData, isLoading: outletsLoading } = useQuery<{ outlets: OutletLite[]; total: number }>({
    queryKey: ['route-outlet-picker', branchId, zone, debouncedQ],
    queryFn: () => api.get(`/api/outlets?${outletParams}`),
    enabled: salesman !== '',
    staleTime: 30_000,
  });
  const pickerOutlets = outletsData?.outlets ?? [];

  const filteredSales = (salesUsers?.salesUsers ?? []).filter((u) =>
    !salesSearch.trim() || u.username.toLowerCase().includes(salesSearch.trim().toLowerCase())
    || (u.fullName ?? '').toLowerCase().includes(salesSearch.trim().toLowerCase()));

  const toggleOutlet = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  const save = async () => {
    setErr(null); setMsg(null);
    if (!salesman) return setErr('Pilih salesman dulu.');
    if (picked.size === 0) return setErr('Centang minimal satu outlet.');
    setSaving(true);
    try {
      const res = await api.post<{ created: number; updated: number }>('/api/route-assignments/bulk', {
        salesman,
        outletIds: Array.from(picked),
        visitDays: beat,
        principalId: principalId ? Number(principalId) : null,
        isPjp,
      });
      setMsg(`Tersimpan: ${res.created} baru, ${res.updated} diperbarui, total ${picked.size} outlet untuk ${salesman}.`);
      queryClient.invalidateQueries({ queryKey: ['route-summary'] });
      queryClient.invalidateQueries({ queryKey: ['route-assignments'] });
      void refetchAssignments();
    } catch (e: any) {
      setErr(e?.message ?? 'Gagal menyimpan pembagian jalur.');
    } finally { setSaving(false); }
  };

  const unassign = async (a: AssignmentRow) => {
    setErr(null); setMsg(null);
    try {
      await api.delete(`/api/route-assignments/${a.id}`);
      setMsg(`Outlet ${a.outletName ?? a.outletId} dilepas dari ${salesman}.`);
      setPicked((prev) => { const n = new Set(prev); n.delete(a.outletId); return n; });
      queryClient.invalidateQueries({ queryKey: ['route-summary'] });
      void refetchAssignments();
    } catch (e: any) { setErr(e?.message ?? 'Gagal melepas outlet.'); }
  };

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4 min-w-0">
      <PageHeader
        title="Pembagian Jalur Sales"
        description="Penugasan permanen salesman ke outlet (+ hari kunjungan/beat dan principal). PJP harian dibuat otomatis dari sini."
      />
      {msg && <p className="font-body text-body-sm text-on-gps-verified" role="status">{msg}</p>}
      {err && <p className="font-body text-body-sm text-crimson-red" role="alert">{err}</p>}

      <div className="flex flex-col lg:flex-row gap-4 items-start">
        {/* Salesman list with workload */}
        <section aria-label="Daftar Salesman" className="w-full lg:w-72 shrink-0 bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-2.5 max-h-[calc(100vh-176px)] overflow-y-auto">
          <div className="relative flex items-center">
            <Icon name="search" size={16} className="text-light-on-surface-variant absolute left-2.5 pointer-events-none" />
            <input
              aria-label="Cari salesman"
              placeholder="Cari salesman..."
              value={salesSearch}
              onChange={(e) => setSalesSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-DEFAULT bg-cool-alabaster border border-light-outline-variant text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:bg-pure-white focus:border-obsidian-charcoal focus:ring-0"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            {filteredSales.map((u) => {
              const s = summaryByName.get(u.username);
              const active = salesman === u.username;
              return (
                <button
                  key={u.username}
                  type="button"
                  onClick={() => setSalesman(u.username)}
                  aria-pressed={active}
                  className={`text-left w-full px-3 py-2 rounded-md border transition-colors cursor-pointer ${active ? 'border-2 border-obsidian-charcoal bg-map-ground' : 'border-light-outline-variant hover:bg-map-ground'}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-title text-title-md text-light-on-surface truncate">{u.fullName || u.username}</span>
                    <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant shrink-0">
                      {s ? `${s.total} outlet` : '0 outlet'}
                    </span>
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    {u.fullName ? `${u.username} • ` : ''}{u.salesCode ?? ''}
                  </span>
                </button>
              );
            })}
            {filteredSales.length === 0 && (
              <p className="font-body text-body-sm text-light-on-surface-variant py-4 text-center">Tidak ada salesman yang cocok.</p>
            )}
          </div>
        </section>

        {/* Assignment editor */}
        <section aria-label="Editor Pembagian Jalur" className="flex-1 w-full min-w-0 bg-pure-white border border-light-outline-variant rounded-md p-3 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-headline text-headline-md text-light-on-surface mr-auto">
              {salesman ? `Jalur ${filteredSales.find((u) => u.username === salesman)?.fullName || salesman}` : 'Pilih salesman dulu'}
              {salesman && <span className="font-body text-body-sm text-light-on-surface-variant"> • {assignments.length} outlet terpasang</span>}
            </h2>
          </div>

          <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Cabang</span>
              <Select
                ariaLabel="Filter cabang outlet"
                value={branchId}
                onChange={setBranchId}
                options={[
                  { value: '', label: 'Semua Cabang' },
                  ...branches.map((b: any) => ({ value: String(b.id), label: b.code ? `${b.code} • ${b.name}` : b.name })),
                ]}
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Zona (area)</span>
              <Select
                ariaLabel="Filter zona outlet"
                value={zone}
                onChange={setZone}
                options={[
                  { value: '', label: 'Semua Zona' },
                  ...(areasData?.areas ?? []).map((a) => ({ value: a.area, label: `${a.name}${a.name !== a.area ? ` (${a.area})` : ''} (${a.outlets})` })),
                ]}
              />
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Cari Outlet</span>
              <input
                aria-label="Cari outlet untuk jalur"
                placeholder="Nama / alamat / kode..."
                value={outletQ}
                onChange={(e) => setOutletQ(e.target.value)}
                className={inputCls}
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Principal (opsional)</span>
              <Select
                ariaLabel="Principal jalur"
                value={principalId}
                onChange={setPrincipalId}
                options={[
                  { value: '', label: 'Semua Principal' },
                  ...principals.map((p: any) => ({ value: String(p.id), label: p.name })),
                ]}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-label text-label-sm text-light-on-surface-variant">Hari kunjungan (beat):</span>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Hari kunjungan">
              {DAY_LABELS.map((label, i) => {
                const day = i + 1;
                const on = beat.includes(day);
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setBeat((prev) => on ? prev.filter((d) => d !== day) : [...prev, day].sort())}
                    className={`min-h-10 px-2.5 rounded-full border font-label text-label-sm cursor-pointer ${on ? 'bg-obsidian-charcoal text-on-obsidian-charcoal border-obsidian-charcoal' : 'border-light-outline-variant bg-pure-white text-light-on-surface hover:bg-map-ground'}`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <label className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface cursor-pointer">
              <input type="checkbox" checked={isPjp} onChange={(e) => setIsPjp(e.target.checked)} className="accent-[#111827]" />
              PJP
            </label>
            <span className="font-body text-body-sm text-light-on-surface-variant ml-auto">
              {picked.size} outlet tercentang dari {salesman ? assignments.length : 0} terpasang
            </span>
          </div>

          <div className="border border-light-outline-variant rounded-md divide-y divide-light-outline-variant max-h-80 overflow-y-auto" role="listbox" aria-label="Daftar outlet">
            {outletsLoading && <p className="font-body text-body-sm text-light-on-surface-variant px-3 py-4">Memuat outlet...</p>}
            {!outletsLoading && pickerOutlets.length === 0 && (
              <p className="font-body text-body-sm text-light-on-surface-variant px-3 py-4">Tidak ada outlet yang cocok. Persempit filter atau pilih cabang dulu.</p>
            )}
            {pickerOutlets.map((o) => (
              <label key={o.id} className="flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-map-ground">
                <input
                  type="checkbox"
                  checked={picked.has(o.id)}
                  onChange={() => toggleOutlet(o.id)}
                  className="accent-[#111827] shrink-0"
                />
                <span className="flex-1 min-w-0">
                  <span className="block font-label text-label-md text-light-on-surface truncate">{o.name}</span>
                  <span className="block font-mono text-mono-sm text-light-on-surface-variant truncate">#{o.id}{o.city ? ` • ${o.city}` : ''}</span>
                </span>
                {assignments.some((a) => a.outletId === o.id) && (
                  <span className="font-label text-label-sm text-on-gps-verified shrink-0">terpasang</span>
                )}
              </label>
            ))}
          </div>
          {(outletsData?.total ?? 0) > pickerOutlets.length && (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Menampilkan {pickerOutlets.length} dari {outletsData?.total} outlet (batas 100). Persempit dengan cabang/zona/pencarian.
            </p>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={save}
              disabled={saving || !salesman}
              className="min-h-10 px-4 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-sm hover:bg-sidebar-hover disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Jalur'}
            </button>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Outlet yang tidak tercentang tidak diubah; lepas lewat daftar terpasang di bawah.
            </span>
          </div>

          {assignments.length > 0 && (
            <div className="border-t border-light-outline-variant pt-3 flex flex-col gap-1.5">
              <h3 className="font-headline text-headline-md text-light-on-surface">Terpasang untuk {salesman} ({assignments.length})</h3>
              <div className="max-h-64 overflow-y-auto flex flex-col divide-y divide-light-outline-variant">
                {assignments.map((a) => (
                  <div key={a.id} className="flex items-center gap-2 py-1.5">
                    <span className="flex-1 min-w-0">
                      <span className="block font-label text-label-md text-light-on-surface truncate">{a.outletName ?? `Outlet #${a.outletId}`}</span>
                      <span className="block font-mono text-mono-sm text-light-on-surface-variant truncate">
                        #{a.outletId}{a.outletCity ? ` • ${a.outletCity}` : ''} • {a.isPjp ? 'PJP' : 'Non-PJP'}
                        {a.visitDays ? ` • ${String(a.visitDays).split(',').map((d) => DAY_LABELS[Number(d) - 1]).filter(Boolean).join(' ')}` : ' • semua hari'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => unassign(a)}
                      aria-label={`Lepas ${a.outletName ?? a.outletId} dari jalur`}
                      className="min-h-10 px-3 rounded-full border border-light-outline-variant bg-pure-white font-label text-label-sm text-crimson-red hover:bg-map-ground cursor-pointer shrink-0"
                    >
                      Lepas
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
