import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { Typography, HeadlineMd, Title, Body, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import {
  ForwardIcon, ChevronRightIcon, PlayIcon, CalendarIcon,
  TargetIcon, PackageIcon, DollarIcon, ClockIcon, MapPinIcon,
  SyncIcon, BellIcon, ReturnIcon,
} from '../../components/Icons';
import { useOfflineStore, useDocumentsStore, useMasterDataStore } from '../../stores';
import { useGeofenceStore } from '../../services/geofence';
import { formatCurrency } from '../../utils/formatters';
import { getCurrentLocation, gpsStatusLabel, type GpsFix } from '../../services/location';

interface DocumentsResponse { documents: any[]; total: number }
interface MasterDataResponse { divisions: any[]; principals: any[]; brands: any[]; regions: any[]; branches: any[] }

export function DashboardScreen() {
  const navigation = useNavigation<any>();
  const { user, loading: authLoading } = useAuth();
  // Monday-first week for the date strip.
  const weekDays = useMemo(() => {
    const today = new Date();
    const offset = (today.getDay() + 6) % 7;
    const monday = new Date(today);
    monday.setDate(today.getDate() - offset);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return d;
    });
  }, []);
  const [showMore, setShowMore] = useState(false);
  const { queueCount } = useOfflineStore();
  const { setDocuments } = useDocumentsStore();
  const { setMasterData } = useMasterDataStore();
  const [refreshing, setRefreshing] = React.useState(false);
  const [gpsFix, setGpsFix] = React.useState<GpsFix | null>(null);
  // Geofence live mode for the ⏱ pill (taps through to Call Plan)
  const geofenceMode = useGeofenceStore((s) => s.mode);
  const geofenceOutlet = useGeofenceStore((s) => s.currentOutlet);

  React.useEffect(() => {
    let cancelled = false;
    getCurrentLocation().then((fix) => {
      if (!cancelled) setGpsFix(fix);
    });
    return () => { cancelled = true; };
  }, []);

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

  const documents = docsData?.documents ?? [];
  // Only push to the store when react-query has actual data — `?? []` makes a
  // fresh reference each render, and syncing it back would loop infinitely.
  React.useEffect(() => {
    if (docsData?.documents) setDocuments(docsData.documents);
  }, [docsData?.documents]);
  React.useEffect(() => { if (masterData) setMasterData(masterData); }, [masterData]);

  const stats = useMemo(() => {
    const salesDocs = documents.filter((d: any) => d.docKind === 'sales');
    const finalDocs = salesDocs.filter((d: any) => d.status === 'Final');
    const totalRevenue = finalDocs.reduce(
      (sum: number, d: any) => sum + (d.insentifTotal ?? 0), 0
    );
    const visitPlan = 18;
    const visitActual = salesDocs.length;
    const visitPct = visitPlan > 0 ? (visitActual / visitPlan) * 100 : 0;
    return { totalRevenue, visitPlan, visitActual, visitPct };
  }, [documents]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  if (authLoading) {
    return (
      <View style={styles.loading}>
        <Text style={styles.loadingText}>Memuat…</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />
        }
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.profileRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {(user?.username ?? 'S').charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={styles.profileInfo}>
              <View style={styles.profileNameRow}>
                <HeadlineMd>{user?.username ?? 'Sales'}</HeadlineMd>
              </View>
              <BodySm>Territory: Banjarmasin Utara • Principal FMCG</BodySm>
            </View>
          </View>

          <View style={styles.pillsRow}>
            <View style={styles.gpsPill}>
              <View style={[styles.dotGreen, { backgroundColor: gpsFix ? '#16A34A' : '#94A3B8' }]} />
              <Mono>{gpsStatusLabel(gpsFix)}</Mono>
            </View>
            {/* Geofence mode: what the automatic stopwatch is doing right now */}
            <TouchableOpacity
              style={styles.gpsPill}
              onPress={() => navigation.navigate('CallPlan')}
            >
              <View style={[styles.dotGreen, { backgroundColor: geofenceMode === 'visit' ? '#16A34A' : geofenceMode === 'break' ? '#D97706' : '#1E40AF' }]} />
              <Mono>
                {geofenceMode === 'visit' && geofenceOutlet
                  ? `⏱ ${geofenceOutlet.name.slice(0, 18)}`
                  : geofenceMode === 'break'
                    ? '⏱ Istirahat'
                    : '⏱ Time Travel'}
              </Mono>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.syncPill}
              onPress={() => navigation.navigate('Sync')}
            >
              <View style={styles.dotAmber} />
              <Mono style={{ color: '#92400E' }}>Sync: {queueCount} Pending</Mono>
            </TouchableOpacity>
          </View>
        </View>

        {/* Active Date Strip with the week */}
        <Card variant="action" style={styles.dateCard}>
          <View style={styles.dateRowTop}>
            <View style={styles.dateInfo}>
              <View style={styles.dateRow}>
                <View style={styles.dotGreenSmall} />
                <Title>
                  {new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
                </Title>
                <StatusBadge status="success" label="Hari Aktif" />
              </View>
              <BodySm>Input hanya untuk hari ini • Ganti hari via Absen Go</BodySm>
            </View>
            <TouchableOpacity
              style={styles.absenBtn}
              onPress={() => navigation.navigate('ActivityProgress')}
            >
              <Label style={{ color: '#FFFFFF' }}>Absen Go</Label>
              <ForwardIcon size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {/* Week strip: today is the active day */}
          <View style={styles.weekStrip}>
            {weekDays.map((d) => {
              const isToday = d.toDateString() === new Date().toDateString();
              return (
                <View key={d.toISOString()} style={[styles.weekDay, isToday && styles.weekDayActive]}>
                  <Mono style={{ color: isToday ? '#84CC16' : '#475569' }}>
                    {d.toLocaleDateString('id-ID', { weekday: 'short' }).slice(0, 3)}
                  </Mono>
                  <Title style={{ color: isToday ? '#FFFFFF' : '#111827', fontSize: 14 }}>
                    {String(d.getDate()).padStart(2, '0')}
                  </Title>
                </View>
              );
            })}
          </View>
        </Card>

        {/* Hero: monthly target, Stitch layout */}
        <Card variant="outlined" style={styles.heroCard}>
          <Label style={{ color: '#475569' }}>Target Bulan Ini</Label>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
            <HeadlineMd style={{ color: '#111827' }}>
              {stats.visitPct.toFixed(1)}%
            </HeadlineMd>
            <Mono style={{ color: '#475569' }}>tercapai</Mono>
          </View>
          <Mono style={{ color: '#1E40AF' }}>
            {formatCurrency(stats.totalRevenue)} / {formatCurrency(175_000_000)}
          </Mono>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.min(stats.visitPct, 100)}%` },
              ]}
            />
          </View>
        </Card>

        {/* Primary CTA */}
        <Button
          variant="with-icon"
          size="lg"
          fullWidth
          style={styles.cta}
          onPress={() => navigation.navigate('OrderEntry')}
          icon={<PlayIcon size={20} color="#111827" />}
          iconPosition="right"
        >
          Mulai Kunjungan Outlet
        </Button>

        {/* Call Plan summary, one card like Stitch */}
        <Card variant="action" style={styles.callPlanCard}>
          <TouchableOpacity
            style={styles.kpiHeader}
            onPress={() => navigation.navigate('CallPlan')}
            accessibilityRole="button"
            accessibilityLabel="Buka Call Plan"
          >
            <Title>Call Plan ({stats.visitPlan})</Title>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <StatusBadge status="info" label="Sesuai Rute" />
              <ChevronRightIcon size={18} color="#111827" />
            </View>
          </TouchableOpacity>
          <View style={styles.callPlanGrid}>
            <View style={styles.callPlanItem}>
              <Label style={{ color: '#475569' }}>PJP</Label>
              <HeadlineMd>{Math.round(stats.visitActual * 0.78)}</HeadlineMd>
              <Mono style={{ color: '#475569' }}>Sesuai Rute</Mono>
            </View>
            <View style={styles.callPlanItem}>
              <Label style={{ color: '#475569' }}>Luar Rute</Label>
              <HeadlineMd>{Math.round(stats.visitActual * 0.22)}</HeadlineMd>
              <StatusBadge status="error" label="Non-PJP" />
            </View>
            <View style={styles.callPlanItem}>
              <Label style={{ color: '#475569' }}>Effective Call</Label>
              <HeadlineMd>{stats.visitPct.toFixed(1)}%</HeadlineMd>
              <View style={styles.miniProgress}>
                <View
                  style={[
                    styles.miniProgressFill,
                    { width: `${Math.min(stats.visitPct, 100)}%` },
                  ]}
                />
              </View>
            </View>
          </View>
          <BodySm style={{ color: '#475569' }}>
            Kunjungan Harian: {stats.visitActual} / {stats.visitPlan} Outlet
          </BodySm>
        </Card>

        {/* Quick Menu */}
        <View style={styles.menuSection}>
          <View style={styles.menuHeader}>
            <Title>Menu Utama</Title>
            <Mono>13 Modul</Mono>
          </View>
          <View style={styles.menuGrid}>
            {[
              { label: 'Order Entry', screen: 'OrderEntry', icon: <PackageIcon size={22} color="#84CC16" />, bg: '#293040' },
              { label: 'Call Plan', screen: 'CallPlan', icon: <CalendarIcon size={22} color="#111827" />, bg: '#F1F5F9' },
              { label: 'Activity Progress', screen: 'ActivityProgress', icon: <TargetIcon size={22} color="#111827" />, bg: '#F1F5F9' },
              { label: 'AR Collection', screen: 'ArCollection', icon: <DollarIcon size={22} color="#16A34A" />, bg: '#F6FFF1' },
              { label: 'Product Catalog', screen: 'ProductCatalog', icon: <PackageIcon size={22} color="#1E40AF" />, bg: '#EFF6FF' },
              { label: 'Approvals', screen: 'Approvals', icon: <ClockIcon size={22} color="#D97706" />, bg: '#FFFBEB' },
              { label: 'Returns', screen: 'Returns', icon: <ReturnIcon size={22} color="#DC2626" />, bg: '#FEF2F2' },
              { label: 'Outlet Stock', screen: 'OutletStock', icon: <PackageIcon size={22} color="#1E40AF" />, bg: '#EFF6FF' },
              { label: 'Stock Gudang/Van', screen: 'StockLocation', icon: <PackageIcon size={22} color="#0369A1" />, bg: '#F0F9FF' },
              { label: 'Inbox', screen: 'Inbox', icon: <BellIcon size={22} color="#111827" />, bg: '#F1F5F9' },
              { label: 'Register Outlet', screen: 'RegisterOutlet', icon: <MapPinIcon size={22} color="#DC2626" />, bg: '#FEF2F2' },
              { label: 'Documents', screen: 'Documents', icon: <PackageIcon size={22} color="#111827" />, bg: '#F1F5F9' },
              { label: 'Master Data', screen: 'MasterData', icon: <MapPinIcon size={22} color="#111827" />, bg: '#F1F5F9' },
              { label: 'Lainnya', screen: null, icon: <ChevronRightIcon size={22} color="#111827" />, bg: '#F1F5F9' },
            ].map((item) => (
              <TouchableOpacity
                key={item.label}
                style={styles.menuBtn}
                onPress={() => (item.screen ? navigation.navigate(item.screen) : setShowMore((v) => !v))}
                accessibilityRole="button"
                accessibilityLabel={item.label}
              >
                <View style={[styles.menuIcon, { backgroundColor: item.bg }]}>
                  {item.icon}
                </View>
                <LabelSm
                  style={{
                    color: '#111827',
                    textAlign: 'center',
                  }}
                >
                  {item.label}
                </LabelSm>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Expanded by the Lainnya tile: screens not in the main grid */}
        {showMore && (
          <View style={styles.menuSection}>
            <View style={styles.menuHeader}>
              <Title>Modul Lainnya</Title>
              <Mono>2 Modul</Mono>
            </View>
            {[
              { label: 'Dokumen SPV', screen: 'SpvDocument', icon: <TargetIcon size={18} color="#111827" />, bg: '#F1F5F9' },
              { label: 'Profil & Pengaturan', screen: 'Profile', icon: <ClockIcon size={18} color="#16A34A" />, bg: '#F6FFF1' },
            ].map((item) => (
            <TouchableOpacity
              key={item.label}
              style={styles.moreRow}
              onPress={() => navigation.navigate(item.screen)}
              accessibilityRole="button"
              accessibilityLabel={item.label}
            >
              <View style={[styles.menuIcon, { backgroundColor: item.bg }]}>{item.icon}</View>
              <LabelSm style={{ color: '#111827', flex: 1 }}>{item.label}</LabelSm>
              <ChevronRightIcon size={16} color="#94A3B8" />
            </TouchableOpacity>
          ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  // Room for the floating tab bar (height + margins), or the last menu row
  // stays clipped and unreachable.
  scrollContent: { paddingBottom: 140 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F8FAFC' },
  loadingText: { fontFamily: FONT.regular, color: '#475569', fontSize: 14 },
  header: {
    position: 'relative',
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 16,
  },
  profileRow: {
    position: 'relative',
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 24,
  },
  avatar: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#111827',
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 2, borderColor: '#FFFFFF',
    shadowColor: '#111827', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1, shadowRadius: 12, elevation: 4,
  },
  avatarText: { fontFamily: FONT.bold, fontSize: 18, color: '#FFFFFF' },
  profileInfo: { flex: 1, minWidth: 0, gap: 2 },
  profileNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  pillsRow: {
    position: 'relative', zIndex: 10,
    marginTop: 16,
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
  },
  gpsPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderRadius: 9999, backgroundColor: '#F6FFF1',
    borderWidth: 1, borderColor: 'rgba(22,163,74,0.3)',
    paddingHorizontal: 12, paddingVertical: 4,
  },
  syncPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderRadius: 9999, backgroundColor: '#FFFBEB',
    borderWidth: 1, borderColor: 'rgba(217,119,6,0.3)',
    paddingHorizontal: 12, paddingVertical: 4,
  },
  dotGreen: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' },
  dotAmber: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#D97706' },
  dotGreenSmall: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' },
  dateCard: { marginHorizontal: 24, marginTop: 16, gap: 10 },
  weekStrip: { flexDirection: 'row', gap: 4 },
  weekDay: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2,
    paddingVertical: 6, borderRadius: 10, backgroundColor: '#F8FAFC',
  },
  weekDayActive: { backgroundColor: '#111827' },
  callPlanCard: { marginHorizontal: 24, gap: 10 },
  callPlanGrid: { flexDirection: 'row', gap: 12 },
  callPlanItem: { flex: 1, minWidth: 0, gap: 4 },
  dateRowTop: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 12,
  },
  dateInfo: { flex: 1, minWidth: 0, gap: 2 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  absenBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderRadius: 9999, backgroundColor: '#111827',
    paddingHorizontal: 16, paddingVertical: 8,
  },
  heroCard: { marginHorizontal: 24, marginTop: 16, gap: 12 },
  targetRow: {
    flexDirection: 'row', alignItems: 'flex-end',
    justifyContent: 'space-between', gap: 12,
  },
  achievementCol: { alignItems: 'flex-end', gap: 2 },
  progressTrack: {
    width: '100%', height: 4, borderRadius: 2,
    backgroundColor: '#F1F5F9', overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 2, backgroundColor: '#84CC16' },
  visitStrip: {
    marginTop: 12, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: '#E2E8F0',
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 12,
  },
  detailBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: '#111827',
    justifyContent: 'center', alignItems: 'center',
  },
  cta: { marginHorizontal: 24, marginTop: 16 },
  sectionTitle: { marginHorizontal: 24, marginTop: 24, marginBottom: 12 },
  kpiGrid: {
    marginHorizontal: 24,
    flexDirection: 'row', flexWrap: 'wrap', gap: 12,
  },
  kpiCard: {
    flex: 1, minWidth: '47%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20, borderWidth: 1, borderColor: '#E2E8F0',
    padding: 16, gap: 8,
    shadowColor: '#111827', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04, shadowRadius: 10, elevation: 2,
  },
  kpiHeader: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 8,
  },
  miniProgress: {
    width: '100%', height: 3, borderRadius: 2,
    backgroundColor: '#F1F5F9', overflow: 'hidden',
  },
  miniProgressFill: { height: '100%', borderRadius: 2, backgroundColor: '#84CC16' },
  menuSection: { marginTop: 16, marginHorizontal: 16 },
  menuHeader: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 8, marginBottom: 8,
  },
  menuGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  menuBtn: {
    width: '31.5%', height: 84,
    alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: 4,
    borderRadius: 12,
  },
  menuIcon: {
    width: 32, height: 32, borderRadius: 8,
    justifyContent: 'center', alignItems: 'center',
  },
  moreRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 8, paddingHorizontal: 12, marginBottom: 8,
    backgroundColor: '#FFFFFF', borderRadius: 12,
    borderWidth: 1, borderColor: '#E2E8F0',
  },
});

export default DashboardScreen;