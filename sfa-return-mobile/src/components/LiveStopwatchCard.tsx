// Live automatic stopwatch card — driven by the geofence engine.
// No start/stop buttons: visit time runs inside outlet radius, travel time
// outside, and the Istirahat button pauses everything.
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { HeadlineMd, Title, BodySm, Label, LabelSm, Mono } from '../components/Typography';
import { GpsIcon, ClockIcon, PlayIcon, PackageIcon } from '../components/Icons';
import { useGeofenceStore } from '../services/geofence';

function fmt(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function LiveStopwatchCard() {
  const mode = useGeofenceStore((s) => s.mode);
  const currentOutlet = useGeofenceStore((s) => s.currentOutlet);
  const sessionStart = useGeofenceStore((s) => s.sessionStart);
  const todayTotals = useGeofenceStore((s) => s.todayTotals);
  const perOutletToday = useGeofenceStore((s) => s.perOutletToday);
  const istirahat = useGeofenceStore((s) => s.istirahat);
  const lastAccuracy = useGeofenceStore((s) => s.lastAccuracy);
  const goStarted = useGeofenceStore((s) => s.goStarted);
  const atOffice = useGeofenceStore((s) => s.atOffice);
  const backToOfficeAt = useGeofenceStore((s) => s.backToOfficeAt);
  const fullDayAt = useGeofenceStore((s) => s.fullDayAt);
  const pressGo = useGeofenceStore((s) => s.pressGo);
  const pressBackToOffice = useGeofenceStore((s) => s.pressBackToOffice);
  const pressFullDay = useGeofenceStore((s) => s.pressFullDay);
  const [confirmAction, setConfirmAction] = useState<null | 'go' | 'bto' | 'fd'>(null);
  const CONFIRM = {
    go: { title: 'Mulai Kerja', message: 'Waktu kerja akan mulai dihitung dari sekarang.', confirm: 'Ya, Go', action: pressGo },
    bto: { title: 'Back to Office', message: 'Tandai sudah kembali ke kantor? Waktu perjalanan berhenti.', confirm: 'Ya, Kembali', action: pressBackToOffice },
    fd: { title: 'End of Day', message: 'Tutup hari kerja sekarang? Semua input dikunci sampai Absen Go besok.', confirm: 'Ya, Selesai', action: pressFullDay },
  } as const;
  const confirmCfg = confirmAction ? CONFIRM[confirmAction] : null;
  const toggleIstirahat = useGeofenceStore((s) => s.toggleIstirahat);

  // 1s display tick — accumulation itself is timestamp-based (survives re-renders)
  const [, forceTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => forceTick((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const liveMs = goStarted && !fullDayAt && !backToOfficeAt && !atOffice ? Date.now() - sessionStart : 0;

  const modeMeta = {
    visit: { label: 'Kunjungan', color: '#16A34A', bg: '#F6FFF1', icon: <PackageIcon size={16} color="#16A34A" /> },
    travel: { label: 'Time Travel', color: '#1E40AF', bg: '#EFF6FF', icon: <PlayIcon size={16} color="#1E40AF" /> },
    break: { label: 'Istirahat', color: '#D97706', bg: '#FFFBEB', icon: <ClockIcon size={16} color="#D97706" /> },
  }[mode];
  const meta = fullDayAt
    ? { label: 'Hari selesai', color: '#16A34A', bg: '#F6FFF1', icon: <ClockIcon size={16} color="#16A34A" /> }
    : backToOfficeAt && goStarted
      ? { label: 'Di Kantor', color: '#475569', bg: '#F1F5F9', icon: <ClockIcon size={16} color="#475569" /> }
      : atOffice && goStarted
        ? { label: 'Di Kantor', color: '#475569', bg: '#F1F5F9', icon: <ClockIcon size={16} color="#475569" /> }
        : goStarted
          ? modeMeta
          : { label: 'Belum Mulai', color: '#475569', bg: '#F1F5F9', icon: <ClockIcon size={16} color="#475569" /> };

  const perOutletList = Object.entries(perOutletToday)
    .sort((a, b) => b[1].ms - a[1].ms)
    .slice(0, 5);

  return (
    <Card variant="action" style={styles.card}>
      {/* Live state + running timer */}
      <View style={styles.liveRow}>
        <View style={[styles.modeBadge, { backgroundColor: meta.bg }]}>
          {meta.icon}
          <LabelSm style={{ color: meta.color }}>
            {meta.label}{mode === 'visit' && currentOutlet ? ` • ${currentOutlet.name}` : ''}
          </LabelSm>
        </View>
        <Mono style={styles.accuracy}>
          {lastAccuracy != null ? `GPS ±${Math.round(lastAccuracy)}m` : 'GPS…'}
        </Mono>
      </View>

      <View style={styles.timerRow}>
        <HeadlineMd style={styles.timer}>{fmt(liveMs)}</HeadlineMd>
        {!fullDayAt && <View style={[styles.pulseDot, { backgroundColor: meta.color }]} />}
      </View>

      {!goStarted && !fullDayAt && (
        <Button
          variant="primary"
          fullWidth
          onPress={() => setConfirmAction('go')}
          icon={<PlayIcon size={18} color="#FFFFFF" />}
          iconPosition="left"
        >
          Mulai Kerja (Go)
        </Button>
      )}

      {goStarted && (
        <View style={styles.dayActions}>
          {!backToOfficeAt && !fullDayAt && (
            <Button
              variant="outlined"
              style={styles.dayActionBtn}
              onPress={() => setConfirmAction('bto')}
            >
              Back to Office
            </Button>
          )}
          {backToOfficeAt && !fullDayAt && (
            <Button
              variant="outlined"
              style={styles.dayActionBtn}
              onPress={() => setConfirmAction('fd')}
            >
              End of Day
            </Button>
          )}
          {fullDayAt && (
            <Mono style={{ color: '#16A34A' }}>
              Hari selesai • {new Date(fullDayAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })}
            </Mono>
          )}
        </View>
      )}

      {/* Today totals */}
      <View style={styles.totalsRow}>
        <View style={styles.totalCell}>
          <Label style={styles.totalLabel}>Kunjungan</Label>
          <Mono style={styles.totalValue}>{fmt(todayTotals.visit + (mode === 'visit' ? liveMs : 0))}</Mono>
        </View>
        <View style={styles.totalCell}>
          <Label style={styles.totalLabel}>Travel</Label>
          <Mono style={styles.totalValue}>{fmt(todayTotals.travel + (mode === 'travel' ? liveMs : 0))}</Mono>
        </View>
        <View style={styles.totalCell}>
          <Label style={styles.totalLabel}>Istirahat</Label>
          <Mono style={styles.totalValue}>{fmt(todayTotals.break + (mode === 'break' ? liveMs : 0))}</Mono>
        </View>
      </View>

      {/* Per-outlet visit times */}
      {perOutletList.length > 0 && (
        <View style={styles.perOutlet}>
          {perOutletList.map(([id, o]: [string, { name: string; ms: number }]) => (
            <View key={id} style={styles.perOutletRow}>
              <BodySm numberOfLines={1} style={styles.perOutletName}>{o.name}</BodySm>
              <Mono style={styles.perOutletMs}>{fmt(o.ms + (mode === 'visit' && currentOutlet?.id === Number(id) ? liveMs : 0))}</Mono>
            </View>
          ))}
        </View>
      )}

      {/* Istirahat toggle — the only manual control; gone once the day is closed */}
      {!fullDayAt && (
        <Button
          variant={(istirahat || mode === 'break') ? 'primary' : 'outlined'}
          fullWidth
          onPress={toggleIstirahat}
          icon={<ClockIcon size={16} color={(istirahat || mode === 'break') ? '#FFFFFF' : '#D97706'} />}
          iconPosition="left"
          textStyle={{ color: (istirahat || mode === 'break') ? '#FFFFFF' : '#D97706' }}
        >
          {(istirahat || mode === 'break') ? 'Lanjut Kerja' : 'Istirahat'}
        </Button>
      )}

      <BodySm style={styles.hint}>
        Otomatis: masuk radius outlet (50 m) → stopwatch kunjungan berjalan · keluar → time travel berjalan.
      </BodySm>

      {/* Styled confirmation, same design language as the rest of the app */}
      <Modal
        visible={confirmAction != null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmAction(null)}
      >
        <View style={styles.confirmOverlay}>
          <View style={styles.confirmCard} accessibilityViewIsModal>
            <Title>{confirmCfg?.title}</Title>
            <BodySm>{confirmCfg?.message}</BodySm>
            <View style={styles.confirmActions}>
              <TouchableOpacity
                style={styles.confirmCancel}
                onPress={() => setConfirmAction(null)}
                accessibilityRole="button"
                accessibilityLabel="Batal"
              >
                <Label>Batal</Label>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmOk}
                onPress={() => { confirmCfg?.action(); setConfirmAction(null); }}
                accessibilityRole="button"
                accessibilityLabel={confirmCfg?.confirm}
              >
                <Label style={{ color: '#FFFFFF' }}>{confirmCfg?.confirm}</Label>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 24, marginTop: 12, gap: 12 },
  liveRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  modeBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 9999, paddingHorizontal: 10, paddingVertical: 4, flex: 1, minWidth: 0,
  },
  accuracy: { color: '#475569', flexShrink: 0 },
  timerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  timer: { fontSize: 32, lineHeight: 38, color: '#111827', fontVariant: ['tabular-nums'] },
  dayActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  dayActionBtn: { flex: 1 },
  confirmOverlay: {
    flex: 1, backgroundColor: 'rgba(15,23,42,0.32)',
    justifyContent: 'center', padding: 24,
  },
  confirmCard: {
    backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20, gap: 10,
  },
  confirmActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  confirmCancel: {
    flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 9999,
    borderWidth: 1, borderColor: '#E2E8F0',
  },
  confirmOk: {
    flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 9999,
    backgroundColor: '#111827',
  },
  pulseDot: { width: 12, height: 12, borderRadius: 6 },
  totalsRow: { flexDirection: 'row', gap: 8 },
  totalCell: { flex: 1, backgroundColor: '#F1F5F9', borderRadius: 12, padding: 10, gap: 2, alignItems: 'center' },
  totalLabel: { color: '#475569', fontSize: 11 },
  totalValue: { color: '#111827' },
  perOutlet: { gap: 4 },
  perOutletRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  perOutletName: { flex: 1, minWidth: 0 },
  perOutletMs: { color: '#16A34A' },
  hint: { color: '#475569', textAlign: 'center' },
});

export default LiveStopwatchCard;
