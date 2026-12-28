import React, { useEffect, useState } from 'react';
import {
  View, ScrollView, Alert, StyleSheet, TouchableOpacity, TextInput, RefreshControl, ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useOfflineStore } from '../../stores';
import { Card } from '../../components/Card';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon, ChevronSingleRightIcon } from '../../components/Icons';
import { getCurrentLocation, gpsStatusLabel, type GpsFix } from '../../services/location';
import { enqueue } from '../../services/offlineQueue';
import { isDayClosed, DAY_CLOSED_MESSAGE } from '../../services/geofence';
import { formatCurrency, formatDate, formatTime } from '../../utils/formatters';

interface ApprovalRow {
  id: number; type: 'outlet' | 'attendance' | 'deposit'; status: 'pending' | 'approved' | 'rejected';
  payload: Record<string, any>; note: string | null; createdAt: string;
}
interface ApprovalsResponse { approvals: ApprovalRow[]; pending: number }

type Mode = 'deposit' | 'attendance';
type AttendanceAction = 'in' | 'out';

const typeLabel = (type: ApprovalRow['type']): string =>
  type === 'deposit' ? 'Setoran' : type === 'attendance' ? 'Absensi' : 'Outlet Baru';

const approvalBadge = (status: ApprovalRow['status']): { status: 'success' | 'warning' | 'error'; label: string } =>
  status === 'approved'
    ? { status: 'success', label: 'Disetujui' }
    : status === 'rejected'
      ? { status: 'error', label: 'Ditolak' }
      : { status: 'warning', label: 'Menunggu SPV' };

const approvalValue = (a: ApprovalRow): string =>
  a.type === 'deposit'
    ? formatCurrency(Number(a.payload?.amount ?? 0))
    : a.type === 'attendance'
      ? `Absen ${a.payload?.action === 'out' ? 'pulang' : 'masuk'}`
      : a.payload?.name ?? '-';

export function ApprovalsScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { isOnline } = useOffline();
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);

  const [mode, setMode] = useState<Mode>('deposit');
  const [attendanceType, setAttendanceType] = useState<AttendanceAction>('in');
  const [amount, setAmount] = useState('');
  const [bankName, setBankName] = useState('');
  const [reference, setReference] = useState('');
  const [depositDate, setDepositDate] = useState(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const [depositMethod, setDepositMethod] = useState<'Tunai' | 'Transfer'>('Transfer');
  const [note, setNote] = useState('');
  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { data, refetch, isLoading, isError } = useQuery<ApprovalsResponse>({
    queryKey: ['approvals-mine'],
    queryFn: () => api.get('/approvals?limit=10'),
  });

  useEffect(() => {
    getCurrentLocation().then(setGpsFix);
  }, []);

  const submit = async (type: Mode, payload: Record<string, any>, label: string) => {
    if (isDayClosed()) return Alert.alert('Hari Selesai', DAY_CLOSED_MESSAGE);
    setSaving(true);
    try {
      const body = { type, payload, note: note.trim() || null };
      if (isOnline) {
        await api.post('/approvals', body);
        Alert.alert('Terkirim', 'Pengajuan menunggu approval.');
      } else {
        await enqueue({ entity: 'approval', operation: 'create', payload: body, label });
        incrementPendingSync();
        Alert.alert('Tersimpan Offline', 'Pengajuan masuk antrian sync.');
      }
      setAmount(''); setReference(''); setNote('');
      queryClient.invalidateQueries({ queryKey: ['approvals-mine'] });
    } catch (e) {
      Alert.alert('Gagal', e instanceof Error ? e.message : 'Pengajuan tidak dapat disimpan');
    } finally {
      setSaving(false);
    }
  };

  const submitDeposit = () => {
    const parsed = Number(amount.replace(/[^0-9]/g, ''));
    if (!parsed) return Alert.alert('Validasi', 'Nominal setoran wajib diisi.');
    submit('deposit', { amount: parsed, bankName: bankName.trim() || null, reference: reference.trim() || null, date: depositDate, method: depositMethod },
      `Setoran ${formatCurrency(parsed)}`);
  };

  const submitAttendance = (action: AttendanceAction) => {
    submit('attendance', {
      action,
      latitude: gpsFix?.latitude ?? null,
      longitude: gpsFix?.longitude ?? null,
      accuracy: gpsFix?.accuracy ?? null,
    }, `Absen ${action === 'in' ? 'masuk' : 'pulang'}`);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const rows = data?.approvals ?? [];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <BackIcon size={20} color="#111827" />
          </TouchableOpacity>
          <View style={styles.headerTitle}>
            <HeadlineMd numberOfLines={1}>Approvals</HeadlineMd>
            <BodySm numberOfLines={1}>Ajukan setoran &amp; absensi</BodySm>
          </View>
        </View>

        <View
          style={[
            styles.onlinePill,
            {
              backgroundColor: isOnline ? '#F6FFF1' : '#FFFFFF',
              borderColor: isOnline ? '#16A34A4D' : '#E2E8F0',
            },
          ]}
        >
          <View style={[styles.onlineDot, { backgroundColor: isOnline ? '#16A34A' : '#94A3B8' }]} />
          <Mono style={{ color: isOnline ? '#006E2D' : '#475569' }}>
            {isOnline ? 'Online' : 'Offline'}
          </Mono>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.tabBar} accessibilityRole="tablist">
          {(['deposit', 'attendance'] as Mode[]).map((m) => {
            const active = mode === m;
            return (
              <TouchableOpacity
                key={m}
                onPress={() => setMode(m)}
                style={[styles.tab, active ? styles.tabActive : styles.tabInactive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                {active ? <View style={styles.tabDot} /> : null}
                <LabelSm style={active ? styles.tabTextActive : styles.tabTextInactive}>
                  {m === 'deposit' ? 'Setoran' : 'Absensi'}
                </LabelSm>
              </TouchableOpacity>
            );
          })}
        </View>

        <Card variant="outlined" padding="lg" style={styles.formCard}>
          {mode === 'deposit' ? (
            <>
              <View style={styles.grid2}>
                <View style={styles.grid2Item}>
                  <LabelSm>Nominal Setoran</LabelSm>
                  <TextInput
                    style={styles.input}
                    value={amount}
                    onChangeText={setAmount}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
                <View style={styles.grid2Item}>
                  <LabelSm>Tanggal Setor</LabelSm>
                  <TextInput
                    style={styles.input}
                    value={depositDate}
                    onChangeText={setDepositDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <LabelSm>Metode</LabelSm>
                <View style={styles.methodRow}>
                  {(['Tunai', 'Transfer'] as const).map((m) => {
                    const active = depositMethod === m;
                    return (
                      <TouchableOpacity
                        key={m}
                        onPress={() => setDepositMethod(m)}
                        style={[styles.methodChip, active && styles.methodChipActive]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <LabelSm style={active ? styles.chipTextActive : styles.chipTextInactive}>{m}</LabelSm>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <LabelSm>Nama Bank</LabelSm>
                <TextInput
                  style={styles.input}
                  value={bankName}
                  onChangeText={setBankName}
                  placeholder="BCA, BRI, Mandiri..."
                  placeholderTextColor="#94A3B8"
                />
              </View>

              <View style={styles.fieldGroup}>
                <LabelSm>No. Referensi</LabelSm>
                <TextInput
                  style={styles.input}
                  value={reference}
                  onChangeText={setReference}
                  placeholder="Opsional"
                  placeholderTextColor="#94A3B8"
                />
              </View>
            </>
          ) : (
            <>
              <View style={styles.fieldGroup}>
                <LabelSm>Tipe Absensi</LabelSm>
                <View style={styles.methodRow}>
                  {([['in', 'Masuk'], ['out', 'Pulang']] as const).map(([value, label]) => {
                    const active = attendanceType === value;
                    return (
                      <TouchableOpacity
                        key={value}
                        onPress={() => setAttendanceType(value)}
                        style={[styles.methodChip, active && styles.methodChipActive]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <LabelSm style={active ? styles.chipTextActive : styles.chipTextInactive}>{label}</LabelSm>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.gpsBox}>
                <View style={styles.gpsCol}>
                  <Mono style={styles.gpsLabel}>Timestamp 24h</Mono>
                  <BodySm style={styles.gpsValue}>
                    {gpsFix ? formatTime(new Date(gpsFix.timestamp)) : '--:--:--'}
                  </BodySm>
                </View>
                <View style={[styles.gpsCol, styles.gpsColRight]}>
                  <Mono style={styles.gpsLabel}>GPS Lock</Mono>
                  <Mono style={{ color: gpsFix ? '#006E2D' : '#475569' }}>{gpsStatusLabel(gpsFix)}</Mono>
                </View>
                {gpsFix ? (
                  <Mono style={styles.gpsCoords}>
                    {gpsFix.latitude.toFixed(4)}, {gpsFix.longitude.toFixed(4)}
                  </Mono>
                ) : null}
              </View>
            </>
          )}

          <View style={styles.fieldGroup}>
            <LabelSm>Catatan</LabelSm>
            <TextInput
              style={styles.input}
              value={note}
              onChangeText={setNote}
              placeholder="Tambahkan catatan pengajuan..."
              placeholderTextColor="#94A3B8"
            />
          </View>

          <TouchableOpacity
            style={[styles.cta, saving && styles.ctaDisabled]}
            onPress={mode === 'deposit' ? submitDeposit : () => submitAttendance(attendanceType)}
            disabled={saving}
            activeOpacity={0.9}
            accessibilityRole="button"
          >
            <View style={styles.ctaLabelWrap}>
              {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
              <Label style={styles.ctaLabel}>
                {saving ? 'Mengirim...' : mode === 'deposit' ? 'Kirim Pengajuan Setoran' : 'Kirim Pengajuan Absensi'}
              </Label>
            </View>
            <View style={styles.ctaIcon}>
              <ChevronSingleRightIcon size={20} color="#111827" />
            </View>
          </TouchableOpacity>
        </Card>

        <View style={styles.sectionHeader}>
          <Title>Status Pengajuan</Title>
          {data ? <Mono style={styles.sectionCount}>{rows.length} Terbaru</Mono> : null}
        </View>

        {isLoading ? (
          <Card variant="outlined" style={styles.stateCard}>
            <View style={styles.stateRow}>
              <ActivityIndicator size="small" color="#D97706" />
              <BodySm>Memuat status pengajuan dari server...</BodySm>
            </View>
          </Card>
        ) : null}

        {isError ? (
          <Card variant="outlined" style={[styles.stateCard, styles.stateErrorCard]}>
            <View style={styles.stateErrorRow}>
              <BodySm style={styles.stateErrorText}>Gagal memuat status pengajuan.</BodySm>
              <TouchableOpacity style={styles.retryPill} onPress={() => refetch()} accessibilityRole="button">
                <LabelSm style={styles.retryText}>Coba Lagi</LabelSm>
              </TouchableOpacity>
            </View>
          </Card>
        ) : null}

        {!isLoading && !isError && rows.length === 0 ? (
          <View style={styles.emptyCard}>
            <Title>Belum ada pengajuan</Title>
            <BodySm style={styles.emptyBody}>Pengajuan setoran dan absensi akan muncul di sini.</BodySm>
          </View>
        ) : null}

        {rows.map((a) => {
          const badge = approvalBadge(a.status);
          return (
            <Card key={a.id} variant="outlined" style={styles.statusCard}>
              <View style={styles.statusTop}>
                <Mono style={styles.statusId}>APR-{String(a.id).padStart(4, '0')}</Mono>
                <View style={styles.typePill}>
                  <Mono style={styles.typeText}>{typeLabel(a.type)}</Mono>
                </View>
                <StatusBadge status={badge.status} label={badge.label} style={styles.statusChip} />
              </View>
              <View style={styles.statusBottom}>
                <BodySm style={styles.statusDate}>{formatDate(a.createdAt)}</BodySm>
                <Title numberOfLines={1} style={styles.statusValue}>{approvalValue(a)}</Title>
              </View>
            </Card>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, backgroundColor: '#F8FAFC',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center',
  },
  headerTitle: { flex: 1, minWidth: 0, gap: 2 },
  onlinePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 999, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4,
  },
  onlineDot: { width: 8, height: 8, borderRadius: 4 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32, gap: 12 },
  tabBar: {
    flexDirection: 'row', gap: 4, padding: 4, borderRadius: 999,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  tab: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderRadius: 999, paddingVertical: 8, borderWidth: 1, borderColor: 'transparent',
  },
  tabActive: { backgroundColor: '#111827', borderColor: '#111827' },
  tabInactive: { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
  tabDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#84CC16' },
  tabTextActive: { color: '#FFFFFF' },
  tabTextInactive: { color: '#475569' },
  formCard: { borderRadius: 20, gap: 12 },
  fieldGroup: { gap: 4 },
  grid2: { flexDirection: 'row', gap: 8 },
  grid2Item: { flex: 1, gap: 4 },
  methodRow: { flexDirection: 'row', gap: 4 },
  methodChip: {
    flex: 1, alignItems: 'center', borderRadius: 999, paddingVertical: 6,
    borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC',
  },
  methodChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  chipTextActive: { color: '#FFFFFF' },
  chipTextInactive: { color: '#475569' },
  input: {
    fontFamily: FONT.medium, fontSize: 14, color: '#111827',
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8,
  },
  gpsBox: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, padding: 8,
  },
  gpsCol: { flex: 1, gap: 2 },
  gpsColRight: { alignItems: 'flex-end' },
  gpsLabel: { color: '#475569' },
  gpsValue: { color: '#111827' },
  gpsCoords: { width: '100%', color: '#006E2D' },
  cta: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#111827', borderRadius: 999, paddingLeft: 16, paddingRight: 6,
    paddingVertical: 6, minHeight: 48,
  },
  ctaDisabled: { opacity: 0.75 },
  ctaLabelWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingLeft: 8 },
  ctaLabel: { color: '#FFFFFF' },
  ctaIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#84CC16', alignItems: 'center', justifyContent: 'center' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  sectionCount: { color: '#475569' },
  stateCard: { borderRadius: 20 },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stateErrorCard: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#DC26264D' },
  stateErrorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stateErrorText: { color: '#991B1B', flex: 1 },
  retryPill: { backgroundColor: '#111827', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  retryText: { color: '#FFFFFF' },
  emptyCard: {
    alignItems: 'center', gap: 4, padding: 24, borderRadius: 20,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  emptyBody: { textAlign: 'center' },
  statusCard: { borderRadius: 20, gap: 6 },
  statusTop: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  statusId: { color: '#475569' },
  typePill: { borderRadius: 999, backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 2 },
  typeText: { color: '#111827' },
  statusChip: { paddingHorizontal: 8, paddingVertical: 2, gap: 4 },
  statusBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  statusDate: { color: '#475569' },
  statusValue: { flexShrink: 1, textAlign: 'right' },
});

export default ApprovalsScreen;
