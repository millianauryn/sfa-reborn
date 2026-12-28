import React from 'react';
import { View, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { Card } from '../../components/Card';
import { HeadlineMd, Title, BodySm, LabelSm, Mono } from '../../components/Typography';
import { BackIcon } from '../../components/Icons';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface ArResponse {
  outlet: { id: number; name: string; ownerName: string | null; phone: string | null; creditLimit: number };
  invoicedTotal: number; paidTotal: number; outstanding: number; utilization: number;
  invoices: Array<{ id: number; faktur: string; amount: number; paid: number; open: number }>;
}
interface StockRow { productName: string | null; qty: number }
interface DocRow { id: number; status: string; grandTotal: number | null; createdAt: string }

/** Outlet 360: one page with AR, last orders, and latest outlet stock. */
export function OutletProfileScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const outletId = route.params?.outletId != null ? Number(route.params.outletId) : null;

  const { data: ar } = useQuery<ArResponse>({
    queryKey: ['ar', outletId],
    queryFn: () => api.get(`/ar?outlet_id=${outletId}`),
    enabled: outletId != null,
  });
  const { data: stocksData } = useQuery<{ stocks: StockRow[] }>({
    queryKey: ['outlet-stocks', outletId],
    queryFn: () => api.get(`/outlet-stocks?outlet_id=${outletId}`),
    enabled: outletId != null,
  });
  const { data: docsData } = useQuery<{ documents: DocRow[] }>({
    queryKey: ['documents-outlet', outletId],
    queryFn: () => api.get(`/documents?outlet_id=${outletId}&limit=5`),
    enabled: outletId != null,
  });

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} accessibilityLabel="Kembali">
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <HeadlineMd numberOfLines={1}>Profil Outlet</HeadlineMd>
          <BodySm numberOfLines={1}>{ar?.outlet.name ?? route.params?.outletName ?? 'Outlet'}</BodySm>
        </View>
      </View>

      <Card variant="outlined" padding="lg" style={styles.card}>
        <Title>Piutang</Title>
        <Mono style={styles.row}>Tagihan: {formatCurrency(ar?.invoicedTotal ?? 0)}</Mono>
        <Mono style={styles.row}>Terbayar: {formatCurrency(ar?.paidTotal ?? 0)}</Mono>
        <Mono style={styles.row}>Sisa: {formatCurrency(ar?.outstanding ?? 0)} • Limit {formatCurrency(ar?.outlet.creditLimit ?? 0)}</Mono>
        <TouchableOpacity style={styles.linkBtn} onPress={() => navigation.navigate('ArCollection', { outletId })}>
          <LabelSm style={{ color: '#1E40AF' }}>Tagih di AR Collection</LabelSm>
        </TouchableOpacity>
      </Card>

      <Card variant="outlined" padding="lg" style={styles.card}>
        <Title>Order Terakhir</Title>
        {(docsData?.documents ?? []).length === 0 ? (
          <BodySm>Belum ada order untuk outlet ini.</BodySm>
        ) : (docsData?.documents ?? []).map((d) => (
          <View key={d.id} style={styles.rowBetween}>
            <Mono>DOC-{String(d.id).padStart(4, '0')} • {d.status}</Mono>
            <Mono>{formatCurrency(d.grandTotal ?? 0)}</Mono>
          </View>
        ))}
        <Mono style={styles.meta}>Terbaru {docsData?.documents?.[0] ? formatDate(docsData.documents[0].createdAt) : '-'}</Mono>
      </Card>

      <Card variant="outlined" padding="lg" style={styles.card}>
        <Title>Stock Outlet Terakhir</Title>
        {(stocksData?.stocks ?? []).length === 0 ? (
          <BodySm>Belum ada opname stock outlet ini.</BodySm>
        ) : (stocksData?.stocks ?? []).map((s, i) => (
          <View key={i} style={styles.rowBetween}>
            <BodySm numberOfLines={1} style={{ flex: 1 }}>{s.productName ?? 'Produk'}</BodySm>
            <Mono>{s.qty}</Mono>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center', alignItems: 'center',
  },
  card: { gap: 8 },
  row: { color: '#111827' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  meta: { color: '#64748B' },
  linkBtn: { alignSelf: 'flex-start', paddingVertical: 4 },
});

export default OutletProfileScreen;
