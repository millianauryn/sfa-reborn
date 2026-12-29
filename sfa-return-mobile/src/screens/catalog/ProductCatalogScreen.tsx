import React, { useMemo, useState } from 'react';
import {
  View, TextInput, ScrollView, FlatList, StyleSheet, RefreshControl, TouchableOpacity,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, LabelSm, Mono, FONT } from '../../components/Typography';
import { SearchIcon, BackIcon, PromoIcon, ForwardIcon } from '../../components/Icons';
import { formatCurrency } from '../../utils/formatters';

interface Brand {
  id: number;
  principalId: number;
  name: string;
  priceKarton: number | null;
  priceBox: number | null;
  pricePcs: number | null;
  promo: string | null;
  isActive: number;
}
interface MasterDataResponse {
  brands: Brand[];
  principals: Array<{ id: number; name: string }>;
}

export function ProductCatalogScreen() {
  const navigation = useNavigation<any>();
  const [search, setSearch] = useState('');
  const [principalFilter, setPrincipalFilter] = useState<number | 'all'>('all');
  const [refreshing, setRefreshing] = useState(false);

  const { data, refetch } = useQuery({
    queryKey: ['master-data'],
    queryFn: () => api.get<MasterDataResponse>('/master-data'),
    staleTime: 600_000,
  });

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const principalNames = new Map((data?.principals ?? []).map((p) => [p.id, p.name]));

  const brands = useMemo(() => {
    const all = data?.brands ?? [];
    const q = search.trim().toLowerCase();
    return all
      .filter((b) => b.isActive === 1)
      .filter((b) => principalFilter === 'all' || b.principalId === principalFilter)
      .filter((b) => !q || b.name.toLowerCase().includes(q)
        || (principalNames.get(b.principalId) ?? '').toLowerCase().includes(q));
  }, [data, search, principalFilter]);

  const activeCount = (data?.brands ?? []).filter((b) => b.isActive === 1).length;

  // Header (app bar + search + principal pills) lives above the virtualized
  // list; only visible cards are mounted, so 15k products stay scrollable on
  // low-RAM devices instead of rendering every card at once.
  const header = (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} accessibilityLabel="Kembali">
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <HeadlineMd style={styles.headerTitle} numberOfLines={1}>Product Catalog</HeadlineMd>
      </View>

      <View style={styles.searchBox}>
        <SearchIcon size={20} color="#475569" />
        <TextInput
          style={styles.searchInput}
          placeholder="Cari nama produk atau principal..."
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
        <TouchableOpacity
          onPress={() => setPrincipalFilter('all')}
          style={[styles.pill, principalFilter === 'all' && styles.pillActive]}
          accessibilityRole="tab"
          accessibilityState={{ selected: principalFilter === 'all' }}
        >
          <LabelSm style={{ color: principalFilter === 'all' ? '#FFFFFF' : '#475569' }}>
            Semua ({activeCount})
          </LabelSm>
        </TouchableOpacity>
        {(data?.principals ?? []).map((p) => (
          <TouchableOpacity
            key={p.id}
            onPress={() => setPrincipalFilter(p.id)}
            style={[styles.pill, principalFilter === p.id && styles.pillActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: principalFilter === p.id }}
          >
            <LabelSm style={{ color: principalFilter === p.id ? '#FFFFFF' : '#475569' }}>
              {p.name}
            </LabelSm>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        style={styles.scroll}
        data={brands}
        keyExtractor={(b) => String(b.id)}
        ListHeaderComponent={header}
        renderItem={({ item: b }) => (
          <Card variant="outlined" padding="lg" style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.cardTitle}>
                <Mono numberOfLines={1}>
                  SKU-{b.id} • {principalNames.get(b.principalId) ?? `principal #${b.principalId}`}
                </Mono>
                <Title numberOfLines={1}>{b.name}</Title>
              </View>
              <StatusBadge status="success" label="Aktif" style={styles.activeBadge} />
            </View>

            {b.promo ? (
              <View style={styles.promoPill}>
                <PromoIcon size={14} color="#111827" />
                <LabelSm style={styles.promoText} numberOfLines={2}>{b.promo}</LabelSm>
              </View>
            ) : null}

            <View style={styles.priceGrid}>
              {([['KARTON', b.priceKarton], ['BOX', b.priceBox], ['PCS', b.pricePcs]] as const).map(([unit, price]) => (
                <View key={unit} style={styles.priceCell}>
                  <LabelSm style={styles.priceLabel}>{unit}</LabelSm>
                  <Mono style={styles.priceValue}>{formatCurrency(price)}</Mono>
                </View>
              ))}
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <Card variant="outlined" padding="lg">
            <BodySm>Tidak ada produk yang cocok.</BodySm>
          </Card>
        }
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
        removeClippedSubviews
      />

      {/* Bottom action */}
      <View style={styles.footer}>
        <Button
          variant="primary"
          fullWidth
          onPress={() => navigation.navigate('OrderEntry')}
          icon={<ForwardIcon size={20} color="#111827" />}
          iconPosition="right"
        >
          Terapkan ke Order Outlet
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { flex: 1 },
  header: {
    paddingHorizontal: 24, paddingTop: 16, paddingBottom: 12, gap: 12,
    borderBottomWidth: 1, borderBottomColor: '#E2E8F0',
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    justifyContent: 'center', alignItems: 'center',
  },
  headerTitle: { flex: 1, minWidth: 0 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 44,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 8, paddingHorizontal: 12,
  },
  searchInput: { flex: 1, fontFamily: FONT.regular, fontSize: 14, color: '#111827', paddingVertical: 0 },
  pillRow: { gap: 4, paddingBottom: 2 },
  pill: {
    borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  pillActive: { backgroundColor: '#111827', borderColor: '#111827' },
  listContent: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24, gap: 12 },
  card: { gap: 8 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  cardTitle: { flex: 1, minWidth: 0, gap: 2 },
  activeBadge: { paddingHorizontal: 8, paddingVertical: 2, gap: 4, flexShrink: 0 },
  promoPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    borderRadius: 9999, backgroundColor: '#84CC16', paddingHorizontal: 12, paddingVertical: 4,
  },
  promoText: { color: '#111827', flexShrink: 1 },
  priceGrid: { flexDirection: 'row', gap: 4, paddingTop: 4 },
  priceCell: {
    flex: 1, backgroundColor: '#F8FAFC', borderRadius: 8, borderWidth: 1,
    borderColor: '#E2E8F0', padding: 8, gap: 2,
  },
  priceLabel: { color: '#475569' },
  priceValue: { fontFamily: FONT.semibold, fontSize: 13, color: '#111827' },
  footer: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 24, backgroundColor: '#F8FAFC' },
});

export default ProductCatalogScreen;
