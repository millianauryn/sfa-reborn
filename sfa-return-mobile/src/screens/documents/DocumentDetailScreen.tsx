import React, { useState } from 'react';
import {
  View, ScrollView, Alert, RefreshControl, StyleSheet, ActivityIndicator, TouchableOpacity,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Mono } from '../../components/Typography';
import { BackIcon, CheckIcon, TrashIcon } from '../../components/Icons';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface DetailResponse {
  document: any; // header + orderLines + parsed kwitansi
}

export function DocumentDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canMutate = user?.role === 'superadmin' || user?.role === 'officer';
  const [busy, setBusy] = useState<'finalize' | 'delete' | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const id: number = route.params?.id;
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['document', id],
    queryFn: () => api.get<DetailResponse>(`/documents/${id}`),
    enabled: id !== undefined,
  });

  const doc = data?.document;
  const isDraft = doc?.status === 'Draft';

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['document', id] });
    queryClient.invalidateQueries({ queryKey: ['documents'] });
  };

  const finalize = async () => {
    setBusy('finalize');
    try {
      await api.post(`/documents/${id}/finalize`);
      invalidate();
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Dokumen tidak dapat difinalisasi');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    Alert.alert('Hapus Dokumen', `Hapus dokumen #${id}? Tindakan ini tidak dapat dibatalkan.`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete');
          try {
            await api.delete(`/documents/${id}`);
            invalidate();
            navigation.goBack();
          } catch (e: any) {
            Alert.alert('Gagal', e?.message ?? 'Dokumen tidak dapat dihapus');
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  return (
    <View style={styles.container}>
      {/* Header: back, title, doc number, status pill */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Kembali ke Orders"
          >
            <BackIcon size={20} color="#111827" />
          </TouchableOpacity>

          <View style={styles.headerTitle}>
            <HeadlineMd numberOfLines={1}>
              {doc && !isDraft ? 'Document Detail' : 'Order Detail'}
            </HeadlineMd>
            <Mono numberOfLines={1}>
              {doc ? `DOC-${String(doc.id).padStart(4, '0')}` : 'Memuat dokumen…'}
            </Mono>
          </View>
        </View>

        {doc ? (
          <StatusBadge
            status={isDraft ? 'warning' : 'success'}
            label={doc.status ?? '-'}
          />
        ) : null}
      </View>

      {isLoading && (
        <View style={styles.center}>
          <Card variant="outlined" padding="lg" style={styles.stateCard}>
            <ActivityIndicator size="small" color="#111827" />
            <BodySm>Memuat dokumen…</BodySm>
          </Card>
        </View>
      )}

      {!isLoading && (isError || !doc) && (
        <View style={styles.center}>
          <Card variant="outlined" padding="lg" style={styles.stateCard}>
            <BodySm>Dokumen tidak ditemukan.</BodySm>
            <Button variant="outlined" size="sm" onPress={() => refetch()}>
              Coba Lagi
            </Button>
          </Card>
        </View>
      )}

      {!isLoading && !isError && doc && (
        <>
          <ScrollView
            style={styles.scroll}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {/* Meta card */}
            <Card variant="outlined" padding="lg" style={styles.metaCard}>
              <View style={styles.metaFullRow}>
                <Mono>Salesman</Mono>
                <Title>{doc.salesman ?? '-'}</Title>
              </View>

              <View style={styles.metaGrid}>
                <View style={styles.metaCell}>
                  <Mono>Periode</Mono>
                  <BodySm style={styles.metaValue}>{doc.period ?? '-'}</BodySm>
                </View>
                <View style={styles.metaCell}>
                  <Mono>Wilayah</Mono>
                  <BodySm style={styles.metaValue}>{doc.wilayah ?? '-'}</BodySm>
                </View>
                <View style={styles.metaCell}>
                  <Mono>Diubah</Mono>
                  <BodySm style={styles.metaValue}>{formatDate(doc.updatedAt)}</BodySm>
                </View>
                <View style={styles.metaCell}>
                  <Mono>Total</Mono>
                  <BodySm style={[styles.metaValue, { color: '#006E2D' }]}>
                    {formatCurrency(doc.grandTotal ?? 0)}
                  </BodySm>
                </View>
                <View style={styles.metaCell}>
                  <Mono>Jenis</Mono>
                  <BodySm style={styles.metaValue}>{String(doc.docKind ?? 'sales').toUpperCase()}</BodySm>
                </View>
                <View style={styles.metaCell}>
                  <Mono>Status</Mono>
                  <BodySm style={styles.metaValue}>{doc.status ?? '-'}</BodySm>
                </View>
              </View>

              {doc.product ? (
                <View style={styles.metaFullRowBottom}>
                  <Mono>Produk</Mono>
                  <BodySm style={styles.metaValue}>{doc.product}</BodySm>
                </View>
              ) : null}
            </Card>

            {/* Order lines (ESKA FOrderD1 equivalent) */}
            {(doc.orderLines?.length ?? 0) > 0 && (
              <Card variant="outlined" padding="lg" style={styles.linesCard}>
                <View style={styles.rowBetween}>
                  <Title>Rincian Item ({doc.orderLines.length} SKU)</Title>
                </View>

                <View style={styles.lineList}>
                  {doc.orderLines.map((l: any, idx: number) => (
                    <View
                      key={l.id}
                      style={[styles.lineRow, idx > 0 && styles.lineRowDivider]}
                    >
                      <View style={styles.rowBetween}>
                        <Body numberOfLines={1} style={styles.lineName}>
                          {l.productName ?? `Produk #${l.productId}`}
                        </Body>
                        <Mono style={styles.lineAmount}>{formatCurrency(l.amount ?? 0)}</Mono>
                      </View>
                      <View style={styles.rowBetween}>
                        <Mono>
                          {l.qty} {l.uom} • @{formatCurrency(l.unitPrice ?? 0)}
                        </Mono>
                        {(l.discount ?? 0) > 0 && (
                          <View style={styles.infoPill}>
                            <Mono style={{ color: '#1E40AF' }}>Diskon {formatCurrency(l.discount)}</Mono>
                          </View>
                        )}
                        {l.uom === 'Bonus' && (
                          <View style={styles.successPill}>
                            <Mono style={{ color: '#006E2D' }}>Bonus</Mono>
                          </View>
                        )}
                      </View>
                    </View>
                  ))}
                </View>

                {doc.grandTotal != null && (
                  <View style={styles.summaryBlock}>
                    <View style={styles.summaryRow}>
                      <BodySm>Subtotal</BodySm>
                      <Mono>{formatCurrency(doc.subtotal ?? 0)}</Mono>
                    </View>
                    <View style={styles.summaryRow}>
                      <BodySm>Diskon</BodySm>
                      <Mono style={{ color: '#006E2D' }}>-{formatCurrency(doc.discountTotal ?? 0)}</Mono>
                    </View>
                    <View style={styles.summaryRow}>
                      <BodySm>PPN {doc.taxRate ?? 0}%</BodySm>
                      <Mono>{formatCurrency(doc.taxTotal ?? 0)}</Mono>
                    </View>
                    <View style={[styles.summaryRow, styles.grandRow]}>
                      <Title>Grand Total</Title>
                      <HeadlineMd style={{ color: '#1E40AF' }}>
                        {formatCurrency(doc.grandTotal)}
                      </HeadlineMd>
                    </View>
                  </View>
                )}
              </Card>
            )}

            {/* Kwitansi */}
            {doc.kwitansi && (
              <>
                <Title style={styles.sectionTitle}>Kwitansi</Title>
                <Card variant="outlined" padding="lg" style={styles.sectionCard}>
                  <View style={styles.rowBetween}>
                    <Body>Penerima</Body>
                    <Mono>{doc.kwitansi.penerima ?? '-'}</Mono>
                  </View>
                  <View style={styles.rowBetween}>
                    <Body>Jumlah Uang</Body>
                    <Mono>{doc.kwitansi.jumlahUang ?? '-'}</Mono>
                  </View>
                  <View style={styles.rowBetween}>
                    <Body>Terbilang</Body>
                    <Mono style={styles.terbilang} numberOfLines={2}>{doc.kwitansi.terbilang ?? '-'}</Mono>
                  </View>
                </Card>
              </>
            )}

            {/* Locked notes */}
            {canMutate && !isDraft && (
              <Card variant="outlined" padding="lg" style={styles.lockedCard}>
                <BodySm>Dokumen Final terkunci — tidak dapat diubah atau dihapus.</BodySm>
              </Card>
            )}
            {!canMutate && (
              <Card variant="outlined" padding="lg" style={styles.lockedCard}>
                <BodySm>Role observer: akses baca saja.</BodySm>
              </Card>
            )}
          </ScrollView>

          {/* Draft actions, pinned like the Stitch footer */}
          {canMutate && isDraft && (
            <View style={styles.footer}>
              <Button
                variant="outlined"
                fullWidth
                loading={busy === 'delete'}
                onPress={remove}
                icon={<TrashIcon size={18} color="#DC2626" />}
                iconPosition="left"
                textStyle={{ color: '#991B1B' }}
                style={styles.deleteBtn}
              >
                Hapus Draft
              </Button>

              <TouchableOpacity
                style={[styles.finalizeBtn, busy !== null && styles.finalizeBtnBusy]}
                onPress={finalize}
                disabled={busy !== null}
                accessibilityRole="button"
                accessibilityLabel="Finalisasi dan kirim dokumen"
              >
                <Title style={{ color: '#FFFFFF', flex: 1, textAlign: 'center' }}>
                  {busy === 'finalize' ? 'Memproses…' : 'Finalisasi & Kirim'}
                </Title>
                <View style={styles.finalizeIcon}>
                  {busy === 'finalize'
                    ? <ActivityIndicator size="small" color="#111827" />
                    : <CheckIcon size={18} color="#111827" />}
                </View>
              </TouchableOpacity>
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center', alignItems: 'center',
  },
  headerTitle: { flex: 1, minWidth: 0 },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 24 },
  center: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
  stateCard: { alignItems: 'center', gap: 12 },
  metaCard: { marginHorizontal: 16, marginTop: 8, gap: 12 },
  metaFullRow: { gap: 2, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 10 },
  metaCell: { width: '47%', gap: 2 },
  metaValue: { color: '#111827' },
  metaFullRowBottom: { gap: 2, paddingTop: 4 },
  linesCard: { marginHorizontal: 16, marginTop: 12, gap: 12 },
  rowBetween: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12,
  },
  lineList: { gap: 0 },
  lineRow: { gap: 4, paddingBottom: 12 },
  lineRowDivider: { paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  lineName: { flex: 1, fontWeight: '600' },
  lineAmount: { color: '#111827', fontWeight: '600' },
  infoPill: {
    borderRadius: 9999, backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 2,
  },
  successPill: {
    borderRadius: 9999, backgroundColor: '#F6FFF1', paddingHorizontal: 8, paddingVertical: 2,
  },
  summaryBlock: { paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0', gap: 6 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  grandRow: { paddingTop: 8, marginTop: 2, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  sectionTitle: { marginHorizontal: 16, marginTop: 20, marginBottom: 8 },
  sectionCard: { marginHorizontal: 16, gap: 0 },
  sectionRow: { gap: 4, paddingBottom: 10 },
  sectionRowDivider: { paddingTop: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  terbilang: { flex: 1, textAlign: 'right', flexShrink: 1 },
  lockedCard: { marginHorizontal: 16, marginTop: 20 },
  footer: {
    backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0',
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 8,
    shadowColor: '#111827', shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.08, shadowRadius: 24, elevation: 12,
  },
  deleteBtn: { borderColor: '#DC2626' },
  finalizeBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#111827', borderRadius: 9999,
    paddingLeft: 24, paddingRight: 6, paddingVertical: 6,
  },
  finalizeBtnBusy: { opacity: 0.7 },
  finalizeIcon: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#84CC16',
    justifyContent: 'center', alignItems: 'center',
  },
});

export default DocumentDetailScreen;
