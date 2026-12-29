import React, { useEffect, useMemo, useState } from 'react';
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
import { Card } from '../../components/Card';
import {
  HeadlineMd, Title, BodySm, Label, LabelSm, Mono, FONT,
} from '../../components/Typography';
import {
  BellIcon, CalendarIcon, ActivityIcon, DollarIcon,
  PackageIcon, SuccessIcon, ReturnIcon, BuildingIcon, MapPinIcon,
  FileIcon, SettingsIcon, UserIcon, ChevronSingleRightIcon,
  ChevronDownIcon, ChevronUpIcon, WarningIcon, CheckIcon,
  OrdersIcon, SyncIcon,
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
  const [offlineDismissed, setOfflineDismissed] = useState(false);
  const { queueCount, isOnline } = useOfflineStore();
  const { setDocuments } = useDocumentsStore();
  const { setMasterData } = useMasterDataStore();
  const [refreshing, setRefreshing] = useState(false);
  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  // Geofence live mode for the timer pill (taps through to Call Plan).
  const geofenceMode = useGeofenceStore((s) => s.mode);
  const geofenceOutlet = useGeofenceStore((s) => s.currentOutlet);
  const goStarted = useGeofenceStore((s) => s.goStarted);
  const atOffice = useGeofenceStore((s) => s.atOffice);

  useEffect(() => {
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
  useEffect(() => {
    if (docsData?.documents) setDocuments(docsData.documents);
  }, [docsData?.documents]);
  useEffect(() => { if (masterData) setMasterData(masterData); }, [masterData]);

  // Real call-plan numbers for today (PJP split comes from the plan, not a guess).
  const todayStr = (() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  })();
  const { data: plansData } = useQuery<{ plans: Array<{ id: number; outletId: number | null; isPjp: number; status: string }> }>({
    queryKey: ['call-plans-today', user?.username, todayStr],
    queryFn: () => api.get(`/call-plans?date=${todayStr}&salesman=${encodeURIComponent(user?.username ?? '')}`),
    enabled: !!user?.username,
  });
  const todayPlans = plansData?.plans ?? [];

  const currentPeriod = todayStr.slice(0, 7);
  const { data: targetInfo } = useQuery<{ target: number; achievement: number; pct: number | null }>({
    queryKey: ['target-achievement', user?.username, currentPeriod],
    queryFn: () => api.get(`/reports/target-achievement?period=${currentPeriod}&salesman=${encodeURIComponent(user?.username ?? '')}`),
    enabled: !!user?.username,
  });

  const stats = useMemo(() => {
    const salesDocs = documents.filter((d: any) => d.docKind === 'sales');
    const finalDocs = salesDocs.filter((d: any) => d.status === 'Final');
    const totalRevenue = finalDocs.reduce(
      (sum: number, d: any) => sum + (d.grandTotal ?? 0), 0
    );
    const visitPlan = todayPlans.length;
    const visitedCount = todayPlans.filter((p) => p.status === 'visited').length;
    const pjpPlans = todayPlans.filter((p) => p.isPjp);
    // EC = PJP outlets visited today that produced an order today.
    const todayKey = new Date().toDateString();
    const docsToday = salesDocs.filter(
      (d: any) => (!d.salesman || d.salesman === user?.username)
        && new Date(d.createdAt ?? d.updatedAt).toDateString() === todayKey,
    );
    const ecCount = pjpPlans.filter(
      (p) => p.status === 'visited' && docsToday.some((d: any) => d.outletId === p.outletId),
    ).length;
    const ecPct = pjpPlans.length > 0 ? (ecCount / pjpPlans.length) * 100 : 0;
    const hasTarget = (targetInfo?.target ?? 0) > 0;
    const revenueShown = hasTarget ? (targetInfo?.achievement ?? 0) : totalRevenue;
    const targetDenom = hasTarget ? (targetInfo?.target ?? 0) : 175_000_000;
    const targetPct = hasTarget ? (targetInfo?.pct ?? 0) : (totalRevenue / 175_000_000) * 100;
    return {
      totalRevenue: revenueShown,
      targetDenom,
      targetPct,
      visitPlan,
      visitedCount,
      pjp: pjpPlans.length,
      nonPjp: todayPlans.filter((p) => !p.isPjp).length,
      ecCount,
      ecPct,
    };
  }, [documents, todayPlans, user?.username, targetInfo]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  if (authLoading) {
    return (
      <View style={styles.loading}>
        <BodySm>Memuat…</BodySm>
      </View>
    );
  }

  const todayLabel = new Date().toLocaleDateString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
  const todayKey = new Date().toDateString();
  const geofenceLabel = !goStarted
    ? '⏱ Belum Mulai'
    : atOffice
      ? '⏱ Di Kantor'
      : geofenceMode === 'visit' && geofenceOutlet
        ? `⏱ ${geofenceOutlet.name.slice(0, 18)}`
        : geofenceMode === 'break'
          ? '⏱ Istirahat'
          : '⏱ Time Travel';
  const geofenceColor = !goStarted || atOffice
    ? '#475569'
    : geofenceMode === 'visit' ? '#16A34A' : geofenceMode === 'break' ? '#D97706' : '#1E40AF';
  const initials = (user?.username ?? 'S')
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const menuItems: { label: string; screen: string; icon: React.ReactNode }[] = [
    { label: 'Order Entry', screen: 'OrderEntry', icon: <PackageIcon size={20} color="#111827" /> },
    { label: 'Call Plan', screen: 'CallPlan', icon: <CalendarIcon size={20} color="#111827" /> },
    { label: 'Activity Progress', screen: 'ActivityProgress', icon: <ActivityIcon size={20} color="#111827" /> },
    { label: 'AR Collection', screen: 'ArCollection', icon: <DollarIcon size={20} color="#111827" /> },
    { label: 'Product Catalog', screen: 'ProductCatalog', icon: <PackageIcon size={20} color="#111827" /> },
    { label: 'Approvals', screen: 'Approvals', icon: <SuccessIcon size={20} color="#111827" /> },
    { label: 'Returns', screen: 'Returns', icon: <ReturnIcon size={20} color="#111827" /> },
    { label: 'Outlet Stock', screen: 'OutletStock', icon: <PackageIcon size={20} color="#111827" /> },
    { label: 'Stock Gudang/Van', screen: 'StockLocation', icon: <BuildingIcon size={20} color="#111827" /> },
    { label: 'Inbox', screen: 'Inbox', icon: <BellIcon size={20} color="#111827" /> },
    { label: 'Register Outlet', screen: 'RegisterOutlet', icon: <MapPinIcon size={20} color="#111827" /> },
  ];
  const moreItems: { label: string; screen: string; icon: React.ReactNode }[] = [
    { label: 'Spv Document', screen: 'SpvDocument', icon: <FileIcon size={16} color="#111827" /> },
    { label: 'Profile', screen: 'Profile', icon: <UserIcon size={16} color="#111827" /> },
    { label: 'Orders', screen: 'Orders', icon: <OrdersIcon size={16} color="#111827" /> },
    { label: 'Sync', screen: 'Sync', icon: <SyncIcon size={16} color="#111827" /> },
  ];

  return (
    <View style={styles.container}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />
        }
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Identity header */}
        <View style={styles.header}>
          <View style={styles.identityRow}>
            <TouchableOpacity
              style={styles.avatar}
              onPress={() => navigation.navigate('Profile')}
              accessibilityRole="button"
              accessibilityLabel="Buka Profile"
              activeOpacity={0.9}
            >
              <HeadlineMd style={styles.avatarText}>{initials}</HeadlineMd>
            </TouchableOpacity>
            <View style={styles.identityInfo}>
              <View style={styles.nameRow}>
                <HeadlineMd numberOfLines={1} style={styles.name}>
                  {user?.username ?? 'Sales'}
                </HeadlineMd>
                {user?.salesCode ? (
                  <View style={styles.codePill}>
                    <Mono style={styles.codeText}>{user.salesCode}</Mono>
                  </View>
                ) : null}
              </View>
              <BodySm numberOfLines={1}>
                Banjarmasin Utara • Principal FMCG
              </BodySm>
            </View>
            <TouchableOpacity
              style={styles.bellBtn}
              onPress={() => navigation.navigate('Inbox')}
              accessibilityRole="button"
              accessibilityLabel="Buka Inbox"
            >
              <BellIcon size={20} color="#111827" />
            </TouchableOpacity>
          </View>

          {/* Status pills: connectivity, GPS, geofence timer, sync queue */}
          <View style={styles.pillsRow}>
            <View style={styles.pillsLeft}>
              <View style={[styles.pill, isOnline ? styles.pillGreen : styles.pillNeutral]}>
                <View style={[styles.dot, { backgroundColor: isOnline ? '#16A34A' : '#94A3B8' }]} />
                <Mono style={{ color: isOnline ? '#006E2D' : '#475569' }}>
                  {isOnline ? 'Online' : 'Offline'}
                </Mono>
              </View>
              <View style={[styles.pill, gpsFix ? styles.pillGreen : styles.pillNeutral]}>
                <View style={[styles.dot, { backgroundColor: gpsFix ? '#16A34A' : '#94A3B8' }]} />
                <Mono style={{ color: gpsFix ? '#006E2D' : '#475569' }}>
                  {gpsStatusLabel(gpsFix)}
                </Mono>
              </View>
              <TouchableOpacity
                style={[styles.pill, styles.pillNeutral]}
                onPress={() => navigation.navigate('CallPlan')}
                accessibilityRole="button"
                accessibilityLabel="Buka Call Plan"
              >
                <View style={[styles.dot, { backgroundColor: geofenceColor }]} />
                <Mono style={styles.pillNeutralText}>{geofenceLabel}</Mono>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={[styles.pill, styles.pillAmber]}
              onPress={() => navigation.navigate('Sync')}
              accessibilityRole="button"
              accessibilityLabel="Buka Sync"
            >
              <View style={[styles.dot, { backgroundColor: '#D97706' }]} />
              <Mono style={{ color: '#92400E' }}>{queueCount} Antrian</Mono>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.main}>
          {/* Offline banner: queued work is kept on the device */}
          {!isOnline && !offlineDismissed && (
            <View style={styles.offlineBanner}>
              <View style={styles.offlineBannerLeft}>
                <WarningIcon size={16} color="#DC2626" />
                <BodySm style={styles.offlineText}>
                  Mode Offline • Data tersimpan lokal
                </BodySm>
              </View>
              <TouchableOpacity
                onPress={() => setOfflineDismissed(true)}
                accessibilityRole="button"
                accessibilityLabel="Tutup pesan offline"
              >
                <LabelSm style={styles.offlineDismiss}>Tutup</LabelSm>
              </TouchableOpacity>
            </View>
          )}

          {/* Week strip: today is the active day */}
          <View
            style={styles.weekStrip}
            accessible
            accessibilityLabel={`Kalender Mingguan, ${todayLabel}`}
          >
            {weekDays.map((d) => {
              const isToday = d.toDateString() === todayKey;
              return (
                <View key={d.toISOString()} style={[styles.weekDay, isToday && styles.weekDayActive]}>
                  <Mono style={isToday ? styles.weekDayNameActive : styles.weekDayName}>
                    {d.toLocaleDateString('id-ID', { weekday: 'short' }).slice(0, 3)}
                  </Mono>
                  <LabelSm style={isToday ? styles.weekDayNumActive : styles.weekDayNum}>
                    {String(d.getDate()).padStart(2, '0')}
                  </LabelSm>
                  {isToday && <View style={styles.weekTodayDot} />}
                </View>
              );
            })}
          </View>

          {/* Target bulan ini */}
          <Card variant="outlined" style={styles.heroCard} padding="lg">
            <View style={styles.heroTop}>
              <LabelSm style={styles.mutedLabel}>Target Bulan Ini</LabelSm>
              <Mono style={styles.pctText}>{stats.targetPct.toFixed(1)}%</Mono>
            </View>

            <View style={styles.heroProgressBlock}>
              <Title style={styles.moneyLine}>
                <Text style={styles.moneyValue}>{formatCurrency(stats.totalRevenue)}</Text>
                <Text style={styles.moneyTarget}> / {formatCurrency(stats.targetDenom)}</Text>
              </Title>
              <View
                style={styles.progressTrack}
                accessibilityRole="progressbar"
                accessibilityLabel={`Pencapaian Target Bulan Ini ${stats.targetPct.toFixed(1)} persen`}
              >
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.min(stats.targetPct, 100)}%` },
                  ]}
                />
              </View>
            </View>
          </Card>

          {/* Ringkasan call plan hari ini */}
          <Card variant="outlined" style={styles.heroCard} padding="lg">
            <View style={styles.heroTop}>
              <LabelSm style={styles.mutedLabel}>Ringkasan Call Plan</LabelSm>
              <Mono style={styles.pctText}>{stats.visitedCount}/{stats.visitPlan} visit</Mono>
            </View>

            <TouchableOpacity
              style={styles.statsRow}
              onPress={() => navigation.navigate('CallPlan')}
              accessibilityRole="button"
              accessibilityLabel="Buka Call Plan"
              activeOpacity={0.9}
            >
              <View style={styles.statCell}>
                <LabelSm style={styles.mutedLabel}>Call Plan</LabelSm>
                <Title>{stats.visitPlan}</Title>
              </View>
              <View style={styles.statCell}>
                <LabelSm style={styles.mutedLabel}>PJP</LabelSm>
                <Title>{stats.pjp}</Title>
              </View>
              <View style={styles.statCell}>
                <LabelSm style={styles.mutedLabel}>Non-PJP</LabelSm>
                <Title>{stats.nonPjp}</Title>
              </View>
              <View style={[styles.statCell, styles.statCellRight]}>
                <LabelSm style={styles.mutedLabel}>Effective Call</LabelSm>
                <Title>{stats.ecPct.toFixed(1)}%</Title>
                <Mono style={styles.statSub}>{stats.ecCount}/{stats.pjp} EC</Mono>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cta}
              onPress={() => navigation.navigate('OrderEntry')}
              accessibilityRole="button"
              accessibilityLabel="Mulai Kunjungan atau Order"
              activeOpacity={0.9}
            >
              <Label style={styles.ctaText}>Mulai Kunjungan / Order</Label>
              <View style={styles.ctaIcon}>
                <ChevronSingleRightIcon size={18} color="#111827" />
              </View>
            </TouchableOpacity>
          </Card>

          {/* Main menu */}
          <View style={styles.menuSection}>
            <View style={styles.menuHeader}>
              <Title>Menu Utama</Title>
              <Mono>{menuItems.length} Modul</Mono>
            </View>

            <View style={styles.menuGrid}>
              {menuItems.map((item) => (
                <TouchableOpacity
                  key={item.label}
                  style={styles.menuTile}
                  onPress={() => navigation.navigate(item.screen)}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  activeOpacity={0.9}
                >
                  {item.icon}
                  <LabelSm style={styles.menuLabel}>{item.label}</LabelSm>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              style={styles.morePill}
              onPress={() => setShowMore((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel="Menu Lainnya"
              accessibilityState={{ expanded: showMore }}
            >
              <LabelSm style={styles.morePillText}>Lainnya</LabelSm>
              {showMore
                ? <ChevronUpIcon size={16} color="#111827" />
                : <ChevronDownIcon size={16} color="#111827" />}
            </TouchableOpacity>

            {showMore && (
              <View style={styles.moreSheet}>
                <View style={styles.moreSheetHeader}>
                  <LabelSm style={styles.mutedLabel}>Menu Tambahan</LabelSm>
                  <TouchableOpacity
                    onPress={() => setShowMore(false)}
                    accessibilityRole="button"
                    accessibilityLabel="Tutup menu tambahan"
                  >
                    <Mono style={styles.moreClose}>Tutup</Mono>
                  </TouchableOpacity>
                </View>
                <View style={styles.moreGrid}>
                  {moreItems.map((item) => (
                    <TouchableOpacity
                      key={item.label}
                      style={styles.moreTile}
                      onPress={() => navigation.navigate(item.screen)}
                      accessibilityRole="button"
                      accessibilityLabel={item.label}
                      activeOpacity={0.9}
                    >
                      {item.icon}
                      <Mono style={styles.moreTileLabel}>{item.label}</Mono>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
          </View>
        </View>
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
  header: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 8, gap: 8 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: '#111827',
    justifyContent: 'center', alignItems: 'center',
    shadowColor: '#111827', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16, shadowRadius: 8, elevation: 3,
  },
  avatarText: { color: '#FFFFFF', fontSize: 16 },
  identityInfo: { flex: 1, minWidth: 0, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { fontSize: 20 },
  codePill: {
    borderRadius: 9999, backgroundColor: '#111827',
    paddingHorizontal: 8, paddingVertical: 2,
  },
  codeText: { color: '#FFFFFF' },
  bellBtn: {
    width: 40, height: 40, borderRadius: 20,
    borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
  },
  pillsRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 4, flexWrap: 'wrap',
  },
  pillsLeft: {
    flexDirection: 'row', alignItems: 'center',
    gap: 6, flexWrap: 'wrap', flexShrink: 1,
  },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderRadius: 9999, borderWidth: 1,
    paddingHorizontal: 10, paddingVertical: 2,
  },
  pillGreen: { backgroundColor: '#F6FFF1', borderColor: 'rgba(22,163,74,0.3)' },
  pillAmber: { backgroundColor: '#FFFBEB', borderColor: 'rgba(217,119,6,0.4)' },
  pillNeutral: { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' },
  pillNeutralText: { color: '#111827' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  main: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16, gap: 12 },
  offlineBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 8,
    borderRadius: 16, backgroundColor: '#FEF2F2',
    borderWidth: 1, borderColor: 'rgba(220,38,38,0.3)',
    paddingHorizontal: 12, paddingVertical: 8,
  },
  offlineBannerLeft: {
    flexDirection: 'row', alignItems: 'center',
    gap: 8, flex: 1, minWidth: 0,
  },
  offlineText: { flex: 1, color: '#991B1B' },
  offlineDismiss: { color: '#991B1B', textDecorationLine: 'underline' },
  weekStrip: {
    flexDirection: 'row', gap: 4,
    backgroundColor: '#FFFFFF', borderRadius: 16,
    borderWidth: 1, borderColor: '#E2E8F0',
    padding: 6,
    shadowColor: '#111827', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04, shadowRadius: 8, elevation: 2,
  },
  weekDay: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2,
    paddingVertical: 6, borderRadius: 12,
  },
  weekDayActive: { backgroundColor: '#111827' },
  weekDayName: { color: '#475569' },
  weekDayNameActive: { color: '#84CC16' },
  weekDayNum: { color: '#111827' },
  weekDayNumActive: { color: '#FFFFFF' },
  weekTodayDot: {
    width: 6, height: 6, borderRadius: 3,
    backgroundColor: '#84CC16', marginTop: 2,
  },
  heroCard: { gap: 12, borderRadius: 24 },
  statsRow: {
    flexDirection: 'row', gap: 8,
    borderTopWidth: 1, borderTopColor: '#F1F5F9',
    paddingTop: 12,
  },
  statCell: { flex: 1, gap: 2 },
  statCellRight: { alignItems: 'flex-end' },
  statSub: { color: '#475569' },
  heroTop: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 8,
  },
  mutedLabel: { color: '#475569' },
  pctPill: {
    borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#F1F5F9', paddingHorizontal: 10, paddingVertical: 2,
  },
  pctText: { color: '#111827' },
  heroProgressBlock: { gap: 8 },
  moneyLine: { fontSize: 16, lineHeight: 22 },
  moneyValue: { color: '#1E40AF', fontFamily: FONT.bold },
  moneyTarget: { color: '#475569', fontFamily: FONT.regular },
  progressTrack: {
    width: '100%', height: 12, borderRadius: 9999,
    backgroundColor: '#F1F5F9', overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 9999, backgroundColor: '#84CC16' },
  heroPillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  heroPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 9999, backgroundColor: '#F6FFF1',
    borderWidth: 1, borderColor: 'rgba(22,163,74,0.25)',
    paddingHorizontal: 10, paddingVertical: 2,
  },
  heroPillText: { color: '#006E2D' },
  cta: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#111827', borderRadius: 9999,
    paddingLeft: 24, paddingRight: 6, paddingVertical: 6,
    shadowColor: '#111827', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2, shadowRadius: 14, elevation: 4,
  },
  ctaText: { flex: 1, color: '#FFFFFF', textAlign: 'center', paddingLeft: 24 },
  ctaIcon: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: '#84CC16',
    alignItems: 'center', justifyContent: 'center',
  },
  kpiGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
  },
  kpiCard: {
    flexBasis: '48%', flexGrow: 1, minHeight: 84,
    justifyContent: 'space-between', gap: 4,
  },
  kpiLabelRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 4,
  },
  kpiValue: { fontSize: 20 },
  kpiValueBold: { fontFamily: FONT.bold, lineHeight: 24 },
  kpiValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kpiPill: {
    alignSelf: 'flex-start', borderRadius: 9999,
    backgroundColor: '#F6FFF1', paddingHorizontal: 8, paddingVertical: 2,
  },
  kpiPillText: { color: '#006E2D' },
  kpiTrack: {
    width: '100%', height: 6, borderRadius: 9999,
    backgroundColor: '#F1F5F9', overflow: 'hidden',
  },
  kpiFill: { height: '100%', borderRadius: 9999, backgroundColor: '#84CC16' },
  dotGreen: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' },
  menuSection: { gap: 8 },
  menuHeader: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 8,
  },
  menuGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  menuTile: {
    flexBasis: '31%', flexGrow: 1,
    alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 12, paddingHorizontal: 4,
    borderRadius: 16, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0',
  },
  menuLabel: { color: '#111827', textAlign: 'center' },
  morePill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderRadius: 9999, borderWidth: 1, borderColor: '#111827',
    backgroundColor: '#FFFFFF', paddingVertical: 8, paddingHorizontal: 12,
  },
  morePillText: { color: '#111827' },
  moreSheet: {
    borderRadius: 24, borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF', padding: 12, gap: 8,
    shadowColor: '#111827', shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1, shadowRadius: 24, elevation: 4,
  },
  moreSheetHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  moreClose: { color: '#111827', textDecorationLine: 'underline' },
  moreGrid: { flexDirection: 'row', gap: 8 },
  moreTile: {
    flex: 1, alignItems: 'center', gap: 4,
    paddingVertical: 10, paddingHorizontal: 2, borderRadius: 16,
    borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC',
  },
  moreTileLabel: { color: '#111827', textAlign: 'center' },
});

export default DashboardScreen;
