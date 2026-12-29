import React, { useMemo, useState } from 'react';
import {
  View, ScrollView, Alert, StyleSheet, TouchableOpacity, RefreshControl, TextInput,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useRoute } from '@react-navigation/native';
import { useOffline } from '../../hooks/useOffline';
import { useOfflineStore } from '../../stores';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { SearchableSelect } from '../../components/SearchableSelect';
import { HeadlineMd, Title, BodySm, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon, CheckIcon, ChevronDownIcon, ChevronSingleRightIcon, SuccessIcon, WarningIcon } from '../../components/Icons';
import { enqueue } from '../../services/offlineQueue';
import { isDayClosed, DAY_CLOSED_MESSAGE } from '../../services/geofence';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { compressPhotoUri } from '../../utils/compressPhoto';

interface OutletsResponse { outlets: Array<{ id: number; name: string; city: string | null }> }
interface ArInvoice {
  id: number;
  faktur: string;
  salesman: string | null;
  period: string | null;
  amount: number;
  paid: number;
  open: number;
  createdAt: string;
}
interface ArResponse {
  outlet: { id: number; name: string; ownerName: string | null; phone: string | null; creditLimit: number };
  invoicedTotal: number;
  paidTotal: number;
  outstanding: number;
  utilization: number;
  invoices: ArInvoice[];
}
interface PaymentRow {
  id: number;
  outletId: number | null;
  documentId: number | null;
  amount: number;
  method: string | null;
  note: string | null;
  createdAt: string;
}
interface PaymentsResponse { payments: PaymentRow[]; total: number }

const PAYMENT_METHODS = ['Tunai', 'Transfer', 'Cheq', 'Giro', 'QRIS'] as const;

export function ArCollectionScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { isOnline } = useOffline();
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);

  const route = useRoute<any>();
  const paramOutletId = route.params?.outletId != null ? Number(route.params.outletId) : null;
  const [outletId, setOutletId] = useState<number | null>(paramOutletId);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [method, setMethod] = useState<string>('Tunai');
  const [proofUri, setProofUri] = useState<string | null>(null);
  const [partialAmount, setPartialAmount] = useState('');
  const [tenders, setTenders] = useState<Array<{ method: string; amount: string; reference: string }>>([]);
  const updateTender = (i: number, patch: Partial<{ method: string; amount: string; reference: string }>) =>
    setTenders((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const addTender = () => setTenders((rows) => [...rows, { method: 'Tunai', amount: '', reference: '' }]);
  const removeTender = (i: number) => setTenders((rows) => rows.filter((_, idx) => idx !== i));
  const [refreshing, setRefreshing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: outletsData } = useQuery({
    queryKey: ['outlets'],
    queryFn: () => api.get<OutletsResponse>('/outlets'),
    staleTime: 600_000,
  });
  const outlets = outletsData?.outlets ?? [];
  const activeOutletId = outletId ?? outlets[0]?.id ?? null;
  const activeOutlet = outlets.find((o) => o.id === activeOutletId);

  // Built once per outlet list instead of on every render (6k+ outlets).
  const outletOptions = useMemo(
    () => outlets.map((o) => ({
      id: o.id,
      label: `${o.id} • ${o.name}`,
      sublabel: o.city ?? undefined,
      selected: o.id === activeOutletId,
    })),
    [outlets, activeOutletId],
  );

  const { data: ar, refetch } = useQuery<ArResponse>({
    queryKey: ['ar', activeOutletId],
    queryFn: () => api.get(`/ar?outlet_id=${activeOutletId}`),
    enabled: activeOutletId != null,
  });

  const { data: history } = useQuery<PaymentsResponse>({
    queryKey: ['payments', activeOutletId],
    queryFn: () => api.get(`/payments?outlet_id=${activeOutletId}&limit=5`),
    enabled: activeOutletId != null,
  });

  const selectedTotal = useMemo(
    () => (ar?.invoices ?? []).filter((i) => selected.includes(i.id)).reduce((s, i) => s + i.open, 0),
    [ar, selected],
  );

  const toggleInvoice = (id: number) => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    setSelected(next);
    setFormError(null);
    // A single selected invoice can be paid partially; default to its open amount.
    const inv = (ar?.invoices ?? []).find((i) => i.id === id);
    setPartialAmount(next.length === 1 && inv ? String(inv.open) : '');
  };

  const takeProofPhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return Alert.alert('Kamera', 'Izin kamera ditolak.');
    const result = await ImagePicker.launchCameraAsync({ quality: 0.6 });
    if (!result.canceled && result.assets?.[0]?.uri) setProofUri(await compressPhotoUri(result.assets[0].uri));
  };

  const recordPayment = async () => {
    if (isDayClosed()) return Alert.alert('Hari Selesai', DAY_CLOSED_MESSAGE);
    if (activeOutletId == null || selected.length === 0 || selectedTotal <= 0) {
      setFormError('Pilih minimal satu faktur terbuka.');
      return;
    }
    const single = selected.length === 1
      ? ar?.invoices.find((i) => i.id === selected[0])
      : undefined;
    const parsedPartial = Number(partialAmount.replace(/[^0-9]/g, ''));
    if (single && (!Number.isFinite(parsedPartial) || parsedPartial <= 0)) {
      setFormError('Nominal pembayaran harus lebih dari 0.');
      return;
    }
    if (single && parsedPartial > single.open) {
      setFormError(`Nominal melebihi sisa tagihan (${formatCurrency(single.open)}).`);
      return;
    }
    setFormError(null);
    const parsedTenders = tenders.map((t) => ({
      method: t.method,
      amount: Number(t.amount.replace(/[^0-9]/g, '')),
      reference: t.reference.trim() || null,
    }));
    if (tenders.length > 0) {
      if (selected.length !== 1) { setFormError('Tender hanya untuk satu faktur.'); return; }
      if (parsedTenders.some((t) => !(t.amount > 0))) { setFormError('Nominal tiap tender wajib diisi.'); return; }
      const sum = parsedTenders.reduce((s, t) => s + t.amount, 0);
      if (sum !== parsedPartial) {
        setFormError(`Total tender (${formatCurrency(sum)}) harus sama dengan nominal (${formatCurrency(parsedPartial)}).`);
        return;
      }
    }
    setPaying(true);
    try {
      let proofUrl: string | null = proofUri;
      if (isOnline && proofUri) {
        try {
          const form = new FormData();
          form.append('file', { uri: proofUri, name: 'proof.jpg', type: 'image/jpeg' } as any);
          proofUrl = (await api.postForm<{ url: string }>('/uploads', form)).url;
        } catch { /* keep local reference; payment still saves */ }
      }
      for (const documentId of selected) {
        const invoice = ar?.invoices.find((i) => i.id === documentId);
        const payload = {
          outletId: activeOutletId,
          documentId,
          amount: single ? parsedPartial : (invoice?.open ?? 0),
          method: tenders.length > 0 ? parsedTenders[0].method : method,
          ...(tenders.length > 0 ? { tenders: parsedTenders } : {}),
          proofUrl,
          note: `Penagihan AR • ${invoice?.faktur ?? ''}`,
        };
        if (isOnline) {
          await api.post('/payments', payload);
        } else {
          await enqueue({
            entity: 'payment',
            operation: 'create',
            payload,
            label: `Pembayaran ${invoice?.faktur ?? ''} • ${formatCurrency(payload.amount)}`,
          });
          incrementPendingSync();
        }
      }
      setSelected([]);
      setPartialAmount('');
      setProofUri(null);
      if (isOnline) {
        await refetch();
        queryClient.invalidateQueries({ queryKey: ['ar', activeOutletId] });
        queryClient.invalidateQueries({ queryKey: ['payments', activeOutletId] });
        Alert.alert('Berhasil', 'Pembayaran tercatat di server.');
      } else {
        Alert.alert('Tersimpan Offline', 'Pembayaran masuk antrian sync.');
      }
    } catch (e: any) {
      setFormError(e?.message ?? 'Pembayaran tidak dapat dicatat');
    } finally {
      setPaying(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    queryClient.invalidateQueries({ queryKey: ['payments', activeOutletId] });
    setRefreshing(false);
  };

  const utilization = ar?.utilization ?? 0;
  const remainingLimit = Math.max(0, (ar?.outlet.creditLimit ?? 0) - (ar?.outstanding ?? 0));
  const parsedPartial = Number(partialAmount.replace(/[^0-9]/g, '')) || 0;
  const remainingInvoice = Math.max(0, selectedTotal - (selected.length === 1 ? parsedPartial : 0));
  const allInvoicesPaid = (ar?.invoices ?? []).length > 0 && (ar?.invoices ?? []).every((i) => i.open === 0);

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Top app bar */}
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} accessibilityLabel="Kembali">
            <BackIcon size={20} color="#111827" />
          </TouchableOpacity>
          <View style={styles.topTitle}>
            <HeadlineMd numberOfLines={1}>AR Collection</HeadlineMd>
            <Mono numberOfLines={1}>
              {ar?.outlet.id ?? activeOutletId ?? '-'} • {ar?.outlet.name ?? 'Pilih outlet'}
            </Mono>
          </View>
          <View style={[styles.gpsPill, {
            backgroundColor: isOnline ? '#F6FFF1' : '#FEF2F2',
            borderColor: isOnline ? 'rgba(22,163,74,0.3)' : 'rgba(220,38,38,0.3)',
          }]}>
            <View style={[styles.gpsDot, { backgroundColor: isOnline ? '#16A34A' : '#DC2626' }]} />
            <Mono style={{ color: isOnline ? '#006E2D' : '#991B1B' }}>{isOnline ? 'Online' : 'Offline'}</Mono>
          </View>
        </View>

        {/* Outlet selector */}
        {outlets.length > 0 && (
          <View style={styles.outletPickerWrap}>
            <TouchableOpacity
              style={styles.dropdownBtn}
              onPress={() => setPickerOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Pilih outlet"
            >
              <LabelSm numberOfLines={1} style={{ flex: 1, color: activeOutlet ? '#111827' : '#94A3B8' }}>
                {activeOutlet ? `${activeOutlet.id} • ${activeOutlet.name}` : 'Pilih outlet…'}
              </LabelSm>
              <ChevronDownIcon size={16} color="#475569" />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.body}>
          {/* Error banner */}
          {formError && (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <View style={styles.errorBannerContent}>
                <WarningIcon size={16} color="#DC2626" />
                <BodySm style={styles.errorBannerText}>{formError}</BodySm>
              </View>
              <TouchableOpacity onPress={() => setFormError(null)} accessibilityLabel="Tutup pesan galat">
                <LabelSm style={styles.errorBannerDismiss}>Tutup</LabelSm>
              </TouchableOpacity>
            </View>
          )}

          {/* Credit limit hero */}
          {ar && (
            <Card variant="outlined" padding="lg" style={styles.creditCard}>
              <View style={styles.rowBetween}>
                <LabelSm style={styles.muted}>Limit Kredit {formatCurrency(ar.outlet.creditLimit)}</LabelSm>
                <Mono>{utilization.toFixed(1)}%</Mono>
              </View>

              <View style={styles.creditGrid}>
                <View style={styles.creditCell}>
                  <Mono>Terpakai</Mono>
                  <Title style={styles.creditStrong}>{formatCurrency(ar.outstanding)}</Title>
                </View>
                <View style={[styles.creditCell, styles.creditCellRight]}>
                  <Mono>Sisa Limit</Mono>
                  <Title style={styles.creditRemaining}>{formatCurrency(remainingLimit)}</Title>
                </View>
              </View>

              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.max(0, Math.min(utilization, 100))}%` }]} />
              </View>
            </Card>
          )}

          {/* Empty invoices state */}
          {ar && ar.invoices.length === 0 && (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <SuccessIcon size={20} color="#475569" />
              </View>
              <Title>Tidak Ada Faktur Terbuka</Title>
              <BodySm style={styles.emptyText}>
                Seluruh tagihan piutang untuk {ar.outlet.name} telah lunas.
              </BodySm>
            </View>
          )}
          {ar && allInvoicesPaid && (
            <View style={styles.paidNote}>
              <SuccessIcon size={16} color="#16A34A" />
              <BodySm>Semua faktur sudah lunas.</BodySm>
            </View>
          )}

          {/* Open invoice selection */}
          <LabelSm style={styles.sectionLabel}>Pilih Faktur Terbuka</LabelSm>
          {(ar?.invoices ?? []).map((inv) => {
            const isSelected = selected.includes(inv.id);
            const isOpen = inv.open > 0;
            return (
              <TouchableOpacity
                key={inv.id}
                onPress={() => toggleInvoice(inv.id)}
                style={[styles.invoiceCard, isSelected && styles.invoiceCardSelected]}
                activeOpacity={0.85}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isSelected }}
              >
                <View style={styles.invoiceInfo}>
                  <View style={[styles.invoiceBadge, isOpen ? styles.badgeRed : styles.badgeGreen]}>
                    <View style={[styles.badgeDot, { backgroundColor: isOpen ? '#DC2626' : '#16A34A' }]} />
                    <LabelSm
                      numberOfLines={1}
                      style={{ color: isOpen ? '#991B1B' : '#006E2D' }}
                    >
                      {inv.faktur} • {isOpen ? 'Terbuka' : 'Lunas'}
                    </LabelSm>
                  </View>
                  <HeadlineMd style={styles.invoiceAmount}>{formatCurrency(inv.open)}</HeadlineMd>
                  <Mono numberOfLines={1} style={styles.invoiceMeta}>
                    {inv.salesman ?? '-'} • {inv.period ?? '-'} • {formatDate(inv.createdAt)}
                  </Mono>
                </View>
                <View style={[styles.checkbox, isSelected && styles.checkboxChecked]}>
                  {isSelected && <CheckIcon size={16} color="#84CC16" />}
                </View>
              </TouchableOpacity>
            );
          })}

          {/* Payment card */}
          <Card variant="outlined" padding="lg" style={styles.paymentCard}>
            <View style={styles.fieldBlock}>
              <LabelSm>Metode Pembayaran</LabelSm>
              <View style={styles.methodRow} accessibilityRole="radiogroup">
                {PAYMENT_METHODS.map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setMethod(m)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: method === m }}
                    style={[styles.methodChip, method === m && styles.methodChipActive]}
                  >
                    <LabelSm style={{ color: method === m ? '#FFFFFF' : '#475569' }}>{m}</LabelSm>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {selected.length === 1 && (
              <View style={styles.fieldBlock}>
                <LabelSm>Nominal Bayar (Bisa Sebagian)</LabelSm>
                <TextInput
                  style={styles.amountInput}
                  value={partialAmount}
                  onChangeText={(v) => { setPartialAmount(v); setFormError(null); }}
                  keyboardType="numeric"
                  placeholder="0"
                  placeholderTextColor="#94A3B8"
                />
              </View>
            )}

            {selected.length === 1 && (
              <View style={styles.fieldBlock}>
                <LabelSm>Tender (opsional, total harus sama dengan nominal)</LabelSm>
                {tenders.map((t, i) => (
                  <View key={i} style={styles.tenderRow}>
                    <View style={styles.methodRow}>
                      {PAYMENT_METHODS.map((m) => (
                        <TouchableOpacity
                          key={m}
                          onPress={() => updateTender(i, { method: m })}
                          style={[styles.methodChip, t.method === m && styles.methodChipActive]}
                        >
                          <LabelSm style={{ color: t.method === m ? '#FFFFFF' : '#475569' }}>{m}</LabelSm>
                        </TouchableOpacity>
                      ))}
                    </View>
                    <TextInput
                      style={styles.amountInput}
                      value={t.amount}
                      onChangeText={(v) => updateTender(i, { amount: v })}
                      keyboardType="numeric"
                      placeholder="Nominal tender"
                      placeholderTextColor="#94A3B8"
                    />
                    <TextInput
                      style={styles.amountInput}
                      value={t.reference}
                      onChangeText={(v) => updateTender(i, { reference: v })}
                      placeholder="No. referensi (opsional)"
                      placeholderTextColor="#94A3B8"
                    />
                    <TouchableOpacity onPress={() => removeTender(i)} accessibilityRole="button" accessibilityLabel="Hapus tender">
                      <LabelSm style={{ color: '#DC2626' }}>Hapus tender</LabelSm>
                    </TouchableOpacity>
                  </View>
                ))}
                <TouchableOpacity onPress={addTender} style={styles.addTenderBtn} accessibilityRole="button">
                  <LabelSm>+ Tambah tender</LabelSm>
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.previewBlock}>
              <View style={styles.rowBetween}>
                <Mono>Total Faktur Dipilih:</Mono>
                <Mono style={styles.previewStrong}>{formatCurrency(selectedTotal)}</Mono>
              </View>
              {selected.length === 1 && (
                <View style={styles.rowBetween}>
                  <Mono>Sisa Faktur:</Mono>
                  <LabelSm style={{ color: remainingInvoice === 0 && selectedTotal > 0 ? '#006E2D' : '#92400E' }}>
                    {formatCurrency(remainingInvoice)}
                  </LabelSm>
                </View>
              )}
            </View>

            <TouchableOpacity
              style={styles.proofBtn}
              onPress={takeProofPhoto}
              accessibilityRole="button"
              accessibilityLabel="Ambil foto bukti bayar"
            >
              <LabelSm>{proofUri ? 'Bukti Bayar Terlampir • Ganti Foto' : 'Lampirkan Bukti Bayar (Foto)'}</LabelSm>
            </TouchableOpacity>

            <Button
              variant="primary"
              fullWidth
              loading={paying}
              disabled={selected.length === 0}
              onPress={recordPayment}
              icon={<ChevronSingleRightIcon size={20} color="#111827" />}
              iconPosition="right"
            >
              Simpan Penagihan
            </Button>
          </Card>

          {/* Collection history */}
          <LabelSm style={styles.sectionLabel}>Riwayat Tagihan</LabelSm>
          {(history?.payments ?? []).map((p) => (
            <Card key={p.id} variant="outlined" style={styles.historyCard}>
              <View style={styles.historyInfo}>
                <View style={styles.historyTopRow}>
                  <Mono style={styles.historyId}>#{p.id}</Mono>
                  <View style={styles.historyChip}>
                    <LabelSm style={styles.historyChipText}>{p.method ?? 'Tunai'}</LabelSm>
                  </View>
                </View>
                <Mono numberOfLines={1}>
                  {formatDate(p.createdAt)}
                  {p.documentId != null ? ` • Faktur #${p.documentId}` : ''}
                </Mono>
                {p.note ? <BodySm numberOfLines={1}>{p.note}</BodySm> : null}
              </View>
              <Title style={styles.historyAmount}>{formatCurrency(p.amount)}</Title>
            </Card>
          ))}
          {history && history.payments.length === 0 && (
            <Card variant="outlined" style={styles.historyCard}>
              <BodySm>Belum ada pembayaran untuk outlet ini.</BodySm>
            </Card>
          )}
        </View>
      </ScrollView>
      <SearchableSelect
        visible={pickerOpen}
        title="Pilih Outlet"
        placeholder="Cari outlet…"
        options={outletOptions}
        emptyText="Outlet tidak ditemukan."
        onSelect={(id) => { setOutletId(Number(id)); setSelected([]); setPartialAmount(''); setFormError(null); }}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { flex: 1 },
  topBar: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 24, paddingTop: 16, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    justifyContent: 'center', alignItems: 'center',
  },
  topTitle: { flex: 1, minWidth: 0, gap: 2 },
  gpsPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9999,
    borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4,
  },
  gpsDot: { width: 8, height: 8, borderRadius: 4 },
  outletScroll: { paddingHorizontal: 24, paddingTop: 12, gap: 8 },
  outletPickerWrap: { paddingHorizontal: 24, paddingTop: 12 },
  dropdownBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, backgroundColor: '#FFFFFF',
  },
  chip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  body: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 32, gap: 12 },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    borderRadius: 8, borderWidth: 1, borderColor: 'rgba(220,38,38,0.3)',
    backgroundColor: '#FEF2F2', paddingHorizontal: 12, paddingVertical: 8,
  },
  errorBannerContent: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  errorBannerText: { color: '#991B1B', flex: 1 },
  errorBannerDismiss: { color: '#991B1B', textDecorationLine: 'underline' },
  creditCard: { gap: 8, borderRadius: 20 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  muted: { color: '#475569' },
  creditGrid: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  creditCell: { flex: 1, gap: 2 },
  creditCellRight: { alignItems: 'flex-end' },
  creditStrong: { fontFamily: FONT.bold, color: '#111827' },
  creditRemaining: { fontFamily: FONT.bold, color: '#1E40AF' },
  progressTrack: { width: '100%', height: 10, borderRadius: 5, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 5, backgroundColor: '#84CC16' },
  emptyCard: {
    borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: '#94A3B8',
    backgroundColor: '#FFFFFF', padding: 20, alignItems: 'center', gap: 8,
  },
  emptyIcon: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#F1F5F9',
    alignItems: 'center', justifyContent: 'center',
  },
  emptyText: { textAlign: 'center' },
  paidNote: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionLabel: { color: '#475569', marginTop: 4 },
  invoiceCard: {
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 20,
    padding: 14, flexDirection: 'row', alignItems: 'flex-start', gap: 12,
  },
  invoiceCardSelected: { borderWidth: 2, borderColor: '#111827' },
  invoiceInfo: { flex: 1, minWidth: 0, gap: 4 },
  invoiceBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    borderRadius: 9999, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2,
  },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeRed: { backgroundColor: '#FEF2F2', borderColor: 'rgba(220,38,38,0.3)' },
  badgeGreen: { backgroundColor: '#F6FFF1', borderColor: 'rgba(22,163,74,0.3)' },
  invoiceAmount: { fontFamily: FONT.bold, color: '#111827' },
  invoiceMeta: { color: '#475569' },
  checkbox: {
    width: 24, height: 24, borderRadius: 6,
    borderWidth: 1, borderColor: '#94A3B8', backgroundColor: '#F8FAFC',
    justifyContent: 'center', alignItems: 'center', marginTop: 2,
  },
  checkboxChecked: {
    width: 24, height: 24, borderRadius: 6,
    borderWidth: 1, borderColor: '#111827', backgroundColor: '#111827',
    justifyContent: 'center', alignItems: 'center', marginTop: 2,
  },
  paymentCard: { gap: 12, borderRadius: 20 },
  fieldBlock: { gap: 6 },
  tenderRow: {
    gap: 6, borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, padding: 8,
  },
  addTenderBtn: { alignSelf: 'flex-start', paddingVertical: 4 },
  proofBtn: {
    minHeight: 44, justifyContent: 'center', alignItems: 'center',
    borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF',
  },
  methodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  methodChip: {
    flexGrow: 1, alignItems: 'center', borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
  },
  methodChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  amountInput: {
    fontFamily: FONT.semibold,
    borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 10,
    fontSize: 16, color: '#111827', backgroundColor: '#F8FAFC',
  },
  previewBlock: { gap: 4 },
  previewStrong: { color: '#111827', fontFamily: FONT.semibold },
  historyCard: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
  },
  historyInfo: { flex: 1, minWidth: 0, gap: 4 },
  historyTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  historyId: { color: '#111827', fontFamily: FONT.semibold },
  historyChip: {
    borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F1F5F9',
    paddingHorizontal: 8, paddingVertical: 1,
  },
  historyChipText: { color: '#475569' },
  historyAmount: { fontFamily: FONT.bold, color: '#111827', flexShrink: 0 },
});

export default ArCollectionScreen;
