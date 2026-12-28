import React, { useState } from 'react';
import {
  View, TextInput, ScrollView, Alert, StyleSheet, TouchableOpacity,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { useAuthStore } from '../../stores';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, BodySm, LabelSm, Mono, FONT } from '../../components/Typography';
import { BackIcon } from '../../components/Icons';

interface AssetRow {
  id: number; name: string; type: string; status: string;
  outletName: string | null; salesman: string | null; category: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  gudang: 'Di Gudang', dipinjam: 'Dipinjam', di_outlet: 'Di Outlet', kembali: 'Kembali', rusak: 'Rusak',
};

export function AssetsScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const username = useAuthStore((s) => s.user?.username ?? 'sales');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, refetch } = useQuery<{ assets: AssetRow[] }>({
    queryKey: ['assets'],
    queryFn: () => api.get('/assets'),
  });
  const assets = data?.assets ?? [];

  const createAsset = async () => {
    if (!name.trim()) return Alert.alert('Validasi', 'Nama aset wajib diisi.');
    setBusy(true);
    try {
      await api.post('/assets', { name: name.trim(), category: category.trim() || null, salesman: username });
      setName(''); setCategory('');
      queryClient.invalidateQueries({ queryKey: ['assets'] });
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Aset tidak dapat dibuat');
    } finally { setBusy(false); }
  };

  const setStatus = async (id: number, status: string) => {
    try {
      const body: Record<string, unknown> = { status };
      if (status === 'di_outlet' || status === 'dipinjam') body.salesman = username;
      await api.patch(`/assets/${id}`, body);
      queryClient.invalidateQueries({ queryKey: ['assets'] });
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Status tidak dapat diubah');
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} accessibilityLabel="Kembali">
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <HeadlineMd>Aset / POSM</HeadlineMd>
          <BodySm>{assets.length} aset tercatat</BodySm>
        </View>
      </View>

      <Card variant="outlined" padding="lg" style={styles.card}>
        <Title>Tambah Aset</Title>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Nama aset (display rak, banner...)" placeholderTextColor="#94A3B8" />
        <TextInput style={styles.input} value={category} onChangeText={setCategory} placeholder="Kategori (opsional)" placeholderTextColor="#94A3B8" />
        <Button variant="primary" fullWidth onPress={createAsset} disabled={busy}>
          {busy ? 'Menyimpan...' : 'Tambah Aset'}
        </Button>
      </Card>

      {assets.length === 0 ? (
        <Card variant="outlined" padding="lg" style={styles.card}>
          <BodySm>Belum ada aset tercatat untuk Anda.</BodySm>
          <TouchableOpacity onPress={() => refetch()} style={styles.linkBtn}>
            <LabelSm style={{ color: '#1E40AF' }}>Muat ulang</LabelSm>
          </TouchableOpacity>
        </Card>
      ) : assets.map((a) => (
        <Card key={a.id} variant="outlined" padding="lg" style={styles.card}>
          <View style={styles.rowBetween}>
            <Title numberOfLines={1} style={{ flex: 1 }}>{a.name}</Title>
            <StatusBadge status={a.status === 'di_outlet' ? 'success' : a.status === 'rusak' ? 'error' : 'warning'} label={STATUS_LABEL[a.status] ?? a.status} />
          </View>
          <Mono style={styles.meta}>
            {a.type === 'posm' ? 'POSM' : 'Aset'}{a.category ? ` • ${a.category}` : ''}
            {a.outletName ? ` • ${a.outletName}` : ''}{a.salesman ? ` • ${a.salesman}` : ''}
          </Mono>
          <View style={styles.actions}>
            <TouchableOpacity style={styles.actionBtn} onPress={() => setStatus(a.id, 'gudang')}><LabelSm>Gudang</LabelSm></TouchableOpacity>
            <TouchableOpacity style={styles.actionBtn} onPress={() => setStatus(a.id, 'di_outlet')}><LabelSm>Di Outlet</LabelSm></TouchableOpacity>
            <TouchableOpacity style={styles.actionBtn} onPress={() => setStatus(a.id, 'kembali')}><LabelSm>Kembali</LabelSm></TouchableOpacity>
            <TouchableOpacity style={styles.actionBtn} onPress={() => setStatus(a.id, 'rusak')}><LabelSm>Rusak</LabelSm></TouchableOpacity>
          </View>
        </Card>
      ))}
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
  card: { gap: 8 },
  input: {
    fontFamily: FONT.regular, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: '#111827', backgroundColor: '#FFFFFF',
    minHeight: 44,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  meta: { color: '#64748B' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionBtn: {
    minHeight: 40, justifyContent: 'center', paddingHorizontal: 14,
    borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF',
  },
  linkBtn: { alignSelf: 'flex-start', paddingVertical: 4 },
});

export default AssetsScreen;
