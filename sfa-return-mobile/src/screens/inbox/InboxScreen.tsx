import React, { useState } from 'react';
import {
  View, ScrollView, StyleSheet, TouchableOpacity, RefreshControl,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { Card } from '../../components/Card';
import { HeadlineMd, Title, BodySm, Mono } from '../../components/Typography';
import { BackIcon } from '../../components/Icons';
import { formatDate } from '../../utils/formatters';

interface NotificationRow {
  id: number; type: string; title: string; body: string | null;
  isRead: number; createdAt: string;
}
interface NotificationsResponse { notifications: NotificationRow[]; unread: number }

export function InboxScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const { data, refetch } = useQuery<NotificationsResponse>({
    queryKey: ['notifications'],
    queryFn: () => api.get('/notifications'),
    refetchInterval: 60_000,
  });

  const markRead = async (n: NotificationRow) => {
    if (n.isRead) return;
    await api.post(`/notifications/${n.id}/read`);
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const markAllRead = async () => {
    const unread = (data?.notifications ?? []).filter((n) => !n.isRead);
    for (const n of unread) {
      try { await api.post(`/notifications/${n.id}/read`); } catch { /* keep going */ }
    }
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const visible = (data?.notifications ?? []).filter((n) => filter === 'all' || !n.isRead);

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
    >
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <View style={styles.topTitle}>
          <HeadlineMd>Inbox</HeadlineMd>
          <BodySm>{data?.unread ?? 0} belum dibaca</BodySm>
        </View>
        {(data?.unread ?? 0) > 0 && (
          <TouchableOpacity onPress={markAllRead} style={styles.markAllBtn}>
            <Mono style={{ color: '#1E40AF' }}>Tandai Semua</Mono>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.filterRow}>
        {(['all', 'unread'] as const).map((f) => (
          <TouchableOpacity
            key={f}
            onPress={() => setFilter(f)}
            style={[styles.chip, filter === f && styles.chipActive]}
          >
            <Mono style={{ color: filter === f ? '#FFFFFF' : '#475569' }}>
              {f === 'all' ? 'Semua' : `Belum Dibaca (${data?.unread ?? 0})`}
            </Mono>
          </TouchableOpacity>
        ))}
      </View>

      {visible.map((n) => (
        <TouchableOpacity key={n.id} onPress={() => markRead(n)} activeOpacity={0.85}>
          <Card variant="outlined" style={n.isRead ? styles.card : { ...styles.card, borderColor: '#111827' }}>
            <View style={styles.rowBetween}>
              <Title numberOfLines={1} style={{ flex: 1 }}>{n.title}</Title>
              <View style={styles.typeBadge}>
                <Mono style={{ color: '#475569' }}>{n.type}</Mono>
              </View>
              {!n.isRead && <View style={styles.unreadDot} />}
            </View>
            {n.body ? <BodySm numberOfLines={2}>{n.body}</BodySm> : null}
            <Mono style={{ color: '#94A3B8' }}>{formatDate(n.createdAt)}</Mono>
          </Card>
        </TouchableOpacity>
      ))}
      {data && visible.length === 0 && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Inbox kosong.</BodySm>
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
  markAllBtn: {
    borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF', paddingHorizontal: 10, paddingVertical: 5,
  },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 4 },
  chip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 6,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  typeBadge: {
    borderRadius: 9999, backgroundColor: '#F1F5F9',
    paddingHorizontal: 8, paddingVertical: 2,
  },
  card: { marginHorizontal: 16, marginTop: 10, gap: 6 },
  unreadCard: { borderColor: '#111827' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#DC2626' },
});

export default InboxScreen;
