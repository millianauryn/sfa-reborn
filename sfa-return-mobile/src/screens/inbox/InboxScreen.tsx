import React, { useState } from 'react';
import {
  View, ScrollView, StyleSheet, TouchableOpacity, RefreshControl,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { Card } from '../../components/Card';
import { HeadlineMd, Title, BodySm, Mono } from '../../components/Typography';
import { BackIcon, BellIcon } from '../../components/Icons';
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
        <View style={styles.bellWrap}>
          <BellIcon size={20} color="#111827" />
        </View>
      </View>

      {(data?.notifications ?? []).map((n) => (
        <TouchableOpacity key={n.id} onPress={() => markRead(n)} activeOpacity={0.85}>
          <Card variant="outlined" style={n.isRead ? styles.card : { ...styles.card, borderColor: '#111827' }}>
            <View style={styles.rowBetween}>
              <Title numberOfLines={1} style={{ flex: 1 }}>{n.title}</Title>
              {!n.isRead && <View style={styles.unreadDot} />}
            </View>
            {n.body ? <BodySm numberOfLines={2}>{n.body}</BodySm> : null}
            <Mono style={{ color: '#94A3B8' }}>{formatDate(n.createdAt)}</Mono>
          </Card>
        </TouchableOpacity>
      ))}
      {data && data.notifications.length === 0 && (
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
  bellWrap: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center', alignItems: 'center' },
  card: { marginHorizontal: 16, marginTop: 10, gap: 6 },
  unreadCard: { borderColor: '#111827' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#DC2626' },
});

export default InboxScreen;
