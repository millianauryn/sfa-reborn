import React, { useMemo, useState } from 'react';
import {
  View, Text, TextInput, ScrollView, TouchableOpacity, RefreshControl, StyleSheet,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, Mono, FONT } from '../../components/Typography';
import { SearchIcon, ChevronRightIcon, PackageIcon } from '../../components/Icons';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface DocumentsResponse { documents: any[]; total: number }
type StatusFilter = 'all' | 'Draft' | 'Final';

export function OrdersScreen() {
  const navigation = useNavigation<any>();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [refreshing, setRefreshing] = useState(false);

  const { data, refetch } = useQuery({
    queryKey: ['documents'],
    queryFn: () => api.get<DocumentsResponse>('/documents?limit=500'),
    staleTime: 60_000,
  });

  const documents = useMemo(() => {
    const all = data?.documents ?? [];
    const q = search.trim().toLowerCase();
    return all.filter((d: any) => {
      if (d.docKind !== 'sales') return false;
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (!q) return true;
      return [d.salesman, d.product, d.period, d.wilayah]
        .some((v: any) => v?.toLowerCase?.().includes(q));
    });
  }, [data, search, statusFilter]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  // Today's performance for the hero card (real numbers from the documents).
  const todayStr = new Date().toDateString();
  const todayDocs = (data?.documents ?? []).filter(
    (d: any) => d.docKind === 'sales' && new Date(d.updatedAt).toDateString() === todayStr,
  );
  const todayValue = todayDocs.reduce((s: number, d: any) => s + (d.insentifTotal ?? 0), 0);
  const todayFinal = todayDocs.filter((d: any) => d.status === 'Final').length;
  const finalPct = todayDocs.length > 0 ? (todayFinal / todayDocs.length) * 100 : 0;
  const draftCount = (data?.documents ?? []).filter((d: any) => d.docKind === 'sales' && d.status === 'Draft').length;
  const finalCount = (data?.documents ?? []).filter((d: any) => d.docKind === 'sales' && d.status === 'Final').length;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <HeadlineMd>Riwayat Order</HeadlineMd>
        <BodySm>Dokumen incentive salesman (docKind: sales).</BodySm>
      </View>

      {/* Performance hero */}
      <Card variant="outlined" style={styles.heroCard}>
        <View style={styles.heroHeader}>
          <Title>Performa Hari Ini</Title>
          <Mono style={styles.datePill}>
            {new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
          </Mono>
        </View>
        <View style={styles.heroHeader}>
          <StatusBadge status={draftCount > 0 ? 'warning' : 'success'} label={draftCount > 0 ? `${draftCount} Draft` : 'All Synced'} />
          <Mono style={{ color: '#475569' }}>{finalPct.toFixed(0)}% Target Harian</Mono>
        </View>
        <View style={styles.heroMetrics}>
          <View style={styles.metric}>
            <Label style={{ color: '#475569' }}>Total Omzet</Label>
            <Title style={{ color: '#111827' }}>{formatCurrency(todayValue)}</Title>
          </View>
          <View style={[styles.metric, styles.metricDivider]}>
            <Label style={{ color: '#475569' }}>Dokumen</Label>
            <Title style={{ color: '#111827' }}>{todayDocs.length}</Title>
          </View>
          <View style={[styles.metric, styles.metricDivider]}>
            <Label style={{ color: '#475569' }}>Final</Label>
            <Title style={{ color: '#111827' }}>{todayFinal}</Title>
          </View>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.min(finalPct, 100)}%` }]} />
        </View>
      </Card>

      {/* Search + filter */}
      <View style={styles.filterRow}>
        <View style={styles.searchBox}>
          <SearchIcon size={16} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari salesman, periode, wilayah…"
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />
        </View>
        <View style={styles.filterChips}>
          {(['all', 'Draft', 'Final'] as StatusFilter[]).map((f) => (
            <TouchableOpacity
              key={f}
              onPress={() => setStatusFilter(f)}
              style={[styles.chip, statusFilter === f && styles.chipActive]}
            >
              <Label style={{ color: statusFilter === f ? '#FFFFFF' : '#475569', fontSize: 12 }}>
                {f === 'all' ? `Semua (${draftCount + finalCount})` : f === 'Draft' ? `Draft (${draftCount})` : `Final (${finalCount})`}
              </Label>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* List */}
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {documents.length === 0 && (
          <Card variant="outlined" style={styles.emptyCard}>
            <BodySm>Tidak ada dokumen yang cocok.</BodySm>
          </Card>
        )}
        {documents.map((d: any) => (
          <Card
            key={d.id}
            variant="interactive"
            style={styles.docCard}
            onPress={() => navigation.navigate('OrderDetail', { id: d.id })}
          >
            <View style={styles.cardTop}>
              <View style={styles.cardTitle}>
                <PackageIcon size={18} color="#1E40AF" />
                <Title numberOfLines={1}>{d.salesman ?? 'Tanpa salesman'}</Title>
              </View>
              <StatusBadge status={d.status === 'Final' ? 'success' : 'warning'} label={d.status} />
            </View>
            <View style={styles.cardMeta}>
              <Mono>DOC-{String(d.id).padStart(4, '0')} • {d.period ?? '-'}</Mono>
              <Mono>Wilayah: {d.wilayah ?? '-'}</Mono>
              {d.product ? <BodySm numberOfLines={1}>{d.product}</BodySm> : null}
            </View>
            <View style={styles.cardBottom}>
              <Mono style={styles.incentive}>{formatCurrency(d.insentifTotal ?? 0)}</Mono>
              <View style={styles.cardBottomRight}>
                <Mono>{formatDate(d.updatedAt)}</Mono>
                <ChevronRightIcon size={16} color="#94A3B8" />
              </View>
            </View>
          </Card>
        ))}
      </ScrollView>

      {/* Create */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => navigation.navigate('OrderEntry')}
      >
        <Title style={{ color: '#FFFFFF' }}>+ Dokumen</Title>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8, gap: 4 },
  filterRow: { paddingHorizontal: 24, gap: 10, marginBottom: 12 },
  heroCard: { marginHorizontal: 24, marginBottom: 12, gap: 10 },
  heroHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  datePill: {
    borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC', paddingHorizontal: 8, paddingVertical: 2, color: '#475569',
  },
  heroMetrics: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  metric: { flex: 1, minWidth: 0, gap: 2 },
  metricDivider: { borderLeftWidth: 1, borderLeftColor: '#E2E8F0', paddingLeft: 8 },
  progressTrack: { width: '100%', height: 8, borderRadius: 4, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: '#84CC16' },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 14, paddingHorizontal: 14, height: 42,
  },
  searchInput: { fontFamily: FONT.regular, flex: 1, fontSize: 14, color: '#111827' },
  filterChips: { flexDirection: 'row', gap: 8 },
  chip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 6,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  scrollContent: { paddingBottom: 96 },
  emptyCard: { marginHorizontal: 24, marginBottom: 12 },
  docCard: { marginHorizontal: 24, marginBottom: 12, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  cardMeta: { flexDirection: 'row', gap: 16 },
  cardBottom: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0',
  },
  incentive: { color: '#16A34A' },
  cardBottomRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  fab: {
    position: 'absolute', right: 24, bottom: 32,
    backgroundColor: '#111827', borderRadius: 9999,
    paddingHorizontal: 24, paddingVertical: 14,
    shadowColor: '#111827', shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25, shadowRadius: 20, elevation: 10,
  },
});

export default OrdersScreen;
