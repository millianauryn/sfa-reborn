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
import { HeadlineMd, Title, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon, ChevronSingleRightIcon, ReturnIcon, WarningIcon } from '../../components/Icons';
import { enqueue } from '../../services/offlineQueue';
import { isDayClosed, DAY_CLOSED_MESSAGE } from '../../services/geofence';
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

function reasonTone(reason: string): { bg: string; border: string; text: string } {
  switch (reason) {
    case 'Rusak':
      return { bg: '#FEF2F2', border: '#DC262640', text: '#991B1B' };
    case 'Kadaluarsa':
      return { bg: '#FFFBEB', border: '#D9770640', text: '#92400E' };
    case 'Salah Kirim':
      return { bg: '#EFF6FF', border: '#1E40AF40', text: '#1E40AF' };
    default:
      return { bg: '#F1F5F9', border: '#E2E8F0', text: '#111827' };
  }
}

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
  const [submitError, setSubmitError] = useState<string | null>(null);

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
  const { data: returnsData, refetch, isLoading, isError } = useQuery<ReturnsResponse>({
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
    if (isDayClosed()) return Alert.alert('Hari Selesai', DAY_CLOSED_MESSAGE);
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
    setSubmitError(null);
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
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Retur tidak dapat disimpan';
      setSubmitError(message);
      Alert.alert('Gagal', message);
    } finally {
      setSaving(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const history = returnsData?.returns ?? [];

  return (
    <View style={styles.container}>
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
          <View style={styles.headerTitle}>
            <HeadlineMd numberOfLines={1}>Returns</HeadlineMd>
            <BodySm numberOfLines={1}>Catat retur barang &amp; alasan</BodySm>
          </View>
        </View>

        <View
          style={[
            styles.onlinePill,
            {
              backgroundColor: isOnline ? '#F6FFF1' : '#FFFFFF',
              borderColor: isOnline ? '#16A34A4D' : '#E2E8F0',
            },
          ]}
        >
          <View style={[styles.onlineDot, { backgroundColor: isOnline ? '#16A34A' : '#94A3B8' }]} />
          <Mono style={{ color: isOnline ? '#006E2D' : '#475569' }}>
            {isOnline ? 'Online' : 'Offline'}
          </Mono>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        keyboardShouldPersistTaps="handled"
      >
        {submitError ? (
          <View style={styles.errorBanner} accessibilityRole="alert">
            <View style={styles.errorTextWrap}>
              <WarningIcon size={16} color="#DC2626" />
              <BodySm style={styles.errorText}>{submitError}</BodySm>
            </View>
            <TouchableOpacity onPress={() => setSubmitError(null)} accessibilityRole="button">
              <LabelSm style={styles.errorDismiss}>Tutup</LabelSm>
            </TouchableOpacity>
          </View>
        ) : null}

        <Card variant="outlined" padding="lg" style={styles.formCard}>
          <View style={styles.fieldGroup}>
            <LabelSm>Pilih Outlet</LabelSm>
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
            <LabelSm>Pilih Produk</LabelSm>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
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
                    <LabelSm numberOfLines={1} style={active ? styles.chipTextActive : styles.chipTextInactive}>
                      {b.name}
                    </LabelSm>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.fieldGroup}>
            <LabelSm>Alasan Retur</LabelSm>
            <View style={styles.chipWrap}>
              {REASONS.map((r) => {
                const active = reason === r;
                return (
                  <TouchableOpacity
                    key={r}
                    onPress={() => setReason(r)}
                    style={[styles.chip, active && styles.chipDanger]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <LabelSm style={active ? styles.chipTextActive : styles.chipTextInactive}>{r}</LabelSm>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <LabelSm>Jumlah Retur (Karton / Box / PCS)</LabelSm>
            <View style={styles.unitGrid}>
              {([
                ['karton', 'KARTON', selectedBrand?.priceKarton],
                ['box', 'BOX', selectedBrand?.priceBox],
                ['pcs', 'PCS', selectedBrand?.pricePcs],
              ] as const).map(([unit, unitLabel, price]) => (
                <View key={unit} style={styles.unitCell}>
                  <LabelSm style={styles.unitLabel}>{unitLabel}</LabelSm>
                  <View style={styles.stepperRow}>
                    <TouchableOpacity
                      style={styles.stepBtn}
                      onPress={() => setQty((q) => ({ ...q, [unit]: Math.max(0, q[unit] - 1) }))}
                      accessibilityRole="button"
                      accessibilityLabel={`Kurangi ${unitLabel}`}
                    >
                      <Mono style={styles.stepGlyphDark}>−</Mono>
                    </TouchableOpacity>
                    <Mono style={styles.stepQty}>{qty[unit]}</Mono>
                    <TouchableOpacity
                      style={[styles.stepBtn, styles.stepBtnAdd]}
                      onPress={() => setQty((q) => ({ ...q, [unit]: q[unit] + 1 }))}
                      accessibilityRole="button"
                      accessibilityLabel={`Tambah ${unitLabel}`}
                    >
                      <Mono style={styles.stepGlyphLight}>+</Mono>
                    </TouchableOpacity>
                  </View>
                  <Mono style={styles.unitPrice}>{formatCurrency(price)}</Mono>
                </View>
              ))}
            </View>

            <View style={styles.estimateRow}>
              <BodySm>Estimasi Nilai Retur</BodySm>
              <Title style={styles.estimateValue}>Nominal Retur: {formatCurrency(estimated)}</Title>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <LabelSm>Catatan</LabelSm>
            <TextInput
              style={styles.input}
              value={note}
              onChangeText={setNote}
              placeholder="Opsional"
              placeholderTextColor="#94A3B8"
            />
          </View>

          <TouchableOpacity
            style={[styles.cta, saving && styles.ctaDisabled]}
            onPress={submit}
            disabled={saving}
            activeOpacity={0.9}
            accessibilityRole="button"
          >
            <View style={styles.ctaLabelWrap}>
              {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
              <Label style={styles.ctaLabel}>{saving ? 'Menyimpan Retur...' : 'Simpan Retur'}</Label>
            </View>
            <View style={styles.ctaIcon}>
              <ChevronSingleRightIcon size={20} color="#111827" />
            </View>
          </TouchableOpacity>
        </Card>

        <LabelSm style={styles.sectionLabel}>Riwayat Retur</LabelSm>

        {isLoading ? (
          <Card variant="outlined" style={styles.stateCard}>
            <View style={styles.stateRow}>
              <ActivityIndicator size="small" color="#D97706" />
              <BodySm>Memuat riwayat retur...</BodySm>
            </View>
          </Card>
        ) : null}

        {isError ? (
          <Card variant="outlined" style={[styles.stateCard, styles.stateErrorCard]}>
            <View style={styles.stateErrorRow}>
              <BodySm style={styles.stateErrorText}>Gagal memuat riwayat retur.</BodySm>
              <TouchableOpacity style={styles.retryPill} onPress={() => refetch()} accessibilityRole="button">
                <LabelSm style={styles.retryText}>Coba Lagi</LabelSm>
              </TouchableOpacity>
            </View>
          </Card>
        ) : null}

        {!isLoading && !isError && history.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <ReturnIcon size={20} color="#475569" />
            </View>
            <Title>Belum Ada Riwayat Retur</Title>
            <BodySm style={styles.emptyBody}>
              Catatan retur barang yang Anda simpan akan muncul di daftar ini.
            </BodySm>
          </View>
        ) : null}

        {history.map((r) => {
          const tone = reasonTone(r.reason);
          return (
            <Card key={r.id} variant="outlined" style={styles.historyCard}>
              <View style={styles.rowBetween}>
                <Mono style={styles.historyId}>RET-{String(r.id).padStart(4, '0')}</Mono>
                <View style={[styles.reasonPill, { backgroundColor: tone.bg, borderColor: tone.border }]}>
                  <Mono style={{ color: tone.text }}>{r.reason}</Mono>
                </View>
              </View>
              <Title numberOfLines={1}>{r.outletName ?? 'Outlet tidak diketahui'}</Title>
              <View style={styles.rowBetween}>
                <Mono style={styles.historyMeta} numberOfLines={1}>
                  {r.product ?? 'Tanpa produk'} • {formatDate(r.createdAt)}
                </Mono>
                <Title>{formatCurrency(r.amount)}</Title>
              </View>
              {r.note ? <Mono style={styles.historyNote}>{r.note}</Mono> : null}
            </Card>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    paddingHorizontal: 24, paddingTop: 16, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: '#E2E8F0', backgroundColor: '#F8FAFC',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center',
  },
  headerTitle: { flex: 1, minWidth: 0, gap: 2 },
  onlinePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 999, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4,
  },
  onlineDot: { width: 8, height: 8, borderRadius: 4 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 32, gap: 12 },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#DC26264D',
    borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8,
  },
  errorTextWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  errorText: { color: '#991B1B', flex: 1 },
  errorDismiss: { color: '#991B1B', textDecorationLine: 'underline' },
  formCard: { borderRadius: 20, gap: 12 },
  fieldGroup: { gap: 4 },
  chipRow: { gap: 4, paddingBottom: 2 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  chip: {
    borderRadius: 999, borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC', paddingHorizontal: 12, paddingVertical: 6,
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  chipDanger: { backgroundColor: '#DC2626', borderColor: '#DC2626' },
  chipTextActive: { color: '#FFFFFF' },
  chipTextInactive: { color: '#475569' },
  unitGrid: { flexDirection: 'row', gap: 4 },
  unitCell: {
    flex: 1, alignItems: 'center', gap: 6,
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, padding: 8,
  },
  unitLabel: { color: '#475569' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4, alignSelf: 'stretch' },
  stepBtn: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center',
  },
  stepBtnAdd: { backgroundColor: '#111827', borderColor: '#111827' },
  stepGlyphDark: { color: '#111827', fontSize: 14 },
  stepGlyphLight: { color: '#FFFFFF', fontSize: 14 },
  stepQty: { color: '#111827', fontSize: 14 },
  unitPrice: { color: '#94A3B8' },
  estimateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 4 },
  estimateValue: { color: '#991B1B', flexShrink: 1, textAlign: 'right' },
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
  sectionLabel: { color: '#475569', marginTop: 4 },
  stateCard: { borderRadius: 16 },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stateErrorCard: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#DC26264D' },
  stateErrorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stateErrorText: { color: '#991B1B', flex: 1 },
  retryPill: { backgroundColor: '#111827', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  retryText: { color: '#FFFFFF' },
  historyCard: { gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  historyId: { color: '#111827' },
  reasonPill: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2 },
  historyMeta: { color: '#475569', flex: 1 },
  historyNote: { color: '#94A3B8' },
  emptyCard: {
    alignItems: 'center', gap: 8, padding: 24, borderRadius: 16,
    borderWidth: 1, borderStyle: 'dashed', borderColor: '#94A3B8', backgroundColor: '#FFFFFF',
  },
  emptyIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  emptyBody: { textAlign: 'center' },
});

export default ReturnsScreen;
