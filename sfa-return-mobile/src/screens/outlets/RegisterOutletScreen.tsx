import React, { useEffect, useState } from 'react';
import {
  View, Text, TextInput, ScrollView, Alert, StyleSheet, TouchableOpacity,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useOfflineStore } from '../../stores';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { HeadlineMd, Title, Body, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import { GpsIcon, PlusIcon, BackIcon } from '../../components/Icons';
import { getCurrentLocation, gpsStatusLabel, type GpsFix } from '../../services/location';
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
    if (!name.trim()) return Alert.alert('Validasi', 'Nama toko wajib diisi.');
    if (!gpsFix) return Alert.alert('Validasi', 'GPS belum terkunci — tekan Kunci Ulang GPS.');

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
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {/* Top bar */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <View style={styles.topTitle}>
          <HeadlineMd>Daftar Outlet</HeadlineMd>
          <BodySm>Pengajuan approval outlet baru.</BodySm>
          <BodySm>Daftarkan toko dengan lokasi GPS aktual</BodySm>
        </View>
        <View style={styles.gpsPill}>
          <View style={[styles.gpsDot, { backgroundColor: gpsFix ? '#16A34A' : '#94A3B8' }]} />
          <Mono style={{ color: gpsFix ? '#006E2D' : '#475569' }}>{gpsStatusLabel(gpsFix)}</Mono>
        </View>
      </View>

      {/* GPS card */}
      <Card variant="action" style={styles.card}>
        <View style={styles.gpsRow}>
          <View style={styles.gpsInfo}>
            <GpsIcon size={18} color={gpsFix ? '#16A34A' : '#94A3B8'} />
            <Mono style={{ color: '#006E2D' }}>
              {gpsFix
                ? `${gpsFix.latitude.toFixed(5)}, ${gpsFix.longitude.toFixed(5)} • Akurasi ${Math.round(gpsFix.accuracy ?? 0)}m`
                : 'Mencari sinyal GPS…'}
            </Mono>
          </View>
          <TouchableOpacity style={styles.relockBtn} onPress={relockGps}>
            <LabelSm style={{ color: '#FFFFFF' }}>Kunci Ulang GPS</LabelSm>
          </TouchableOpacity>
        </View>
      </Card>

      {/* Form card */}
      <Card variant="outlined" style={styles.card}>
        <Label style={styles.fieldLabel}>Nama Toko / Outlet *</Label>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Masukkan nama toko" placeholderTextColor="#94A3B8" />

        <Label style={styles.fieldLabel}>Nama Pemilik</Label>
        <TextInput style={styles.input} value={ownerName} onChangeText={setOwnerName} placeholder="Masukkan nama pemilik" placeholderTextColor="#94A3B8" />

        <Label style={styles.fieldLabel}>No. Telepon / WhatsApp</Label>
        <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="0812-3456-7890" placeholderTextColor="#94A3B8" keyboardType="phone-pad" />

        <Label style={styles.fieldLabel}>Alamat Lengkap</Label>
        <TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder="Jl. Kayu Tangi No. 45, Banjarmasin" placeholderTextColor="#94A3B8" />

        <Label style={styles.fieldLabel}>Cabang</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
          {branches.map((b) => (
            <TouchableOpacity
              key={b.id}
              onPress={() => setBranchId((prev) => (prev === b.id ? null : b.id))}
              style={[styles.chip, branchId === b.id && styles.chipActive]}
            >
              <LabelSm style={{ color: branchId === b.id ? '#FFFFFF' : '#475569' }}>{b.name}</LabelSm>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Label style={styles.fieldLabel}>Limit Kredit (Rp, opsional)</Label>
        <TextInput
          style={styles.input}
          value={creditLimit}
          onChangeText={setCreditLimit}
          placeholder="0"
          placeholderTextColor="#94A3B8"
          keyboardType="numeric"
        />
        {creditLimit ? <Mono style={styles.creditHint}>Limit: {formatCurrency(Number(creditLimit))}</Mono> : null}
      </Card>

      <BodySm style={styles.approvalNote}>Status awal: Menunggu Persetujuan SPV.</BodySm>
      <Button
        variant="with-icon"
        size="lg"
        fullWidth
        loading={saving}
        onPress={save}
        icon={<PlusIcon size={20} color="#FFFFFF" />}
        iconPosition="left"
        style={styles.saveBtn}
      >
        Kirim Approval
      </Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  topBar: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    justifyContent: 'center', alignItems: 'center',
  },
  topTitle: { flex: 1, minWidth: 0, gap: 2 },
  gpsPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 9999, borderWidth: 1, borderColor: 'rgba(22,163,74,0.3)',
    backgroundColor: '#F6FFF1', paddingHorizontal: 8, paddingVertical: 4,
  },
  gpsDot: { width: 8, height: 8, borderRadius: 4 },
  card: { marginHorizontal: 16, marginTop: 12, gap: 12 },
  gpsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  gpsInfo: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  relockBtn: {
    borderRadius: 9999, backgroundColor: '#111827',
    paddingHorizontal: 12, paddingVertical: 6, flexShrink: 0,
  },
  fieldLabel: { color: '#111827', fontSize: 12 },
  input: {
    fontFamily: FONT.regular,
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12,
    fontSize: 14, color: '#111827',
  },
  chipScroll: { flexDirection: 'row' },
  chip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    marginRight: 8,
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  creditHint: { color: '#16A34A', marginTop: -6 },
  saveBtn: { marginHorizontal: 16, marginTop: 16, marginBottom: 32 },
  approvalNote: { marginHorizontal: 16, marginTop: 12, color: '#475569', textAlign: 'center' },
});

export default RegisterOutletScreen;
