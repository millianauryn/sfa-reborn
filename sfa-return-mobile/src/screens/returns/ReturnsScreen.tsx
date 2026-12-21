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
import { Button } from '../../components/Button';
import { HeadlineMd, Title, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon, PackageIcon, CheckIcon } from '../../components/Icons';
import { enqueue } from '../../services/offlineQueue';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface OutletsResponse { outlets: Array<{ id: number; name: string }> }
interface BrandsResponse {
  brands: Array<{
    id: number; name: string;
    priceKarton: number | null; priceBox: number | null; pricePcs: number | null;
  }>;
}
interface ReturnRow {
  id: number; outletName: string | null; product: string | null; reason: string;
  amount: number; note: string | null; createdAt: string;
}
interface ReturnsResponse { returns: ReturnRow[]; total: number }

const REASONS = ['Rusak', 'Kadaluarsa', 'Salah Kirim', 'Tukar Faktur', 'Lainnya'];

export function ReturnsScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { isOnline } = useOffline();
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);

  const [outletId, setOutletId] = useState<number | null>(null);
  const [productId, setProductId] = useState<number | null>(null);
  const [qty, setQty] = useState({ karton: 0, box: 0, pcs: 0 });
  const [reason, setReason] = useState(REASONS[0]);
  const [note, setNote] = useState('');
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
  const { data: returnsData, refetch } = useQuery<ReturnsResponse>({
    queryKey: ['returns'],
    queryFn: () => api.get('/returns?limit=10'),
  });

  const outlets = outletsData?.outlets ?? [];
  const brands = master?.brands ?? [];
  const activeOutletId = outletId ?? outlets[0]?.id ?? null;
  const activeOutletName = outlets.find((o) => o.id === activeOutletId)?.name ?? null;
  const selectedBrand = brands.find((b) => b.id === productId);
  const estimated = Math.round(
    qty.karton * (selectedBrand?.priceKarton ?? 0)
    + qty.box * (selectedBrand?.priceBox ?? 0)
    + qty.pcs * (selectedBrand?.pricePcs ?? 0),
  );

  const submit = async () => {
    const parsed = estimated;
    if (!parsed) return Alert.alert('Validasi', 'Nilai retur wajib diisi.');
    const product = brands.find((b) => b.id === productId)?.name ?? null;
    const payload = {
      outletId: activeOutletId,
      outletName: activeOutletName,
      product,
      reason,
      amount: parsed,
      note: note.trim() || null,
    };
    setSaving(true);
    try {
      if (isOnline) {
        await api.post('/returns', payload);
        Alert.alert('Tersimpan', 'Retur tercatat di server.');
      } else {
        await enqueue({ entity: 'return', operation: 'create', payload, label: `Retur ${reason} • ${formatCurrency(parsed)}` });
        incrementPendingSync();
        Alert.alert('Tersimpan Offline', 'Retur masuk antrian sync.');
      }
      setQty({ karton: 0, box: 0, pcs: 0 }); setNote('');
      queryClient.invalidateQueries({ queryKey: ['returns'] });
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Retur tidak dapat disimpan');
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
          <HeadlineMd>Retur</HeadlineMd>
          <BodySm>Retur penjualan dengan alasan</BodySm>
        </View>
        <View style={styles.onlinePill}>
          <View style={[styles.dot, { backgroundColor: isOnline ? '#16A34A' : '#94A3B8' }]} />
          <Mono style={{ color: isOnline ? '#006E2D' : '#475569' }}>{isOnline ? 'Online' : 'Offline'}</Mono>
        </View>
      </View>

      <Card variant="outlined" style={styles.card}>
        <View style={styles.labelRow}>
          <PackageIcon size={18} color="#DC2626" />
          <Title>Retur Baru</Title>
        </View>

        <Label style={styles.fieldLabel}>Outlet</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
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
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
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

        <Label style={styles.fieldLabel}>Alasan</Label>
        <View style={styles.reasonRow}>
          {REASONS.map((r) => (
            <TouchableOpacity
              key={r}
              onPress={() => setReason(r)}
              style={[styles.chip, reason === r && styles.chipDanger]}
            >
              <LabelSm style={{ color: reason === r ? '#FFFFFF' : '#475569' }}>{r}</LabelSm>
            </TouchableOpacity>
          ))}
        </View>

        <Label style={styles.fieldLabel}>Nilai Retur (Rp)</Label>
        <Label style={styles.fieldLabel}>Jumlah Retur (Karton / Box / PCS)</Label>
        {([
          ['karton', 'KARTON', selectedBrand?.priceKarton],
          ['box', 'BOX', selectedBrand?.priceBox],
          ['pcs', 'PCS', selectedBrand?.pricePcs],
        ] as const).map(([unit, label, price]) => (
          <View key={unit} style={styles.unitRow}>
            <Mono style={{ color: '#475569' }}>{label} • {formatCurrency(price ?? 0)}</Mono>
            <View style={styles.stepper}>
              <TouchableOpacity
                style={styles.stepperBtn}
                onPress={() => setQty((q) => ({ ...q, [unit]: Math.max(0, q[unit] - 1) }))}
                accessibilityRole="button"
                accessibilityLabel={`Kurangi ${label}`}
              >
                <Mono>−</Mono>
              </TouchableOpacity>
              <Mono style={styles.stepperQty}>{qty[unit]}</Mono>
              <TouchableOpacity
                style={styles.stepperBtn}
                onPress={() => setQty((q) => ({ ...q, [unit]: q[unit] + 1 }))}
                accessibilityRole="button"
                accessibilityLabel={`Tambah ${label}`}
              >
                <Mono>+</Mono>
              </TouchableOpacity>
            </View>
          </View>
        ))}
        <Label style={styles.fieldLabel}>Estimasi Nilai Retur</Label>
        <Mono style={{ color: '#111827', fontSize: 16 }}>{formatCurrency(estimated)}</Mono>
        <Label style={styles.fieldLabel}>Catatan</Label>
        <TextInput style={styles.input} value={note} onChangeText={setNote} placeholder="Opsional" placeholderTextColor="#94A3B8" />

        <Button variant="primary" fullWidth loading={saving} onPress={submit} icon={<CheckIcon size={16} color="#FFFFFF" />} iconPosition="left">
          Simpan Retur
        </Button>
      </Card>

      <Label style={styles.sectionLabel}>Retur Terakhir</Label>
      {(returnsData?.returns ?? []).map((r) => (
        <Card key={r.id} variant="outlined" style={styles.historyCard}>
          <View style={styles.rowBetween}>
            <Title>{r.reason}</Title>
            <Mono style={{ color: '#111827', fontWeight: '600' }}>{formatCurrency(r.amount)}</Mono>
          </View>
          <Mono style={{ color: '#475569' }}>{r.outletName ?? '-'} • {r.product ?? 'Tanpa produk'}</Mono>
          <Mono style={{ color: '#94A3B8' }}>{formatDate(r.createdAt)}</Mono>
        </Card>
      ))}
      {returnsData && returnsData.returns.length === 0 && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Belum ada retur.</BodySm>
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
  onlinePill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF', paddingHorizontal: 8, paddingVertical: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  card: { marginHorizontal: 16, marginTop: 12, gap: 10 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldLabel: { color: '#475569', fontSize: 12 },
  chipScroll: { marginTop: 2 },
  chip: { borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', marginRight: 8 },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  chipDanger: { backgroundColor: '#DC2626', borderColor: '#DC2626' },
  reasonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { fontFamily: FONT.regular, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, fontWeight: '600', color: '#111827', backgroundColor: '#FFFFFF' },
  sectionLabel: { marginHorizontal: 16, marginTop: 16, marginBottom: 4, color: '#475569', fontSize: 12 },
  historyCard: { marginHorizontal: 16, marginBottom: 10, gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  unitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepperBtn: {
    width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
  },
  stepperQty: { minWidth: 20, textAlign: 'center', color: '#111827' },
});

export default ReturnsScreen;
