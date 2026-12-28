import React, { useState } from 'react';
import {
  View, TextInput, ScrollView, Alert, StyleSheet, TouchableOpacity, Image,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useOfflineStore } from '../../stores';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { HeadlineMd, Title, BodySm, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon } from '../../components/Icons';
import { enqueue } from '../../services/offlineQueue';
import { isDayClosed, DAY_CLOSED_MESSAGE } from '../../services/geofence';

export function MerchandisingScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const outletId = route.params?.outletId != null ? Number(route.params.outletId) : null;
  const outletName = route.params?.outletName ?? 'Outlet';
  const callPlanId = route.params?.callPlanId != null ? Number(route.params.callPlanId) : null;
  const { isOnline } = useOffline();
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [posmInstalled, setPosmInstalled] = useState('');
  const [competitorActivity, setCompetitorActivity] = useState('');
  const [competitorNote, setCompetitorNote] = useState('');
  const [saving, setSaving] = useState(false);

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return Alert.alert('Kamera', 'Izin kamera ditolak.');
    const result = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!result.canceled && result.assets?.[0]?.uri) setPhotoUri(result.assets[0].uri);
  };

  const save = async () => {
    if (isDayClosed()) return Alert.alert('Hari Selesai', DAY_CLOSED_MESSAGE);
    if (outletId == null) return Alert.alert('Validasi', 'Outlet tidak dikenal.');
    setSaving(true);
    try {
      let photoUrl: string | null = photoUri;
      if (isOnline && photoUri) {
        try {
          const form = new FormData();
          form.append('file', { uri: photoUri, name: 'shelf.jpg', type: 'image/jpeg' } as any);
          photoUrl = (await api.postForm<{ url: string }>('/uploads', form)).url;
        } catch { /* keep local uri reference */ }
      }
      const payload = {
        outletId,
        outletName,
        callPlanId,
        photoUrl,
        posmInstalled: posmInstalled.trim() || null,
        competitorActivity: competitorActivity.trim() || null,
        competitorNote: competitorNote.trim() || null,
      };
      if (isOnline) {
        await api.post('/visit-merch', payload);
        Alert.alert('Tersimpan', 'Bukti merchandising tercatat di server.', [
          { text: 'OK', onPress: () => navigation.goBack() },
        ]);
      } else {
        await enqueue({ entity: 'visit_merch', operation: 'create', payload, label: `Merchandising • ${outletName}` });
        incrementPendingSync();
        Alert.alert('Tersimpan Offline', 'Bukti merchandising masuk antrian sync.', [
          { text: 'OK', onPress: () => navigation.goBack() },
        ]);
      }
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Bukti tidak dapat disimpan');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} accessibilityLabel="Kembali">
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <HeadlineMd>Merchandising</HeadlineMd>
          <BodySm>{outletName}</BodySm>
        </View>
      </View>

      <Card variant="outlined" padding="lg" style={styles.card}>
        <Title>Foto Rak / Display</Title>
        {photoUri ? (
          <Image source={{ uri: photoUri }} style={styles.preview} resizeMode="cover" accessibilityLabel="Foto rak" />
        ) : (
          <BodySm>Belum ada foto rak.</BodySm>
        )}
        <Button variant="outlined" fullWidth onPress={takePhoto} iconPosition="left">
          {photoUri ? 'Ganti Foto' : 'Ambil Foto Rak'}
        </Button>
      </Card>

      <Card variant="outlined" padding="lg" style={styles.card}>
        <LabelSm style={styles.fieldLabel}>POSM Terpasang</LabelSm>
        <TextInput style={styles.input} value={posmInstalled} onChangeText={setPosmInstalled}
          placeholder="Banner, wobbler, display unit..." placeholderTextColor="#94A3B8" multiline />
        <LabelSm style={styles.fieldLabel}>Aktivitas Kompetitor</LabelSm>
        <TextInput style={styles.input} value={competitorActivity} onChangeText={setCompetitorActivity}
          placeholder="Promo brand X diskon 20%..." placeholderTextColor="#94A3B8" multiline />
        <LabelSm style={styles.fieldLabel}>Catatan Kompetitor / Harga</LabelSm>
        <TextInput style={styles.input} value={competitorNote} onChangeText={setCompetitorNote}
          placeholder="Harga kompetitor per karton..." placeholderTextColor="#94A3B8" multiline />
      </Card>

      <Button variant="primary" fullWidth onPress={save} disabled={saving}>
        {saving ? 'Menyimpan...' : 'Simpan Bukti Kunjungan'}
      </Button>
      <Mono style={styles.hint}>Foto dan catatan menempel ke kunjungan hari ini di outlet ini.</Mono>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center', alignItems: 'center',
  },
  card: { gap: 10 },
  preview: { width: '100%', height: 200, borderRadius: 12, backgroundColor: '#F1F5F9' },
  fieldLabel: { color: '#475569', marginTop: 4 },
  input: {
    fontFamily: FONT.regular, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: '#111827', backgroundColor: '#FFFFFF',
    minHeight: 44,
  },
  hint: { color: '#64748B', textAlign: 'center' },
});

export default MerchandisingScreen;
