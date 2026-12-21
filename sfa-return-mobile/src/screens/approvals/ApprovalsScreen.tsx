import React, { useEffect, useState } from 'react';
import {
  View, ScrollView, Alert, StyleSheet, TouchableOpacity, TextInput, RefreshControl,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useOfflineStore } from '../../stores';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { HeadlineMd, Title, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon, GpsIcon, DollarIcon, ClockIcon, CheckIcon } from '../../components/Icons';
import { getCurrentLocation, gpsStatusLabel, type GpsFix } from '../../services/location';
import { enqueue } from '../../services/offlineQueue';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface ApprovalRow {
  id: number; type: 'outlet' | 'attendance' | 'deposit'; status: 'pending' | 'approved' | 'rejected';
  payload: Record<string, any>; note: string | null; createdAt: string;
}
interface ApprovalsResponse { approvals: ApprovalRow[]; pending: number }

type Mode = 'deposit' | 'attendance';

export function ApprovalsScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { isOnline } = useOffline();
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);

  const [mode, setMode] = useState<Mode>('deposit');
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

  const { data, refetch } = useQuery<ApprovalsResponse>({
    queryKey: ['approvals-mine'],
    queryFn: () => api.get('/approvals?limit=10'),
  });

  useEffect(() => {
    getCurrentLocation().then(setGpsFix);
  }, []);

  const submit = async (type: Mode, payload: Record<string, any>, label: string) => {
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
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Pengajuan tidak dapat disimpan');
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

  const submitAttendance = (action: 'in' | 'out') => {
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

  const statusColor = (s: string) => s === 'approved' ? '#006E2D' : s === 'rejected' ? '#991B1B' : '#92400E';
  const statusBg = (s: string) => s === 'approved' ? '#F6FFF1' : s === 'rejected' ? '#FEF2F2' : '#FFFBEB';

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <View style={styles.topTitle}>
          <HeadlineMd>Pengajuan</HeadlineMd>
          <BodySm>Setoran bank dan absensi menunggu approval</BodySm>
        </View>
        <View style={styles.gpsPill}>
          <View style={[styles.gpsDot, { backgroundColor: isOnline ? '#16A34A' : '#94A3B8' }]} />
          <Mono style={{ color: isOnline ? '#006E2D' : '#475569' }}>{isOnline ? 'Online' : 'Offline'}</Mono>
        </View>
      </View>

      <View style={styles.modeRow}>
        {(['deposit', 'attendance'] as Mode[]).map((m) => (
          <TouchableOpacity
            key={m}
            onPress={() => setMode(m)}
            style={[styles.modeChip, mode === m && styles.modeChipActive]}
          >
            <LabelSm style={{ color: mode === m ? '#FFFFFF' : '#475569' }}>
              {m === 'deposit' ? 'Setoran Bank' : 'Absensi'}
            </LabelSm>
          </TouchableOpacity>
        ))}
      </View>

      {mode === 'deposit' ? (
        <Card variant="outlined" style={styles.card}>
          <View style={styles.labelRow}>
            <DollarIcon size={18} color="#16A34A" />
            <Title>Setoran</Title>
          </View>
          <Label style={styles.fieldLabel}>Nominal (Rp)</Label>
          <TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="numeric" placeholder="0" placeholderTextColor="#94A3B8" />
          <Label style={styles.fieldLabel}>Nama Bank</Label>
          <TextInput style={styles.input} value={bankName} onChangeText={setBankName} placeholder="BCA, BRI, Mandiri..." placeholderTextColor="#94A3B8" />
          <Label style={styles.fieldLabel}>No. Referensi</Label>
          <TextInput style={styles.input} value={reference} onChangeText={setReference} placeholder="Opsional" placeholderTextColor="#94A3B8" />
          <Label style={styles.fieldLabel}>Tanggal Setor</Label>
          <TextInput style={styles.input} value={depositDate} onChangeText={setDepositDate} placeholder="YYYY-MM-DD" placeholderTextColor="#94A3B8" />
          <Label style={styles.fieldLabel}>Metode</Label>
          <View style={styles.methodRow}>
            {(['Tunai', 'Transfer'] as const).map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => setDepositMethod(m)}
                style={[styles.methodChip, depositMethod === m && styles.methodChipActive]}
              >
                <LabelSm style={{ color: depositMethod === m ? '#FFFFFF' : '#475569' }}>{m}</LabelSm>
              </TouchableOpacity>
            ))}
          </View>
          <Button variant="primary" fullWidth loading={saving} onPress={submitDeposit} icon={<CheckIcon size={16} color="#FFFFFF" />} iconPosition="left">
            Kirim Setoran
          </Button>
        </Card>
      ) : (
        <Card variant="outlined" style={styles.card}>
          <View style={styles.labelRow}>
            <ClockIcon size={18} color="#16A34A" />
            <Title>Absensi</Title>
          </View>
          <Mono style={{ color: '#475569' }}>{gpsStatusLabel(gpsFix)}</Mono>
          <View style={styles.absRow}>
            <Button variant="primary" style={{ flex: 1 }} loading={saving} onPress={() => submitAttendance('in')} icon={<GpsIcon size={16} color="#FFFFFF" />} iconPosition="left">
              Absen Masuk
            </Button>
            <Button variant="secondary" style={{ flex: 1 }} loading={saving} onPress={() => submitAttendance('out')}>
              Absen Pulang
            </Button>
          </View>
        </Card>
      )}

      <Label style={styles.fieldLabel}>Catatan (opsional)</Label>
      <TextInput style={[styles.input, styles.noteInput]} value={note} onChangeText={setNote} placeholder="Catatan pengajuan" placeholderTextColor="#94A3B8" />

      <Label style={styles.sectionLabel}>Pengajuan Terakhir</Label>
      {(data?.approvals ?? []).map((a) => (
        <Card key={a.id} variant="outlined" style={styles.historyCard}>
          <View style={styles.rowBetween}>
            <Title>{a.type === 'deposit' ? 'Setoran' : a.type === 'attendance' ? 'Absensi' : 'Outlet Baru'}</Title>
            <View style={[styles.badge, { backgroundColor: statusBg(a.status) }]}>
              <Mono style={{ color: statusColor(a.status) }}>{a.status}</Mono>
            </View>
          </View>
          <Mono style={{ color: '#475569' }}>
            {a.type === 'deposit'
              ? formatCurrency(Number(a.payload?.amount ?? 0))
              : a.type === 'attendance'
                ? `Absen ${a.payload?.action === 'out' ? 'pulang' : 'masuk'}`
                : a.payload?.name ?? '-'}
          </Mono>
          <Mono style={{ color: '#94A3B8' }}>{formatDate(a.createdAt)}</Mono>
        </Card>
      ))}
      {data && data.approvals.length === 0 && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Belum ada pengajuan.</BodySm>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center', alignItems: 'center' },
  topTitle: { flex: 1, minWidth: 0, gap: 2 },
  gpsPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF', paddingHorizontal: 8, paddingVertical: 4 },
  gpsDot: { width: 8, height: 8, borderRadius: 4 },
  modeRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 4 },
  modeChip: { borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  modeChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  methodRow: { flexDirection: 'row', gap: 8 },
  methodChip: { flex: 1, alignItems: 'center', borderRadius: 9999, paddingVertical: 7, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  methodChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  card: { marginHorizontal: 16, marginTop: 12, gap: 10 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldLabel: { marginHorizontal: 16, marginTop: 12, color: '#475569', fontSize: 12 },
  input: { fontFamily: FONT.regular, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, fontWeight: '600', color: '#111827', backgroundColor: '#FFFFFF' },
  noteInput: { marginHorizontal: 16 },
  absRow: { flexDirection: 'row', gap: 8 },
  sectionLabel: { marginHorizontal: 16, marginTop: 16, marginBottom: 4, color: '#475569', fontSize: 12 },
  historyCard: { marginHorizontal: 16, marginBottom: 10, gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: { borderRadius: 9999, paddingHorizontal: 8, paddingVertical: 2 },
});

export default ApprovalsScreen;
