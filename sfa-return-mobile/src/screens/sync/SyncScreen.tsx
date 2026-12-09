import React, { useState } from 'react';
import { View, Text, ScrollView, Alert, RefreshControl, StyleSheet } from 'react-native';
import { useOffline } from '../../hooks/useOffline';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, Mono } from '../../components/Typography';
import { SyncIcon, WifiIcon, UploadIcon, SuccessIcon, ErrorIcon, WarningIcon } from '../../components/Icons';
import { formatDate, formatShortTime } from '../../utils/formatters';

export function SyncScreen() {
  const {
    isOnline, queueCount, queueLabels, lastSyncRecord, lastSyncTime,
    triggerSync, retryFailed, refreshQueue,
  } = useOffline();
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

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

      {/* Status cards */}
      <View style={styles.statusGrid}>
        <Card variant="action" style={styles.statusCard}>
          <Label style={{ color: '#475569' }}>Koneksi</Label>
          <View style={styles.statusRow}>
            <WifiIcon size={18} color={isOnline ? '#16A34A' : '#DC2626'} />
            <HeadlineMd>{isOnline ? 'Online' : 'Offline'}</HeadlineMd>
          </View>
        </Card>
        <Card variant="action" style={styles.statusCard}>
          <Label style={{ color: '#475569' }}>Antrian</Label>
          <View style={styles.statusRow}>
            <SyncIcon size={18} color={queueCount > 0 ? '#D97706' : '#16A34A'} />
            <HeadlineMd>{queueCount}</HeadlineMd>
          </View>
        </Card>
      </View>

      {/* Actions */}
      <Card variant="outlined" style={styles.card}>
        <Button
          variant="primary"
          fullWidth
          loading={busy === 'sync'}
          disabled={!isOnline || queueCount === 0}
          onPress={() => runSync('sync')}
          icon={<UploadIcon size={16} color="#FFFFFF" />}
          iconPosition="left"
        >
          Sync Sekarang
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

      {/* Queue contents */}
      {queueCount > 0 && (
        <>
          <Title style={styles.sectionTitle}>Antrian Pending ({queueCount})</Title>
          {queueLabels.map((label, i) => (
            <Card key={`${label}-${i}`} variant="outlined" style={styles.queueCard} padding="sm">
              <View style={styles.rowBetween}>
                <View style={styles.rowIcon}>
                  <WarningIcon size={14} color="#D97706" />
                  <BodySm numberOfLines={1}>{label}</BodySm>
                </View>
                <Mono>pending</Mono>
              </View>
            </Card>
          ))}
        </>
      )}

      {/* Last sync results */}
      <Title style={styles.sectionTitle}>Sync Terakhir</Title>
      {lastSyncTime === null && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Belum pernah sync.</BodySm>
        </Card>
      )}
      {lastOutcome && (
        <Card variant="outlined" style={styles.card}>
          <Mono style={styles.meta}>
            {formatDate(new Date(lastSyncRecord.time))} {formatShortTime(new Date(lastSyncRecord.time))} •
            {' '}attempted {lastOutcome.attempted} •
            {' '}synced {lastOutcome.synced} • failed {lastOutcome.failed} • conflicts {lastOutcome.conflicts}
          </Mono>
          {lastOutcome.results.map((r) => (
            <View key={r.id} style={styles.resultRow}>
              {r.status === 'synced' && <SuccessIcon size={14} color="#16A34A" />}
              {r.status === 'failed' && <ErrorIcon size={14} color="#DC2626" />}
              {r.status === 'conflict' && <WarningIcon size={14} color="#D97706" />}
              <Mono style={styles.resultText} numberOfLines={1}>
                {r.id} → {r.status}
                {r.serverId != null ? ` (doc #${r.serverId})` : ''}
                {r.error ? ` • ${r.error}` : ''}
              </Mono>
            </View>
          ))}
        </Card>
      )}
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
