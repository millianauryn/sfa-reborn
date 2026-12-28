import React, { useMemo, useState } from 'react';
import {
  View, TextInput, ScrollView, Alert, RefreshControl, StyleSheet, TouchableOpacity,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon, CheckIcon, ChevronRightIcon, CloseIcon, SearchIcon } from '../../components/Icons';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface DocumentsResponse { documents: any[]; total: number }

function statusMeta(status: string | undefined): { status: 'success' | 'warning'; label: string } {
  if (status === 'Final') return { status: 'success', label: 'Disetujui' };
  if (status === 'Draft') return { status: 'warning', label: 'Menunggu Review' };
  return { status: 'warning', label: status ?? 'Draft' };
}

export function SpvDocumentScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canApprove = user?.role === 'superadmin' || user?.role === 'officer';
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, refetch, isLoading, isError } = useQuery({
    queryKey: ['documents'],
    queryFn: () => api.get<DocumentsResponse>('/documents?limit=500'),
    staleTime: 60_000,
  });

  const documents = useMemo(() => {
    const all = data?.documents ?? [];
    const q = search.trim().toLowerCase();
    return all
      .filter((d: any) => d.docKind === 'spv')
      .filter((d: any) => !q || [d.salesman, d.period, d.wilayah]
        .some((v: any) => v?.toLowerCase?.().includes(q)));
  }, [data, search]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const finalize = async (id: number) => {
    setBusyId(id);
    try {
      await api.post(`/documents/${id}/finalize`);
      queryClient.invalidateQueries({ queryKey: ['documents'] });
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Dokumen tidak dapat difinalisasi');
    } finally {
      setBusyId(null);
    }
  };

  const drafts = documents.filter((d: any) => d.status === 'Draft').length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
            >
              <BackIcon size={20} color="#111827" />
            </TouchableOpacity>
            <HeadlineMd numberOfLines={1} style={styles.headerTitle}>Spv Document</HeadlineMd>
          </View>
          <View style={styles.viewPill}>
            <View style={styles.viewDot} />
            <Mono style={styles.viewText}>SPV View</Mono>
          </View>
        </View>

        <View style={styles.searchWrap}>
          <SearchIcon size={16} color="#475569" />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari dokumen, sales, atau outlet..."
            placeholderTextColor="#475569"
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
          />
          {search.length > 0 && (
            <TouchableOpacity
              style={styles.clearBtn}
              onPress={() => setSearch('')}
              accessibilityRole="button"
              accessibilityLabel="Hapus pencarian"
            >
              <CloseIcon size={14} color="#475569" />
            </TouchableOpacity>
          )}
        </View>

        <Mono style={styles.headerMeta}>
          {documents.length} dokumen • {drafts} draft menunggu
        </Mono>
      </View>

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {isLoading && (
          <Card variant="outlined" padding="none" style={styles.listCard}>
            <View style={[styles.skeletonRow, styles.rowDivider]}>
              <View style={styles.skeletonLeft}>
                <View style={styles.skeletonBarShort} />
                <View style={styles.skeletonBarLong} />
                <View style={styles.skeletonAmount} />
              </View>
              <View style={styles.skeletonCircle} />
            </View>
            <View style={styles.skeletonRow}>
              <View style={styles.skeletonLeft}>
                <View style={styles.skeletonBarShort} />
                <View style={styles.skeletonBarLong} />
                <View style={styles.skeletonAmount} />
              </View>
              <View style={styles.skeletonCircle} />
            </View>
          </Card>
        )}

        {isError && (
          <View style={styles.errorBanner}>
            <BodySm style={styles.errorText}>Gagal memuat dokumen supervisor.</BodySm>
            <TouchableOpacity style={styles.retryBtn} onPress={() => refetch()} accessibilityRole="button">
              <LabelSm style={styles.retryText}>Coba Lagi</LabelSm>
            </TouchableOpacity>
          </View>
        )}

        {!isLoading && !isError && documents.length === 0 && (
          <Card variant="outlined" padding="lg" style={styles.emptyCard}>
            <Title>Dokumen SPV tidak ditemukan</Title>
            <BodySm>Belum ada dokumen tim yang cocok dengan pencarian Anda.</BodySm>
          </Card>
        )}

        {!isLoading && !isError && documents.length > 0 && (
          <Card variant="outlined" padding="none" style={styles.listCard}>
            {documents.map((d: any, index: number) => {
              const st = statusMeta(d.status);
              return (
                <TouchableOpacity
                  key={d.id}
                  style={[styles.row, index < documents.length - 1 && styles.rowDivider]}
                  onPress={() => navigation.navigate('DocumentDetail', { id: d.id })}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                >
                  <View style={styles.rowLeft}>
                    <View style={styles.rowTopLine}>
                      <Mono style={styles.docId}>SPV-{String(d.id).padStart(4, '0')}</Mono>
                      <StatusBadge status={st.status} label={st.label} style={styles.rowBadge} />
                    </View>
                    <BodySm numberOfLines={1} style={styles.rowMeta}>
                      {[d.salesman ?? 'Tanpa salesman', d.period ?? '-', formatDate(d.updatedAt)].join(' • ')}
                    </BodySm>
                    <Title style={styles.amount}>{formatCurrency(d.grandTotal ?? 0)}</Title>
                    {canApprove && d.status === 'Draft' && (
                      <Button
                        variant="primary"
                        size="sm"
                        loading={busyId === d.id}
                        onPress={() => finalize(d.id)}
                        icon={<CheckIcon size={14} color="#16A34A" />}
                        iconPosition="left"
                        style={styles.approveBtn}
                      >
                        Setujui & Finalisasi
                      </Button>
                    )}
                  </View>
                  <View style={styles.chevronCircle}>
                    <ChevronRightIcon size={16} color="#84CC16" />
                  </View>
                </TouchableOpacity>
              );
            })}
          </Card>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  headerTitle: { flexShrink: 1 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center', alignItems: 'center',
  },
  viewPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9999,
    backgroundColor: '#111827', paddingHorizontal: 12, paddingVertical: 4,
  },
  viewDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#84CC16' },
  viewText: { color: '#FFFFFF' },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 9999,
    borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF',
    paddingLeft: 14, paddingRight: 6, height: 40,
  },
  searchInput: { flex: 1, fontFamily: FONT.regular, fontSize: 14, color: '#111827', paddingVertical: 8 },
  clearBtn: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: '#F1F5F9',
    alignItems: 'center', justifyContent: 'center',
  },
  headerMeta: { color: '#475569' },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 24, gap: 12, flexGrow: 1 },
  listCard: {},
  row: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    paddingHorizontal: 16, paddingVertical: 12,
  },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  rowLeft: { flex: 1, minWidth: 0, gap: 4 },
  rowTopLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  docId: { fontFamily: FONT.semibold, color: '#111827' },
  rowBadge: { paddingHorizontal: 8, paddingVertical: 2 },
  rowMeta: { color: '#475569' },
  amount: { fontSize: 14, lineHeight: 20 },
  approveBtn: { alignSelf: 'flex-start', marginTop: 4 },
  chevronCircle: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#111827',
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  emptyCard: { alignItems: 'center', gap: 4 },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 16 },
  skeletonLeft: { flex: 1, gap: 6 },
  skeletonBarShort: { height: 14, width: 144, borderRadius: 6, backgroundColor: '#F1F5F9' },
  skeletonBarLong: { height: 12, width: 192, borderRadius: 6, backgroundColor: '#F1F5F9' },
  skeletonAmount: { height: 16, width: 96, borderRadius: 6, backgroundColor: '#F1F5F9' },
  skeletonCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1F5F9' },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    borderRadius: 16, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: 'rgba(220,38,38,0.3)',
    padding: 16,
  },
  errorText: { color: '#991B1B', flex: 1 },
  retryBtn: { borderRadius: 9999, backgroundColor: '#111827', paddingHorizontal: 12, paddingVertical: 4 },
  retryText: { color: '#FFFFFF' },
});

export default SpvDocumentScreen;
