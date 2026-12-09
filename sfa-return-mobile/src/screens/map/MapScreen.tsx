import React, { useMemo, useState } from 'react';
import {
  View, Text, ScrollView, Alert, RefreshControl, StyleSheet, Linking,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, Mono } from '../../components/Typography';
import { MapPinIcon, GpsIcon, InfoIcon, ChevronRightIcon } from '../../components/Icons';
import {
  getCurrentLocation, saveCheckIn, getCheckIns, checkInMapsUrl, type CheckIn,
} from '../../services/location';
import { enqueue } from '../../services/offlineQueue';
import { useOfflineStore, useAuthStore } from '../../stores';
import { formatCurrency } from '../../utils/formatters';

interface DocumentsResponse { documents: any[]; total: number }
interface MasterDataResponse { branches: Array<{ id: number; name: string; city: string | null; code: string | null }> }

export function MapScreen() {
  const [refreshing, setRefreshing] = useState(false);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
  const [checkingIn, setCheckingIn] = useState(false);
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);
  const user = useAuthStore((s) => s.user);

  const { data: docsData, refetch } = useQuery({
    queryKey: ['documents'],
    queryFn: () => api.get<DocumentsResponse>('/documents?limit=500'),
    staleTime: 60_000,
  });
  const { data: masterData } = useQuery({
    queryKey: ['master-data'],
    queryFn: () => api.get<MasterDataResponse>('/master-data'),
    staleTime: 600_000,
  });

  const loadCheckIns = async () => setCheckIns(await getCheckIns());
  React.useEffect(() => { loadCheckIns(); }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([refetch(), loadCheckIns()]);
    setRefreshing(false);
  };

  const documents = docsData?.documents ?? [];
  const branches = masterData?.branches ?? [];

  // Document distribution per wilayah
  const byWilayah = useMemo(() => {
    const map = new Map<string, { wilayah: string; count: number; incentive: number }>();
    for (const d of documents) {
      const key = d.wilayah?.trim() || '(tanpa wilayah)';
      const row = map.get(key) ?? { wilayah: key, count: 0, incentive: 0 };
      row.count += 1;
      row.incentive += d.insentifTotal ?? 0;
      map.set(key, row);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [documents]);

  const checkIn = async () => {
    setCheckingIn(true);
    try {
      const fix = await getCurrentLocation();
      if (!fix) {
        Alert.alert('GPS', 'Izin lokasi ditolak atau tidak tersedia.');
        return;
      }
      const label = `Check-in dari Map • ${new Date().toLocaleDateString('id-ID')}`;
      await saveCheckIn(fix, label);
      // Also queue the point for the live map (synced with the next batch)
      await enqueue({
        entity: 'checkin',
        operation: 'create',
        payload: {
          latitude: fix.latitude,
          longitude: fix.longitude,
          accuracy: fix.accuracy,
          salesman: user?.username ?? null,
          positionId: user?.positionId ?? null,
          label,
        },
        label: `Check-in • ${user?.username ?? 'GPS'}`,
      });
      incrementPendingSync();
      await loadCheckIns();
      Alert.alert('Check-in', 'Lokasi berhasil dicatat di perangkat.');
    } finally {
      setCheckingIn(false);
    }
  };

  const maxCount = byWilayah[0]?.count ?? 1;

  return (
    <View style={styles.container}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.header}>
          <HeadlineMd>Route Map</HeadlineMd>
          <BodySm>Distribusi aktivitas per wilayah dan log lokasi check-in.</BodySm>
        </View>

        {/* Live-map notice (react-native-maps is not installed; check-ins link out to Google Maps) */}
        <Card variant="outlined" style={styles.noticeCard} padding="sm">
          <View style={styles.noticeRow}>
            <InfoIcon size={16} color="#1E40AF" />
            <BodySm style={{ flex: 1 }}>
              Peta native belum terpasang (react-native-maps). Check-in GPS membuka Google Maps.
            </BodySm>
          </View>
        </Card>

        {/* Check-in button */}
        <Card variant="action" style={styles.card}>
          <Button
            variant="primary"
            fullWidth
            loading={checkingIn}
            onPress={checkIn}
            icon={<GpsIcon size={18} color="#FFFFFF" />}
            iconPosition="left"
          >
            Check-in GPS Sekarang
          </Button>
        </Card>

        {/* Wilayah distribution */}
        <Title style={styles.sectionTitle}>Aktivitas per Wilayah</Title>
        {byWilayah.length === 0 && (
          <Card variant="outlined" style={styles.card}>
            <BodySm>Belum ada dokumen dengan wilayah.</BodySm>
          </Card>
        )}
        {byWilayah.map((w) => (
          <Card key={w.wilayah} variant="outlined" style={styles.card} padding="sm">
            <View style={styles.rowBetween}>
              <View style={styles.rowIcon}>
                <MapPinIcon size={16} color="#DC2626" />
                <BodySm numberOfLines={1}>{w.wilayah}</BodySm>
              </View>
              <Mono>{formatCurrency(w.incentive)}</Mono>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.max((w.count / maxCount) * 100, 4)}%` }]} />
            </View>
            <Mono style={styles.meta}>{w.count} dokumen</Mono>
          </Card>
        ))}

        {/* Branches */}
        <Title style={styles.sectionTitle}>Cabang</Title>
        <View style={styles.branchGrid}>
          {branches.map((b) => (
            <Card key={b.id} variant="outlined" style={styles.branchCard} padding="sm">
              <BodySm numberOfLines={1}>{b.name}</BodySm>
              <Mono style={styles.meta}>{b.city ?? '-'} • {b.code ?? '-'}</Mono>
            </Card>
          ))}
        </View>

        {/* Check-in log */}
        <Title style={styles.sectionTitle}>Log Check-in</Title>
        {checkIns.length === 0 && (
          <Card variant="outlined" style={styles.card}>
            <BodySm>Belum ada check-in GPS.</BodySm>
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
              {ci.latitude.toFixed(5)}, {ci.longitude.toFixed(5)}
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
  noticeCard: { marginHorizontal: 24, marginTop: 4 },
  noticeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: { marginHorizontal: 24, marginTop: 12, gap: 6 },
  sectionTitle: { marginHorizontal: 24, marginTop: 24, marginBottom: 4 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowIcon: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  progressTrack: { width: '100%', height: 4, borderRadius: 2, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 2, backgroundColor: '#1E40AF' },
  meta: { color: '#475569' },
  branchGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 24 },
  branchCard: { flex: 1, minWidth: '47%', gap: 4 },
});

export default MapScreen;
