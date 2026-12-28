import React, { useEffect, useState } from 'react';
import {
  View, TextInput, ScrollView, Alert, StyleSheet, TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useOfflineStore } from '../../stores';
import { Card } from '../../components/Card';
import { HeadlineMd, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { GpsIcon, BackIcon, ForwardIcon, BuildingIcon } from '../../components/Icons';
import { getCurrentLocation, type GpsFix } from '../../services/location';
import { enqueue } from '../../services/offlineQueue';
import { formatCurrency } from '../../utils/formatters';

interface MasterDataResponse {
  branches: Array<{ id: number; name: string; city: string | null }>;
}

export function RegisterOutletScreen() {
  const navigation = useNavigation<any>();
  const { isOnline } = useOffline();
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);

  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [branchId, setBranchId] = useState<number | null>(null);
  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: master } = useQuery({
    queryKey: ['master-data'],
    queryFn: () => api.get<MasterDataResponse>('/master-data'),
    staleTime: 600_000,
  });

  // GPS auto-capture on open
  useEffect(() => {
    let cancelled = false;
    getCurrentLocation().then((fix) => {
      if (!cancelled) setGpsFix(fix);
    });
    return () => { cancelled = true; };
  }, []);

  const relockGps = async () => {
    const fix = await getCurrentLocation();
    setGpsFix(fix);
    if (!fix) Alert.alert('GPS', 'Izin lokasi ditolak atau tidak tersedia.');
  };

  const save = async () => {
    if (!name.trim()) { setFormError('Nama toko wajib diisi.'); return; }
    if (!gpsFix) { setFormError('GPS belum terkunci — ambil ulang GPS.'); return; }
    setFormError(null);

    const payload = {
      name: name.trim(),
      ownerName: ownerName.trim() || null,
      phone: phone.trim() || null,
      address: address.trim() || null,
      city: master?.branches?.find((b) => b.id === branchId)?.city ?? null,
      branchId,
      creditLimit: creditLimit ? Number(creditLimit) : null,
      latitude: gpsFix.latitude,
      longitude: gpsFix.longitude,
    };

    setSaving(true);
    try {
      const requestBody = { type: 'outlet', payload, note: 'Pendaftaran outlet dari mobile' };
      if (isOnline) {
        await api.post('/approvals', requestBody);
        Alert.alert('Terkirim', 'Pengajuan outlet dikirim. Menunggu approval supervisor.', [
          { text: 'OK', onPress: () => navigation.goBack() },
        ]);
      } else {
        await enqueue({
          entity: 'approval',
          operation: 'create',
          payload: requestBody,
          label: `Pengajuan outlet • ${name.trim()}`,
        });
        incrementPendingSync();
        Alert.alert(
          'Tersimpan Offline',
          'Pengajuan outlet masuk antrian sync dan akan dikirim saat online.',
          [{ text: 'OK', onPress: () => navigation.goBack() }],
        );
      }
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Pengajuan outlet tidak dapat disimpan');
    } finally {
      setSaving(false);
    }
  };

  const branches = master?.branches ?? [];

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top bar */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} accessibilityLabel="Kembali">
            <BackIcon size={20} color="#111827" />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <HeadlineMd>Register Outlet</HeadlineMd>
            <View style={styles.approvalPill}>
              <View style={styles.amberDot} />
              <LabelSm style={styles.approvalText}>Pengajuan Approval</LabelSm>
            </View>
          </View>
        </View>

        {/* GPS capture card */}
        <Card variant="outlined" padding="lg" style={styles.card}>
          <View style={styles.gpsRow}>
            <View style={styles.gpsInfo}>
              <LabelSm style={styles.muted}>Koordinat GPS Otomatis</LabelSm>
              <View style={styles.gpsCoordRow}>
                <View style={[styles.gpsDot, { backgroundColor: gpsFix ? '#16A34A' : '#94A3B8' }]} />
                <Mono
                  numberOfLines={1}
                  style={[styles.gpsCoords, { color: gpsFix ? '#006E2D' : '#475569' }]}
                >
                  {gpsFix
                    ? `${gpsFix.latitude.toFixed(5)}, ${gpsFix.longitude.toFixed(5)} • Akurasi ${Math.round(gpsFix.accuracy ?? 0)}m`
                    : 'Mencari sinyal GPS…'}
                </Mono>
              </View>
            </View>
            <TouchableOpacity style={styles.gpsBtn} onPress={relockGps} activeOpacity={0.85}>
              <GpsIcon size={14} color="#84CC16" />
              <LabelSm style={styles.onDark}>Ambil Ulang GPS</LabelSm>
            </TouchableOpacity>
          </View>
        </Card>

        {/* Registration form card */}
        <Card variant="outlined" padding="lg" style={styles.card}>
          {formError && (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <View style={styles.errorIcon}>
                <LabelSm style={styles.errorText}>!</LabelSm>
              </View>
              <BodySm style={styles.errorText}>{formError}</BodySm>
            </View>
          )}

          <View style={styles.field}>
            <LabelSm>Nama Outlet</LabelSm>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Masukkan nama outlet"
              placeholderTextColor="#94A3B8"
            />
          </View>

          <View style={styles.field}>
            <LabelSm>Nama Pemilik</LabelSm>
            <TextInput
              style={styles.input}
              value={ownerName}
              onChangeText={setOwnerName}
              placeholder="Masukkan nama pemilik"
              placeholderTextColor="#94A3B8"
            />
          </View>

          <View style={styles.field}>
            <LabelSm>No. WhatsApp / Telepon</LabelSm>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="0812-3456-7890"
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
            />
          </View>

          <View style={styles.field}>
            <LabelSm>Alamat Lengkap</LabelSm>
            <TextInput
              style={styles.input}
              value={address}
              onChangeText={setAddress}
              placeholder="Jl. Kayu Tangi No. 45, Banjarmasin"
              placeholderTextColor="#94A3B8"
            />
          </View>

          <View style={styles.field}>
            <LabelSm>Cabang</LabelSm>
            {branches.length === 0 ? (
              <BodySm style={styles.muted}>Belum ada data cabang.</BodySm>
            ) : (
              <View style={styles.chipWrap}>
                {branches.map((b) => (
                  <TouchableOpacity
                    key={b.id}
                    onPress={() => setBranchId((prev) => (prev === b.id ? null : b.id))}
                    style={[styles.chip, branchId === b.id && styles.chipActive]}
                  >
                    <LabelSm style={{ color: branchId === b.id ? '#FFFFFF' : '#475569' }}>{b.name}</LabelSm>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>

          <View style={styles.field}>
            <LabelSm>Limit Kredit (Rp, opsional)</LabelSm>
            <TextInput
              style={styles.input}
              value={creditLimit}
              onChangeText={setCreditLimit}
              placeholder="0"
              placeholderTextColor="#94A3B8"
              keyboardType="numeric"
            />
            {creditLimit ? <Mono style={styles.creditHint}>Limit: {formatCurrency(Number(creditLimit))}</Mono> : null}
          </View>
        </Card>

        {/* Storefront photo card */}
        <Card variant="outlined" padding="lg" style={styles.card}>
          <LabelSm>Foto Tampak Depan Toko</LabelSm>
          <View style={styles.photoPlaceholder}>
            <BuildingIcon size={28} color="#94A3B8" />
            <BodySm style={styles.muted}>Belum ada foto toko.</BodySm>
          </View>
        </Card>
      </ScrollView>

      {/* Bottom sticky CTA */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.submitPill}
          onPress={save}
          disabled={saving}
          activeOpacity={0.85}
        >
          <Label style={styles.submitLabel}>{saving ? 'Mengirim Pengajuan...' : 'Kirim Approval'}</Label>
          <View style={styles.submitCircle}>
            {saving
              ? <ActivityIndicator size="small" color="#111827" />
              : <ForwardIcon size={16} color="#111827" />}
          </View>
        </TouchableOpacity>
        <Mono style={styles.footerNote}>Status awal: Menunggu Persetujuan SPV</Mono>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 16, gap: 12 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center',
  },
  headerText: { flex: 1, minWidth: 0, gap: 2 },
  approvalPill: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6,
    borderRadius: 9999, backgroundColor: '#FFFBEB', borderWidth: 1,
    borderColor: 'rgba(217,119,6,0.3)', paddingHorizontal: 8, paddingVertical: 2,
  },
  amberDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#D97706' },
  approvalText: { color: '#92400E' },
  card: { marginHorizontal: 16, borderRadius: 20, gap: 12 },
  gpsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  gpsInfo: { flex: 1, minWidth: 0, gap: 4 },
  gpsCoordRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  gpsDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  gpsCoords: { flexShrink: 1 },
  gpsBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0,
    borderRadius: 9999, backgroundColor: '#111827',
    paddingHorizontal: 12, paddingVertical: 8,
  },
  onDark: { color: '#FFFFFF' },
  muted: { color: '#475569' },
  errorBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    borderRadius: 12, backgroundColor: '#FEF2F2', borderWidth: 1,
    borderColor: 'rgba(220,38,38,0.3)', paddingHorizontal: 12, paddingVertical: 8,
  },
  errorIcon: {
    width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: '#DC2626',
    alignItems: 'center', justifyContent: 'center', marginTop: 1,
  },
  errorText: { color: '#991B1B', flex: 1 },
  field: { gap: 4 },
  input: {
    fontFamily: FONT.regular,
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10,
    fontSize: 14, color: '#111827',
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  chip: {
    borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  creditHint: { color: '#16A34A' },
  photoPlaceholder: {
    width: '100%', aspectRatio: 4 / 3, borderRadius: 12,
    borderWidth: 1, borderStyle: 'dashed', borderColor: '#E2E8F0',
    backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  footer: {
    backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0',
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 4,
    shadowColor: '#111827', shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.08, shadowRadius: 24, elevation: 8,
  },
  submitPill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#111827', borderRadius: 9999,
    paddingLeft: 24, paddingRight: 6, paddingVertical: 6, minHeight: 48,
  },
  submitLabel: { color: '#FFFFFF', flex: 1, textAlign: 'center', paddingLeft: 8 },
  submitCircle: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#84CC16',
    alignItems: 'center', justifyContent: 'center',
  },
  footerNote: { textAlign: 'center' },
});

export default RegisterOutletScreen;
