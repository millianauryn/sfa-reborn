import React, { useState } from 'react';
import {
  View, ScrollView, Alert, StyleSheet, TouchableOpacity, TextInput, RefreshControl, ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useOfflineStore } from '../../stores';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon, CheckIcon } from '../../components/Icons';
import { enqueue } from '../../services/offlineQueue';
import { formatDate, formatShortTime } from '../../utils/formatters';

interface OutletsResponse { outlets: Array<{ id: number; name: string }> }
interface BrandsResponse { brands: Array<{ id: number; name: string }> }
interface StockRow {
  id: number; outletId: number; productId: number; productName: string | null;
  qty: number; updatedAt: string;
}

export function OutletStockScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { isOnline } = useOffline();
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);

  const [outletId, setOutletId] = useState<number | null>(null);
  const [productId, setProductId] = useState<number | null>(null);
  const [qty, setQty] = useState('');
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { data: outletsData } = useQuery({
    queryKey: ['outlets'],
    queryFn: () => api.get<OutletsResponse>('/outlets'),
    staleTime: 600_000,
  });
  const { data: master } = useQuery({
    queryKey: ['master-data'],
    queryFn: () => api.get<BrandsResponse>('/master-data'),
    staleTime: 600_000,
  });
  const outlets = outletsData?.outlets ?? [];
  const brands = master?.brands ?? [];
  const activeOutletId = outletId ?? outlets[0]?.id ?? null;

  const { data: stocksData, refetch, isLoading, isError } = useQuery<{ stocks: StockRow[] }>({
    queryKey: ['outlet-stocks', activeOutletId],
    queryFn: () => api.get(`/outlet-stocks?outlet_id=${activeOutletId}`),
    enabled: activeOutletId != null,
  });

  const save = async () => {
    const parsed = Number(qty.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(parsed)) return Alert.alert('Validasi', 'Qty wajib diisi.');
    if (productId == null || activeOutletId == null) return Alert.alert('Validasi', 'Pilih outlet dan produk.');
    const payload = {
      outletId: activeOutletId,
      productId,
      productName: brands.find((b) => b.id === productId)?.name ?? null,
      qty: parsed,
    };
    setSaving(true);
    try {
      if (isOnline) {
        await api.put('/outlet-stocks', payload);
        Alert.alert('Tersimpan', 'Stock outlet diperbarui.');
      } else {
        await enqueue({ entity: 'outlet_stock', operation: 'create', payload, label: `Stock ${payload.productName ?? ''} • ${parsed}` });
        incrementPendingSync();
        Alert.alert('Tersimpan Offline', 'Stock masuk antrian sync.');
      }
      setQty('');
      queryClient.invalidateQueries({ queryKey: ['outlet-stocks', activeOutletId] });
    } catch (e) {
      Alert.alert('Gagal', e instanceof Error ? e.message : 'Stock tidak dapat disimpan');
    } finally {
      setSaving(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const records = stocksData?.stocks ?? [];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <HeadlineMd numberOfLines={1}>Outlet Stock</HeadlineMd>
          <BodySm numberOfLines={1}>Stock opname rak/gudang outlet</BodySm>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        keyboardShouldPersistTaps="handled"
      >
        <Card variant="outlined" padding="lg" style={styles.formCard}>
          <View style={styles.fieldGroup}>
            <LabelSm>Outlet</LabelSm>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {outlets.map((o) => {
                const active = activeOutletId === o.id;
                return (
                  <TouchableOpacity
                    key={o.id}
                    onPress={() => setOutletId(o.id)}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <LabelSm numberOfLines={1} style={active ? styles.chipTextActive : styles.chipTextInactive}>
                      {o.name}
                    </LabelSm>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.fieldGroup}>
            <LabelSm>Produk</LabelSm>
            <View style={styles.chipWrap}>
              {brands.map((b) => {
                const active = productId === b.id;
                return (
                  <TouchableOpacity
                    key={b.id}
                    onPress={() => setProductId((prev) => (prev === b.id ? null : b.id))}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <LabelSm style={active ? styles.chipTextActive : styles.chipTextInactive}>{b.name}</LabelSm>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <LabelSm>Qty</LabelSm>
            <TextInput
              style={styles.input}
              value={qty}
              onChangeText={setQty}
              keyboardType="numeric"
              placeholder="0"
              placeholderTextColor="#94A3B8"
            />
          </View>

          <TouchableOpacity
            style={[styles.cta, saving && styles.ctaDisabled]}
            onPress={save}
            disabled={saving}
            activeOpacity={0.9}
            accessibilityRole="button"
          >
            <View style={styles.ctaLabelWrap}>
              {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
              <Label style={styles.ctaLabel}>{saving ? 'Menyimpan...' : 'Simpan Stock Opname'}</Label>
            </View>
            <View style={styles.ctaIcon}>
              <CheckIcon size={20} color="#111827" />
            </View>
          </TouchableOpacity>
        </Card>

        <View style={styles.sectionHeader}>
          <Title>Stock Tersimpan</Title>
          <Mono style={styles.sectionCount}>{records.length} Catatan</Mono>
        </View>

        {isLoading ? (
          <Card variant="outlined" style={styles.stateCard}>
            <View style={styles.stateRow}>
              <ActivityIndicator size="small" color="#D97706" />
              <BodySm>Memuat daftar stock opname...</BodySm>
            </View>
          </Card>
        ) : null}

        {isError ? (
          <Card variant="outlined" style={[styles.stateCard, styles.stateErrorCard]}>
            <View style={styles.stateErrorRow}>
              <BodySm style={styles.stateErrorText}>Gagal memuat data stock outlet.</BodySm>
              <TouchableOpacity style={styles.retryPill} onPress={() => refetch()} accessibilityRole="button">
                <LabelSm style={styles.retryText}>Coba Lagi</LabelSm>
              </TouchableOpacity>
            </View>
          </Card>
        ) : null}

        {!isLoading && !isError && records.length === 0 ? (
          <View style={styles.emptyCard}>
            <Title>Belum ada catatan opname</Title>
            <BodySm style={styles.emptyBody}>Simpan hasil hitung stok rak atau gudang outlet di atas.</BodySm>
          </View>
        ) : null}

        {records.map((s) => (
          <Card key={s.id} variant="outlined" style={styles.stockCard}>
            <View style={styles.stockRow}>
              <View style={styles.stockLeft}>
                <View style={styles.stockTitleRow}>
                  <View style={[styles.stockDot, { backgroundColor: s.qty === 0 ? '#D97706' : '#16A34A' }]} />
                  <Title numberOfLines={1} style={styles.stockTitle}>
                    {s.productName ?? `Produk #${s.productId}`}
                  </Title>
                </View>
                <View style={styles.stockMetaRow}>
                  <Mono style={styles.qtyText}>qty {s.qty}</Mono>
                  <StatusBadge
                    status={s.qty === 0 ? 'error' : 'success'}
                    label={s.qty === 0 ? 'Kosong' : 'Tersedia'}
                    style={styles.stockBadge}
                  />
                </View>
              </View>
              <View style={styles.stockRight}>
                <Mono style={styles.stockTime}>{formatShortTime(s.updatedAt)}</Mono>
                <Mono style={styles.stockDate}>{formatDate(s.updatedAt)}</Mono>
              </View>
            </View>
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, backgroundColor: '#F8FAFC',
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center',
  },
  headerTitle: { flex: 1, minWidth: 0, gap: 2 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32, gap: 12 },
  formCard: { borderRadius: 20, gap: 12 },
  fieldGroup: { gap: 4 },
  chipRow: { gap: 4, paddingBottom: 2 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  chip: {
    borderRadius: 999, borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC', paddingHorizontal: 12, paddingVertical: 6,
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  chipTextActive: { color: '#FFFFFF' },
  chipTextInactive: { color: '#475569' },
  input: {
    fontFamily: FONT.medium, fontSize: 14, color: '#111827',
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8,
  },
  cta: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#111827', borderRadius: 999, paddingLeft: 16, paddingRight: 6,
    paddingVertical: 6, minHeight: 48,
  },
  ctaDisabled: { opacity: 0.75 },
  ctaLabelWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingLeft: 8 },
  ctaLabel: { color: '#FFFFFF' },
  ctaIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#84CC16', alignItems: 'center', justifyContent: 'center' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  sectionCount: { color: '#475569' },
  stateCard: { borderRadius: 20 },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stateErrorCard: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#DC26264D' },
  stateErrorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stateErrorText: { color: '#991B1B', flex: 1 },
  retryPill: { backgroundColor: '#111827', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  retryText: { color: '#FFFFFF' },
  emptyCard: {
    alignItems: 'center', gap: 4, padding: 24, borderRadius: 20,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  emptyBody: { textAlign: 'center' },
  stockCard: { borderRadius: 20 },
  stockRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stockLeft: { flex: 1, minWidth: 0, gap: 4 },
  stockTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stockDot: { width: 8, height: 8, borderRadius: 4 },
  stockTitle: { flexShrink: 1 },
  stockMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  qtyText: { color: '#111827' },
  stockBadge: { paddingHorizontal: 8, paddingVertical: 2, gap: 4 },
  stockRight: { alignItems: 'flex-end', gap: 2 },
  stockTime: { color: '#475569' },
  stockDate: { color: '#94A3B8' },
});

export default OutletStockScreen;
