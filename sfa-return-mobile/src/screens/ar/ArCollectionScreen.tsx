import React, { useMemo, useState } from 'react';
import {
  View, Text, ScrollView, Alert, StyleSheet, TouchableOpacity, RefreshControl, TextInput,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useOfflineStore } from '../../stores';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { HeadlineMd, Title, Body, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { DollarIcon, BackIcon, CheckIcon } from '../../components/Icons';
import { enqueue } from '../../services/offlineQueue';
import { formatCurrency, formatDate } from '../../utils/formatters';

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

const PAYMENT_METHODS = ['Tunai', 'Transfer', 'Cheq', 'Giro'] as const;

export function ArCollectionScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { isOnline } = useOffline();
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);

  const [outletId, setOutletId] = useState<number | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [method, setMethod] = useState<string>('Tunai');
  const [partialAmount, setPartialAmount] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [paying, setPaying] = useState(false);

  const { data: outletsData } = useQuery({
    queryKey: ['outlets'],
    queryFn: () => api.get<OutletsResponse>('/outlets'),
    staleTime: 600_000,
  });
  const outlets = outletsData?.outlets ?? [];
  const activeOutletId = outletId ?? outlets[0]?.id ?? null;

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
    // A single selected invoice can be paid partially; default to its open amount.
    const inv = (ar?.invoices ?? []).find((i) => i.id === id);
    setPartialAmount(next.length === 1 && inv ? String(inv.open) : '');
  };

  const recordPayment = async () => {
    if (activeOutletId == null || selected.length === 0 || selectedTotal <= 0) {
      Alert.alert('Validasi', 'Pilih minimal satu faktur terbuka.');
      return;
    }
    const single = selected.length === 1
      ? ar?.invoices.find((i) => i.id === selected[0])
      : undefined;
    const parsedPartial = Number(partialAmount.replace(/[^0-9]/g, ''));
    if (single && (!Number.isFinite(parsedPartial) || parsedPartial <= 0)) {
      Alert.alert('Validasi', 'Nominal pembayaran harus lebih dari 0.');
      return;
    }
    if (single && parsedPartial > single.open) {
      Alert.alert('Validasi', `Nominal melebihi sisa tagihan (${formatCurrency(single.open)}).`);
      return;
    }
    setPaying(true);
    try {
      for (const documentId of selected) {
        const invoice = ar?.invoices.find((i) => i.id === documentId);
        const payload = {
          outletId: activeOutletId,
          documentId,
          amount: single ? parsedPartial : (invoice?.open ?? 0),
          method,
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
      if (isOnline) {
        await refetch();
        queryClient.invalidateQueries({ queryKey: ['ar', activeOutletId] });
        queryClient.invalidateQueries({ queryKey: ['payments', activeOutletId] });
        Alert.alert('Berhasil', 'Pembayaran tercatat di server.');
      } else {
        Alert.alert('Tersimpan Offline', 'Pembayaran masuk antrian sync.');
      }
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Pembayaran tidak dapat dicatat');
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

  return (
    <View style={styles.container}>
    <ScrollView style={styles.scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />} keyboardShouldPersistTaps="handled">
      {/* Top bar */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <View style={styles.topTitle}>
          <HeadlineMd>Penagihan AR</HeadlineMd>
          <BodySm numberOfLines={1}>{ar?.outlet.name ?? 'Pilih outlet'}</BodySm>
        </View>
        <View style={styles.gpsPill}>
          <View style={styles.gpsDot} />
          <Mono style={{ color: '#006E2D' }}>{isOnline ? 'Online' : 'Offline'}</Mono>
        </View>
      </View>

      {/* Outlet selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.outletScroll}>
        {outlets.map((o) => (
          <TouchableOpacity
            key={o.id}
            onPress={() => { setOutletId(o.id); setSelected([]); }}
            style={[styles.chip, activeOutletId === o.id && styles.chipActive]}
          >
            <LabelSm style={{ color: activeOutletId === o.id ? '#FFFFFF' : '#475569' }}>{o.name}</LabelSm>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Credit limit card */}
      {ar && (
        <Card variant="action" style={styles.card}>
          <View style={styles.creditHeader}>
            <Label style={{ color: '#475569', fontSize: 12 }}>Sisa Limit Kredit Outlet</Label>
            <Mono>{utilization.toFixed(1)}% Terpakai</Mono>
          </View>
          <Body>
            Terpakai {formatCurrency(ar.outstanding)} / Limit {formatCurrency(ar.outlet.creditLimit)}
          </Body>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.min(utilization, 100)}%` }]} />
          </View>
        </Card>
      )}

      {/* Invoice list */}
      <Label style={styles.sectionLabel}>Pilih Faktur Penagihan</Label>
      {(ar?.invoices ?? []).map((inv) => {
        const isSelected = selected.includes(inv.id);
        return (
          <TouchableOpacity
            key={inv.id}
            onPress={() => toggleInvoice(inv.id)}
            style={[styles.invoiceCard, isSelected && styles.invoiceCardSelected]}
            activeOpacity={0.85}
          >
            <View style={styles.invoiceInfo}>
              <View style={styles.invoiceTitleRow}>
                <Mono style={styles.invoiceFaktur}>{inv.faktur}</Mono>
                <View style={inv.open > 0 ? styles.badgeRed : styles.badgeGreen}>
                  <Mono style={inv.open > 0 ? { color: '#991B1B' } : { color: '#006E2D' }}>
                    {inv.open > 0 ? `Terbuka • ${formatCurrency(inv.open)}` : 'Lunas'}
                  </Mono>
                </View>
              </View>
              <Title style={styles.invoiceAmount}>{formatCurrency(inv.amount)}</Title>
              <Mono style={styles.invoiceMeta}>
                {inv.salesman ?? '-'} • {inv.period ?? '-'} • {formatDate(inv.createdAt)}
              </Mono>
            </View>
            <View style={isSelected ? styles.checkboxChecked : styles.checkbox}>
              {isSelected && <CheckIcon size={16} color="#FFFFFF" />}
            </View>
          </TouchableOpacity>
        );
      })}
      {ar && ar.invoices.length === 0 && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Tidak ada faktur terbuka untuk outlet ini.</BodySm>
        </Card>
      )}
      {ar && ar.invoices.length > 0 && ar.invoices.every((i) => i.open === 0) && selected.length === 0 && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Semua faktur sudah lunas. 👍</BodySm>
        </Card>
      )}

      {/* CTA */}
      {selected.length > 0 && (
        <Card variant="outlined" style={styles.card}>
          <View style={styles.totalRow}>
            <Label style={{ color: '#475569' }}>Total Faktur Dipilih</Label>
            <Title>{formatCurrency(selectedTotal)}</Title>
          </View>
          <Label style={{ color: '#475569', fontSize: 12 }}>Metode Pembayaran</Label>
          <View style={styles.methodRow}>
            {PAYMENT_METHODS.map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => setMethod(m)}
                style={[styles.methodChip, method === m && styles.methodChipActive]}
              >
                <LabelSm style={{ color: method === m ? '#FFFFFF' : '#475569' }}>{m}</LabelSm>
              </TouchableOpacity>
            ))}
          </View>
          {selected.length === 1 && (
            <>
              <Label style={{ color: '#475569', fontSize: 12 }}>Nominal Bayar (bisa sebagian)</Label>
              <TextInput
                style={styles.amountInput}
                value={partialAmount}
                onChangeText={setPartialAmount}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor="#94A3B8"
              />
            </>
          )}
        </Card>
      )}

      {/* Payment history */}
      <Label style={styles.sectionLabel}>Riwayat Pembayaran Terakhir</Label>
      {(history?.payments ?? []).map((p) => (
        <Card key={p.id} variant="outlined" style={styles.historyCard} padding="sm">
          <View style={styles.totalRow}>
            <Mono style={{ color: '#111827', fontWeight: '600' }}>{p.method ?? 'Tunai'}</Mono>
            <Title style={{ fontSize: 16 }}>{formatCurrency(p.amount)}</Title>
          </View>
          <Mono style={styles.invoiceMeta}>
            {p.documentId != null ? `Faktur #${p.documentId} • ` : ''}{formatDate(p.createdAt)}
          </Mono>
          {p.note ? <BodySm numberOfLines={1}>{p.note}</BodySm> : null}
        </Card>
      ))}
      {history && history.payments.length === 0 && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Belum ada pembayaran untuk outlet ini.</BodySm>
        </Card>
      )}
    </ScrollView>

    {/* Sticky checkout: total and save stay reachable while scrolling */}
    <View style={styles.stickyBar}>
      <View style={styles.stickyTotals}>
        <Label style={{ color: '#475569' }}>Total Dipilih</Label>
        <Title style={{ color: '#16A34A' }}>{formatCurrency(selectedTotal)}</Title>
      </View>
      <Button
        variant="primary"
        loading={paying}
        disabled={selected.length === 0}
        onPress={recordPayment}
        icon={<DollarIcon size={18} color="#FFFFFF" />}
        iconPosition="left"
      >
        Simpan Pembayaran
      </Button>
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { flex: 1 },
  stickyBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0',
  },
  stickyTotals: { flex: 1, minWidth: 0, gap: 1 },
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
  gpsPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 9999, borderWidth: 1, borderColor: 'rgba(22,163,74,0.3)',
    backgroundColor: '#F6FFF1', paddingHorizontal: 8, paddingVertical: 4,
  },
  gpsDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' },
  outletScroll: { paddingHorizontal: 16, marginTop: 4 },
  chip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    marginRight: 8,
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  card: { marginHorizontal: 16, marginTop: 12, gap: 10 },
  creditHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  progressTrack: { width: '100%', height: 8, borderRadius: 4, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: '#84CC16' },
  sectionLabel: { marginHorizontal: 16, marginTop: 16, marginBottom: 4, color: '#475569', fontSize: 12 },
  invoiceCard: {
    marginHorizontal: 16, marginBottom: 10,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 20,
    padding: 16, flexDirection: 'row', alignItems: 'flex-start', gap: 12,
  },
  invoiceCardSelected: { borderWidth: 2, borderColor: '#111827' },
  invoiceInfo: { flex: 1, minWidth: 0, gap: 6 },
  invoiceTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  invoiceFaktur: { color: '#111827', fontWeight: '600', fontSize: 14 },
  invoiceAmount: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: '#111827' },
  invoiceMeta: { color: '#475569' },
  badgeRed: {
    borderRadius: 9999, borderWidth: 1, borderColor: 'rgba(220,38,38,0.3)',
    backgroundColor: '#FEF2F2', paddingHorizontal: 8, paddingVertical: 2,
  },
  badgeGreen: {
    borderRadius: 9999, borderWidth: 1, borderColor: 'rgba(22,163,74,0.3)',
    backgroundColor: '#F6FFF1', paddingHorizontal: 8, paddingVertical: 2,
  },
  checkbox: {
    width: 24, height: 24, borderRadius: 6,
    borderWidth: 1, borderColor: '#94A3B8', backgroundColor: '#F8FAFC',
    justifyContent: 'center', alignItems: 'center', marginTop: 2,
  },
  checkboxChecked: {
    width: 24, height: 24, borderRadius: 6,
    backgroundColor: '#111827', justifyContent: 'center', alignItems: 'center', marginTop: 2,
  },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  methodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  methodChip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  methodChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  amountInput: {
    fontFamily: FONT.semibold,
    borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 10,
    fontSize: 18, color: '#111827', backgroundColor: '#FFFFFF',
  },
  historyCard: { marginHorizontal: 16, marginBottom: 10, gap: 6 },
});

export default ArCollectionScreen;
