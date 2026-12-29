import React, { useMemo, useState } from 'react';
import {
  View, TextInput, ScrollView, TouchableOpacity, RefreshControl, StyleSheet, ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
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
  updatedAt: string;
}
interface DocumentsResponse { documents: OrderDocument[]; total: number }
interface ReturnRow {
  id: number; salesman?: string | null; outletName: string | null; product: string | null;
  reason: string; amount: number; note: string | null; createdAt: string;
}
interface ReturnsResponse { returns: ReturnRow[]; total: number }
type StatusFilter = 'all' | 'Draft' | 'Final' | 'Retur';
type ListEntry =
  | { kind: 'order'; doc: OrderDocument; at: string }
  | { kind: 'return'; ret: ReturnRow; at: string };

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

  // Orders + returns in one newest-first list. Returns ride along under
  // "Semua" and have their own "Retur" filter; Draft/Final filters hide them.
  const entries = useMemo<ListEntry[]>(() => {
    const q = search.trim().toLowerCase();
    const matchReturn = (r: ReturnRow) => !q
      || [r.outletName, r.product, r.reason, r.note].some((v) => v?.toLowerCase().includes(q));
    const orderEntries: ListEntry[] = documents.map((doc) => ({ kind: 'order' as const, doc, at: doc.updatedAt }));
    const returnEntries: ListEntry[] = (statusFilter === 'all' || statusFilter === 'Retur')
      ? ownReturns.filter(matchReturn).map((ret) => ({ kind: 'return' as const, ret, at: ret.createdAt }))
      : [];
    const ordersOnly = statusFilter === 'Retur' ? [] : orderEntries;
    return [...ordersOnly, ...returnEntries].sort((a, b) => +new Date(b.at) - +new Date(a.at));
  }, [documents, ownReturns, statusFilter, search]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([refetch(), refetchDayStatus(), refetchReturns()]);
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
    { key: 'all', label: `Semua (${draftCount + finalCount + returnCount})` },
    { key: 'Draft', label: `Draft (${draftCount})`, dot: '#D97706' },
    { key: 'Final', label: `Final (${finalCount})`, dot: '#16A34A' },
    { key: 'Retur', label: `Retur (${returnCount})`, dot: '#DC2626' },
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

          {entries.map((entry) => entry.kind === 'return' ? (() => {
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
