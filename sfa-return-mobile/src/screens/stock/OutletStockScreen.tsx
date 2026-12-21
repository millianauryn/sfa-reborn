import React, { useState } from 'react';
import {
  View, ScrollView, Alert, StyleSheet, TouchableOpacity, TextInput, RefreshControl,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useOfflineStore } from '../../stores';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { HeadlineMd, Title, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon, PackageIcon, CheckIcon } from '../../components/Icons';
import { enqueue } from '../../services/offlineQueue';
import { formatDate } from '../../utils/formatters';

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

  const { data: stocksData, refetch } = useQuery<{ stocks: StockRow[] }>({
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
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Stock tidak dapat disimpan');
    } finally {
      setSaving(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <View style={styles.topTitle}>
          <HeadlineMd>Stock Outlet</HeadlineMd>
          <BodySm>Stock opname saat kunjungan</BodySm>
        </View>
      </View>

      <Card variant="outlined" style={styles.card}>
        <View style={styles.labelRow}>
          <PackageIcon size={18} color="#1E40AF" />
          <Title>Input Stock</Title>
        </View>

        <Label style={styles.fieldLabel}>Outlet</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {outlets.map((o) => (
            <TouchableOpacity
              key={o.id}
              onPress={() => setOutletId(o.id)}
              style={[styles.chip, activeOutletId === o.id && styles.chipActive]}
            >
              <LabelSm style={{ color: activeOutletId === o.id ? '#FFFFFF' : '#475569' }}>{o.name}</LabelSm>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Label style={styles.fieldLabel}>Produk</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {brands.map((b) => (
            <TouchableOpacity
              key={b.id}
              onPress={() => setProductId((prev) => (prev === b.id ? null : b.id))}
              style={[styles.chip, productId === b.id && styles.chipActive]}
            >
              <LabelSm style={{ color: productId === b.id ? '#FFFFFF' : '#475569' }}>{b.name}</LabelSm>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Label style={styles.fieldLabel}>Qty</Label>
        <TextInput style={styles.input} value={qty} onChangeText={setQty} keyboardType="numeric" placeholder="0" placeholderTextColor="#94A3B8" />

        <Button variant="primary" fullWidth loading={saving} onPress={save} icon={<CheckIcon size={16} color="#FFFFFF" />} iconPosition="left">
          Simpan Stock
        </Button>
      </Card>

      <Label style={styles.sectionLabel}>Stock Tersimpan ({stocksData?.stocks.length ?? 0} Catatan)</Label>
      {(stocksData?.stocks ?? []).map((s) => (
        <Card key={s.id} variant="outlined" style={styles.historyCard}>
          <View style={styles.rowBetween}>
            <Title>{s.productName ?? `Produk #${s.productId}`}</Title>
            <Mono style={{ color: '#111827', fontWeight: '600' }}>qty {s.qty}</Mono>
            <StatusBadge status={s.qty === 0 ? 'error' : 'success'} label={s.qty === 0 ? 'Kosong' : 'Tersedia'} />
          </View>
          <Mono style={{ color: '#94A3B8' }}>{formatDate(s.updatedAt)}</Mono>
        </Card>
      ))}
      {stocksData && stocksData.stocks.length === 0 && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Belum ada stock untuk outlet ini.</BodySm>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center', alignItems: 'center' },
  topTitle: { flex: 1, minWidth: 0, gap: 2 },
  card: { marginHorizontal: 16, marginTop: 12, gap: 10 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldLabel: { color: '#475569', fontSize: 12, marginTop: 6 },
  chip: { borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', marginRight: 8 },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  input: { fontFamily: FONT.regular, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, fontWeight: '600', color: '#111827', backgroundColor: '#FFFFFF' },
  sectionLabel: { marginHorizontal: 16, marginTop: 16, marginBottom: 4, color: '#475569', fontSize: 12 },
  historyCard: { marginHorizontal: 16, marginBottom: 10, gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});

export default OutletStockScreen;
