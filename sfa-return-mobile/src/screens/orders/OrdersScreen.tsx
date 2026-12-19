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

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <HeadlineMd>Riwayat Order</HeadlineMd>
        <BodySm>Dokumen incentive salesman (docKind: sales).</BodySm>
      </View>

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
                {f === 'all' ? 'Semua' : f}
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
              <Mono>Periode: {d.period ?? '-'}</Mono>
              <Mono>Wilayah: {d.wilayah ?? '-'}</Mono>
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
