import React, { useState } from 'react';
import {
  View, ScrollView, Alert, RefreshControl, StyleSheet, TouchableOpacity,
} from 'react-native';
import { useOffline } from '../../hooks/useOffline';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, LabelSm, Mono, FONT } from '../../components/Typography';
import { SyncIcon, SuccessIcon, ErrorIcon, WarningIcon } from '../../components/Icons';
import { formatDate, formatShortTime } from '../../utils/formatters';
import { BATCH_SIZE } from '../../services/offlineQueue';

export function SyncScreen() {
  const {
    isOnline, queueCount, queueLabels, lastSyncRecord, lastSyncTime,
    triggerSync, retryFailed, refreshQueue,
  } = useOffline();
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'pending' | 'synced' | 'conflict'>('pending');

  const runSync = async (mode: 'sync' | 'retry') => {
    setBusy(mode);
    try {
      const outcome = await (mode === 'sync' ? triggerSync() : retryFailed());
      if (!outcome) {
        Alert.alert('Sync', 'Antrian kosong — tidak ada yang perlu dikirim.');
        return;
      }
      const parts = [
        `${outcome.synced} tersinkron`,
        outcome.failed > 0 ? `${outcome.failed} gagal` : null,
        outcome.conflicts > 0 ? `${outcome.conflicts} konflik` : null,
      ].filter(Boolean).join(', ');
      const ok = outcome.failed === 0 && outcome.conflicts === 0;
      Alert.alert(ok ? 'Sync Selesai' : 'Sync Selesai (dengan catatan)', parts);
    } catch (e: any) {
      Alert.alert('Sync Gagal', e?.message ?? 'Coba lagi nanti.');
    } finally {
      setBusy(null);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshQueue();
    setRefreshing(false);
  };

  const lastOutcome = lastSyncRecord?.outcome;
  const attempted = lastOutcome?.attempted ?? 0;
  const done = lastOutcome?.synced ?? 0;
  const progressPct = attempted > 0 ? Math.round((done / attempted) * 100) : 0;
  const conflictRows = (lastOutcome?.results ?? []).filter((r) => r.status !== 'synced');
  const syncedRows = (lastOutcome?.results ?? []).filter((r) => r.status === 'synced');
  const tabs = [
    ['pending', `Pending (${queueCount})`],
    ['synced', `Synced (${syncedRows.length})`],
    ['conflict', `Conflict (${conflictRows.length})`],
  ] as const;
  const activeRows = tab === 'synced' ? syncedRows : conflictRows;

  const renderEmpty = (title: string, description: string, conflict = false) => (
    <Card variant="outlined" padding="lg" style={styles.emptyCard}>
      {conflict
        ? <SuccessIcon size={28} color="#16A34A" />
        : <SyncIcon size={28} color="#475569" />}
      <Title>{title}</Title>
      <BodySm style={styles.emptyText}>{description}</BodySm>
    </Card>
  );

  return (
    <View style={styles.container}>
      {/* Top app bar */}
      <View style={styles.header}>
        <HeadlineMd style={styles.headerTitle} numberOfLines={1}>Batch Sync</HeadlineMd>
        <View
          role="status"
          style={[styles.connPill, {
            backgroundColor: isOnline ? '#F6FFF1' : '#FEF2F2',
            borderColor: isOnline ? 'rgba(22,163,74,0.3)' : 'rgba(220,38,38,0.3)',
          }]}
        >
          <View style={[styles.connDot, { backgroundColor: isOnline ? '#16A34A' : '#DC2626' }]} />
          <Mono style={{ color: isOnline ? '#006E2D' : '#991B1B' }}>
            {isOnline ? 'Online' : 'Offline'}
          </Mono>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Sync status hero */}
        <Card variant="outlined" padding="none" style={styles.heroCard}>
          <View style={styles.rowBetween}>
            <View style={styles.rowIcon}>
              <View style={[styles.engineDot, { backgroundColor: isOnline ? '#16A34A' : '#DC2626' }]} />
              <Title>SQLite Engine</Title>
            </View>
            <StatusBadge
              status={isOnline ? 'success' : 'error'}
              label={isOnline ? 'Engine Ready' : 'Offline'}
              style={styles.compactBadge}
            />
          </View>

          <View style={styles.batchPill}>
            <SyncIcon size={14} color="#475569" />
            <Mono>Batch Size: {BATCH_SIZE} Records • Exponential Backoff</Mono>
          </View>

          <View style={styles.progressBlock}>
            <View style={styles.rowBetween}>
              <BodySm>Progres Sinkronisasi Harian</BodySm>
              <Mono style={styles.strongMono}>{done} / {attempted} Records Synced</Mono>
            </View>
            <View
              style={styles.progressTrack}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: attempted, now: done }}
            >
              <View style={[styles.progressFill, { width: `${progressPct}%` as `${number}%` }]} />
            </View>
          </View>

          <Button
            variant="with-icon"
            fullWidth
            loading={busy === 'sync'}
            disabled={!isOnline || queueCount === 0}
            onPress={() => runSync('sync')}
            icon={<SyncIcon size={18} color="#111827" />}
            iconPosition="right"
          >
            Sync Sekarang ({queueCount} Pending)
          </Button>
          <Button
            variant="outlined"
            fullWidth
            loading={busy === 'retry'}
            disabled={!isOnline || queueCount === 0}
            onPress={() => runSync('retry')}
            icon={<SyncIcon size={16} color="#111827" />}
            iconPosition="left"
          >
            Coba Lagi yang Gagal
          </Button>
          {!isOnline && (
            <BodySm style={styles.hint}>Tidak ada koneksi — dokumen tersimpan aman di antrian.</BodySm>
          )}
          {isOnline && queueCount === 0 && (
            <BodySm style={styles.hint}>Semua data sudah tersinkron.</BodySm>
          )}
        </Card>

        {/* Queue filter tabs */}
        <View style={styles.tabRow} accessibilityRole="tablist">
          {tabs.map(([key, label]) => (
            <TouchableOpacity
              key={key}
              onPress={() => setTab(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === key }}
              style={[styles.tabChip, tab === key && styles.tabChipActive]}
            >
              <LabelSm numberOfLines={1} style={{ color: tab === key ? '#FFFFFF' : '#475569' }}>
                {label}
              </LabelSm>
            </TouchableOpacity>
          ))}
        </View>

        {/* Pending queue */}
        {tab === 'pending' && queueLabels.map((label, i) => (
          <Card key={`${label}-${i}`} variant="outlined" padding="lg" style={styles.queueCard}>
            <View style={styles.rowBetween}>
              <View style={styles.rowIcon}>
                <WarningIcon size={16} color="#D97706" />
                <Title numberOfLines={2} style={styles.queueLabel}>{label}</Title>
              </View>
              <StatusBadge status="warning" label="Queued" style={styles.compactBadge} />
            </View>
          </Card>
        ))}
        {tab === 'pending' && queueCount > queueLabels.length && (
          <Card variant="outlined" padding="lg" style={styles.queueCard}>
            <BodySm>+{queueCount - queueLabels.length} operasi lainnya menunggu sync.</BodySm>
          </Card>
        )}
        {tab === 'pending' && queueCount === 0 &&
          renderEmpty('Tidak Ada Antrian', 'Semua dokumen sudah terkirim ke server.')}

        {/* Synced / conflict results */}
        {tab !== 'pending' && activeRows.map((r) => {
          const isSynced = r.status === 'synced';
          const isConflict = r.status === 'conflict';
          return (
            <Card key={r.id} variant="outlined" padding="lg" style={styles.queueCard}>
              <View style={styles.rowBetween}>
                <View style={styles.rowIcon}>
                  {isSynced && <SuccessIcon size={16} color="#16A34A" />}
                  {isConflict && <WarningIcon size={16} color="#D97706" />}
                  {!isSynced && !isConflict && <ErrorIcon size={16} color="#DC2626" />}
                  <Mono numberOfLines={1} style={styles.resultId}>{r.id}</Mono>
                </View>
                <StatusBadge
                  status={isSynced ? 'success' : isConflict ? 'warning' : 'error'}
                  label={isSynced
                    ? `Synced${r.serverId != null ? ` #${r.serverId}` : ''}`
                    : isConflict ? 'Conflict' : 'Failed'}
                  style={styles.compactBadge}
                />
              </View>
              {r.error ? <Mono style={styles.errorText}>{r.error}</Mono> : null}
            </Card>
          );
        })}
        {tab === 'synced' && syncedRows.length === 0 &&
          renderEmpty('Belum Ada Data Tersinkron', 'Hasil sinkronisasi akan tampil di sini.')}
        {tab === 'conflict' && conflictRows.length === 0 &&
          renderEmpty('Tidak Ada Konflik Data', 'Seluruh batch sinkronisasi berjalan bersih tanpa bentrok versi.', true)}

        {/* Last sync */}
        <View style={styles.lastSyncStrip}>
          <Mono>
            {lastSyncTime
              ? `Sync terakhir: ${formatDate(new Date(lastSyncTime))} ${formatShortTime(new Date(lastSyncTime))}`
              : 'Belum pernah sync.'}
          </Mono>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    paddingHorizontal: 24, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#E2E8F0', backgroundColor: '#F8FAFC',
  },
  headerTitle: { flex: 1, minWidth: 0 },
  connPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9999,
    borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4, flexShrink: 0,
  },
  connDot: { width: 8, height: 8, borderRadius: 4 },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 120, gap: 16 },
  heroCard: { gap: 12, borderRadius: 24, padding: 24 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowIcon: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  engineDot: { width: 10, height: 10, borderRadius: 5 },
  compactBadge: { paddingHorizontal: 8, paddingVertical: 2, gap: 4, flexShrink: 0 },
  batchPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC', paddingHorizontal: 12, paddingVertical: 4,
  },
  progressBlock: { gap: 4 },
  progressTrack: { width: '100%', height: 10, borderRadius: 5, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 5, backgroundColor: '#84CC16' },
  strongMono: { color: '#111827', fontFamily: FONT.semibold },
  hint: { color: '#475569' },
  tabRow: { flexDirection: 'row', gap: 4 },
  tabChip: {
    flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 8,
    borderRadius: 9999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  tabChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  queueCard: { gap: 8, borderRadius: 16 },
  queueLabel: { flex: 1, minWidth: 0, color: '#111827' },
  resultId: { flex: 1, minWidth: 0, color: '#111827' },
  errorText: { color: '#991B1B' },
  emptyCard: { alignItems: 'center', gap: 6, paddingVertical: 24 },
  emptyText: { textAlign: 'center' },
  lastSyncStrip: {
    borderRadius: 8, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0',
    paddingHorizontal: 12, paddingVertical: 8,
  },
});

export default SyncScreen;
