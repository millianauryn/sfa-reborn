import React, { useMemo, useState } from 'react';
import {
  View, Text, TextInput, ScrollView, TouchableOpacity, RefreshControl, StyleSheet,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, Label, Mono, FONT } from '../../components/Typography';
import { SearchIcon, FileIcon, ChevronRightIcon } from '../../components/Icons';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface DocumentsResponse { documents: any[]; total: number }
type KindFilter = 'all' | 'sales' | 'spv';

export function DocumentsScreen() {
  const navigation = useNavigation<any>();
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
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
      if (kindFilter !== 'all' && d.docKind !== kindFilter) return false;
      if (!q) return true;
      return [d.salesman, d.product, d.period, d.wilayah, d.divisi]
        .some((v: any) => v?.toLowerCase?.().includes(q));
    });
  }, [data, search, kindFilter]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <HeadlineMd>Dokumen</HeadlineMd>
        <BodySm>{documents.length} dokumen • Draft dan Final</BodySm>
      </View>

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
          {(['all', 'sales', 'spv'] as KindFilter[]).map((f) => (
            <View key={f} style={[styles.chip, kindFilter === f && styles.chipActive]}>
              <TouchableOpacity onPress={() => setKindFilter(f)}>
                <Label style={{ color: kindFilter === f ? '#FFFFFF' : '#475569', fontSize: 12 }}>
                  {f === 'all' ? 'Semua' : f.toUpperCase()}
                </Label>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      </View>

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
            onPress={() => navigation.navigate('DocumentDetail', { id: d.id })}
          >
            <View style={styles.cardTop}>
              <View style={styles.cardTitle}>
                <FileIcon size={18} color="#1E40AF" />
                <Title numberOfLines={1}>
                  DOC-{String(d.id).padStart(4, '0')} • {d.salesman ?? 'Tanpa salesman'}
                </Title>
              </View>
              <ChevronRightIcon size={16} color="#94A3B8" />
            </View>
            <View style={styles.cardBadges}>
              <StatusBadge status={d.status === 'Final' ? 'success' : 'warning'} label={d.status} />
              <StatusBadge status="info" label={String(d.docKind ?? 'sales').toUpperCase()} />
              <Mono>{formatCurrency(d.insentifTotal ?? 0)}</Mono>
            </View>
            <Mono style={styles.cardMeta}>
              Periode {d.period ?? '-'} • Diubah {formatDate(d.updatedAt)}
            </Mono>
          </Card>
        ))}
      </ScrollView>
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
  scrollContent: { paddingBottom: 32 },
  emptyCard: { marginHorizontal: 24, marginBottom: 12 },
  docCard: { marginHorizontal: 24, marginBottom: 12, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  cardBadges: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  cardMeta: { color: '#475569' },
});

export default DocumentsScreen;
