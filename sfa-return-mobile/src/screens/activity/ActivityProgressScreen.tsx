import React, { useMemo, useState } from 'react';
import {
  View, Text, ScrollView, RefreshControl, StyleSheet,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, Mono } from '../../components/Typography';
import { TargetIcon, ActivityIcon, GpsIcon, CheckIcon } from '../../components/Icons';
import { getCheckIns, type CheckIn } from '../../services/location';
import { formatCurrency, formatShortTime, formatDate } from '../../utils/formatters';

interface DocumentsResponse { documents: any[]; total: number }
interface SessionRow {
  type: 'visit' | 'travel' | 'break';
  startedAt: number | string;
  endedAt: number | string | null;
  durationMs: number;
}

export function ActivityProgressScreen() {
  const { queueCount, lastSyncTime } = useOffline();
  const [refreshing, setRefreshing] = useState(false);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);

  const { data, refetch } = useQuery({
    queryKey: ['documents'],
    queryFn: () => api.get<DocumentsResponse>('/documents?limit=500'),
    staleTime: 60_000,
  });

  const todayStr = (() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  })();
  const { data: sessionsData } = useQuery({
    queryKey: ['time-sessions-live', todayStr],
    queryFn: () => api.get<{ sessions: SessionRow[] }>(`/tracking/time-sessions?date=${todayStr}`),
    refetchInterval: 60_000,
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

  // 6-stage timeline from real data only.
  const sessions = sessionsData?.sessions ?? [];
  const firstAt = (type: SessionRow['type']): Date | null => {
    const times = sessions
      .filter((s) => s.type === type)
      .map((s) => new Date(s.startedAt).getTime())
      .filter((n) => !Number.isNaN(n));
    return times.length ? new Date(Math.min(...times)) : null;
  };
  const totalMs = sessions.reduce((s, r) => s + (r.durationMs ?? 0), 0);
  const visitStart = firstAt('visit');
  const travelStart = firstAt('travel');
  const todayCheckInTimes = checkIns
    .filter((ci) => new Date(ci.at).toDateString() === new Date().toDateString())
    .map((ci) => ci.at);
  const clockIn = todayCheckInTimes.length ? new Date(Math.min(...todayCheckInTimes)) : null;
  const hm = (d: Date | null) => (d ? d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false }) : null);

  const stages = [
    { label: 'Verifikasi Faktur', done: stats.today > 0, detail: `${stats.today} dokumen hari ini` },
    { label: 'Absen Go', done: !!clockIn, detail: clockIn ? `Masuk ${hm(clockIn)}` : 'Belum absen' },
    { label: 'Start Visit', done: !!visitStart, detail: visitStart ? `Mulai ${hm(visitStart)}` : 'Belum ada kunjungan' },
    { label: 'Back to Office', done: !!travelStart, detail: travelStart ? `Perjalanan ${hm(travelStart)}` : 'Belum ada perjalanan' },
    { label: 'Full Day', done: totalMs > 0, detail: `Total tercatat ${Math.floor(totalMs / 3_600_000)}j ${Math.floor((totalMs % 3_600_000) / 60_000)}m` },
    { label: 'End of Day', done: queueCount === 0, detail: queueCount === 0 ? 'Siap ditutup' : `${queueCount} pending sync` },
  ];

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

        {/* 6-stage timeline, ESKA order, real states */}
        <Card variant="outlined" style={styles.card}>
          <View style={styles.rowBetween}>
            <Title>Timeline Aktivitas</Title>
            <Mono style={styles.meta}>24H</Mono>
          </View>
          {stages.map((st, i) => (
            <View key={st.label} style={styles.stageRow}>
              <View style={styles.stageRail}>
                <View style={[styles.stageDot, st.done && styles.stageDotDone]}>
                  {st.done && <CheckIcon size={10} color="#FFFFFF" />}
                </View>
                {i < stages.length - 1 && <View style={[styles.stageLine, st.done && styles.stageLineDone]} />}
              </View>
              <View style={styles.stageInfo}>
                <Title style={{ fontSize: 14 }}>{st.label}</Title>
                <Mono style={styles.meta}>{st.detail}</Mono>
              </View>
            </View>
          ))}
        </Card>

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
          <Card key={ci.id} variant="outlined" style={styles.card} padding="sm">
            <View style={styles.rowBetween}>
              <View style={styles.rowIcon}>
                <GpsIcon size={16} color="#16A34A" />
                <BodySm numberOfLines={1}>{ci.label}</BodySm>
              </View>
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
  stageRow: { flexDirection: 'row', gap: 10 },
  stageRail: { alignItems: 'center', width: 20 },
  stageDot: {
    width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
  },
  stageDotDone: { backgroundColor: '#16A34A', borderColor: '#16A34A' },
  stageLine: { width: 2, flex: 1, minHeight: 18, backgroundColor: '#E2E8F0' },
  stageLineDone: { backgroundColor: '#84CC16' },
  stageInfo: { flex: 1, paddingBottom: 12, gap: 1 },
});

export default ActivityProgressScreen;
