import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, ScrollView, RefreshControl, StyleSheet, TouchableOpacity } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { SearchIcon, BuildingIcon, UsersIcon, FileIcon, PackageIcon } from '../../components/Icons';
import { formatDate } from '../../utils/formatters';

interface MasterDataResponse {
  divisions: Array<{ id: number; name: string; code: string | null }>;
  principals: Array<{ id: number; name: string; code: string | null }>;
  brands: Array<{ id: number; name: string; principalId: number }>;
  regions: Array<{ id: number; name: string }>;
  branches: Array<{ id: number; name: string; city: string | null; code: string | null }>;
}
interface PositionsResponse { positions: Array<{ id: number; name: string; positionType: string; salesCode?: string }> }
interface CriteriaResponse { criteria: Array<{ id: number; label: string; targetUnit: string | null; sortOrder: number }> }

type Section = 'branches' | 'divisions' | 'principals' | 'brands' | 'positions' | 'criteria';

export function MasterDataScreen() {
  const [search, setSearch] = useState('');
  const [section, setSection] = useState<Section>('branches');
  const [refreshing, setRefreshing] = useState(false);

  const { data: master, refetch, dataUpdatedAt } = useQuery({
    queryKey: ['master-data'],
    queryFn: () => api.get<MasterDataResponse>('/master-data'),
    staleTime: 600_000,
  });
  const { data: positionsData, refetch: refetchPositions } = useQuery({
    queryKey: ['positions'],
    queryFn: () => api.get<PositionsResponse>('/positions'),
    staleTime: 600_000,
  });
  const { data: criteriaData, refetch: refetchCriteria } = useQuery({
    queryKey: ['criteria-definitions'],
    queryFn: () => api.get<CriteriaResponse>('/criteria-definitions'),
    staleTime: 600_000,
  });

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([refetch(), refetchPositions(), refetchCriteria()]);
    setRefreshing(false);
  };

  const q = search.trim().toLowerCase();
  const matches = (s: string | null | undefined) => !q || s?.toLowerCase?.().includes(q);

  const sections: Array<{ key: Section; label: string; icon: React.ReactNode }> = [
    { key: 'branches', label: 'Cabang', icon: <BuildingIcon size={16} color="#111827" /> },
    { key: 'divisions', label: 'Divisi', icon: <PackageIcon size={16} color="#111827" /> },
    { key: 'principals', label: 'Principal', icon: <FileIcon size={16} color="#111827" /> },
    { key: 'brands', label: 'Brand', icon: <FileIcon size={16} color="#111827" /> },
    { key: 'positions', label: 'Posisi', icon: <UsersIcon size={16} color="#111827" /> },
    { key: 'criteria', label: 'Kriteria', icon: <FileIcon size={16} color="#111827" /> },
  ];
  const counts: Record<Section, number> = {
    branches: master?.branches?.length ?? 0,
    divisions: master?.divisions?.length ?? 0,
    principals: master?.principals?.length ?? 0,
    brands: master?.brands?.length ?? 0,
    positions: positionsData?.positions?.length ?? 0,
    criteria: criteriaData?.criteria?.length ?? 0,
  };

  const rows: Array<{ id: string; title: string; subtitle: string; badge?: string }> = useMemo(() => {
    switch (section) {
      case 'branches':
        return (master?.branches ?? []).filter((b) => matches(b.name) || matches(b.city))
          .map((b) => ({ id: `b-${b.id}`, title: b.name, subtitle: `${b.city ?? '-'} • ${b.code ?? '-'}` }));
      case 'divisions':
        return (master?.divisions ?? []).filter((d) => matches(d.name))
          .map((d) => ({ id: `d-${d.id}`, title: d.name, subtitle: d.code ?? '-' }));
      case 'principals':
        return (master?.principals ?? []).filter((p) => matches(p.name))
          .map((p) => ({ id: `p-${p.id}`, title: p.name, subtitle: p.code ?? '-' }));
      case 'brands':
        return (master?.brands ?? []).filter((b) => matches(b.name))
          .map((b) => ({ id: `br-${b.id}`, title: b.name, subtitle: `Principal #${b.principalId}` }));
      case 'positions':
        return (positionsData?.positions ?? []).filter((p) => matches(p.name))
          .map((p) => ({ id: `pos-${p.id}`, title: p.name, subtitle: p.salesCode ?? '-', badge: p.positionType }));
      case 'criteria':
        return (criteriaData?.criteria ?? []).filter((c) => matches(c.label))
          .map((c) => ({ id: `c-${c.id}`, title: c.label, subtitle: c.targetUnit ?? '-' }));
    }
  }, [section, master, positionsData, criteriaData, search]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <HeadlineMd>Master Data</HeadlineMd>
        <BodySm>
          Offline Cache • {dataUpdatedAt ? formatDate(new Date(dataUpdatedAt)) : '-'}
        </BodySm>
      </View>

      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <SearchIcon size={16} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari…"
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />
        </View>
      </View>

      {/* Section chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
        {sections.map((s) => (
          <View key={s.key} style={[styles.chip, section === s.key && styles.chipActive]}>
            <Text
              onPress={() => setSection(s.key)}
              style={[styles.chipText, section === s.key && styles.chipTextActive]}
            >
              {s.label} ({counts[s.key]})
            </Text>
          </View>
        ))}
      </ScrollView>

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {rows?.length === 0 && (
          <Card variant="outlined" style={styles.emptyCard}>
            <BodySm>Tidak ada data yang cocok.</BodySm>
          </Card>
        )}
        {rows?.map((r) => (
          <Card key={r.id} variant="outlined" style={styles.rowCard} padding="sm">
            <View style={styles.rowBetween}>
              <View style={styles.rowTitle}>
                <Body numberOfLines={1}>{r.title}</Body>
                {r.badge && <StatusBadge status="info" label={r.badge} />}
              </View>
              <Mono>{r.subtitle}</Mono>
            </View>
          </Card>
        ))}
      </ScrollView>

      <TouchableOpacity style={styles.syncBtn} onPress={onRefresh} disabled={refreshing}>
        <Mono style={{ color: '#FFFFFF' }}>{refreshing ? 'Menyinkronkan...' : 'Sinkronisasi Ulang Master Data'}</Mono>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8, gap: 4 },
  searchWrap: { paddingHorizontal: 24, marginBottom: 10 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 14, paddingHorizontal: 14, height: 42,
  },
  searchInput: { fontFamily: FONT.regular, flex: 1, fontSize: 14, color: '#111827' },
  chipsScroll: { paddingHorizontal: 24, marginBottom: 12 },
  chip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    marginRight: 8,
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  scrollContent: { paddingBottom: 32 },
  emptyCard: { marginHorizontal: 24, marginBottom: 12 },
  rowCard: { marginHorizontal: 24, marginBottom: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  syncBtn: {
    marginHorizontal: 24, marginTop: 8, marginBottom: 16, height: 48,
    borderRadius: 9999, backgroundColor: '#111827',
    alignItems: 'center', justifyContent: 'center',
  },
});

export default MasterDataScreen;
