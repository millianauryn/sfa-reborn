import { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, ScrollView, RefreshControl, StyleSheet, TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { Card } from '../../components/Card';
import { HeadlineMd, Title, BodySm, LabelSm, Mono } from '../../components/Typography';
import { BackIcon, SyncIcon, WarningIcon, CheckIcon } from '../../components/Icons';
import { getCheckIns, type CheckIn } from '../../services/location';
import { LiveStopwatchCard } from '../../components/LiveStopwatchCard';
import { useGeofenceStore } from '../../services/geofence';
import {
  formatCurrency, formatShortTime, formatDate, formatDuration,
} from '../../utils/formatters';

interface DocumentsResponse { documents: any[]; total: number }
interface SessionRow {
  type: 'visit' | 'travel' | 'break';
  startedAt: number | string;
  endedAt: number | string | null;
  durationMs: number;
  outletName?: string | null;
}

export function ActivityProgressScreen() {
  const navigation = useNavigation<any>();
  const { queueCount, lastSyncTime } = useOffline();
  const [refreshing, setRefreshing] = useState(false);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
  const [errorDismissed, setErrorDismissed] = useState(false);

  const { data, refetch, isError } = useQuery({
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

  useEffect(() => { loadCheckIns(); }, []);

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
    return { today: today.length, week: week.length, drafts: drafts.length };
  }, [documents]);

  // Time split from real tracking sessions only.
  const sessions = sessionsData?.sessions ?? [];
  const firstAt = (type: SessionRow['type']): Date | null => {
    const times = sessions
      .filter((s) => s.type === type)
      .map((s) => new Date(s.startedAt).getTime())
      .filter((n) => !Number.isNaN(n));
    return times.length ? new Date(Math.min(...times)) : null;
  };
  const sumMs = (type: SessionRow['type']) =>
    sessions
      .filter((s) => s.type === type)
      .reduce((sum, r) => sum + (r.durationMs ?? 0), 0);
  const countOf = (type: SessionRow['type']) => sessions.filter((s) => s.type === type).length;

  const totalMs = sessions.reduce((s, r) => s + (r.durationMs ?? 0), 0);
  const visitMs = sumMs('visit');
  const travelMs = sumMs('travel');
  const breakMs = sumMs('break');
  const visitCount = countOf('visit');
  const travelCount = countOf('travel');
  const breakCount = countOf('break');
  const toHms = (ms: number) => formatDuration(Math.floor(ms / 1000));
  const avgHms = (ms: number, count: number) => (count > 0 ? toHms(ms / count) : '00:00:00');

  const visitStart = firstAt('visit');
  const backToOfficeAt = useGeofenceStore((s) => s.backToOfficeAt);
  const fullDayAt = useGeofenceStore((s) => s.fullDayAt);
  // Absen Go / Start Visit read the live geofence store, not the server
  // sessions (which lag until sync): the timeline must react the moment
  // the button is pressed.
  const goStarted = useGeofenceStore((s) => s.goStarted);
  const goAt = useGeofenceStore((s) => s.goAt);
  const perOutletToday = useGeofenceStore((s) => s.perOutletToday);
  const todayCheckIns = checkIns.filter(
    (ci) => new Date(ci.at).toDateString() === new Date().toDateString(),
  );
  const clockIn = todayCheckIns.length ? new Date(Math.min(...todayCheckIns.map((ci) => ci.at))) : null;
  const hm = (d: Date | null) => (d ? d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false }) : null);

  const breakStarts = sessions
    .filter((s) => s.type === 'break')
    .map((s) => new Date(s.startedAt).getTime())
    .filter((n) => !Number.isNaN(n));
  const breakEnds = sessions
    .filter((s) => s.type === 'break' && s.endedAt !== null)
    .map((s) => new Date(s.endedAt ?? 0).getTime())
    .filter((n) => !Number.isNaN(n));
  const breakStart = breakStarts.length ? new Date(Math.min(...breakStarts)) : null;
  const breakEnd = breakEnds.length ? new Date(Math.max(...breakEnds)) : null;
  const breakRange = breakStart && breakEnd
    ? `${hm(breakStart)} – ${hm(breakEnd)}`
    : breakStart
      ? `Mulai ${hm(breakStart)}`
      : null;
  const breakOngoing = sessions.some((s) => s.type === 'break' && s.endedAt === null);

  const firstVisitSession = sessions
    .filter((s) => s.type === 'visit')
    .slice()
    .sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime())[0] ?? null;
  const firstOutletName = firstVisitSession?.outletName ?? null;

  const firstOutletToday = Object.values(perOutletToday)[0] ?? null;
  const goDate = goAt ? new Date(goAt) : clockIn;
  const stages = [
    { label: 'Absen Go', done: goStarted || !!clockIn, detail: goDate ? `Masuk ${hm(goDate)}` : 'Belum absen' },
    {
      label: 'Start Visit',
      done: !!visitStart || !!firstOutletToday,
      detail: visitStart
        ? `Outlet pertama ${hm(visitStart)}${firstOutletName ? ` • ${firstOutletName}` : ''}`
        : firstOutletToday
          ? `Outlet pertama • ${firstOutletToday.name}`
          : 'Belum ada kunjungan',
    },
    { label: 'Verifikasi Faktur', done: stats.today > 0, detail: `${stats.today} dokumen hari ini` },
    { label: 'Back to Office', done: !!backToOfficeAt, detail: backToOfficeAt ? `Kembali ${hm(new Date(backToOfficeAt))}` : 'Belum kembali ke kantor' },
    { label: 'End of Day', done: !!fullDayAt, detail: fullDayAt ? `Selesai ${hm(new Date(fullDayAt))}` : `Total tercatat ${Math.floor(totalMs / 3_600_000)}j ${Math.floor((totalMs % 3_600_000) / 60_000)}m` },
    { label: 'Sync Selesai', done: queueCount === 0, detail: queueCount === 0 ? 'Antrian kosong' : `${queueCount} pending sync` },
  ];
  // The day is strictly sequential and cannot go backwards:
  // - sticky: once a stage completes it stays complete for the rest of the
  //   day, even if a server query momentarily returns empty;
  // - prefix: a stage only counts as done when every earlier stage is done,
  //   so a later stage can never appear finished ahead of its turn.
  // "Sync Selesai" is exempt from stickiness (queue emptiness fluctuates).
  const doneStickyRef = useRef<{ date: string; done: Record<string, boolean> }>({ date: todayStr, done: {} });
  if (doneStickyRef.current.date !== todayStr) {
    doneStickyRef.current = { date: todayStr, done: {} };
  }
  for (const st of stages) {
    if (st.done && st.label !== 'Sync Selesai') doneStickyRef.current.done[st.label] = true;
  }
  let prefixOk = true;
  const displayStages = stages.map((st) => {
    const stickyDone = st.label === 'Sync Selesai' ? st.done : !!doneStickyRef.current.done[st.label];
    const done = prefixOk && stickyDone;
    if (!stickyDone) prefixOk = false;
    return { ...st, done };
  });
  const doneStages = displayStages.filter((st) => st.done).length;
  // Sequential day: a stage is locked until every earlier stage is done.
  const firstIncomplete = displayStages.findIndex((st) => !st.done);

  const todayLabel = new Date().toLocaleDateString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric',
  });

  return (
    <View style={styles.container}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Top app bar */}
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              activeOpacity={0.9}
            >
              <BackIcon size={20} color="#111827" />
            </TouchableOpacity>
            <View style={styles.headerTitleBlock}>
              <HeadlineMd numberOfLines={1}>Activity Progress</HeadlineMd>
              <BodySm numberOfLines={1}>Waktu kunjungan, perjalanan &amp; istirahat</BodySm>
            </View>
            <TouchableOpacity
              style={styles.refreshIconBtn}
              onPress={onRefresh}
              disabled={refreshing}
              accessibilityRole="button"
              accessibilityLabel="Segarkan Log GPS"
              activeOpacity={0.9}
            >
              {refreshing
                ? <ActivityIndicator size="small" color="#84CC16" />
                : <SyncIcon size={16} color="#84CC16" />}
            </TouchableOpacity>
          </View>
          <View style={styles.headerMetaRow}>
            <View style={styles.datePill}>
              <View style={styles.limeDot} />
              <Mono style={styles.dateText}>Hari Ini • {todayLabel}</Mono>
            </View>
            <Mono>24H WITA</Mono>
          </View>
        </View>

        <View style={styles.content}>
          {/* 6-stage activity timeline — first, so day progress is visible at a glance */}
          <Card variant="outlined" padding="md" style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <Title>Timeline Aktivitas</Title>
              <Mono>{doneStages}/6 Tahap</Mono>
            </View>
            {displayStages.map((st, i) => {
              const locked = firstIncomplete >= 0 && i > firstIncomplete;
              return (
                <View key={st.label} style={[styles.stageRow, locked && styles.stageLocked]}>
                  <View style={styles.stageRail}>
                    <View style={[styles.stageDot, st.done && styles.stageDotDone]}>
                      {st.done && <CheckIcon size={10} color="#FFFFFF" />}
                    </View>
                    {i < displayStages.length - 1 && <View style={[styles.stageLine, st.done && styles.stageLineDone]} />}
                  </View>
                  <View style={styles.stageInfo}>
                    <Title style={styles.stageTitle}>{st.label}{locked ? ' • terkunci' : ''}</Title>
                    <Mono style={styles.meta}>{locked ? 'Selesaikan tahap sebelumnya' : st.detail}</Mono>
                  </View>
                </View>
              );
            })}
          </Card>

          {/* Live geofence stopwatch (moved here from Call Plan) */}
          <LiveStopwatchCard />

          {/* Error banner: the documents query failed */}
          {isError && !errorDismissed && (
            <View style={styles.errorBanner}>
              <WarningIcon size={16} color="#DC2626" />
              <BodySm style={styles.errorText}>Gagal memuat data terbaru. Periksa koneksi.</BodySm>
              <TouchableOpacity
                onPress={() => { setErrorDismissed(true); refetch(); }}
                accessibilityRole="button"
                accessibilityLabel="Coba lagi memuat data"
              >
                <LabelSm style={styles.errorDismiss}>Coba Lagi</LabelSm>
              </TouchableOpacity>
            </View>
          )}

          {/* Waktu hari ini: satu kartu ringkas dengan stacked bar proporsional */}
          <Card variant="outlined" padding="md" style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <LabelSm style={styles.mutedLabel}>Waktu Hari Ini</LabelSm>
              <Mono style={styles.timeBig}>{toHms(totalMs)}</Mono>
            </View>

            {totalMs > 0 ? (
              <View style={styles.stackBar}>
                {visitMs > 0 && <View style={[styles.segVisit, { flex: visitMs }]} />}
                {travelMs > 0 && <View style={[styles.segTravel, { flex: travelMs }]} />}
                {breakMs > 0 && <View style={[styles.segBreak, { flex: breakMs }]} />}
              </View>
            ) : (
              <View style={styles.stackBarEmpty} />
            )}

            <View style={styles.timeRow}>
              <View style={styles.legendLabel}>
                <View style={[styles.legendDot, { backgroundColor: '#84CC16' }]} />
                <LabelSm style={styles.timeRowLabel}>Visit</LabelSm>
              </View>
              <Mono style={styles.timeRowDetail}>
                {toHms(visitMs)} • rata-rata {avgHms(visitMs, visitCount)}/outlet • {visitCount} outlet
              </Mono>
            </View>
            <View style={styles.timeRow}>
              <View style={styles.legendLabel}>
                <View style={[styles.legendDot, { backgroundColor: '#111827' }]} />
                <LabelSm style={styles.timeRowLabel}>Time Travel</LabelSm>
              </View>
              <Mono style={styles.timeRowDetail}>
                {toHms(travelMs)} • rata-rata {avgHms(travelMs, travelCount)}/trip • {travelCount} trip
              </Mono>
            </View>
            <View style={styles.timeRow}>
              <View style={styles.legendLabel}>
                <View style={[styles.legendDot, { backgroundColor: '#1E40AF' }]} />
                <LabelSm style={styles.timeRowLabel}>Istirahat</LabelSm>
              </View>
              <Mono style={styles.timeRowDetail}>
                {toHms(breakMs)} • {breakCount} sesi{breakRange ? ` • ${breakRange}` : ''}{breakOngoing ? ' • berlangsung' : ''}
              </Mono>
            </View>
          </Card>

          {/* Dokumen hari ini, satu baris ringkas */}
          <Card variant="outlined" padding="md" style={styles.sectionCard}>
            <View style={styles.timeRow}>
              <LabelSm style={styles.timeRowLabel}>Dokumen</LabelSm>
              <Mono style={styles.timeRowDetail}>
                {stats.today} hari ini • {stats.drafts} draft • {todayCheckIns.length} check-in
              </Mono>
            </View>
            <View style={styles.timeRow}>
              <LabelSm style={styles.timeRowLabel}>7 Hari</LabelSm>
              <Mono style={styles.timeRowDetail}>
                {stats.week} dokumen
              </Mono>
            </View>
            <Mono style={styles.meta}>
              Sync terakhir: {lastSyncTime
                ? `${formatDate(new Date(lastSyncTime))} ${formatShortTime(new Date(lastSyncTime))}`
                : 'belum pernah'}
            </Mono>
          </Card>

          {/* GPS check-in log: baris ringkas dalam satu kartu, hari ini saja */}
          <Card variant="outlined" padding="md" style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <Title>Log Check-In GPS</Title>
              <Mono>{todayCheckIns.length} titik hari ini</Mono>
            </View>
            {todayCheckIns.length === 0 ? (
              <BodySm style={styles.meta}>
                Belum ada check-in hari ini. Log muncul setelah kunjungan outlet dimulai.
              </BodySm>
            ) : (
              todayCheckIns.map((ci) => (
                <View key={ci.id} style={styles.logRow}>
                  <Mono style={styles.logTime}>{formatShortTime(new Date(ci.at))}</Mono>
                  <View style={styles.logText}>
                    <BodySm numberOfLines={1}>{ci.label}</BodySm>
                    <Mono style={styles.meta} numberOfLines={1}>
                      {ci.latitude.toFixed(5)}, {ci.longitude.toFixed(5)}
                      {ci.accuracy != null ? ` • ±${Math.round(ci.accuracy)}m` : ''}
                    </Mono>
                  </View>
                </View>
              ))
            )}
          </Card>

        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollContent: { paddingBottom: 120 },
  header: {
    paddingHorizontal: 24, paddingTop: 16, paddingBottom: 12, gap: 8,
    borderBottomWidth: 1, borderBottomColor: '#E2E8F0',
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    alignItems: 'center', justifyContent: 'center',
  },
  headerTitleBlock: { flex: 1, minWidth: 0 },
  refreshIconBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#111827',
    alignItems: 'center', justifyContent: 'center',
  },
  headerMetaRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 8,
  },
  datePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 9999, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0',
    paddingHorizontal: 12, paddingVertical: 4,
  },
  limeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#84CC16' },
  dateText: { color: '#111827' },
  content: { paddingHorizontal: 24, paddingTop: 16, gap: 12 },
  mutedLabel: { color: '#475569' },
  timeCard: {
    borderRadius: 20,
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 8,
  },
  timeInfo: { flex: 1, minWidth: 0, gap: 2 },
  bigTime: { fontSize: 28, lineHeight: 34 },
  timeSplit: { color: '#475569' },
  breakPill: {
    alignItems: 'center', justifyContent: 'center', gap: 2,
    borderRadius: 9999, backgroundColor: '#1E40AF',
    paddingHorizontal: 16, paddingVertical: 8,
    flexShrink: 0,
  },
  breakPillTitle: { color: '#FFFFFF' },
  breakPillTimer: { color: '#FFFFFF' },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statCard: { flexBasis: '48%', flexGrow: 1, overflow: 'hidden' },
  statAccent: { height: 4, width: '100%' },
  statBody: { padding: 12, gap: 4 },
  statDetail: { color: '#475569' },
  logSection: { gap: 8 },
  logHeader: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 8, marginTop: 4,
  },
  logCard: { gap: 6 },
  logBadge: { paddingHorizontal: 8, paddingVertical: 2, gap: 4 },
  coordRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dotGreen: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' },
  coordText: { color: '#006E2D' },
  emptyCard: {
    alignItems: 'center', gap: 8,
    backgroundColor: '#FFFFFF', borderRadius: 16,
    borderWidth: 1, borderStyle: 'dashed', borderColor: '#94A3B8',
    padding: 24,
  },
  emptyIcon: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#F1F5F9',
    alignItems: 'center', justifyContent: 'center',
  },
  emptyBody: { textAlign: 'center' },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: 16, backgroundColor: '#FEF2F2',
    borderWidth: 1, borderColor: 'rgba(220,38,38,0.3)',
    paddingHorizontal: 12, paddingVertical: 8,
  },
  errorText: { flex: 1, color: '#991B1B' },
  errorDismiss: { color: '#991B1B', textDecorationLine: 'underline' },
  sectionCard: { gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowIcon: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  meta: { color: '#475569' },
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
  stageLocked: { opacity: 0.45 },
  stageTitle: { fontSize: 14 },
  timeBig: { fontSize: 20, color: '#111827' },
  stackBar: {
    flexDirection: 'row', height: 10, borderRadius: 9999, overflow: 'hidden',
    backgroundColor: '#F1F5F9',
  },
  stackBarEmpty: { height: 10, borderRadius: 9999, backgroundColor: '#F1F5F9' },
  segVisit: { backgroundColor: '#84CC16', height: '100%' },
  segTravel: { backgroundColor: '#111827', height: '100%' },
  segBreak: { backgroundColor: '#1E40AF', height: '100%' },
  legendLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  timeRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 8, paddingVertical: 5, borderTopWidth: 1, borderTopColor: '#F1F5F9',
  },
  timeRowLabel: { color: '#475569', flexShrink: 0 },
  timeRowDetail: { flex: 1, textAlign: 'right', color: '#111827' },
  logRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 5 },
  logTime: { color: '#16A34A', flexShrink: 0 },
  logText: { flex: 1, minWidth: 0, gap: 1 },
  breakBlock: {
    backgroundColor: '#EFF6FF', borderRadius: 16,
    borderWidth: 1, borderColor: 'rgba(30,64,175,0.25)',
    borderLeftWidth: 4, borderLeftColor: '#1E40AF',
    padding: 12, gap: 8,
  },
  breakTitle: { color: '#1E40AF', flexShrink: 1 },
  breakBadge: {
    borderRadius: 9999, backgroundColor: '#1E40AF',
    paddingHorizontal: 10, paddingVertical: 2, flexShrink: 0,
  },
  breakBadgeText: { color: '#FFFFFF' },
  breakMeta: { color: '#1E40AF' },
  breakDurationPill: {
    borderRadius: 9999, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: 'rgba(30,64,175,0.25)',
    paddingHorizontal: 10, paddingVertical: 2,
  },
});

export default ActivityProgressScreen;
