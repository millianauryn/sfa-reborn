import React, { useEffect, useMemo, useState } from 'react';
import {
  View, ScrollView, TouchableOpacity, RefreshControl, StyleSheet, Alert, ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PickerField } from '../../components/PickerField';
import { SearchableSelect } from '../../components/SearchableSelect';
import { HeadlineMd, Title, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { CalendarIcon, GpsIcon, AlertIcon, ActivityIcon, ChevronRightIcon, BackIcon } from '../../components/Icons';
import { getCurrentLocation, saveCheckIn } from '../../services/location';
import { enqueue } from '../../services/offlineQueue';
import { isDayClosed, isBackToOffice, DAY_CLOSED_MESSAGE, useGeofenceStore } from '../../services/geofence';
import { useOfflineStore, useAuthStore } from '../../stores';
import { formatDate } from '../../utils/formatters';

function fmtElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Compact running-timer strip: mode, current outlet, elapsed. Full controls live on Activity. */
function LiveStrip({ onPress }: { onPress: () => void }) {
  const mode = useGeofenceStore((s) => s.mode);
  const currentOutlet = useGeofenceStore((s) => s.currentOutlet);
  const sessionStart = useGeofenceStore((s) => s.sessionStart);
  const goStarted = useGeofenceStore((s) => s.goStarted);
  const atOffice = useGeofenceStore((s) => s.atOffice);
  const backToOfficeAt = useGeofenceStore((s) => s.backToOfficeAt);
  const fullDayAt = useGeofenceStore((s) => s.fullDayAt);
  const [, forceTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => forceTick((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const liveMs = goStarted && !fullDayAt && !backToOfficeAt && !atOffice ? Date.now() - sessionStart : 0;
  const meta = fullDayAt
    ? { label: 'Hari selesai', color: '#16A34A' }
    : backToOfficeAt && goStarted
      ? { label: 'Di Kantor', color: '#475569' }
    : atOffice && goStarted
      ? { label: 'Di Kantor', color: '#475569' }
    : !goStarted
      ? { label: 'Belum mulai', color: '#475569' }
      : mode === 'visit'
        ? { label: currentOutlet ? `Kunjungan • ${currentOutlet.name}` : 'Kunjungan', color: '#16A34A' }
        : mode === 'break'
          ? { label: 'Istirahat', color: '#D97706' }
          : { label: 'Time Travel', color: '#1E40AF' };

  return (
    <TouchableOpacity
      style={styles.liveStrip}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Buka Activity"
      activeOpacity={0.85}
    >
      <View style={[styles.liveDot, { backgroundColor: meta.color }]} />
      <LabelSm numberOfLines={1} style={styles.liveLabel}>{meta.label}</LabelSm>
      <Mono style={styles.liveElapsed}>{fmtElapsed(liveMs)}</Mono>
    </TouchableOpacity>
  );
}

interface SalesDocument {
  salesman?: string | null;
  outletId?: number | null;
  status?: string;
  grandTotal?: number | null;
  updatedAt: string;
}
interface DocumentsResponse { documents: SalesDocument[]; total: number }
interface OutletsResponse { outlets: Array<{ id: number; name: string; city: string | null; latitude?: number | null; longitude?: number | null; openHour?: string | null; closeHour?: string | null }> }
interface CallPlanRow {
  id: number; salesman: string; planDate: string; outletId: number | null;
  outletName: string | null; isPjp: number; status: 'planned' | 'visited' | 'skipped';
  pauseReason?: string | null; pausedAt?: string | null;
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
  const goStarted = useGeofenceStore((s) => s.goStarted);
  const [refreshing, setRefreshing] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [selectedOutletId, setSelectedOutletId] = useState<number | null>(null);
  const [planFilter, setPlanFilter] = useState<'all' | 'planned' | 'visited' | 'skipped'>('all');
  const [nearestOrder, setNearestOrder] = useState<number[] | null>(null);
  const [confirmState, setConfirmState] = useState<{ kind: 'checkin' } | { kind: 'markVisited'; plan: CallPlanRow } | null>(null);
  const [reasonState, setReasonState] = useState<{ kind: 'pause' | 'notvisit'; planId: number } | null>(null);
  const [infoState, setInfoState] = useState<{ title: string; message: string } | null>(null);

  const { data: docsData, refetch } = useQuery({
    queryKey: ['documents'],
    queryFn: () => api.get<DocumentsResponse>('/documents?limit=500'),
    staleTime: 60_000,
  });
  const { data: outletsData } = useQuery({
    queryKey: ['outlets', user?.username],
    queryFn: () => api.get<OutletsResponse>(`/outlets?fields=points${user?.username ? `&salesman=${encodeURIComponent(user.username)}` : ''}`),
    staleTime: 600_000,
  });
  const outlets = outletsData?.outlets ?? [];
  const today = localToday();

  const {
    data: plansData,
    isLoading: plansLoading,
    isError: plansError,
    refetch: refetchPlans,
  } = useQuery<CallPlansResponse>({
    queryKey: ['call-plans-today', user?.username, today],
    queryFn: () => api.get(`/call-plans?date=${today}&salesman=${encodeURIComponent(user?.username ?? '')}`),
    enabled: !!user?.username,
  });
  const plansQueryPlans = plansData?.plans ?? [];
  // Offline pack: yesterday's fetch is kept on-device so the day list still
  // renders in dead zones; saved whenever online plans arrive.
  const [packPlans, setPackPlans] = useState<CallPlanRow[]>([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem('sfa_callplan_pack');
        if (!raw || cancelled) return;
        const parsed = JSON.parse(raw);
        if (parsed?.date === today && Array.isArray(parsed.plans)) setPackPlans(parsed.plans);
      } catch { /* best-effort */ }
    })();
    return () => { cancelled = true; };
  }, [today]);
  useEffect(() => {
    if (plansQueryPlans.length > 0) {
      void AsyncStorage.setItem('sfa_callplan_pack', JSON.stringify({ date: today, plans: plansQueryPlans })).catch(() => {});
    }
  }, [plansData, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const plans = plansData?.plans ?? packPlans;
  const usingPack = !plansData && packPlans.length > 0;
  const visitedCount = plans.filter((p) => p.status === 'visited').length;
  const plannedCount = plans.filter((p) => p.status === 'planned').length;
  const skippedCount = plans.filter((p) => p.status === 'skipped').length;
  const filteredPlansBase = plans.filter((p) => planFilter === 'all' || p.status === planFilter);
  const filteredPlans = nearestOrder
    ? [...filteredPlansBase].sort((a, b) => {
        const ia = nearestOrder.indexOf(a.id);
        const ib = nearestOrder.indexOf(b.id);
        return (ia === -1 ? 9999 : ia) - (ib === -1 ? 9999 : ib);
      })
    : filteredPlansBase;

  const sortNearest = async () => {
    const fix = await getCurrentLocation();
    if (!fix) return setInfoState({ title: 'GPS', message: 'Lokasi tidak tersedia untuk mengurutkan rute.' });
    const byOutlet = new Map(outlets.map((o) => [o.id, o]));
    const dist = (lat1: number, lon1: number, lat2: number, lon2: number) => {
      const R = 6371000;
      const dLat = ((lat2 - lat1) * Math.PI) / 180;
      const dLon = ((lon2 - lon1) * Math.PI) / 180;
      const a = Math.sin(dLat / 2) ** 2
        + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
      return 2 * R * Math.asin(Math.sqrt(a));
    };
    const planned = plans.filter((p) => p.status === 'planned' && p.outletId != null);
    const sorted = [...planned].sort((a, b) => {
      const oa = byOutlet.get(a.outletId!);
      const ob = byOutlet.get(b.outletId!);
      const da = oa?.latitude != null && oa.longitude != null ? dist(fix.latitude, fix.longitude, oa.latitude, oa.longitude) : Infinity;
      const db = ob?.latitude != null && ob.longitude != null ? dist(fix.latitude, fix.longitude, ob.latitude, ob.longitude) : Infinity;
      return da - db;
    });
    setNearestOrder(sorted.map((p) => p.id));
    setInfoState({ title: 'Rute Diurutkan', message: 'Outlet belum dikunjungi diurutkan dari yang terdekat.' });
  };
  const progressPct = plans.length > 0 ? Math.round((visitedCount / plans.length) * 100) : 0;
  const pjpCount = plans.filter((p) => !!p.isPjp).length;
  const firstPlannedId = plans.find((p) => p.status === 'planned')?.id;

  // Sequential day: nothing in the plan moves before Absen Go.
  const requireGo = (): boolean => {
    if (goStarted) return true;
    setInfoState({
      title: 'Belum Absen Go',
      message: 'Tekan Absen Go dulu di tab Activity sebelum check-in, tidak visit, atau pause.',
    });
    return false;
  };

  const doMarkVisited = async (planId: number) => {
    if (!requireGo()) return;
    try {
      await api.patch(`/call-plans/${planId}`, { status: 'visited' });
      queryClient.invalidateQueries({ queryKey: ['call-plans-today'] });
    } catch (e: any) {
      setInfoState({ title: 'Gagal', message: e?.message ?? 'Status tidak dapat diubah' });
    }
  };

  const pausePlan = (planId: number) => { if (requireGo()) setReasonState({ kind: 'pause', planId }); };

  const resumePlan = async (planId: number) => {
    try {
      await api.patch(`/call-plans/${planId}`, { resume: true });
      queryClient.invalidateQueries({ queryKey: ['call-plans-today'] });
    } catch (e: any) {
      setInfoState({ title: 'Gagal', message: e?.message ?? 'Tidak dapat melanjutkan' });
    }
  };

  // A skipped visit keeps its reason so the supervisor can audit it.
  const notVisitPlan = (planId: number) => { if (requireGo()) setReasonState({ kind: 'notvisit', planId }); };

  const documents = docsData?.documents ?? [];

  const todayDocs = useMemo(
    () => documents.filter((d) => {
      const updated = new Date(d.updatedAt).toDateString();
      return updated === new Date().toDateString();
    }).length,
    [documents],
  );

  // Sequential flow: finished outlets (visited with an order/no-order document
  // recorded today, or skipped) sink to the bottom, muted and locked; only
  // the next planned outlet in line is actionable.
  const doneOutletIds = useMemo(
    () => new Set(documents
      .filter((d) => new Date(d.updatedAt).toDateString() === new Date().toDateString() && d.outletId != null)
      .map((d) => d.outletId as number)),
    [documents],
  );
  const isPlanDone = (p: CallPlanRow): boolean =>
    p.status === 'skipped' || (p.status === 'visited' && p.outletId != null && doneOutletIds.has(p.outletId));
  const orderedPlans = planFilter === 'all'
    ? [...filteredPlans.filter((p) => !isPlanDone(p)), ...filteredPlans.filter(isPlanDone)]
    : filteredPlans;
  const nextPlanId = orderedPlans.find((p) => p.status === 'planned')?.id;

  // Operating-hours warning suffix for confirm dialogs (empty when unknown/inside).
  const hoursWarning = (outletId: number | null): string => {
    const o = outlets.find((x) => x.id === outletId);
    if (!o?.openHour || !o?.closeHour) return '';
    const now = new Date();
    const cur = now.getHours() * 60 + now.getMinutes();
    const [oh, om] = o.openHour.split(':').map(Number);
    const [ch, cm] = o.closeHour.split(':').map(Number);
    const open = oh * 60 + om;
    const close = ch * 60 + cm;
    const inside = close > open ? cur >= open && cur < close : cur >= open || cur < close;
    return inside ? '' : ` Di luar jam operasional outlet (${o.openHour}–${o.closeHour}).`;
  };

  // Fill-in suggestion: nearest route outlet not on today's list within 2 km.
  const [fillIn, setFillIn] = useState<{ outletId: number; outletName: string; distanceM: number } | null>(null);
  const [fillInBusy, setFillInBusy] = useState(false);
  useEffect(() => {
    if (!user?.username || plans.length === 0 || usingPack) return;
    let cancelled = false;
    (async () => {
      try {
        const fix = await getCurrentLocation();
        if (!fix || cancelled) return;
        const res = await api.get<{ assignments: Array<{ outletId: number }> }>(`/route-assignments?salesman=${encodeURIComponent(user.username)}&limit=1000`);
        const plannedIds = new Set(plans.map((p) => p.outletId));
        const byOutlet = new Map(outlets.map((o) => [o.id, o]));
        const dist = (lat1: number, lon1: number, lat2: number, lon2: number) => {
          const R = 6371000;
          const dLat = ((lat2 - lat1) * Math.PI) / 180;
          const dLon = ((lon2 - lon1) * Math.PI) / 180;
          const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
          return 2 * R * Math.asin(Math.sqrt(a));
        };
        let best: { outletId: number; outletName: string; distanceM: number } | null = null;
        for (const a of res.assignments) {
          if (plannedIds.has(a.outletId)) continue;
          const o = byOutlet.get(a.outletId);
          if (!o?.latitude || !o.longitude) continue;
          const d = dist(fix.latitude, fix.longitude, o.latitude, o.longitude);
          if (d <= 2000 && (!best || d < best.distanceM)) best = { outletId: a.outletId, outletName: o.name, distanceM: Math.round(d) };
        }
        if (!cancelled) setFillIn(best);
      } catch { /* suggestion is best-effort */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.username, plansData]);

  const addFillIn = async () => {
    if (!fillIn || !user?.username) return;
    setFillInBusy(true);
    try {
      await api.post('/call-plans', { salesman: user.username, planDate: today, outletId: fillIn.outletId });
      setFillIn(null);
      queryClient.invalidateQueries({ queryKey: ['call-plans-today'] });
    } catch (e: any) {
      setInfoState({ title: 'Gagal', message: e?.message ?? 'Tidak dapat menambahkan outlet ke hari ini' });
    } finally { setFillInBusy(false); }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([refetch(), refetchPlans()]);
    setRefreshing(false);
  };

  const checkIn = () => {
    if (isDayClosed()) return setInfoState({ title: 'Hari Selesai', message: DAY_CLOSED_MESSAGE });
    if (isBackToOffice()) return setInfoState({ title: 'Kembali ke Kantor', message: 'Perekaman GPS berhenti setelah Back to Office. Tekan End of Day untuk menutup hari.' });
    if (!requireGo()) return;
    if (selectedOutletId == null && useGeofenceStore.getState().startVisitAt == null && !useGeofenceStore.getState().officeExited) return setInfoState({ title: 'GPS Belum Aktif', message: 'Perekaman GPS mulai setelah keluar dari area kantor atau tiba di outlet pertama. Pilih outlet kunjungan untuk check-in di outlet.' });
    setConfirmState({ kind: 'checkin' });
  };

  const doCheckIn = async () => {
    if (isDayClosed()) return setInfoState({ title: 'Hari Selesai', message: DAY_CLOSED_MESSAGE });
    if (isBackToOffice()) return setInfoState({ title: 'Kembali ke Kantor', message: 'Perekaman GPS berhenti setelah Back to Office. Tekan End of Day untuk menutup hari.' });
    if (!requireGo()) return;
    if (selectedOutletId == null && useGeofenceStore.getState().startVisitAt == null && !useGeofenceStore.getState().officeExited) return setInfoState({ title: 'GPS Belum Aktif', message: 'Perekaman GPS mulai setelah keluar dari area kantor atau tiba di outlet pertama. Pilih outlet kunjungan untuk check-in di outlet.' });
    setCheckingIn(true);
    try {
      const fix = await getCurrentLocation();
      if (!fix) {
        setInfoState({ title: 'GPS', message: 'Izin lokasi ditolak atau tidak tersedia.' });
        return;
      }
      const selectedOutlet = outlets.find((o) => o.id === selectedOutletId);
      const label = selectedOutlet
        ? `Kunjungan ${selectedOutlet.name}`
        : `Check-in Call Plan • ${new Date().toLocaleDateString('id-ID')}`;
      await saveCheckIn(fix, label);
      // Also queue the point for the visit log (synced with the next batch)
      await enqueue({
        entity: 'checkin',
        operation: 'create',
        payload: {
          latitude: fix.latitude,
          longitude: fix.longitude,
          accuracy: fix.accuracy,
          at: fix.timestamp,
          salesman: user?.username ?? null,
          positionId: user?.positionId ?? null,
          outletId: selectedOutletId,
          label,
        },
        label: `Check-in • ${user?.username ?? 'GPS'}${selectedOutlet ? ` • ${selectedOutlet.name}` : ''}`,
      });
      incrementPendingSync();
      setInfoState({
        title: 'Check-in',
        message: selectedOutlet
          ? `Check-in di ${selectedOutlet.name} berhasil. Radius akan diverifikasi di kunjungan.`
          : 'Check-in GPS berhasil dicatat di perangkat.',
      });
    } finally {
      setCheckingIn(false);
    }
  };

  const filters = [
    { key: 'all', label: `Semua ${plans.length}` },
    { key: 'planned', label: `Belum ${plannedCount}` },
    { key: 'visited', label: `Selesai ${visitedCount}` },
    { key: 'skipped', label: `Dilewati ${skippedCount}` },
  ] as const;

  return (
    <View style={styles.container}>
      {/* Header: back, title, date badge, filter chips */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={styles.headerTitleRow}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
            >
              <BackIcon size={20} color="#111827" />
            </TouchableOpacity>
            <HeadlineMd numberOfLines={1}>Call Plan</HeadlineMd>
          </View>
          <View style={styles.datePill}>
            <Mono>{formatDate(new Date())}</Mono>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {filters.map((f) => (
            <TouchableOpacity
              key={f.key}
              onPress={() => setPlanFilter(f.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: planFilter === f.key }}
              style={[styles.filterChip, planFilter === f.key && styles.filterChipActive]}
            >
              <LabelSm style={{ color: planFilter === f.key ? '#FFFFFF' : '#475569' }}>{f.label}</LabelSm>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Error banner */}
        {plansError && (
          <View style={[styles.errorBanner, styles.gutter]} accessibilityRole="alert">
            <AlertIcon size={16} color="#DC2626" />
            <BodySm style={styles.errorText}>Gagal memuat data Call Plan.</BodySm>
            <TouchableOpacity onPress={() => refetchPlans()}>
              <LabelSm style={styles.errorRetryText}>Coba Lagi</LabelSm>
            </TouchableOpacity>
          </View>
        )}

        {/* Route progress hub */}
        <Card variant="outlined" padding="none" style={[styles.heroCard, styles.gutter]}>
          <View style={styles.progressHeader}>
            <Title style={styles.progressTitle}>{visitedCount} / {plans.length} Outlet Selesai</Title>
            <View style={styles.progressPills}>
              <View style={styles.pjpPill}>
                <Mono style={styles.pjpPillText}>PJP: {pjpCount}</Mono>
              </View>
              <Mono>Non-PJP: {plans.length - pjpCount}</Mono>
              {plans.length > 0 && (
                <View style={styles.activeBadge}>
                  <View style={styles.activeDot} />
                  <LabelSm style={styles.activeBadgeText}>PJP Aktif</LabelSm>
                </View>
              )}
            </View>
          </View>

          <View
            style={styles.progressTrack}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: progressPct }}
          >
            <View style={[styles.progressFill, { width: `${Math.min(progressPct, 100)}%` as `${number}%` }]} />
          </View>

          <View style={styles.progressMetaRow}>
            <BodySm>{plans.length - visitedCount} Belum Visit • {visitedCount} Dikunjungi</BodySm>
            <Mono style={styles.progressPct}>{progressPct}%</Mono>
          </View>

          <View style={styles.statRow}>
            <View style={styles.statCell}>
              <LabelSm style={styles.muted}>Dokumen Hari Ini</LabelSm>
              <Title>{todayDocs}</Title>
            </View>
            <View style={styles.statCell}>
              <LabelSm style={styles.muted}>Outlet PJP</LabelSm>
              <Title>{pjpCount}</Title>
            </View>
            <View style={styles.statCell}>
              <LabelSm style={styles.muted}>Pending Sync</LabelSm>
              <Title>{queueCount}</Title>
            </View>
          </View>

          {/* Outlet selector — links the visit input to a fixed outlet location */}
          {outlets.length > 0 && (
            <View style={styles.outletBlock}>
              <PickerField
                label="Kunjungan outlet (opsional)"
                value={selectedOutletId}
                items={outlets.map((o) => ({ id: o.id, label: o.name }))}
                onSelect={setSelectedOutletId}
                placeholder="Pilih outlet (opsional)"
              />
            </View>
          )}

          {/* Route sequence strip */}
          <View style={styles.routeStrip}>
            {plans.slice(0, 8).map((p, i) => {
              const visited = p.status === 'visited';
              const skipped = p.status === 'skipped';
              const active = !visited && !skipped && p.id === firstPlannedId;
              return (
                <React.Fragment key={p.id}>
                  {i > 0 && <Mono style={styles.routeArrow}>›</Mono>}
                  <View
                    style={[
                      styles.routePill,
                      visited ? styles.routePillVisited
                        : skipped ? styles.routePillSkipped
                          : active ? styles.routePillActive
                            : styles.routePillPending,
                    ]}
                  >
                    <Mono
                      style={[
                        styles.routeText,
                        visited ? styles.routeTextVisited
                          : skipped ? styles.routeTextSkipped
                            : active ? styles.routeTextActive
                              : styles.routeTextPending,
                      ]}
                    >
                      #{i + 1}
                    </Mono>
                    {visited ? (
                      <Mono style={styles.routeTextVisited}>✓</Mono>
                    ) : skipped ? (
                      <Mono style={styles.routeTextSkipped}>×</Mono>
                    ) : active ? (
                      <View style={styles.routeDot} />
                    ) : (
                      <Mono style={styles.routeTextPending}>○</Mono>
                    )}
                  </View>
                </React.Fragment>
              );
            })}
          </View>

          {/* Dark pill CTA with lime icon circle */}
          <TouchableOpacity
            style={styles.ctaPill}
            onPress={checkIn}
            disabled={checkingIn}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={selectedOutletId != null ? 'Check-in kunjungan outlet' : 'Check-in GPS'}
          >
            <Label style={styles.ctaLabel}>
              {checkingIn
                ? 'Memuat GPS...'
                : selectedOutletId != null ? 'Check-in Kunjungan Outlet' : 'Check-in GPS'}
            </Label>
            <View style={styles.ctaCircle}>
              {checkingIn
                ? <ActivityIndicator size="small" color="#111827" />
                : <GpsIcon size={16} color="#111827" />}
            </View>
          </TouchableOpacity>
        </Card>

        {/* Compact live timer strip; full stopwatch controls live on Activity */}
        <LiveStrip onPress={() => navigation.navigate('ActivityProgress')} />

        {/* Today's PJP plan */}
        <View style={[styles.section, styles.gutter]}>
          <View style={styles.sectionTitleRow}>
            <Title style={styles.sectionTitle}>Rencana Hari Ini (PJP)</Title>
            <TouchableOpacity
              style={styles.sortBtn}
              onPress={sortNearest}
              accessibilityRole="button"
              accessibilityLabel="Urutkan outlet terdekat dari posisi sekarang"
            >
              <LabelSm>{nearestOrder ? 'Terdekat Aktif' : 'Urutkan Terdekat'}</LabelSm>
            </TouchableOpacity>
          </View>

          {plansLoading && (
            <Card variant="outlined" padding="lg" style={styles.stateCard}>
              <ActivityIndicator color="#111827" />
              <BodySm>Memuat Call Plan…</BodySm>
            </Card>
          )}

          {usingPack && (
            <BodySm style={{ color: '#92400E' }}>Mode offline — daftar kunjungan dari paket tersimpan hari ini.</BodySm>
          )}

          {fillIn && !usingPack && (
            <Card variant="outlined" padding="lg" style={styles.planCard}>
              <View style={styles.planTop}>
                <View style={styles.planText}>
                  <Title numberOfLines={1}>Mampir Sekalian: {fillIn.outletName}</Title>
                  <Mono>{fillIn.distanceM >= 1000 ? `${(fillIn.distanceM / 1000).toFixed(1)} km` : `${fillIn.distanceM} m`} dari posisi Anda • belum di daftar hari ini</Mono>
                </View>
                <TouchableOpacity
                  style={styles.darkPill}
                  onPress={addFillIn}
                  disabled={fillInBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Tambahkan outlet ini ke daftar hari ini"
                >
                  <LabelSm style={styles.darkPillText}>{fillInBusy ? 'Menambah...' : 'Tambah Hari Ini'}</LabelSm>
                </TouchableOpacity>
              </View>
            </Card>
          )}

          {!plansLoading && filteredPlans.length === 0 && (
            <Card variant="outlined" padding="lg" style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <CalendarIcon size={20} color="#475569" />
              </View>
              <Title style={styles.emptyTitle}>Tidak Ada Outlet di Filter Ini</Title>
              <BodySm style={styles.emptyText}>
                {plans.length === 0
                  ? 'Belum ada rencana. Supervisor meng-assign outlet dari web.'
                  : 'Semua jadwal PJP pada kategori ini telah selesai diproses.'}
              </BodySm>
            </Card>
          )}

          {orderedPlans.map((p, index) => (
            <Card key={p.id} variant="outlined" padding="lg" style={isPlanDone(p) ? [styles.planCard, styles.planCardDone] : styles.planCard}>
              <View style={styles.planTop}>
                <View style={styles.planIdentity}>
                  <View
                    style={[
                      styles.indexDot,
                      p.status === 'visited' ? styles.indexDotDone
                        : p.status === 'skipped' ? styles.indexDotSkipped
                          : undefined,
                    ]}
                  >
                    <Mono
                      style={[
                        styles.indexText,
                        p.status === 'visited' ? styles.indexTextDone
                          : p.status === 'skipped' ? styles.indexTextSkipped
                            : {},
                      ]}
                    >
                      #{index + 1}
                    </Mono>
                  </View>
                  <View style={styles.planText}>
                    <Title numberOfLines={1}>
                      {p.outletId != null ? `${p.outletId} • ` : ''}
                      {p.outletName ?? `Outlet #${p.outletId ?? '-'}`}
                    </Title>
                    <View style={styles.planMeta}>
                      {p.isPjp ? (
                        <View style={styles.metaChip}>
                          <LabelSm>PJP</LabelSm>
                        </View>
                      ) : null}
                      <Mono>{p.planDate}</Mono>
                    </View>
                  </View>
                </View>
                <StatusBadge
                  status={p.status === 'visited' ? 'success' : p.status === 'skipped' ? 'error' : 'warning'}
                  label={p.status === 'visited' ? 'Selesai' : p.status === 'skipped' ? 'Dilewati' : p.pauseReason ? 'Paused' : 'Belum'}
                  style={styles.compactBadge}
                />
              </View>

              {p.status === 'planned' && p.id === nextPlanId && (
                <View style={styles.planActionRow}>
                  <TouchableOpacity style={styles.outlinePill} onPress={() => setConfirmState({ kind: 'markVisited', plan: p })}>
                    <LabelSm>Check-In</LabelSm>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.outlinePill} onPress={() => notVisitPlan(p.id)}>
                    <LabelSm>Tidak Visit</LabelSm>
                  </TouchableOpacity>
                  {p.pauseReason ? (
                    <>
                      <View style={styles.metaChip}>
                        <LabelSm>Paused • {p.pauseReason}</LabelSm>
                      </View>
                      <TouchableOpacity style={styles.outlinePill} onPress={() => resumePlan(p.id)}>
                        <LabelSm>Lanjut</LabelSm>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <TouchableOpacity style={styles.outlinePill} onPress={() => pausePlan(p.id)}>
                      <LabelSm>Pause</LabelSm>
                    </TouchableOpacity>
                  )}
                </View>
              )}
              {p.status === 'planned' && p.id !== nextPlanId && (
                <BodySm style={{ color: '#94A3B8' }}>Terkunci — selesaikan outlet di atasnya dulu.</BodySm>
              )}
              {p.status === 'visited' && !isPlanDone(p) && (
                <View style={styles.planActionRow}>
                  <TouchableOpacity style={styles.darkPill} onPress={() => navigation.navigate('OrderEntry', { outletId: p.outletId ?? undefined })}>
                    <LabelSm style={styles.darkPillText}>Ambil Order</LabelSm>
                    <View style={styles.darkPillCircle}>
                      <ChevronRightIcon size={14} color="#111827" />
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.outlinePill} onPress={() => navigation.navigate('ArCollection', { outletId: p.outletId ?? undefined })}>
                    <LabelSm>AR</LabelSm>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.outlinePill} onPress={() => navigation.navigate('OutletProfile', { outletId: p.outletId ?? undefined, outletName: p.outletName ?? undefined })}>
                    <LabelSm>Profil</LabelSm>
                  </TouchableOpacity>
                </View>
              )}
              {isPlanDone(p) && (
                <BodySm style={{ color: '#94A3B8' }}>
                  {p.status === 'skipped'
                    ? `Dilewati${p.pauseReason ? ` • ${p.pauseReason}` : ''} — selesai`
                    : 'Selesai — order tercatat'}
                </BodySm>
              )}
            </Card>
          ))}
        </View>

        {/* Quick actions */}
        <Card variant="outlined" padding="lg" style={[styles.quickCard, styles.gutter]}>
          <View style={styles.quickRow}>
            <ActivityIcon size={20} color="#DC2626" />
            <BodySm>Buka input dokumen baru</BodySm>
          </View>
          <Button
            variant="with-icon"
            fullWidth
            onPress={() => navigation.navigate('OrderEntry')}
            icon={<ChevronRightIcon size={18} color="#111827" />}
          >
            Input Dokumen
          </Button>
        </Card>
      </ScrollView>

      <ConfirmDialog
        visible={confirmState != null}
        title={confirmState?.kind === 'markVisited' ? 'Tandai Dikunjungi' : 'Check-In Kunjungan'}
        message={confirmState?.kind === 'markVisited'
          ? `${confirmState.plan.outletName ?? 'Outlet ini'} ditandai sudah dikunjungi?${hoursWarning(confirmState.plan.outletId)}`
          : (() => {
              const sel = outlets.find((o) => o.id === selectedOutletId);
              return sel ? `Check-in di ${sel.name}? Posisi GPS akan dicatat.${hoursWarning(sel.id)}` : 'Check-in GPS di lokasi saat ini?';
            })()}
        confirmLabel={confirmState?.kind === 'markVisited' ? 'Ya, Tandai' : 'Ya, Check-In'}
        onConfirm={() => {
          const c = confirmState;
          setConfirmState(null);
          if (!c) return;
          if (c.kind === 'checkin') void doCheckIn();
          else void doMarkVisited(c.plan.id);
        }}
        onCancel={() => setConfirmState(null)}
      />

      <SearchableSelect
        visible={reasonState != null}
        title={reasonState?.kind === 'pause' ? 'Pause Kunjungan: Pilih Alasan' : 'Tidak Visit: Pilih Alasan'}
        searchable={false}
        options={(reasonState?.kind === 'pause'
          ? ['Toko tutup', 'Pemilik tidak ada', 'Istirahat']
          : ['Toko tutup', 'Pemilik tidak ada', 'Alamat tidak ditemukan']
        ).map((r) => ({ id: r, label: r }))}
        emptyText="Tidak ada alasan."
        onSelect={async (id) => {
          const st = reasonState;
          if (!st) return;
          setReasonState(null);
          if (!requireGo()) return;
          try {
            if (st.kind === 'pause') {
              await api.patch(`/call-plans/${st.planId}`, { pauseReason: String(id) });
            } else {
              await api.patch(`/call-plans/${st.planId}`, { status: 'skipped', pauseReason: String(id) });
            }
            queryClient.invalidateQueries({ queryKey: ['call-plans-today'] });
          } catch (e: any) {
            setInfoState({ title: 'Gagal', message: e?.message ?? 'Perubahan tidak dapat disimpan' });
          }
        }}
        onClose={() => setReasonState(null)}
      />

      <ConfirmDialog
        visible={infoState != null}
        title={infoState?.title ?? ''}
        message={infoState?.message}
        confirmLabel="OK"
        onConfirm={() => setInfoState(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  liveStrip: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginTop: 12, paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  liveLabel: { flex: 1, color: '#111827' },
  liveElapsed: { color: '#111827', fontVariant: ['tabular-nums'] },
  scrollContent: { paddingTop: 16, paddingBottom: 120, gap: 12 },
  gutter: { marginHorizontal: 24 },
  header: {
    paddingHorizontal: 24, paddingTop: 16, paddingBottom: 12, gap: 8,
    borderBottomWidth: 1, borderBottomColor: '#E2E8F0', backgroundColor: '#F8FAFC',
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center',
  },
  datePill: {
    borderRadius: 9999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    paddingHorizontal: 12, paddingVertical: 4,
  },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 4 },
  filterChip: {
    borderRadius: 9999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    paddingHorizontal: 12, paddingVertical: 6,
  },
  filterChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: 'rgba(220,38,38,0.3)',
    borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8,
  },
  errorText: { color: '#991B1B', flex: 1 },
  errorRetryText: { color: '#991B1B', textDecorationLine: 'underline' },
  heroCard: { borderRadius: 24, gap: 12, padding: 16 },
  progressHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 8, flexWrap: 'wrap',
  },
  progressTitle: { flexShrink: 1 },
  progressPills: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' },
  pjpPill: {
    borderRadius: 9999, backgroundColor: '#F6FFF1', borderWidth: 1,
    borderColor: 'rgba(22,163,74,0.3)', paddingHorizontal: 8, paddingVertical: 2,
  },
  pjpPillText: { color: '#006E2D', fontFamily: FONT.semibold },
  activeBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 9999,
    backgroundColor: '#111827', paddingHorizontal: 8, paddingVertical: 2,
  },
  activeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#84CC16' },
  activeBadgeText: { color: '#FFFFFF' },
  progressTrack: {
    width: '100%', height: 10, borderRadius: 5, backgroundColor: '#F1F5F9', overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 5, backgroundColor: '#84CC16' },
  progressMetaRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
  },
  progressPct: { color: '#006E2D', fontFamily: FONT.semibold },
  statRow: { flexDirection: 'row', gap: 8 },
  statCell: {
    flex: 1, backgroundColor: '#F1F5F9', borderRadius: 12, padding: 10, gap: 2, alignItems: 'center',
  },
  muted: { color: '#475569' },
  outletBlock: { gap: 6 },
  outletScroll: { flexDirection: 'row', gap: 8, paddingRight: 4 },
  outletChip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  outletChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  routeStrip: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  routePill: {
    flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 9999,
    paddingHorizontal: 10, paddingVertical: 2, borderWidth: 1,
  },
  routePillVisited: { backgroundColor: '#F6FFF1', borderColor: 'rgba(22,163,74,0.3)' },
  routePillActive: { backgroundColor: '#111827', borderColor: '#111827' },
  routePillPending: { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' },
  routePillSkipped: { backgroundColor: '#FFFBEB', borderColor: 'rgba(217,119,6,0.3)' },
  routeText: { fontFamily: FONT.semibold },
  routeTextVisited: { color: '#006E2D' },
  routeTextActive: { color: '#FFFFFF' },
  routeTextPending: { color: '#475569' },
  routeTextSkipped: { color: '#92400E' },
  routeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#84CC16' },
  routeArrow: { color: '#94A3B8', fontSize: 12 },
  ctaPill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#111827', borderRadius: 9999,
    paddingLeft: 16, paddingRight: 6, paddingVertical: 6, minHeight: 48,
  },
  ctaLabel: { color: '#FFFFFF', flex: 1, textAlign: 'center', paddingLeft: 8 },
  ctaCircle: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#84CC16',
    alignItems: 'center', justifyContent: 'center',
  },
  section: { gap: 8 },
  sectionTitle: { marginTop: 4 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sortBtn: {
    minHeight: 40, justifyContent: 'center', paddingHorizontal: 14,
    borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF',
  },
  stateCard: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16 },
  emptyCard: { alignItems: 'center', gap: 8, borderStyle: 'dashed', borderRadius: 16, paddingVertical: 24 },
  emptyIcon: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#F1F5F9',
    alignItems: 'center', justifyContent: 'center',
  },
  emptyTitle: { textAlign: 'center' },
  emptyText: { textAlign: 'center' },
  planCard: { gap: 10, borderRadius: 16 },
  planCardDone: { opacity: 0.55 },
  planTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  planIdentity: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  indexDot: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: '#111827',
    alignItems: 'center', justifyContent: 'center',
  },
  indexDotDone: { backgroundColor: '#84CC16' },
  indexDotSkipped: { backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: 'rgba(217,119,6,0.3)' },
  indexText: { color: '#84CC16', fontFamily: FONT.bold },
  indexTextDone: { color: '#111827' },
  indexTextSkipped: { color: '#92400E' },
  planText: { flex: 1, minWidth: 0, gap: 2 },
  planMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  metaChip: {
    borderRadius: 9999, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0',
    paddingHorizontal: 8, paddingVertical: 2,
  },
  compactBadge: { paddingHorizontal: 8, paddingVertical: 4, gap: 4 },
  planActionRow: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 },
  outlinePill: {
    borderRadius: 9999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    paddingHorizontal: 16, paddingVertical: 8,
  },
  darkPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 9999, backgroundColor: '#111827',
    paddingLeft: 12, paddingRight: 6, paddingVertical: 6,
  },
  darkPillText: { color: '#FFFFFF' },
  darkPillCircle: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: '#84CC16',
    alignItems: 'center', justifyContent: 'center',
  },
  salesCard: { overflow: 'hidden', borderRadius: 16 },
  salesRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  salesRowDivider: { borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  salesInfo: { flex: 1, minWidth: 0, gap: 6 },
  salesTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  salesName: { flex: 1, minWidth: 0 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  quickCard: { gap: 12, borderRadius: 16 },
  quickRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});

export default CallPlanScreen;
