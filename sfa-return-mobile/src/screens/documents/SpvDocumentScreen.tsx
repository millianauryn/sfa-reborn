import React, { useMemo, useState } from 'react';
import {
  View, Text, TextInput, ScrollView, Alert, RefreshControl, StyleSheet,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, Label, Mono, FONT } from '../../components/Typography';
import { UsersIcon, SearchIcon, CheckIcon } from '../../components/Icons';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface DocumentsResponse { documents: any[]; total: number }

export function SpvDocumentScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canApprove = user?.role === 'superadmin' || user?.role === 'officer';
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, refetch } = useQuery({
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <HeadlineMd>Dokumen SPV</HeadlineMd>
          <StatusBadge status="info" label="SPV View" />
        </View>
        <BodySm>Review dan finalisasi dokumen supervisor — {drafts} Draft menunggu.</BodySm>
      </View>

      <View style={styles.filterRow}>
        <View style={styles.searchBox}>
          <SearchIcon size={16} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari salesman, periode…"
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />
        </View>
      </View>

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {documents.length === 0 && (
          <Card variant="outlined" style={styles.emptyCard}>
            <BodySm>Tidak ada dokumen SPV.</BodySm>
          </Card>
        )}
        {documents.map((d: any) => (
          <Card
            key={d.id}
            variant="interactive"
            style={styles.docCard}
            onPress={() => navigation.navigate('DocumentDetail', { id: d.id })}
          >
            <View style={styles.cardTop}>
              <View style={styles.cardTitle}>
                <UsersIcon size={18} color="#111827" />
                <Title numberOfLines={1}>#{d.id} • {d.salesman ?? 'Tanpa salesman'}</Title>
              </View>
              <StatusBadge status={d.status === 'Final' ? 'success' : 'warning'} label={d.status} />
            </View>
            <Mono style={styles.cardMeta}>
              Periode {d.period ?? '-'} • {formatCurrency(d.insentifTotal ?? 0)} • {formatDate(d.updatedAt)}
            </Mono>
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
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8, gap: 4 },
  filterRow: { paddingHorizontal: 24, marginBottom: 12 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 14, paddingHorizontal: 14, height: 42,
  },
  searchInput: { fontFamily: FONT.regular, flex: 1, fontSize: 14, color: '#111827' },
  scrollContent: { paddingBottom: 32 },
  emptyCard: { marginHorizontal: 24 },
  docCard: { marginHorizontal: 24, marginBottom: 12, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  cardMeta: { color: '#475569' },
  approveBtn: { alignSelf: 'flex-start' },
});

export default SpvDocumentScreen;
