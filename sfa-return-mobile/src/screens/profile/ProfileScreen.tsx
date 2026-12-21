import React, { useState } from 'react';
import { View, Text, ScrollView, Alert, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../hooks/useOffline';
import { getDeviceId } from '../../services/offlineQueue';
import { getCheckIns, type CheckIn } from '../../services/location';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, Mono } from '../../components/Typography';
import { UserIcon, ShieldIcon, SyncIcon, TrashIcon, ChevronRightIcon } from '../../components/Icons';

const roleLabels: Record<string, string> = {
  superadmin: 'Super Admin',
  admin: 'Admin',
  supervisor: 'Supervisor',
  direksi: 'Direksi',
  sales: 'Sales',
  officer: 'Officer',
  observer: 'Observer',
};

export function ProfileScreen() {
  const navigation = useNavigation<any>();
  const { user, logout, refreshUser } = useAuth();
  const { queueCount, isOnline, lastSyncTime } = useOffline();
  const [deviceId, setDeviceId] = useState<string>('-');
  const [busy, setBusy] = useState<string | null>(null);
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
    try {
      await refreshUser();
      Alert.alert('Profil', 'Data profil diperbarui dari server.');
    } catch {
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
            try {
              await AsyncStorage.removeItem('sfa_checkins');
              await AsyncStorage.removeItem('sfa_offline_queue');
              Alert.alert('Selesai', 'Data lokal dihapus.');
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  };

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
      <View style={styles.header}>
        <HeadlineMd>Profil</HeadlineMd>
        <BodySm>Informasi akun, status sync, dan pengaturan perangkat.</BodySm>
      </View>

      {/* User card */}
      <Card variant="action" style={styles.card}>
        <View style={styles.userRow}>
          <View style={styles.avatar}>
            <HeadlineMd style={{ color: '#FFFFFF' }}>
              {(user?.username ?? 'S').charAt(0).toUpperCase()}
            </HeadlineMd>
          </View>
          <View style={styles.userInfo}>
            <Title>{user?.username ?? '-'}</Title>
            <View style={styles.userBadges}>
              <StatusBadge status="info" label={roleLabels[user?.role ?? ''] ?? user?.role ?? '-'} />
              {user?.salesCode && <Mono>{user.salesCode}</Mono>}
            </View>
          </View>
        </View>
        {clockIn && (
          <View style={styles.clockPill}>
            <View style={styles.clockDot} />
            <Mono style={{ color: '#006E2D' }}>
              Clock-In: {clockIn.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })} • Verified GPS
            </Mono>
          </View>
        )}
        <Button
          variant="outlined"
          fullWidth
          loading={busy === 'refresh'}
          onPress={handleRefresh}
          icon={<ShieldIcon size={16} color="#16A34A" />}
          iconPosition="left"
          style={styles.refreshBtn}
        >
          Muat Ulang dari Server
        </Button>
      </Card>

      {/* Sync status */}
      <Title style={styles.sectionTitle}>Status Sync</Title>
      <Card variant="outlined" style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={styles.rowIcon}>
            <SyncIcon size={16} color={queueCount > 0 ? '#D97706' : '#16A34A'} />
            <Body>Antrian pending</Body>
          </View>
          <Title>{queueCount}</Title>
        </View>
        <View style={styles.rowBetween}>
          <View style={styles.rowIcon}>
            <UserIcon size={16} color={isOnline ? '#16A34A' : '#DC2626'} />
            <Body>Koneksi</Body>
          </View>
          <StatusBadge status={isOnline ? 'success' : 'error'} label={isOnline ? 'Online' : 'Offline'} />
        </View>
        <Mono style={styles.meta}>
          Device ID: {deviceId}
        </Mono>
      </Card>

      {/* Sync screen shortcut */}
      <Card variant="interactive" style={styles.card} onPress={() => navigation.navigate('Sync')}>
        <View style={styles.rowBetween}>
          <View style={styles.rowIcon}>
            <SyncIcon size={16} color="#1E40AF" />
            <Body>Buka layar Sync</Body>
          </View>
          <ChevronRightIcon size={16} color="#94A3B8" />
        </View>
      </Card>

      {/* Attendance and deposit submissions */}
      <Card variant="interactive" style={styles.card} onPress={() => navigation.navigate('Approvals')}>
        <View style={styles.rowBetween}>
          <View style={styles.rowIcon}>
            <UserIcon size={16} color="#16A34A" />
            <Body>Absensi & Setoran</Body>
          </View>
          <ChevronRightIcon size={16} color="#94A3B8" />
        </View>
      </Card>

      {/* Attendance log */}
      <Title style={styles.sectionTitle}>Log Absensi (Check-in GPS)</Title>
      <Card variant="outlined" style={styles.card}>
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

      {/* Danger zone */}
      <Title style={styles.sectionTitle}>Perangkat</Title>
      <Card variant="outlined" style={styles.card}>
        <BodySm>
          Hapus data lokal (check-in GPS dan antrian sync) dari perangkat ini.
        </BodySm>
        <Button
          variant="outlined"
          fullWidth
          loading={busy === 'clear'}
          onPress={clearLocalData}
          icon={<TrashIcon size={16} color="#DC2626" />}
          iconPosition="left"
          textStyle={{ color: '#DC2626' }}
          style={styles.dangerBtn}
        >
          Hapus Data Lokal
        </Button>
      </Card>

      {/* Logout */}
      <Button
        variant="primary"
        size="lg"
        fullWidth
        loading={busy === 'logout'}
        onPress={handleLogout}
        style={styles.logoutBtn}
      >
        Keluar
      </Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollContent: { paddingBottom: 32 },
  header: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8, gap: 4 },
  card: { marginHorizontal: 24, marginTop: 12, gap: 12 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  avatar: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: '#111827',
    justifyContent: 'center', alignItems: 'center',
  },
  userInfo: { flex: 1, gap: 6 },
  userBadges: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  clockPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    borderRadius: 9999, borderWidth: 1, borderColor: 'rgba(22,163,74,0.3)',
    backgroundColor: '#F6FFF1', paddingHorizontal: 10, paddingVertical: 4,
  },
  clockDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' },
  refreshBtn: { marginTop: 4 },
  sectionTitle: { marginHorizontal: 24, marginTop: 24, marginBottom: 4 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowIcon: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  meta: { color: '#475569' },
  attRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: '#F1F5F9',
  },
  attLeft: { flex: 1, minWidth: 0, gap: 2 },
  attTime: { color: '#006E2D' },
  attCoord: { color: '#475569', flexShrink: 0 },
  dangerBtn: { borderColor: '#DC2626' },
  logoutBtn: { marginHorizontal: 24, marginTop: 24 },
});

export default ProfileScreen;
