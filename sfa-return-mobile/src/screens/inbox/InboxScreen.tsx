// SFA Return - Inbox, rebuilt from the Stitch reference
// (screens/inbox/InboxScreen.html).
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
  id: number;
  type: string;
  title: string;
  body: string | null;
  isRead: number;
  createdAt: string;
}
interface NotificationsResponse { notifications: NotificationRow[]; unread: number }

type Filter = 'all' | 'unread' | 'billing' | 'approval' | 'system';

const isApproval = (n: NotificationRow) => /approval/i.test(n.type);
const isActivity = (n: NotificationRow) => ['visit', 'travel', 'break'].includes(n.type);

function typeLabel(n: NotificationRow): string {
  if (n.type === 'billing') return 'Tagihan';
  if (isApproval(n)) return 'Approval';
  if (isActivity(n)) return 'Aktivitas';
  return 'Sync & Sistem';
}

export function InboxScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);

  const { data, refetch, isError, isLoading } = useQuery<NotificationsResponse>({
    queryKey: ['notifications'],
    queryFn: () => api.get('/notifications'),
    refetchInterval: 60_000,
    retry: 1,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });

  const markRead = async (n: NotificationRow) => {
    if (n.isRead) return;
    try {
      await api.post(`/notifications/${n.id}/read`);
      invalidate();
    } catch { /* the list refresh will retry */ }
  };

  const markAllRead = async () => {
    for (const n of (data?.notifications ?? []).filter((x) => !x.isRead)) {
      try { await api.post(`/notifications/${n.id}/read`); } catch { /* keep going */ }
    }
    invalidate();
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const visible = (data?.notifications ?? []).filter((n) => {
    if (filter === 'unread') return !n.isRead;
    if (filter === 'billing') return n.type === 'billing';
    if (filter === 'approval') return isApproval(n);
    if (filter === 'system') return !isApproval(n) && n.type !== 'billing' && !isActivity(n);
    return true;
  });

  const filters: Array<[Filter, string]> = [
    ['all', 'Semua'],
    ['unread', `Belum Dibaca (${data?.unread ?? 0})`],
    ['billing', 'Tagihan'],
    ['approval', 'Approval'],
    ['system', 'Sync & Sistem'],
  ];

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <BackIcon size={20} color="#111827" />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <HeadlineMd>Inbox</HeadlineMd>
          <BodySm>{data?.unread ?? 0} Belum Dibaca</BodySm>
        </View>
        {(data?.unread ?? 0) > 0 && (
          <TouchableOpacity
            onPress={markAllRead}
            style={styles.markAllBtn}
            accessibilityRole="button"
            accessibilityLabel="Tandai semua dibaca"
          >
            <Mono style={{ color: '#1E40AF' }}>Tandai Semua Dibaca</Mono>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
        {filters.map(([key, label]) => (
          <TouchableOpacity
            key={key}
            onPress={() => setFilter(key)}
            style={[styles.chip, filter === key && styles.chipActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: filter === key }}
          >
            <Mono style={{ color: filter === key ? '#FFFFFF' : '#475569' }}>{label}</Mono>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {isLoading && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Memuat inbox...</BodySm>
        </Card>
      )}
      {isError && (
        <Card variant="outlined" style={styles.card}>
          <BodySm>Gagal memuat inbox.</BodySm>
          <TouchableOpacity onPress={() => refetch()} accessibilityRole="button">
            <Mono style={{ color: '#1E40AF' }}>Coba lagi</Mono>
          </TouchableOpacity>
        </Card>
      )}

      {visible.map((n) => (
        <TouchableOpacity
          key={n.id}
          onPress={() => markRead(n)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={`${n.title}${n.isRead ? '' : ', belum dibaca'}`}
        >
          <Card variant="outlined" style={n.isRead ? styles.card : { ...styles.card, borderColor: '#111827' }}>
            <View style={styles.rowBetween}>
              <Title numberOfLines={1} style={{ flex: 1 }}>{n.title}</Title>
              <View style={styles.typeBadge}>
                <Mono style={{ color: '#475569' }}>{typeLabel(n)}</Mono>
              </View>
              {!n.isRead && <View style={styles.unreadDot} />}
            </View>
            {n.body ? <BodySm numberOfLines={2}>{n.body}</BodySm> : null}
            <View style={styles.rowBetween}>
              <Mono style={{ color: '#94A3B8' }}>{formatDate(n.createdAt)}</Mono>
              <Mono style={{ color: '#94A3B8' }}>{n.isRead ? 'Dibaca' : 'Tap tandai baca'}</Mono>
            </View>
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
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0',
    justifyContent: 'center', alignItems: 'center',
  },
  headerText: { flex: 1, minWidth: 0, gap: 2 },
  markAllBtn: {
    borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF', paddingHorizontal: 10, paddingVertical: 5,
  },
  filterScroll: { paddingHorizontal: 16, marginBottom: 4, flexGrow: 0 },
  chip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 6,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    marginRight: 8,
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  card: { marginHorizontal: 16, marginTop: 10, gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#DC2626' },
  typeBadge: {
    borderRadius: 9999, backgroundColor: '#F1F5F9',
    paddingHorizontal: 8, paddingVertical: 2,
  },
});

export default InboxScreen;
