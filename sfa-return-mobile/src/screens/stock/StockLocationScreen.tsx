import React, { useState } from 'react';
import {
  View, ScrollView, Alert, StyleSheet, TouchableOpacity, TextInput, RefreshControl,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useAuthStore } from '../../stores';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon, PackageIcon, CheckIcon } from '../../components/Icons';
import { formatDate } from '../../utils/formatters';

interface MasterData { branches: Array<{ id: number; name: string }>; brands: Array<{ id: number; name: string }> }
interface StockRow {
  id: number; stockType: 'warehouse' | 'van'; branchId: number | null; salesman: string | null;
  productId: number; productName: string | null; qty: number; updatedAt: string;
}

type StockType = 'warehouse' | 'van';

export function StockLocationScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { isOnline } = useOffline();
  const user = useAuthStore((s) => s.user);

  const [stockType, setStockType] = useState<StockType>('warehouse');
  const [branchId, setBranchId] = useState<number | null>(null);
  const [productId, setProductId] = useState<number | null>(null);
  const [qty, setQty] = useState('');
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { data: master } = useQuery({
    queryKey: ['master-data'],
    queryFn: () => api.get<MasterData>('/master-data'),
    staleTime: 600_000,
  });
  const branches = master?.branches ?? [];
  const brands = master?.brands ?? [];
  const activeBranchId = branchId ?? branches[0]?.id ?? null;
  const activeSalesman = user?.username ?? 'sales';

  const params = stockType === 'warehouse'
    ? `type=warehouse&branch_id=${activeBranchId ?? ''}`
    : `type=van&salesman=${encodeURIComponent(activeSalesman)}`;

  const { data: stocksData, refetch } = useQuery<{ stocks: StockRow[] }>({
    queryKey: ['location-stocks', params],
    queryFn: () => api.get(`/location-stocks?${params}`),
  });

  const save = async () => {
    if (!isOnline) return Alert.alert('Offline', 'Stock gudang/van butuh koneksi.');
    const parsed = Number(qty.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(parsed)) return Alert.alert('Validasi', 'Qty wajib diisi.');
    if (productId == null) return Alert.alert('Validasi', 'Pilih produk.');
    if (stockType === 'warehouse' && activeBranchId == null) return Alert.alert('Validasi', 'Pilih cabang.');
    setSaving(true);
    try {
      await api.put('/location-stocks', {
        stockType,
        branchId: stockType === 'warehouse' ? activeBranchId : null,
        salesman: stockType === 'van' ? activeSalesman : null,
        productId,
        productName: brands.find((b) => b.id === productId)?.name ?? null,
        qty: parsed,
      });
      setQty('');
      queryClient.invalidateQueries({ queryKey: ['location-stocks'] });
      Alert.alert('Tersimpan', 'Stock diperbarui.');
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
          <HeadlineMd>Stock Gudang & Van</HeadlineMd>
          <BodySm>Stock opname gudang cabang dan mobil sales</BodySm>
          <View style={styles.readyPill}>
            <View style={styles.readyDot} />
            <Mono style={{ color: '#006E2D' }}>SQLite Ready</Mono>
          </View>
        </View>
      </View>

      <View style={styles.modeRow}>
        {(['warehouse', 'van'] as StockType[]).map((t) => (
          <TouchableOpacity key={t} onPress={() => setStockType(t)} style={[styles.chip, stockType === t && styles.chipActive]}>
            <LabelSm style={{ color: stockType === t ? '#FFFFFF' : '#475569' }}>{t === 'warehouse' ? 'Gudang' : 'Van Sales'}</LabelSm>
          </TouchableOpacity>
        ))}
      </View>

      {stockType === 'warehouse' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
          {branches.map((b) => (
            <TouchableOpacity key={b.id} onPress={() => setBranchId(b.id)} style={[styles.chip, activeBranchId === b.id && styles.chipActive]}>
              <LabelSm style={{ color: activeBranchId === b.id ? '#FFFFFF' : '#475569' }}>{b.name}</LabelSm>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : (
        <Mono style={styles.vanLabel}>Van: {activeSalesman}</Mono>
      )}

      <Card variant="outlined" style={styles.card}>
        <View style={styles.labelRow}>
          <PackageIcon size={18} color="#1E40AF" />
          <Title>Input Stock</Title>
        </View>
        <Label style={styles.fieldLabel}>Produk</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {brands.map((b) => (
            <TouchableOpacity key={b.id} onPress={() => setProductId((prev) => (prev === b.id ? null : b.id))} style={[styles.chip, productId === b.id && styles.chipActive]}>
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

      <Label style={styles.sectionLabel}>Stock Tersimpan</Label>
      {(stocksData?.stocks ?? []).map((s) => (
        <Card key={s.id} variant="outlined" style={styles.historyCard}>
          <View style={styles.rowBetween}>
            <Title>{s.productName ?? `Produk #${s.productId}`}</Title>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <StatusBadge status={s.qty === 0 ? 'error' : 'success'} label={s.qty === 0 ? 'Kosong' : 'Tersedia'} />
              <Mono style={{ color: '#111827', fontWeight: '600' }}>qty {s.qty}</Mono>
            </View>
          </View>
          <Mono style={{ color: '#94A3B8' }}>{formatDate(s.updatedAt)}</Mono>
        </Card>
      ))}
      {stocksData && stocksData.stocks.length === 0 && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Belum ada stock untuk lokasi ini.</BodySm>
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
  modeRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 4 },
  chipScroll: { paddingHorizontal: 16, marginTop: 8 },
  vanLabel: { marginHorizontal: 16, marginTop: 8, color: '#475569' },
  chip: { borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', marginRight: 8 },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  card: { marginHorizontal: 16, marginTop: 12, gap: 10 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldLabel: { color: '#475569', fontSize: 12, marginTop: 6 },
  input: { fontFamily: FONT.regular, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: '#111827', backgroundColor: '#FFFFFF' },
  sectionLabel: { marginHorizontal: 16, marginTop: 16, marginBottom: 4, color: '#475569', fontSize: 12 },
  historyCard: { marginHorizontal: 16, marginBottom: 10, gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  readyPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start',
    borderRadius: 9999, borderWidth: 1, borderColor: 'rgba(22,163,74,0.3)',
    backgroundColor: '#F6FFF1', paddingHorizontal: 8, paddingVertical: 2, marginTop: 2,
  },
  readyDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#16A34A' },
});

export default StockLocationScreen;
