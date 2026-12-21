import React, { useState } from 'react';
import { View, ScrollView, Alert, RefreshControl, StyleSheet, TouchableOpacity } from 'react-native';
import { useOffline } from '../../hooks/useOffline';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, LabelSm, Mono } from '../../components/Typography';
import { SyncIcon, WifiIcon, UploadIcon, SuccessIcon, ErrorIcon, WarningIcon } from '../../components/Icons';
import { formatDate, formatShortTime } from '../../utils/formatters';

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

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.scrollContent}
    >
      <View style={styles.header}>
        <HeadlineMd>Batch Sync</HeadlineMd>
        <BodySm>Antrian offline dikirim ke server dalam batch 10 operasi.</BodySm>
      </View>

      {/* Sync hero */}
      <Card variant="outlined" style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={styles.rowIcon}>
            <View style={[styles.engineDot, { backgroundColor: isOnline ? '#16A34A' : '#DC2626' }]} />
            <Title>SQLite Engine</Title>
          </View>
          <StatusBadge status={isOnline ? 'success' : 'error'} label={isOnline ? 'Engine Ready' : 'Offline'} />
        </View>

        <View style={styles.batchPill}>
          <SyncIcon size={14} color="#475569" />
          <Mono>Batch Size: 10 Records • Exponential Backoff</Mono>
        </View>

        <View style={{ gap: 4 }}>
          <View style={styles.rowBetween}>
            <BodySm>Progres Sinkronisasi</BodySm>
            <Mono style={{ color: '#111827' }}>{done} / {attempted} Records Synced</Mono>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
          </View>
        </View>

        <Button
          variant="primary"
          fullWidth
          loading={busy === 'sync'}
          disabled={!isOnline || queueCount === 0}
          onPress={() => runSync('sync')}
          icon={<UploadIcon size={16} color="#FFFFFF" />}
          iconPosition="left"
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
          style={styles.retryBtn}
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

      {/* Queue tabs */}
      <View style={styles.tabRow}>
        {tabs.map(([key, label]) => (
          <TouchableOpacity
            key={key}
            onPress={() => setTab(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            style={[styles.tabChip, tab === key && styles.tabChipActive]}
          >
            <LabelSm style={{ color: tab === key ? '#FFFFFF' : '#475569' }}>{label}</LabelSm>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'pending' && queueLabels.map((label, i) => (
        <Card key={`${label}-${i}`} variant="outlined" style={styles.queueCard} padding="sm">
          <View style={styles.rowBetween}>
            <View style={styles.rowIcon}>
              <WarningIcon size={14} color="#D97706" />
              <BodySm numberOfLines={1}>{label}</BodySm>
            </View>
            <Mono style={{ color: '#92400E' }}>queued</Mono>
          </View>
        </Card>
      ))}
      {tab === 'pending' && queueCount === 0 && (
        <Card variant="outlined" style={styles.card}><BodySm>Tidak ada antrian.</BodySm></Card>
      )}

      {tab !== 'pending' && (tab === 'synced' ? syncedRows : conflictRows).map((r) => (
        <Card key={r.id} variant="outlined" style={styles.queueCard} padding="sm">
          <View style={styles.rowBetween}>
            <View style={styles.rowIcon}>
              {r.status === 'synced' && <SuccessIcon size={14} color="#16A34A" />}
              {r.status === 'failed' && <ErrorIcon size={14} color="#DC2626" />}
              {r.status === 'conflict' && <WarningIcon size={14} color="#D97706" />}
              <BodySm numberOfLines={1}>{r.id}</BodySm>
            </View>
            <Mono>{r.status}{r.serverId != null ? ` #${r.serverId}` : ''}</Mono>
          </View>
          {r.error ? <Mono style={styles.meta}>{r.error}</Mono> : null}
        </Card>
      ))}
      {tab !== 'pending' && (tab === 'synced' ? syncedRows : conflictRows).length === 0 && (
        <Card variant="outlined" style={styles.card}><BodySm>Belum ada data di tab ini.</BodySm></Card>
      )}

      {/* Last sync time */}
      <Card variant="outlined" style={styles.card}>
        <Mono style={styles.meta}>
          {lastSyncTime
            ? `Sync terakhir: ${formatDate(new Date(lastSyncTime))} ${formatShortTime(new Date(lastSyncTime))}`
            : 'Belum pernah sync.'}
        </Mono>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollContent: { paddingBottom: 32 },
  header: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8, gap: 4 },
  statusGrid: { flexDirection: 'row', gap: 12, paddingHorizontal: 24 },
  statusCard: { flex: 1, gap: 6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: { marginHorizontal: 24, marginTop: 12, gap: 10 },
  retryBtn: { marginTop: 4 },
  engineDot: { width: 10, height: 10, borderRadius: 5 },
  batchPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC', paddingHorizontal: 10, paddingVertical: 4,
  },
  progressTrack: { width: '100%', height: 8, borderRadius: 4, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: '#84CC16' },
  tabRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 24, marginTop: 16 },
  tabChip: {
    flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 9999,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  tabChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  hint: { color: '#475569' },
  sectionTitle: { marginHorizontal: 24, marginTop: 24, marginBottom: 4 },
  queueCard: { marginHorizontal: 24, marginBottom: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowIcon: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  meta: { color: '#475569' },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  resultText: { flex: 1, minWidth: 0 },
});

export default SyncScreen;
