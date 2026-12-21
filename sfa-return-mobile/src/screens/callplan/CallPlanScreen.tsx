import React, { useMemo, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, RefreshControl, StyleSheet, Alert,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, LabelSm, Mono } from '../../components/Typography';
import { CalendarIcon, GpsIcon, ActivityIcon, ChevronRightIcon, PlusIcon, CheckIcon } from '../../components/Icons';
import { getCurrentLocation, saveCheckIn } from '../../services/location';
import { enqueue } from '../../services/offlineQueue';
import { useOfflineStore, useAuthStore } from '../../stores';
import { useGeofenceStore } from '../../services/geofence';
import { LiveStopwatchCard } from '../../components/LiveStopwatchCard';
import { formatCurrency } from '../../utils/formatters';

interface DocumentsResponse { documents: any[]; total: number }
interface PositionsResponse { positions: Array<{ id: number; name: string; positionType: 'BM' | 'SPV' | 'SALES'; salesCode?: string }> }
interface OutletsResponse { outlets: Array<{ id: number; name: string; city: string | null }> }
interface CallPlanRow {
  id: number; salesman: string; planDate: string; outletId: number | null;
  outletName: string | null; isPjp: number; status: 'planned' | 'visited' | 'skipped';
}
interface CallPlansResponse { plans: CallPlanRow[]; summary: Record<string, { planned: number; visited: number }> }

const localToday = (): string => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function CallPlanScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { queueCount } = useOffline();
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);
  const user = useAuthStore((s) => s.user);
  const [refreshing, setRefreshing] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [selectedOutletId, setSelectedOutletId] = useState<number | null>(null);
  const [planFilter, setPlanFilter] = useState<'all' | 'planned' | 'visited' | 'skipped'>('all');

  const { data: docsData, refetch } = useQuery({
    queryKey: ['documents'],
    queryFn: () => api.get<DocumentsResponse>('/documents?limit=500'),
    staleTime: 60_000,
  });
  const { data: positionsData, refetch: refetchPositions } = useQuery({
    queryKey: ['positions'],
    queryFn: () => api.get<PositionsResponse>('/positions'),
    staleTime: 600_000,
  });
  const { data: outletsData } = useQuery({
    queryKey: ['outlets'],
    queryFn: () => api.get<OutletsResponse>('/outlets'),
    staleTime: 600_000,
  });
  const outlets = outletsData?.outlets ?? [];
  const today = localToday();

  const { data: plansData } = useQuery<CallPlansResponse>({
    queryKey: ['call-plans-today', user?.username, today],
    queryFn: () => api.get(`/call-plans?date=${today}&salesman=${encodeURIComponent(user?.username ?? '')}`),
    enabled: !!user?.username,
  });
  const plans = plansData?.plans ?? [];
  const visitedCount = plans.filter((p) => p.status === 'visited').length;
  const plannedCount = plans.filter((p) => p.status === 'planned').length;
  const skippedCount = plans.filter((p) => p.status === 'skipped').length;
  const filteredPlans = plans.filter((p) => planFilter === 'all' || p.status === planFilter);

  const markVisited = async (planId: number) => {
    try {
      await api.patch(`/call-plans/${planId}`, { status: 'visited' });
      queryClient.invalidateQueries({ queryKey: ['call-plans-today'] });
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Status tidak dapat diubah');
    }
  };

  const documents = docsData?.documents ?? [];
  const salesmen = useMemo(
    () => (positionsData?.positions ?? []).filter((p) => p.positionType === 'SALES'),
    [positionsData],
  );

  // Per-salesman activity computed from documents
  const rows = useMemo(() => {
    const bySalesman = new Map<string, { name: string; docs: number; draft: number; final: number; incentive: number }>();
    for (const d of documents) {
      const key = d.salesman ?? '(tanpa salesman)';
      const row = bySalesman.get(key) ?? { name: key, docs: 0, draft: 0, final: 0, incentive: 0 };
      row.docs += 1;
      if (d.status === 'Final') { row.final += 1; row.incentive += d.insentifTotal ?? 0; }
      else row.draft += 1;
      bySalesman.set(key, row);
    }
    // Include registered salesmen with no documents yet
    for (const p of salesmen) {
      if (!bySalesman.has(p.name)) {
        bySalesman.set(p.name, { name: p.name, docs: 0, draft: 0, final: 0, incentive: 0 });
      }
    }
    return Array.from(bySalesman.values()).sort((a, b) => b.docs - a.docs);
  }, [documents, salesmen]);

  const todayDocs = useMemo(
    () => documents.filter((d: any) => {
      const updated = new Date(d.updatedAt).toDateString();
      return updated === new Date().toDateString();
    }).length,
    [documents],
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([refetch(), refetchPositions()]);
    setRefreshing(false);
  };

  const checkIn = async () => {
    setCheckingIn(true);
    try {
      const fix = await getCurrentLocation();
      if (!fix) {
        Alert.alert('GPS', 'Izin lokasi ditolak atau tidak tersedia.');
        return;
      }
      const selectedOutlet = outlets.find((o) => o.id === selectedOutletId);
      const label = selectedOutlet
        ? `Kunjungan ${selectedOutlet.name}`
        : `Check-in Call Plan • ${new Date().toLocaleDateString('id-ID')}`;
      await saveCheckIn(fix, label);
      // Also queue the point for the live/visit maps (synced with the next batch)
      await enqueue({
        entity: 'checkin',
        operation: 'create',
        payload: {
          latitude: fix.latitude,
          longitude: fix.longitude,
          accuracy: fix.accuracy,
          salesman: user?.username ?? null,
          positionId: user?.positionId ?? null,
          outletId: selectedOutletId,
          label,
        },
        label: `Check-in • ${user?.username ?? 'GPS'}${selectedOutlet ? ` • ${selectedOutlet.name}` : ''}`,
      });
      incrementPendingSync();
      Alert.alert(
        'Check-in',
        selectedOutlet
          ? `Check-in di ${selectedOutlet.name} berhasil. Radius akan diverifikasi di peta kunjungan.`
          : 'Check-in GPS berhasil dicatat di perangkat.',
      );
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.header}>
          <HeadlineMd>Call Plan</HeadlineMd>
          <BodySm>Rencana kunjungan dan aktivitas salesman hari ini.</BodySm>
        </View>

        {/* Automatic geofence stopwatch — visit/travel/istirahat */}
        <LiveStopwatchCard />

        {/* Summary */}
        <Card variant="action" style={styles.summaryCard}>
          <View style={styles.progressHeader}>
            <Label style={{ color: '#475569' }}>Progres Jadwal: {visitedCount} / {plans.length} Outlet</Label>
            <Mono style={{ color: '#006E2D' }}>{plans.length > 0 ? Math.round((visitedCount / plans.length) * 100) : 0}%</Mono>
          </View>
          <BodySm>{plans.length - visitedCount} Belum Visit • {visitedCount} Dikunjungi</BodySm>
          <View style={styles.summaryRow}>
            <View style={styles.summaryItem}>
              <Label style={{ color: '#475569' }}>Dokumen Hari Ini</Label>
              <HeadlineMd>{todayDocs}</HeadlineMd>
            </View>
            <View style={styles.summaryItem}>
              <Label style={{ color: '#475569' }}>Salesman</Label>
              <HeadlineMd>{rows.length}</HeadlineMd>
            </View>
            <View style={styles.summaryItem}>
              <Label style={{ color: '#475569' }}>Pending Sync</Label>
              <HeadlineMd>{queueCount}</HeadlineMd>
            </View>
          </View>
          {/* Outlet selector — links the visit input to a fixed outlet location */}
          {outlets.length > 0 && (
            <View>
              <Label style={styles.outletLabel}>Kunjungan outlet (opsional):</Label>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.outletScroll}>
                {outlets.map((o) => (
                  <TouchableOpacity
                    key={o.id}
                    onPress={() => setSelectedOutletId((prev) => (prev === o.id ? null : o.id))}
                    style={[styles.outletChip, selectedOutletId === o.id && styles.outletChipActive]}
                  >
                    <LabelSm style={{ color: selectedOutletId === o.id ? '#FFFFFF' : '#475569' }}>
                      {o.name}
                    </LabelSm>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
          <Button
            variant="primary"
            fullWidth
            loading={checkingIn}
            onPress={checkIn}
            icon={<GpsIcon size={18} color="#FFFFFF" />}
            iconPosition="left"
            style={styles.checkInBtn}
          >
            {selectedOutletId != null ? 'Check-in Kunjungan Outlet' : 'Check-in GPS'}
          </Button>
        </Card>

        {/* Today's PJP plan */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.outletScroll}>
          {([
            ['all', `Semua (${plans.length})`],
            ['planned', `Belum Visit (${plannedCount})`],
            ['visited', `Dikunjungi (${visitedCount})`],
            ['skipped', `Dilewati (${skippedCount})`],
          ] as const).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              onPress={() => setPlanFilter(key)}
              style={[styles.outletChip, planFilter === key && styles.outletChipActive]}
            >
              <LabelSm style={{ color: planFilter === key ? '#FFFFFF' : '#475569' }}>{label}</LabelSm>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <Title style={styles.sectionTitle}>Rencana Hari Ini (PJP)</Title>
        {plans.length === 0 && (
          <Card variant="outlined" style={styles.emptyCard}>
            <BodySm>Belum ada rencana. Supervisor meng-assign outlet dari web.</BodySm>
          </Card>
        )}
        {filteredPlans.map((p, index) => (
          <Card key={p.id} variant="outlined" style={styles.rowCard}>
            <View style={styles.rowTop}>
              <View style={styles.rowName}>
                <View style={styles.planIndex}>
                  <Mono style={{ color: '#FFFFFF' }}>{index + 1}</Mono>
                </View>
                <Title numberOfLines={1}>{p.outletName ?? `Outlet #${p.outletId}`}</Title>
                {p.isPjp ? <StatusBadge status="info" label="PJP" /> : null}
              </View>
              <StatusBadge
                status={p.status === 'visited' ? 'success' : p.status === 'skipped' ? 'error' : 'info'}
                label={p.status === 'visited' ? 'Dikunjungi' : p.status === 'skipped' ? 'Dilewati' : 'Terencana'}
              />
            </View>
            {p.status === 'planned' && (
              <Button
                variant="with-icon"
                fullWidth
                onPress={() => markVisited(p.id)}
                icon={<CheckIcon size={16} color="#FFFFFF" />}
                iconPosition="left"
              >
                Tandai Dikunjungi
              </Button>
            )}
          </Card>
        ))}

        {/* Per-salesman plan */}
        <Title style={styles.sectionTitle}>Aktivitas per Salesman</Title>
        {rows.length === 0 && (
          <Card variant="outlined" style={styles.emptyCard}>
            <BodySm>Belum ada data. Tarik ke bawah untuk memuat ulang.</BodySm>
          </Card>
        )}
        {rows.map((row) => (
          <Card
            key={row.name}
            variant="interactive"
            style={styles.rowCard}
            onPress={() => navigation.navigate('Orders')}
          >
            <View style={styles.rowTop}>
              <View style={styles.rowName}>
                <CalendarIcon size={18} color="#111827" />
                <Title numberOfLines={1}>{row.name}</Title>
              </View>
              <ChevronRightIcon size={18} color="#94A3B8" />
            </View>
            <View style={styles.rowBadges}>
              <StatusBadge status="info" label={`${row.docs} dokumen`} />
              <StatusBadge status={row.final > 0 ? 'success' : 'warning'} label={`${row.final} Final`} />
              <StatusBadge status={row.draft > 0 ? 'warning' : 'success'} label={`${row.draft} Draft`} />
            </View>
            {row.incentive > 0 && (
              <Mono style={styles.rowIncentive}>Insentif: {formatCurrency(row.incentive)}</Mono>
            )}
          </Card>
        ))}

        {/* Quick actions */}
        <Card variant="outlined" style={styles.actionCard}>
          <View style={styles.actionRow}>
            <ActivityIcon size={20} color="#DC2626" />
            <Body>Buka input dokumen baru</Body>
          </View>
          <Button
            variant="with-icon"
            fullWidth
            onPress={() => navigation.navigate('OrderEntry')}
            icon={<ChevronRightIcon size={18} color="#FFFFFF" />}
            style={styles.actionBtn}
          >
            Input Dokumen
          </Button>
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollContent: { paddingBottom: 32 },
  header: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8, gap: 4 },
  summaryCard: { marginHorizontal: 24, marginTop: 12, gap: 12 },
  progressHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  planIndex: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: '#111827',
    alignItems: 'center', justifyContent: 'center',
  },
  summaryRow: { flexDirection: 'row', gap: 12 },
  summaryItem: { flex: 1, gap: 2 },
  checkInBtn: { marginTop: 4 },
  outletLabel: { color: '#475569', fontSize: 12 },
  outletScroll: { marginTop: 6, marginBottom: 8 },
  planAddBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
    marginTop: 6, marginBottom: 8, paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 9999, backgroundColor: '#F6FFF1', borderWidth: 1, borderColor: 'rgba(22,163,74,0.3)',
  },
  outletChip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    marginRight: 8,
  },
  outletChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  sectionTitle: { marginHorizontal: 24, marginTop: 24, marginBottom: 12 },
  emptyCard: { marginHorizontal: 24, marginBottom: 12 },
  rowCard: { marginHorizontal: 24, marginBottom: 12, gap: 10 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowName: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  rowBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rowIncentive: { color: '#16A34A' },
  actionCard: { marginHorizontal: 24, marginTop: 12, gap: 12 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionBtn: { marginTop: 4 },
});

export default CallPlanScreen;
