import React, { useState } from 'react';
import { View, ScrollView, RefreshControl, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HeadlineMd, BodySm, Mono, FONT } from '../../components/Typography';
import { BackIcon, SyncIcon } from '../../components/Icons';
import { VisitHistorySection } from '../../components/VisitHistorySection';

/** Activity tab: day timeline, stopwatch, time split and GPS check-in log. */
export function ActivityProgressScreen() {
  const navigation = useNavigation<any>();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    // Section queries refetch on focus/interval; this only gives pull feedback.
    await new Promise((r) => setTimeout(r, 400));
    setRefreshing(false);
  };

  const todayLabel = new Date().toLocaleDateString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric',
  });

  return (
    <View style={styles.container}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#111827']} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.header}>
          <View style={styles.headerTop}>
            {navigation.canGoBack() && (
              <TouchableOpacity
                style={styles.backBtn}
                onPress={() => navigation.goBack()}
                accessibilityRole="button"
                accessibilityLabel="Kembali"
                activeOpacity={0.9}
              >
                <BackIcon size={20} color="#111827" />
              </TouchableOpacity>
            )}
            <View style={styles.headerTitleBlock}>
              <HeadlineMd numberOfLines={1}>Activity</HeadlineMd>
              <BodySm numberOfLines={1}>Waktu kunjungan, perjalanan &amp; istirahat</BodySm>
            </View>
            <TouchableOpacity
              style={styles.refreshIconBtn}
              onPress={onRefresh}
              disabled={refreshing}
              accessibilityRole="button"
              accessibilityLabel="Segarkan data activity"
              activeOpacity={0.9}
            >
              {refreshing
                ? <ActivityIndicator size="small" color="#84CC16" />
                : <SyncIcon size={16} color="#84CC16" />}
            </TouchableOpacity>
          </View>
          <View style={styles.headerMetaRow}>
            <View style={styles.datePill}>
              <View style={styles.limeDot} />
              <Mono style={styles.dateText}>Hari Ini • {todayLabel}</Mono>
            </View>
            <Mono>24H WITA</Mono>
          </View>
        </View>

        <View style={styles.content}>
          <VisitHistorySection />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollContent: { paddingBottom: 120 },
  header: {
    paddingHorizontal: 24, paddingTop: 16, paddingBottom: 12, gap: 8,
    borderBottomWidth: 1, borderBottomColor: '#E2E8F0',
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    alignItems: 'center', justifyContent: 'center',
  },
  headerTitleBlock: { flex: 1, minWidth: 0 },
  refreshIconBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#111827',
    alignItems: 'center', justifyContent: 'center',
  },
  headerMetaRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 8,
  },
  datePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 9999, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0',
    paddingHorizontal: 12, paddingVertical: 4,
  },
  limeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#84CC16' },
  dateText: { color: '#111827' },
  content: { paddingHorizontal: 24, paddingTop: 16 },
});

export default ActivityProgressScreen;
