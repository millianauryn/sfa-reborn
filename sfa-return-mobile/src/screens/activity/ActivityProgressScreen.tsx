import React, { useMemo, useState } from 'react';
import {
  View, Text, ScrollView, RefreshControl, StyleSheet, Linking,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, Mono } from '../../components/Typography';
import { TargetIcon, ActivityIcon, GpsIcon, ChevronRightIcon } from '../../components/Icons';
import { getCheckIns, checkInMapsUrl, type CheckIn } from '../../services/location';
import { formatCurrency, formatShortTime, formatDate } from '../../utils/formatters';

interface DocumentsResponse { documents: any[]; total: number }

export function ActivityProgressScreen() {
  const { queueCount, lastSyncTime } = useOffline();
  const [refreshing, setRefreshing] = useState(false);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);

  const { data, refetch } = useQuery({
    queryKey: ['documents'],
    queryFn: () => api.get<DocumentsResponse>('/documents?limit=500'),
    staleTime: 60_000,
  });

  const loadCheckIns = async () => setCheckIns(await getCheckIns());

  React.useEffect(() => { loadCheckIns(); }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([refetch(), loadCheckIns()]);
    setRefreshing(false);
  };

  const documents = data?.documents ?? [];

  const stats = useMemo(() => {
    const now = new Date();
    const today = documents.filter((d: any) =>
      new Date(d.updatedAt).toDateString() === now.toDateString());
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - 6);
    const week = documents.filter((d: any) => new Date(d.updatedAt) >= weekStart);
    const drafts = documents.filter((d: any) => d.status === 'Draft');
    const incentive = documents.reduce((sum: number, d: any) => sum + (d.insentifTotal ?? 0), 0);
    return { today: today.length, week: week.length, drafts: drafts.length, incentive };
  }, [documents]);

  return (
    <View style={styles.container}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.header}>
          <HeadlineMd>Activity Progress</HeadlineMd>
          <BodySm>Progres aktivitas dan pencapaian dokumen incentive.</BodySm>
        </View>

        {/* KPI cards */}
        <View style={styles.kpiGrid}>
          <Card variant="action" style={styles.kpiCard}>
            <Label style={{ color: '#475569' }}>Dokumen Hari Ini</Label>
            <HeadlineMd>{stats.today}</HeadlineMd>
          </Card>
          <Card variant="action" style={styles.kpiCard}>
            <Label style={{ color: '#475569' }}>7 Hari Terakhir</Label>
            <HeadlineMd>{stats.week}</HeadlineMd>
          </Card>
          <Card variant="action" style={styles.kpiCard}>
            <Label style={{ color: '#475569' }}>Draft Tertunda</Label>
            <HeadlineMd>{stats.drafts}</HeadlineMd>
          </Card>
          <Card variant="action" style={styles.kpiCard}>
            <Label style={{ color: '#475569' }}>Pending Sync</Label>
            <HeadlineMd>{queueCount}</HeadlineMd>
          </Card>
        </View>

        {/* Incentive */}
        <Card variant="outlined" style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.rowIcon}>
              <TargetIcon size={18} color="#1E40AF" />
              <Body>Total Insentif Tercatat</Body>
            </View>
            <Title style={{ color: '#16A34A' }}>{formatCurrency(stats.incentive)}</Title>
          </View>
          <Mono style={styles.meta}>
            Sync terakhir: {lastSyncTime ? `${formatDate(new Date(lastSyncTime))} ${formatShortTime(new Date(lastSyncTime))}` : 'belum pernah'}
          </Mono>
        </Card>

        {/* Check-in log */}
        <Title style={styles.sectionTitle}>Log Check-in GPS</Title>
        {checkIns.length === 0 && (
          <Card variant="outlined" style={styles.card}>
            <BodySm>Belum ada check-in. Gunakan tombol Check-in GPS di Call Plan.</BodySm>
          </Card>
        )}
        {checkIns.map((ci) => (
          <Card key={ci.id} variant="interactive" style={styles.card} padding="sm"
            onPress={() => Linking.openURL(checkInMapsUrl(ci))}>
            <View style={styles.rowBetween}>
              <View style={styles.rowIcon}>
                <GpsIcon size={16} color="#16A34A" />
                <BodySm numberOfLines={1}>{ci.label}</BodySm>
              </View>
              <ChevronRightIcon size={16} color="#94A3B8" />
            </View>
            <Mono style={styles.meta}>
              {formatShortTime(new Date(ci.at))} • {ci.latitude.toFixed(5)}, {ci.longitude.toFixed(5)}
              {ci.accuracy != null && ` • ±${Math.round(ci.accuracy)}m`}
            </Mono>
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollContent: { paddingBottom: 32 },
  header: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8, gap: 4 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 24 },
  kpiCard: { flex: 1, minWidth: '47%', gap: 4 },
  card: { marginHorizontal: 24, marginTop: 12, gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowIcon: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  meta: { color: '#475569' },
  sectionTitle: { marginHorizontal: 24, marginTop: 24, marginBottom: 4 },
});

export default ActivityProgressScreen;
