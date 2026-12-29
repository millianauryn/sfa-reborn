import React, { useMemo, useState } from 'react';
import {
  View, TextInput, ScrollView, TouchableOpacity, RefreshControl, StyleSheet, ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQueries, useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, LabelSm, Mono, FONT } from '../../components/Typography';
import {
  SearchIcon, ChevronSingleRightIcon, PlusIcon, BackIcon, FileIcon, SuccessIcon, ErrorIcon,
} from '../../components/Icons';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { useAuthStore } from '../../stores';

interface OrderDocument {
  id: number;
  docKind?: string;
  status?: string;
  salesman?: string;
  product?: string;
  period?: string;
  wilayah?: string;
  grandTotal?: number;
  nonPjp?: number;
  outletId?: number | null;
  kwitansi?: string | { noOrderReason?: string } | null;
  createdAt?: string;
  updatedAt: string;
}
interface DocumentsResponse { documents: OrderDocument[]; total: number }
interface ReturnRow {
  id: number; salesman?: string | null; outletName: string | null; product: string | null;
  reason: string; amount: number; note: string | null; createdAt: string;
}
interface ReturnsResponse { returns: ReturnRow[]; total: number }
interface VisitSessionRow {
  type: string; outletId: number | null; outletName: string | null;
  date: string; startedAt: string | number; endedAt: string | number | null;
}
interface CallPlansResponse { plans: Array<{ outletId: number | null }> }
type StatusFilter = 'all' | 'Draft' | 'Final' | 'Retur' | 'NoOrder' | 'NonRoute';
interface VisitEntryData {
  outletId: number; outletName: string | null; date: string;
  startedAt: string | number; endedAt: string | number | null;
  onRoute: boolean; reason: string | null; sessions: number;
}
type ListEntry =
  | { kind: 'order'; doc: OrderDocument; at: string }
  | { kind: 'return'; ret: ReturnRow; at: string }
  | { kind: 'visit'; visit: VisitEntryData; at: string };

export function OrdersScreen() {
  const navigation = useNavigation<any>();
  const username = useAuthStore((s) => s.user?.username) ?? null;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [expandedReturnId, setExpandedReturnId] = useState<number | null>(null);

  // Own orders only (server-filtered; client filter below is belt-and-braces).
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['documents', username],
    queryFn: () => api.get<DocumentsResponse>(`/documents?limit=500&salesman=${encodeURIComponent(username ?? '')}`),
    enabled: !!username,
    staleTime: 60_000,
  });
  const { data: returnsData, refetch: refetchReturns } = useQuery({
    queryKey: ['returns-own', username],
    queryFn: () => api.get<ReturnsResponse>(`/returns?limit=100&salesman=${encodeURIComponent(username ?? '')}`),
    enabled: !!username,
    staleTime: 60_000,
    retry: false,
  });
  // Own visit sessions (last 30 days) for no-order / off-route history entries.
  const since = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }, []);
  const { data: sessionsData, refetch: refetchSessions } = useQuery({
    queryKey: ['own-visit-sessions', username],
    queryFn: () => api.get<{ sessions: VisitSessionRow[] }>(`/tracking/time-sessions?salesman=${encodeURIComponent(username ?? '')}`),
    enabled: !!username,
    staleTime: 60_000,
    retry: false,
  });
  const visitDates = useMemo(() => {
    const dates = new Set<string>();
    for (const s of sessionsData?.sessions ?? []) {
      if (s.type === 'visit' && s.outletId != null && s.date >= since) dates.add(s.date);
    }
    return Array.from(dates).sort().reverse().slice(0, 31);
  }, [sessionsData, since]);
  const plansQueries = useQueries({
    queries: visitDates.map((d) => ({
      queryKey: ['own-call-plans', username, d],
      queryFn: () => api.get<CallPlansResponse>(`/call-plans?date=${d}&salesman=${encodeURIComponent(username ?? '')}`),
      staleTime: 300_000,
      retry: false,
    })),
  });

  // Team day-status counts from the server (sudah/belum order, absen, EOD).
  const isoToday = (() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  })();
  const { data: dayStatus, refetch: refetchDayStatus } = useQuery({
    queryKey: ['sales-day-status', isoToday],
    queryFn: () => api.get<{
      totalSales: number; ordered: number; notOrdered: number;
      notAttended: number; notEndedDay: number;
    }>(`/reports/sales-day-status?date=${isoToday}`),
    staleTime: 60_000,
    retry: false,
  });

  const documents = useMemo(() => {
    const all = data?.documents ?? [];
    const q = search.trim().toLowerCase();
    return all.filter((d) => {
      if (d.docKind !== 'sales') return false;
      if (username && d.salesman !== username) return false;
      if (statusFilter !== 'all' && statusFilter !== 'Retur' && d.status !== statusFilter) return false;
      if (!q) return true;
      return [d.salesman, d.product, d.period, d.wilayah]
        .some((v) => v?.toLowerCase().includes(q));
    });
  }, [data, search, statusFilter, username]);

  const ownReturns = useMemo(
    () => (returnsData?.returns ?? []).filter((r) => !username || r.salesman === username),
    [returnsData, username],
  );

  // Visits with no order document become history entries: red when the outlet
  // is on today's route, blue when it is not (bukan rute). Multiple sessions
  // at the same outlet on the same day collapse into one entry.
  const visitEntries = useMemo<VisitEntryData[]>(() => {
    const planOutletsByDate = new Map<string, Set<number>>();
    visitDates.forEach((d, i) => {
      planOutletsByDate.set(d, new Set((plansQueries[i]?.data?.plans ?? [])
        .map((p) => p.outletId).filter((v): v is number => v != null)));
    });
    const parseReason = (doc: OrderDocument): string | null => {
      let k: any = doc.kwitansi ?? null;
      if (typeof k === 'string') { try { k = JSON.parse(k); } catch { k = null; } }
      return typeof k?.noOrderReason === 'string' && k.noOrderReason.trim() ? k.noOrderReason : null;
    };
    const docByOutletDay = new Map<string, OrderDocument>();
    for (const d of data?.documents ?? []) {
      if (d.outletId != null) docByOutletDay.set(`${d.outletId}|${String(d.createdAt ?? d.updatedAt).slice(0, 10)}`, d);
    }
    const grouped = new Map<string, VisitSessionRow[]>();
    for (const s of sessionsData?.sessions ?? []) {
      if (s.type !== 'visit' || s.outletId == null || s.date < since) continue;
      const key = `${s.outletId}|${s.date}`;
      const list = grouped.get(key) ?? [];
      list.push(s);
      grouped.set(key, list);
    }
    const out: VisitEntryData[] = [];
    for (const [key, rows] of grouped) {
      const [outletIdRaw, date] = [key.split('|')[0], key.split('|')[1]];
      const outletId = Number(outletIdRaw);
      const doc = docByOutletDay.get(key);
      const reason = doc ? parseReason(doc) : null;
      // A real order document already shows as an order entry; only empty
      // no-order documents (with a reason) turn the visit into its own entry.
      if (doc && !reason) continue;
      const sorted = rows.slice().sort((a, b) => +new Date(a.startedAt as any) - +new Date(b.startedAt as any));
      out.push({
        outletId,
        outletName: sorted[0].outletName,
        date,
        startedAt: sorted[0].startedAt,
        endedAt: sorted[sorted.length - 1].endedAt,
        onRoute: planOutletsByDate.get(date)?.has(outletId) ?? false,
        reason,
        sessions: sorted.length,
      });
    }
    return out;
  }, [sessionsData, data, plansQueries, visitDates, since]);

  const noOrderCount = visitEntries.filter((v) => v.onRoute).length;
  const nonRouteCount = visitEntries.filter((v) => !v.onRoute).length;

  // Orders + returns + visits in one newest-first list. Returns ride along
  // under "Semua" and have their own "Retur" filter; visits ride under
  // "Semua", "Tidak Order" (on-route, no order) and "Bukan Rute".
  const entries = useMemo<ListEntry[]>(() => {
    const q = search.trim().toLowerCase();
    const matchReturn = (r: ReturnRow) => !q
      || [r.outletName, r.product, r.reason, r.note].some((v) => v?.toLowerCase().includes(q));
    const matchVisit = (v: VisitEntryData) => !q
      || [v.outletName ?? '', String(v.outletId), v.reason ?? ''].some((x) => x.toLowerCase().includes(q));
    const parseReason = (doc: OrderDocument): string | null => {
      let k: any = doc.kwitansi ?? null;
      if (typeof k === 'string') { try { k = JSON.parse(k); } catch { k = null; } }
      return typeof k?.noOrderReason === 'string' && k.noOrderReason.trim() ? k.noOrderReason : null;
    };
    const orderEntries: ListEntry[] = (statusFilter === 'Retur' || statusFilter === 'NoOrder' || statusFilter === 'NonRoute')
      ? []
      : documents.filter((d) => !parseReason(d)).map((doc) => ({ kind: 'order' as const, doc, at: doc.updatedAt }));
    const returnEntries: ListEntry[] = (statusFilter === 'all' || statusFilter === 'Retur')
      ? ownReturns.filter(matchReturn).map((ret) => ({ kind: 'return' as const, ret, at: ret.createdAt }))
      : [];
    const visitList = visitEntries.filter((v) => (
      statusFilter === 'all'
      || (statusFilter === 'NoOrder' && v.onRoute)
      || (statusFilter === 'NonRoute' && !v.onRoute)
    )).filter(matchVisit);
    const visitListEntries: ListEntry[] = visitList.map((visit) => ({
      kind: 'visit' as const, visit, at: String(visit.startedAt),
    }));
    return [...orderEntries, ...returnEntries, ...visitListEntries]
      .sort((a, b) => +new Date(b.at) - +new Date(a.at));
  }, [documents, ownReturns, visitEntries, statusFilter, search]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([refetch(), refetchDayStatus(), refetchReturns(), refetchSessions()]);
    setRefreshing(false);
  };

  // Today's performance for the summary strip (real numbers from the documents).
  const todayStr = new Date().toDateString();
  const todayDocs = (data?.documents ?? []).filter(
    (d) => d.docKind === 'sales' && new Date(d.updatedAt).toDateString() === todayStr,
  );
  const todayValue = todayDocs.reduce((s, d) => s + (d.grandTotal ?? 0), 0);
  const todayFinal = todayDocs.filter((d) => d.status === 'Final').length;
  const finalPct = todayDocs.length > 0 ? (todayFinal / todayDocs.length) * 100 : 0;
  const draftCount = (data?.documents ?? []).filter((d) => d.docKind === 'sales' && d.status === 'Draft' && (!username || d.salesman === username)).length;
  const finalCount = (data?.documents ?? []).filter((d) => d.docKind === 'sales' && d.status === 'Final' && (!username || d.salesman === username)).length;
  const returnCount = ownReturns.length;

  const filters: Array<{ key: StatusFilter; label: string; dot?: string }> = [
    { key: 'all', label: `Semua (${draftCount + finalCount + returnCount + noOrderCount + nonRouteCount})` },
    { key: 'Draft', label: `Draft (${draftCount})`, dot: '#D97706' },
    { key: 'Final', label: `Final (${finalCount})`, dot: '#16A34A' },
    { key: 'Retur', label: `Retur (${returnCount})`, dot: '#DC2626' },
    { key: 'NoOrder', label: `Tidak Order (${noOrderCount})`, dot: '#DC2626' },
    { key: 'NonRoute', label: `Bukan Rute (${nonRouteCount})`, dot: '#1E40AF' },
  ];

  return (
    <View style={styles.container}>
      {/* Header: back, title, + Dokumen pill CTA */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          {navigation.canGoBack() && (
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
            >
              <BackIcon size={20} color="#111827" />
            </TouchableOpacity>
          )}
          <HeadlineMd numberOfLines={1}>Orders</HeadlineMd>
        </View>

        <TouchableOpacity
          style={styles.newDocBtn}
          onPress={() => navigation.navigate('OrderEntry')}
          accessibilityRole="button"
          accessibilityLabel="Buat dokumen baru"
        >
          <LabelSm style={styles.newDocText}>+ Dokumen</LabelSm>
          <View style={styles.newDocPlus}>
            <PlusIcon size={14} color="#111827" />
          </View>
        </TouchableOpacity>
      </View>

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        {/* Search + status filter pills */}
        <View style={styles.searchFilter}>
          <View style={styles.searchBox}>
            <SearchIcon size={18} color="#475569" />
            <TextInput
              style={styles.searchInput}
              placeholder="Cari periode, wilayah, produk, alasan retur…"
              placeholderTextColor="#94A3B8"
              value={search}
              onChangeText={setSearch}
              accessibilityLabel="Cari dokumen"
            />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips}>
            {filters.map((f) => {
              const active = statusFilter === f.key;
              return (
                <TouchableOpacity
                  key={f.key}
                  onPress={() => setStatusFilter(f.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  {f.dot && <View style={[styles.chipDot, { backgroundColor: f.dot }]} />}
                  <LabelSm style={{ color: active ? '#FFFFFF' : '#475569' }}>{f.label}</LabelSm>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Effective-call summary strip, from the loaded documents */}
        <View style={styles.summaryBlock}>
          <View style={styles.summaryStrip}>
            <View style={styles.summaryLeft}>
              <SuccessIcon size={16} color="#16A34A" />
              <LabelSm numberOfLines={1} style={styles.summaryTitle}>
                Final Hari Ini: {todayFinal} dari {todayDocs.length} Dokumen
              </LabelSm>
            </View>
            <Mono style={styles.summaryPct}>{Math.round(finalPct)}%</Mono>
          </View>
          <Mono style={styles.summaryHint}>
            Total omzet hari ini {formatCurrency(todayValue)} dari {todayDocs.length} dokumen.
          </Mono>
        </View>

        {/* Team day-status: berapa sales sudah/belum pada hari ini */}
        <View style={styles.dayStatusGrid}>
          {[
            { label: 'Sudah Order', value: dayStatus?.ordered },
            { label: 'Belum Order', value: dayStatus?.notOrdered },
            { label: 'Belum Absen', value: dayStatus?.notAttended },
            { label: 'Belum End of Day', value: dayStatus?.notEndedDay },
          ].map((c) => (
            <View key={c.label} style={styles.dayStatusCard}>
              <LabelSm style={styles.dayStatusLabel}>{c.label}</LabelSm>
              <Title style={styles.dayStatusValue}>
                {c.value ?? '-'}
                <Mono style={styles.dayStatusTotal}>/{dayStatus?.totalSales ?? '-'} sales</Mono>
              </Title>
            </View>
          ))}
        </View>

        {/* Document cards */}
        <View style={styles.list}>
          {isLoading && (
            <Card variant="outlined" padding="lg" style={styles.stateCard}>
              <ActivityIndicator size="small" color="#111827" />
              <BodySm>Memuat dokumen…</BodySm>
            </Card>
          )}

          {!isLoading && isError && (
            <Card variant="outlined" padding="lg" style={styles.stateCard}>
              <ErrorIcon size={18} color="#DC2626" />
              <BodySm style={styles.stateText}>Dokumen gagal dimuat.</BodySm>
              <TouchableOpacity style={styles.retryBtn} onPress={() => refetch()}>
                <LabelSm>Coba Lagi</LabelSm>
              </TouchableOpacity>
            </Card>
          )}

          {!isLoading && !isError && entries.length === 0 && (
            <Card variant="outlined" padding="lg" style={styles.emptyCard}>
              <FileIcon size={20} color="#475569" />
              <BodySm style={styles.stateText}>Belum ada dokumen yang cocok.</BodySm>
              <TouchableOpacity style={styles.retryBtn} onPress={() => refetch()}>
                <LabelSm>Coba Lagi</LabelSm>
              </TouchableOpacity>
            </Card>
          )}

          {entries.map((entry) => entry.kind === 'visit' ? (() => {
            const v = entry.visit;
            const open = expandedReturnId === -v.outletId;
            return (
              <Card
                key={`visit-${v.outletId}-${v.date}`}
                variant="interactive"
                padding="lg"
                style={styles.docCard}
                onPress={() => setExpandedReturnId((prev) => (prev === -v.outletId ? null : -v.outletId))}
              >
                <View style={styles.cardTop}>
                  <View style={styles.cardTitle}>
                    <Mono numberOfLines={1}>{v.outletId} • {v.date}{v.sessions > 1 ? ` • ${v.sessions}x kunjungan` : ''}</Mono>
                    <Title numberOfLines={1}>{v.outletName ?? `Outlet #${v.outletId}`}</Title>
                  </View>
                  <StatusBadge
                    status={v.onRoute ? 'error' : 'info'}
                    label={v.onRoute ? 'Tidak Order' : 'Bukan Rute'}
                    style={styles.compactBadge}
                  />
                </View>
                <View style={styles.cardMeta}>
                  <Mono>{formatDate(v.startedAt as any)}{v.endedAt != null ? ` – ${formatDate(v.endedAt as any)}` : ''}</Mono>
                </View>
                {open && (
                  <View style={styles.cardMeta}>
                    <Mono>Alasan tidak order: {v.reason ?? '-'}</Mono>
                    {!v.onRoute && <Mono style={{ color: '#1E40AF' }}>• Di luar rute hari itu</Mono>}
                  </View>
                )}
                <View style={styles.cardBottom}>
                  <Mono style={styles.amountValue}>{formatCurrency(0)}</Mono>
                  <View style={styles.cardBottomRight}>
                    <Mono>{formatDate(v.startedAt as any)}</Mono>
                    <View style={styles.chevronBtn}>
                      <ChevronSingleRightIcon size={16} color="#FFFFFF" />
                    </View>
                  </View>
                </View>
              </Card>
            );
          })() : entry.kind === 'return' ? (() => {
            const r = entry.ret;
            const open = expandedReturnId === r.id;
            return (
              <Card
                key={`ret-${r.id}`}
                variant="interactive"
                padding="lg"
                style={styles.docCard}
                onPress={() => setExpandedReturnId((prev) => (prev === r.id ? null : r.id))}
              >
                <View style={styles.cardTop}>
                  <View style={styles.cardTitle}>
                    <Mono numberOfLines={1}>RET-{String(r.id).padStart(4, '0')} • {r.reason}</Mono>
                    <Title numberOfLines={1}>{r.outletName ?? 'Tanpa outlet'}</Title>
                  </View>
                  <StatusBadge status="error" label="Retur" style={styles.compactBadge} />
                </View>
                {r.product ? <BodySm numberOfLines={1}>{r.product}</BodySm> : null}
                {open && (
                  <View style={styles.cardMeta}>
                    <Mono>Alasan: {r.reason}</Mono>
                    {r.note ? <Mono>• {r.note}</Mono> : null}
                  </View>
                )}
                <View style={styles.cardBottom}>
                  <Mono style={styles.amountValue}>{formatCurrency(r.amount)}</Mono>
                  <View style={styles.cardBottomRight}>
                    <Mono>{formatDate(r.createdAt)}</Mono>
                    <View style={styles.chevronBtn}>
                      <ChevronSingleRightIcon size={16} color="#FFFFFF" />
                    </View>
                  </View>
                </View>
              </Card>
            );
          })() : (() => {
            const d = entry.doc;
            return (
            <Card
              key={d.id}
              variant="interactive"
              padding="lg"
              style={styles.docCard}
              onPress={() => navigation.navigate('OrderDetail', { id: d.id })}
            >
              <View style={styles.cardTop}>
                <View style={styles.cardTitle}>
                  <Mono numberOfLines={1}>
                    DOC-{String(d.id).padStart(4, '0')} • {d.period ?? '-'}
                  </Mono>
                  <Title numberOfLines={1}>{d.salesman ?? 'Tanpa salesman'}</Title>
                </View>
                <StatusBadge
                  status={d.status === 'Final' ? 'success' : 'warning'}
                  label={d.status ?? '-'}
                  style={styles.compactBadge}
                />
              </View>

              {d.product ? <BodySm numberOfLines={1}>{d.product}</BodySm> : null}

              <View style={styles.cardMeta}>
                <Mono>Wilayah: {d.wilayah ?? '-'}</Mono>
                {!!d.nonPjp && <Mono style={{ color: '#B45309' }}>• Non PJP</Mono>}
              </View>

              <View style={styles.cardBottom}>
                <Mono style={styles.amountValue}>{formatCurrency(d.grandTotal ?? 0)}</Mono>
                <View style={styles.cardBottomRight}>
                  <Mono>{formatDate(d.updatedAt)}</Mono>
                  <View style={styles.chevronBtn}>
                    <ChevronSingleRightIcon size={16} color="#FFFFFF" />
                  </View>
                </View>
              </View>
            </Card>
            );
          })())}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    paddingHorizontal: 24, paddingTop: 16, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: '#E2E8F0', backgroundColor: '#F8FAFC',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center', alignItems: 'center',
  },
  newDocBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#111827', borderRadius: 9999,
    paddingLeft: 12, paddingRight: 6, paddingVertical: 6,
  },
  newDocText: { color: '#FFFFFF' },
  newDocPlus: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: '#84CC16',
    justifyContent: 'center', alignItems: 'center',
  },
  scrollContent: { paddingBottom: 120 },
  searchFilter: { paddingHorizontal: 24, paddingTop: 16, gap: 8 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, paddingHorizontal: 12, height: 44,
  },
  searchInput: { fontFamily: FONT.regular, flex: 1, fontSize: 14, color: '#111827' },
  filterChips: { flexDirection: 'row', gap: 6, paddingRight: 24 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  summaryBlock: { marginHorizontal: 24, marginTop: 12, gap: 6 },
  summaryStrip: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8,
  },
  summaryLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
  summaryTitle: { color: '#111827', flexShrink: 1 },
  summaryPct: { color: '#006E2D', fontFamily: FONT.semibold },
  summaryHint: { paddingHorizontal: 4 },
  dayStatusGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
    marginHorizontal: 24, marginTop: 8,
  },
  dayStatusCard: {
    flexBasis: '48%', flexGrow: 1,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10, gap: 2,
  },
  dayStatusLabel: { color: '#475569' },
  dayStatusValue: { color: '#111827' },
  dayStatusTotal: { color: '#94A3B8', fontSize: 12 },
  list: { paddingHorizontal: 24, paddingTop: 12, gap: 8 },
  stateCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16 },
  stateText: { flex: 1 },
  retryBtn: {
    borderRadius: 9999, backgroundColor: '#F1F5F9',
    borderWidth: 1, borderColor: '#E2E8F0',
    paddingHorizontal: 12, paddingVertical: 4, flexShrink: 0,
  },
  emptyCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: 16, borderStyle: 'dashed',
  },
  docCard: { gap: 8, borderRadius: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  cardTitle: { flex: 1, minWidth: 0, gap: 2 },
  compactBadge: { paddingHorizontal: 8, paddingVertical: 4, gap: 4, flexShrink: 0 },
  cardMeta: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  cardBottom: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0',
  },
  amountValue: { color: '#006E2D', fontFamily: FONT.semibold },
  cardBottomRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chevronBtn: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: '#111827',
    justifyContent: 'center', alignItems: 'center',
  },
});

export default OrdersScreen;
