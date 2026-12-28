import React, { useState } from 'react';
import {
  View, ScrollView, Alert, StyleSheet, Platform, TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../hooks/useOffline';
import { getDeviceId } from '../../services/offlineQueue';
import { getCheckIns, type CheckIn } from '../../services/location';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, LabelSm, Mono } from '../../components/Typography';
import { BackIcon, ChevronRightIcon } from '../../components/Icons';
import { formatDate, formatShortTime } from '../../utils/formatters';

const roleLabels: Record<string, string> = {
  superadmin: 'Super Admin',
  admin: 'Admin',
  supervisor: 'Supervisor',
  direksi: 'Direksi',
  sales: 'Sales',
  officer: 'Officer',
  observer: 'Observer',
};

type Feedback = { type: 'loading' | 'error'; text: string };

export function ProfileScreen() {
  const navigation = useNavigation<any>();
  const { user, logout, refreshUser } = useAuth();
  const { queueCount, isOnline, lastSyncTime } = useOffline();
  const [deviceId, setDeviceId] = useState<string>('-');
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);

  React.useEffect(() => { getDeviceId().then(setDeviceId); }, []);
  React.useEffect(() => { getCheckIns().then(setCheckIns); }, []);

  // First GPS check-in of today = clock-in time.
  const todayCheckIns = checkIns.filter(
    (ci) => new Date(ci.at).toDateString() === new Date().toDateString(),
  );
  const clockIn = todayCheckIns.length > 0
    ? new Date(Math.min(...todayCheckIns.map((ci) => ci.at)))
    : null;

  const handleLogout = async () => {
    setBusy('logout');
    try {
      await logout();
    } finally {
      setBusy(null);
    }
  };

  const handleRefresh = async () => {
    setBusy('refresh');
    setFeedback({ type: 'loading', text: 'Menyegarkan data profil dari server...' });
    try {
      await refreshUser();
      setFeedback(null);
      Alert.alert('Profil', 'Data profil diperbarui dari server.');
    } catch {
      setFeedback({ type: 'error', text: 'Gagal terhubung ke server. Periksa koneksi.' });
      Alert.alert('Profil', 'Sesi berakhir — silakan login ulang.');
    } finally {
      setBusy(null);
    }
  };

  const clearLocalData = async () => {
    Alert.alert(
      'Hapus Data Lokal',
      'Hapus check-in GPS dan antrian sync yang tersimpan di perangkat?',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            setBusy('clear');
            setFeedback({ type: 'loading', text: 'Menghapus data lokal...' });
            try {
              await AsyncStorage.removeItem('sfa_checkins');
              await AsyncStorage.removeItem('sfa_offline_queue');
              setFeedback(null);
              Alert.alert('Selesai', 'Data lokal dihapus.');
            } catch {
              setFeedback({ type: 'error', text: 'Gagal menghapus data lokal.' });
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  };

  const platformLabel = Platform.OS === 'android' ? 'Android' : 'iOS';

  return (
    <ScrollView
      style={styles.container}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.scrollContent}
    >
      {/* Top app bar */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
          activeOpacity={0.9}
        >
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <HeadlineMd>Profile</HeadlineMd>
      </View>

      {/* Identity card */}
      <Card variant="outlined" style={[styles.card, styles.identityCard]}>
        <View style={styles.identityRow}>
          <View style={styles.avatar}>
            <HeadlineMd style={styles.avatarText}>
              {(user?.username ?? 'S').charAt(0).toUpperCase()}
            </HeadlineMd>
          </View>
          <View style={styles.identityInfo}>
            <View style={styles.nameRow}>
              <HeadlineMd numberOfLines={1} style={styles.name}>
                {user?.username ?? '-'}
              </HeadlineMd>
              {user?.salesCode ? (
                <View style={styles.codePill}>
                  <Mono style={styles.codeText}>{user.salesCode}</Mono>
                </View>
              ) : null}
            </View>
            <BodySm>{roleLabels[user?.role ?? ''] ?? user?.role ?? '-'}</BodySm>
            {clockIn && (
              <View style={styles.clockPill}>
                <View style={styles.clockDot} />
                <Mono style={styles.clockText}>
                  Clock-In: {clockIn.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })} • Verified GPS
                </Mono>
              </View>
            )}
          </View>
        </View>
      </Card>

      {/* Sync status card */}
      <Card variant="outlined" style={[styles.card, styles.roundedCard]}>
        <View style={styles.rowBetween}>
          <View style={styles.inlineRow}>
            <View style={[styles.dot, { backgroundColor: isOnline ? '#16A34A' : '#DC2626' }]} />
            <LabelSm style={{ color: isOnline ? '#006E2D' : '#991B1B' }}>
              {isOnline ? 'Koneksi • Online' : 'Koneksi • Offline'}
            </LabelSm>
          </View>
          <StatusBadge
            status={queueCount > 0 ? 'warning' : 'success'}
            label={`${queueCount} Antrian`}
            style={styles.compactBadge}
          />
        </View>

        <View style={[styles.rowBetween, styles.dividerRow]}>
          <View style={styles.col}>
            <Mono>Sync terakhir</Mono>
            <Mono style={styles.strongText}>
              {lastSyncTime
                ? `${formatDate(new Date(lastSyncTime))} • ${formatShortTime(new Date(lastSyncTime))}`
                : 'belum pernah'}
            </Mono>
          </View>
          <TouchableOpacity
            style={styles.syncBtn}
            onPress={() => navigation.navigate('Sync')}
            accessibilityRole="button"
            accessibilityLabel="Buka Sync"
            activeOpacity={0.9}
          >
            <LabelSm style={styles.syncBtnText}>Buka Sync</LabelSm>
            <View style={styles.syncBtnIcon}>
              <ChevronRightIcon size={12} color="#111827" />
            </View>
          </TouchableOpacity>
        </View>
      </Card>

      {/* Device info card */}
      <Card variant="outlined" style={[styles.card, styles.roundedCard]}>
        <View style={styles.rowBetween}>
          <Mono style={styles.strongText}>Device ID: {deviceId}</Mono>
          <StatusBadge
            status={deviceId !== '-' ? 'success' : 'warning'}
            label={deviceId !== '-' ? 'Tersimpan' : 'Belum ada'}
            style={styles.compactBadge}
          />
        </View>

        <View style={[styles.deviceGrid, styles.dividerRow]}>
          <View style={styles.col}>
            <Mono>Perangkat</Mono>
            <BodySm>{platformLabel}</BodySm>
          </View>
          <View style={[styles.col, styles.rightCol]}>
            <Mono>Versi Sistem</Mono>
            <Mono style={styles.strongText}>{String(Platform.Version)}</Mono>
          </View>
        </View>
      </Card>

      {/* Local actions list */}
      <Card variant="outlined" padding="none" style={[styles.actionsCard, styles.roundedCard]}>
        <TouchableOpacity
          style={styles.actionRow}
          onPress={handleRefresh}
          disabled={busy !== null}
          accessibilityRole="button"
          accessibilityLabel="Muat ulang profil dari server"
        >
          <BodySm style={styles.actionText}>Muat Ulang Profil dari Server</BodySm>
          {busy === 'refresh'
            ? <ActivityIndicator size="small" color="#111827" />
            : <ChevronRightIcon size={16} color="#475569" />}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionRow, styles.actionDivider]}
          onPress={() => navigation.navigate('Approvals')}
          accessibilityRole="button"
          accessibilityLabel="Absensi dan Setoran"
        >
          <BodySm style={styles.actionText}>Absensi &amp; Setoran</BodySm>
          <ChevronRightIcon size={16} color="#475569" />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionRow, styles.actionDivider]}
          onPress={clearLocalData}
          disabled={busy !== null}
          accessibilityRole="button"
          accessibilityLabel="Hapus data lokal"
        >
          <BodySm style={[styles.actionText, styles.dangerText]}>Hapus Data Lokal</BodySm>
          {busy === 'clear'
            ? <ActivityIndicator size="small" color="#DC2626" />
            : <ChevronRightIcon size={16} color="#DC2626" />}
        </TouchableOpacity>
      </Card>

      {/* Inline feedback banner */}
      {feedback && (
        <View
          style={[
            styles.feedbackBanner,
            feedback.type === 'error' ? styles.feedbackError : styles.feedbackLoading,
          ]}
        >
          <View
            style={[
              styles.dot,
              { backgroundColor: feedback.type === 'error' ? '#DC2626' : '#D97706' },
            ]}
          />
          <BodySm
            style={{
              flex: 1,
              color: feedback.type === 'error' ? '#991B1B' : '#92400E',
            }}
          >
            {feedback.text}
          </BodySm>
        </View>
      )}

      {/* Attendance log */}
      <Card variant="outlined" style={[styles.card, styles.roundedCard]}>
        <View style={styles.rowBetween}>
          <Title>Log Absensi</Title>
          <Mono>{checkIns.length} Check-in</Mono>
        </View>
        <Mono>Check-in GPS tersimpan di perangkat</Mono>
        {checkIns.length === 0 && (
          <BodySm>Belum ada check-in GPS di perangkat ini.</BodySm>
        )}
        {checkIns.slice(0, 10).map((ci) => (
          <View key={ci.id} style={styles.attRow}>
            <View style={styles.attLeft}>
              <Mono style={styles.attTime}>
                {new Date(ci.at).toLocaleDateString('id-ID')} • {new Date(ci.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })}
              </Mono>
              <BodySm numberOfLines={1}>{ci.label}</BodySm>
            </View>
            <Mono style={styles.attCoord}>
              {ci.latitude.toFixed(4)}, {ci.longitude.toFixed(4)}
            </Mono>
          </View>
        ))}
      </Card>

      {/* Logout */}
      <Button
        variant="outlined"
        fullWidth
        loading={busy === 'logout'}
        onPress={handleLogout}
        style={styles.logoutBtn}
        textStyle={styles.logoutText}
      >
        Keluar Akun
      </Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollContent: { paddingBottom: 120 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    alignItems: 'center', justifyContent: 'center',
  },
  card: { marginHorizontal: 16, marginTop: 12, gap: 12 },
  actionsCard: { marginHorizontal: 16, marginTop: 12 },
  identityCard: { borderRadius: 24 },
  roundedCard: { borderRadius: 20 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#111827', borderWidth: 2, borderColor: '#84CC16',
    justifyContent: 'center', alignItems: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 20 },
  identityInfo: { flex: 1, minWidth: 0, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { fontSize: 20 },
  codePill: {
    borderRadius: 9999, backgroundColor: '#111827',
    paddingHorizontal: 8, paddingVertical: 2,
  },
  codeText: { color: '#FFFFFF' },
  clockPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    borderRadius: 9999, borderWidth: 1, borderColor: 'rgba(22,163,74,0.3)',
    backgroundColor: '#F6FFF1', paddingHorizontal: 10, paddingVertical: 4,
  },
  clockDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' },
  clockText: { color: '#006E2D' },
  rowBetween: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 8,
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  compactBadge: { paddingHorizontal: 8, paddingVertical: 2, gap: 4 },
  dividerRow: {
    borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 8,
  },
  col: { gap: 2 },
  rightCol: { alignItems: 'flex-end' },
  strongText: { color: '#111827' },
  syncBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 9999, backgroundColor: '#111827',
    paddingLeft: 12, paddingRight: 6, paddingVertical: 6,
  },
  syncBtnText: { color: '#FFFFFF' },
  syncBtnIcon: {
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: '#84CC16',
    alignItems: 'center', justifyContent: 'center',
  },
  deviceGrid: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  actionRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, paddingHorizontal: 16, paddingVertical: 14,
  },
  actionDivider: { borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  actionText: { color: '#111827' },
  dangerText: { color: '#991B1B' },
  feedbackBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginTop: 12,
    borderRadius: 20, borderWidth: 1,
    paddingHorizontal: 16, paddingVertical: 8,
  },
  feedbackLoading: { backgroundColor: '#FFFBEB', borderColor: 'rgba(217,119,6,0.3)' },
  feedbackError: { backgroundColor: '#FEF2F2', borderColor: 'rgba(220,38,38,0.3)' },
  attRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: '#F1F5F9',
  },
  attLeft: { flex: 1, minWidth: 0, gap: 2 },
  attTime: { color: '#006E2D' },
  attCoord: { color: '#475569', flexShrink: 0 },
  logoutBtn: {
    marginHorizontal: 16, marginTop: 20,
    borderColor: '#DC2626',
  },
  logoutText: { color: '#991B1B' },
});

export default ProfileScreen;
