import React, { useState } from 'react';
import {
  View, ScrollView, Alert, StyleSheet, TouchableOpacity, TextInput, RefreshControl, ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useAuthStore } from '../../stores';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon, ChevronDownIcon, EditIcon, PackageIcon, PlusIcon } from '../../components/Icons';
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
  const activeBranchName = branches.find((b) => b.id === activeBranchId)?.name ?? '-';
  const activeSalesman = user?.username ?? 'sales';

  const params = stockType === 'warehouse'
    ? `type=warehouse&branch_id=${activeBranchId ?? ''}`
    : `type=van&salesman=${encodeURIComponent(activeSalesman)}`;

  const { data: stocksData, refetch, isLoading, isError } = useQuery<{ stocks: StockRow[] }>({
    queryKey: ['location-stocks', params],
    queryFn: () => api.get(`/location-stocks?${params}`),
  });
  const stocks = stocksData?.stocks ?? [];

  const { data: requestsData } = useQuery<{ requests: Array<{ id: number; status: string; items: Array<{ productName: string | null; qty: number }>; createdAt: string }> }>({
    queryKey: ['stock-requests'],
    queryFn: () => api.get('/stock-requests'),
  });

  const submitStockAction = async (kind: 'request' | 'unloading') => {
    if (!isOnline) return Alert.alert('Offline', 'Request stock butuh koneksi.');
    const parsed = Number(qty.replace(/[^0-9]/g, ''));
    if (!(parsed > 0) || productId == null) return Alert.alert('Validasi', 'Pilih produk dan isi qty.');
    const item = { productId, productName: brands.find((b) => b.id === productId)?.name ?? null, qty: parsed };
    try {
      if (kind === 'request') {
        await api.post('/stock-requests', { branchId: activeBranchId, items: [item], salesman: activeSalesman });
        Alert.alert('Terkirim', 'Request stock menunggu approval.');
      } else {
        await api.post('/unloading', { branchId: activeBranchId, items: [item], salesman: activeSalesman });
        Alert.alert('Selesai', 'Unloading dicatat ke gudang.');
      }
      setQty('');
      queryClient.invalidateQueries({ queryKey: ['location-stocks'] });
      queryClient.invalidateQueries({ queryKey: ['stock-requests'] });
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Aksi tidak dapat disimpan');
    }
  };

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
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <BackIcon size={20} color="#111827" />
          </TouchableOpacity>
          <HeadlineMd numberOfLines={1} style={styles.headerTitle}>Stock Gudang & Van</HeadlineMd>
        </View>
        <View style={styles.readyPill}>
          <View style={styles.readyDot} />
          <Mono style={styles.readyText}>SQLite Ready</Mono>
        </View>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Card variant="outlined" padding="lg" style={styles.scopeCard}>
          <View style={styles.segmentWrap}>
            {(['warehouse', 'van'] as StockType[]).map((t) => {
              const active = stockType === t;
              return (
                <TouchableOpacity
                  key={t}
                  onPress={() => setStockType(t)}
                  style={[styles.segment, active && styles.segmentActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  {active && <View style={styles.segmentDot} />}
                  <LabelSm style={{ color: active ? '#FFFFFF' : '#475569' }}>
                    {t === 'warehouse' ? 'Gudang' : 'Van'}
                  </LabelSm>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.scopeRow}>
            <Mono style={styles.scopeLabel}>{stockType === 'warehouse' ? 'Cabang' : 'Sales / Armada'}</Mono>
            <View style={styles.scopeValueWrap}>
              <BodySm numberOfLines={1} style={styles.scopeValue}>
                {stockType === 'warehouse' ? activeBranchName : activeSalesman}
              </BodySm>
              <ChevronDownIcon size={16} color="#475569" />
            </View>
          </View>

          {stockType === 'warehouse' && branches.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {branches.map((b) => (
                <TouchableOpacity
                  key={b.id}
                  onPress={() => setBranchId(b.id)}
                  style={[styles.chip, activeBranchId === b.id && styles.chipActive]}
                >
                  <LabelSm style={{ color: activeBranchId === b.id ? '#FFFFFF' : '#475569' }}>{b.name}</LabelSm>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </Card>

        <Card variant="outlined" padding="lg" style={styles.formCard}>
          <View style={styles.formHeader}>
            <PackageIcon size={18} color="#1E40AF" />
            <Title>Input Stock</Title>
          </View>

          <LabelSm style={styles.fieldLabel}>Produk</LabelSm>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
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
          {brands.length === 0 && <BodySm>Data produk belum tersedia.</BodySm>}

          <LabelSm style={styles.fieldLabel}>Qty</LabelSm>
          <TextInput
            style={styles.input}
            value={qty}
            onChangeText={setQty}
            keyboardType="numeric"
            placeholder="0"
            placeholderTextColor="#475569"
          />

          <View style={styles.stockActionRow}>
            <TouchableOpacity style={styles.stockActionBtn} onPress={() => submitStockAction('request')} accessibilityRole="button">
              <LabelSm>Ajukan Request</LabelSm>
            </TouchableOpacity>
            <TouchableOpacity style={styles.stockActionBtn} onPress={() => submitStockAction('unloading')} accessibilityRole="button">
              <LabelSm>Unloading</LabelSm>
            </TouchableOpacity>
          </View>
        </Card>

        {(requestsData?.requests ?? []).length > 0 && (
          <Card variant="outlined" padding="lg" style={styles.formCard}>
            <Title>Request Stock</Title>
            {(requestsData?.requests ?? []).slice(0, 3).map((r) => (
              <View key={r.id} style={styles.requestRow}>
                <Mono numberOfLines={1} style={{ flex: 1 }}>
                  {r.items.map((i) => `${i.productName ?? 'Produk'} x${i.qty}`).join(', ')}
                </Mono>
                <StatusBadge
                  status={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'error' : 'warning'}
                  label={r.status}
                />
              </View>
            ))}
          </Card>
        )}

        <View style={styles.listHeader}>
          <Title>Daftar Stok</Title>
          <Mono>{stocks.length} SKU</Mono>
        </View>

        {isLoading && (
          <Card variant="outlined" padding="lg" style={styles.stateCard}>
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color="#D97706" />
              <BodySm>Membaca data stok SQLite lokal...</BodySm>
            </View>
          </Card>
        )}

        {isError && (
          <View style={styles.errorBanner}>
            <BodySm style={styles.errorText}>Gagal memuat data stok gudang/van.</BodySm>
            <TouchableOpacity style={styles.retryBtn} onPress={() => refetch()} accessibilityRole="button">
              <LabelSm style={styles.retryText}>Coba Lagi</LabelSm>
            </TouchableOpacity>
          </View>
        )}

        {!isLoading && !isError && stocks.length === 0 && (
          <Card variant="outlined" padding="lg" style={styles.stateCard}>
            <Title>Data stok kosong</Title>
            <BodySm>Belum ada SKU tercatat pada lokasi ini.</BodySm>
          </Card>
        )}

        {stocks.map((s) => {
          const isEmpty = s.qty === 0;
          const canEdit = brands.some((b) => b.id === s.productId);
          return (
            <Card key={s.id} variant="outlined" padding="md" style={styles.stockCard}>
              <View style={styles.stockTop}>
                <View style={styles.stockInfo}>
                  <View style={styles.badgeRow}>
                    <Mono style={styles.skuCode}>SKU-{String(s.productId).padStart(2, '0')}</Mono>
                    <StatusBadge
                      status={isEmpty ? 'error' : 'success'}
                      label={isEmpty ? 'Kosong' : 'Tersedia'}
                      style={styles.stockStatus}
                    />
                  </View>
                  <Title numberOfLines={2} style={styles.productName}>
                    {s.productName ?? `Produk #${s.productId}`}
                  </Title>
                </View>
                {canEdit && (
                  <TouchableOpacity
                    style={styles.editBtn}
                    onPress={() => {
                      setProductId(s.productId);
                      setQty(String(s.qty));
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit stok ${s.productName ?? s.productId}`}
                  >
                    <EditIcon size={16} color="#111827" />
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.qtyRow}>
                <View style={styles.qtyCell}>
                  <Mono style={isEmpty ? [styles.qtyText, styles.qtyTextEmpty] : styles.qtyText}>QTY: {s.qty}</Mono>
                </View>
                <View style={[styles.qtyCell, styles.qtyCellWide]}>
                  <Mono numberOfLines={1} style={styles.qtyText}>Diubah: {formatDate(s.updatedAt)}</Mono>
                </View>
              </View>
            </Card>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.footerBtn, saving && styles.footerBtnDisabled]}
          onPress={save}
          disabled={saving}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityLabel="Catat atau perbarui stock"
        >
          <Label style={styles.footerLabel}>Catat / Perbarui Stock</Label>
          <View style={styles.footerIcon}>
            {saving ? <ActivityIndicator size="small" color="#111827" /> : <PlusIcon size={20} color="#111827" />}
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC' },
  container: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 8, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  headerTitle: { flexShrink: 1 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center', alignItems: 'center',
  },
  readyPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 9999, borderWidth: 1, borderColor: 'rgba(22,163,74,0.3)',
    backgroundColor: '#F6FFF1', paddingHorizontal: 8, paddingVertical: 4,
  },
  readyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' },
  readyText: { color: '#006E2D' },
  scopeCard: { gap: 8 },
  segmentWrap: {
    flexDirection: 'row', gap: 4, borderRadius: 9999, backgroundColor: '#F8FAFC',
    borderWidth: 1, borderColor: '#E2E8F0', padding: 4,
  },
  segment: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingVertical: 6, borderRadius: 9999,
  },
  segmentActive: { backgroundColor: '#111827' },
  segmentDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#84CC16' },
  scopeRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    borderRadius: 12, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
    paddingHorizontal: 12, paddingVertical: 8,
  },
  scopeLabel: { flexShrink: 0 },
  scopeValueWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0, flexShrink: 1 },
  scopeValue: { color: '#111827', fontFamily: FONT.semibold, flexShrink: 1 },
  chipRow: { gap: 8, paddingRight: 4 },
  chip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  formCard: { gap: 6 },
  formHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldLabel: { color: '#475569', marginTop: 6 },
  input: {
    fontFamily: FONT.regular, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: '#111827', backgroundColor: '#FFFFFF',
  },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  stockActionRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  stockActionBtn: {
    flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 9999,
    borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF',
  },
  requestRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stateCard: { alignItems: 'center', gap: 4 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    borderRadius: 16, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: 'rgba(220,38,38,0.3)',
    padding: 16,
  },
  errorText: { color: '#991B1B', flex: 1 },
  retryBtn: {
    borderRadius: 9999, backgroundColor: '#111827', paddingHorizontal: 12, paddingVertical: 4,
  },
  retryText: { color: '#FFFFFF' },
  stockCard: { gap: 8 },
  stockTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  stockInfo: { flex: 1, minWidth: 0, gap: 2 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  skuCode: { fontFamily: FONT.semibold, color: '#111827' },
  stockStatus: { paddingHorizontal: 8, paddingVertical: 2 },
  productName: { marginTop: 2 },
  editBtn: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: '#F8FAFC',
    borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center',
  },
  qtyRow: { flexDirection: 'row', gap: 4 },
  qtyCell: {
    flex: 1, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 6, paddingVertical: 6, paddingHorizontal: 8, alignItems: 'center',
  },
  qtyCellWide: { flex: 2 },
  qtyText: { fontFamily: FONT.semibold, color: '#111827' },
  qtyTextEmpty: { color: '#991B1B' },
  footer: {
    backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0',
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16,
    shadowColor: '#111827', shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.08, shadowRadius: 24, elevation: 8,
  },
  footerBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#111827', borderRadius: 9999, paddingLeft: 24, paddingRight: 8,
    paddingVertical: 8, minHeight: 48,
  },
  footerBtnDisabled: { opacity: 0.6 },
  footerLabel: { color: '#FFFFFF', flex: 1, textAlign: 'center', marginLeft: 24 },
  footerIcon: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#84CC16',
    alignItems: 'center', justifyContent: 'center',
  },
});

export default StockLocationScreen;
