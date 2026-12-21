import React, { useState } from 'react';
import {
  View, Text, ScrollView, Alert, RefreshControl, StyleSheet,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, Mono } from '../../components/Typography';
import { FileIcon, CheckIcon, TrashIcon, ChevronRightIcon } from '../../components/Icons';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface DetailResponse {
  document: any; // header + golonganRows + criteriaRows + parsed kwitansi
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

  if (isLoading) {
    return <View style={styles.center}><BodySm>Memuat dokumen…</BodySm></View>;
  }
  if (isError || !doc) {
    return <View style={styles.center}><BodySm>Dokumen tidak ditemukan.</BodySm></View>;
  }

  const isDraft = doc.status === 'Draft';

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.scrollContent}
    >
      <View style={styles.header}>
        <HeadlineMd>Dokumen #{doc.id}</HeadlineMd>
        <View style={styles.headerBadges}>
          <StatusBadge status={isDraft ? 'warning' : 'success'} label={doc.status} />
          <StatusBadge status="info" label={String(doc.docKind ?? 'sales').toUpperCase()} />
        </View>
      </View>

      {/* Header info */}
      <Card variant="action" style={styles.card}>
        <View style={styles.infoGrid}>
          <Label style={styles.infoLabel}>Salesman</Label>
          <Title style={styles.infoValue}>{doc.salesman ?? '-'}</Title>
          <Label style={styles.infoLabel}>Produk</Label>
          <Title style={styles.infoValue}>{doc.product ?? '-'}</Title>
          <Label style={styles.infoLabel}>Periode</Label>
          <Title style={styles.infoValue}>{doc.period ?? '-'}</Title>
          <Label style={styles.infoLabel}>Wilayah</Label>
          <Title style={styles.infoValue}>{doc.wilayah ?? '-'}</Title>
          <Label style={styles.infoLabel}>Insentif Total</Label>
          <Title style={[styles.infoValue, { color: '#16A34A' }]}>
            {formatCurrency(doc.insentifTotal ?? 0)}
          </Title>
          <Label style={styles.infoLabel}>Diubah</Label>
          <Mono style={styles.infoValue}>{formatDate(doc.updatedAt)}</Mono>
        </View>
      </Card>

      {/* Order lines (ESKA FOrderD1 equivalent) */}
      {(doc.orderLines?.length ?? 0) > 0 && (
        <>
          <Title style={styles.sectionTitle}>Rincian Item ({doc.orderLines.length} SKU)</Title>
          {doc.orderLines.map((l: any) => (
            <Card key={l.id} variant="outlined" style={styles.rowCard} padding="sm">
              <View style={styles.rowBetween}>
                <Body>{l.productName ?? `Produk #${l.productId}`}</Body>
                <Mono>{formatCurrency(l.amount ?? 0)}</Mono>
              </View>
              <View style={styles.rowBetween}>
                <Mono>{l.qty} {l.uom} • @{formatCurrency(l.unitPrice ?? 0)}</Mono>
                {(l.discount ?? 0) > 0 && <Mono style={{ color: '#DC2626' }}>-{formatCurrency(l.discount)}</Mono>}
              </View>
            </Card>
          ))}
          {doc.grandTotal != null && (
            <Card variant="outlined" style={styles.rowCard} padding="sm">
              <View style={styles.rowBetween}><Mono>Subtotal</Mono><Mono>{formatCurrency(doc.subtotal ?? 0)}</Mono></View>
              <View style={styles.rowBetween}><Mono>Diskon</Mono><Mono>-{formatCurrency(doc.discountTotal ?? 0)}</Mono></View>
              <View style={styles.rowBetween}><Mono>PPN {doc.taxRate ?? 0}%</Mono><Mono>{formatCurrency(doc.taxTotal ?? 0)}</Mono></View>
              <View style={styles.rowBetween}><Body>Grand Total</Body><Title>{formatCurrency(doc.grandTotal)}</Title></View>
            </Card>
          )}
        </>
      )}

      {/* Golongan rows */}
      {(doc.golonganRows?.length ?? 0) > 0 && (
        <>
          <Title style={styles.sectionTitle}>Golongan Produk</Title>
          {doc.golonganRows.map((g: any) => (
            <Card key={g.id} variant="outlined" style={styles.rowCard} padding="sm">
              <View style={styles.rowBetween}>
                <Body>{g.label ?? '-'}</Body>
                <Mono>Ach {formatCurrency(g.achievement ?? 0)}</Mono>
              </View>
              <View style={styles.rowBetween}>
                <Mono>Target {formatCurrency(g.target ?? 0)}</Mono>
                {g.isGroup === 1 && <StatusBadge status="info" label="GRUP" />}
              </View>
            </Card>
          ))}
        </>
      )}

      {/* Criteria rows */}
      {(doc.criteriaRows?.length ?? 0) > 0 && (
        <>
          <Title style={styles.sectionTitle}>Kriteria</Title>
          {doc.criteriaRows.map((c: any) => (
            <Card key={c.id} variant="outlined" style={styles.rowCard} padding="sm">
              <View style={styles.rowBetween}>
                <Body>{c.label}</Body>
                <Mono>
                  {c.achievementValue ?? 0} / {c.targetValue ?? 0} {c.targetUnit ?? ''}
                </Mono>
              </View>
              {(c.percentage != null || c.incentiveAmount != null) && (
                <View style={styles.rowBetween}>
                  {c.percentage != null && <Mono>{c.percentage}%</Mono>}
                  {c.incentiveAmount != null && (
                    <Mono style={{ color: '#16A34A' }}>{formatCurrency(c.incentiveAmount)}</Mono>
                  )}
                </View>
              )}
            </Card>
          ))}
        </>
      )}

      {/* Kwitansi */}
      {doc.kwitansi && (
        <>
          <Title style={styles.sectionTitle}>Kwitansi</Title>
          <Card variant="outlined" style={styles.rowCard} padding="sm">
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

      {/* Actions */}
      {canMutate && isDraft && (
        <View style={styles.actions}>
          <Button
            variant="primary"
            fullWidth
            loading={busy === 'finalize'}
            onPress={finalize}
            icon={<CheckIcon size={18} color="#16A34A" />}
            iconPosition="left"
          >
            Finalisasi Dokumen
          </Button>
          <Button
            variant="outlined"
            fullWidth
            loading={busy === 'delete'}
            onPress={remove}
            icon={<TrashIcon size={18} color="#DC2626" />}
            iconPosition="left"
            textStyle={{ color: '#DC2626' }}
            style={styles.deleteBtn}
          >
            Hapus Draft
          </Button>
        </View>
      )}
      {canMutate && !isDraft && (
        <Card variant="outlined" style={styles.lockedCard}>
          <BodySm>Dokumen Final terkunci — tidak dapat diubah atau dihapus.</BodySm>
        </Card>
      )}
      {!canMutate && (
        <Card variant="outlined" style={styles.lockedCard}>
          <BodySm>Role observer: akses baca saja.</BodySm>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F8FAFC' },
  scrollContent: { paddingBottom: 32 },
  header: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8, gap: 10 },
  headerBadges: { flexDirection: 'row', gap: 8 },
  card: { marginHorizontal: 24, marginTop: 8 },
  infoGrid: { gap: 6 },
  infoLabel: { color: '#475569', fontSize: 12 },
  infoValue: { flex: 1 },
  sectionTitle: { marginHorizontal: 24, marginTop: 24, marginBottom: 10 },
  rowCard: { marginHorizontal: 24, marginBottom: 8, gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  terbilang: { flex: 1, textAlign: 'right', flexShrink: 1 },
  actions: { marginHorizontal: 24, marginTop: 24, gap: 10 },
  deleteBtn: { borderColor: '#DC2626' },
  lockedCard: { marginHorizontal: 24, marginTop: 24 },
});

export default DocumentDetailScreen;
