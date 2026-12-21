import React, { useMemo, useState } from 'react';
import {
  View, Text, TextInput, ScrollView, StyleSheet, RefreshControl, TouchableOpacity,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { SearchIcon, PackageIcon, BackIcon, PromoIcon } from '../../components/Icons';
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

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
      showsVerticalScrollIndicator={false}
    >
      {/* Top bar */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <View style={styles.topTitle}>
          <HeadlineMd>Katalog Produk</HeadlineMd>
          <BodySm>Harga multi-unit Karton / Box / PCS dan promo</BodySm>
        </View>
      </View>

      {/* Search */}
      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <SearchIcon size={16} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari produk atau principal…"
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />
        </View>
      </View>

      {/* Principal filter pills */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillScroll}>
        {([{ id: 'all' as const, name: 'Semua' }, ...(data?.principals ?? [])]).map((p) => (
          <TouchableOpacity
            key={String(p.id)}
            onPress={() => setPrincipalFilter(p.id)}
            style={[styles.pill, principalFilter === p.id && styles.pillActive]}
          >
            <LabelSm style={{ color: principalFilter === p.id ? '#FFFFFF' : '#475569' }}>{p.name}</LabelSm>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Catalog cards */}
      {brands.map((b) => (
        <Card key={b.id} variant="outlined" style={styles.card}>
          <View style={styles.brandHeader}>
            <View style={styles.brandIcon}>
              <PackageIcon size={20} color="#1E40AF" />
            </View>
            <View style={styles.brandTitle}>
              <Title>{b.name}</Title>
              <Mono>SKU-{b.id} • {principalNames.get(b.principalId) ?? `principal #${b.principalId}`}</Mono>
            </View>
            {b.promo ? (
              <View style={styles.promoBadge}>
                <PromoIcon size={13} color="#84CC16" />
                <LabelSm style={{ color: '#111827' }}>PROMO</LabelSm>
              </View>
            ) : null}
          </View>

          {b.promo ? (
            <View style={styles.promoRow}>
              <StatusBadge status="success" label={b.promo} />
            </View>
          ) : null}

          {/* Multi-unit prices */}
          <View style={styles.priceGrid}>
            <View style={styles.priceCell}>
              <Label style={styles.priceLabel}>Karton</Label>
              <Title style={styles.priceValue}>{formatCurrency(b.priceKarton)}</Title>
            </View>
            <View style={styles.priceCell}>
              <Label style={styles.priceLabel}>Box</Label>
              <Title style={styles.priceValue}>{formatCurrency(b.priceBox)}</Title>
            </View>
            <View style={styles.priceCell}>
              <Label style={styles.priceLabel}>PCS</Label>
              <Title style={styles.priceValue}>{formatCurrency(b.pricePcs)}</Title>
            </View>
          </View>
        </Card>
      ))}

      {brands.length === 0 && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Tidak ada produk yang cocok.</BodySm>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  topBar: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    justifyContent: 'center', alignItems: 'center',
  },
  topTitle: { flex: 1, minWidth: 0, gap: 2 },
  searchWrap: { paddingHorizontal: 16, marginBottom: 12 },
  pillScroll: { paddingHorizontal: 16, marginBottom: 12 },
  pill: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 6, marginRight: 8,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  pillActive: { backgroundColor: '#111827', borderColor: '#111827' },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 14, paddingHorizontal: 14, height: 42,
  },
  searchInput: { fontFamily: FONT.regular, flex: 1, fontSize: 14, color: '#111827' },
  card: { marginHorizontal: 16, marginBottom: 12, gap: 12 },
  brandHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandIcon: {
    width: 40, height: 40, borderRadius: 10,
    backgroundColor: '#EFF6FF', justifyContent: 'center', alignItems: 'center',
  },
  brandTitle: { flex: 1, minWidth: 0, gap: 2 },
  promoBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderRadius: 9999, backgroundColor: '#F9FFE8', borderWidth: 1, borderColor: 'rgba(132,204,22,0.4)',
    paddingHorizontal: 8, paddingVertical: 3,
  },
  promoRow: { marginTop: -4 },
  priceGrid: { flexDirection: 'row', gap: 8 },
  priceCell: {
    flex: 1, backgroundColor: '#F1F5F9', borderRadius: 12,
    padding: 12, gap: 4, alignItems: 'center',
  },
  priceLabel: { color: '#475569', fontSize: 11 },
  priceValue: { fontSize: 15, lineHeight: 20, textAlign: 'center' },
});

export default ProductCatalogScreen;
