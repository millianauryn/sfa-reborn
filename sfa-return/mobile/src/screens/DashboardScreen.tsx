import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, FlatList,
  ActivityIndicator, Alert, RefreshControl, SafeAreaView,
  Platform
} from 'react-native';
import { useStore } from '../store';
import { syncService } from '../services/sync';
import { format } from 'date-fns';
import { Outlet } from '../db/models';
import { OutletCard } from '../components/OutletCard';
import { SyncIndicator } from '../components/SyncIndicator';

export const DashboardScreen: React.FC = () => {
  const { 
    user, 
    outlets, 
    callPlanOutletIds, 
    lastSyncTime,
    setOfflineData 
  } = useStore();
  
  const [refreshing, setRefreshing] = useState(false);
  const [syncStatus, setSyncStatus] = useState({
    pendingOrders: 0,
    pendingVisits: 0,
    pendingPhotos: 0,
    isSyncing: false,
  });
  const [searchText, setSearchText] = useState('');

  useEffect(() => {
    loadSyncStatus();
    const interval = setInterval(loadSyncStatus, 10000);
    return () => clearInterval(interval);
  }, []);

  const loadSyncStatus = async () => {
    try {
      const status = await syncService.getSyncStatus();
      setSyncStatus(status);
    } catch (error) {
      console.error('Failed to load sync status:', error);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await syncService.syncAll();
      await loadSyncStatus();
    } catch (error) {
      Alert.alert('Sinkronisasi Gagal', 'Gagal menyinkronkan data. Coba lagi nanti.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = () => {
    Alert.alert(
      'Logout',
      'Yakin ingin keluar?',
      [
        { text: 'Batal', style: 'cancel' },
        { text: 'Ya', onPress: () => useStore.getState().logout() },
      ]
    );
  };

  // Filter outlets
  const filteredOutlets = outlets
    .filter(outlet => 
      outlet.name.toLowerCase().includes(searchText.toLowerCase()) ||
      outlet.code.toLowerCase().includes(searchText.toLowerCase())
    )
    .sort((a, b) => {
      // Call plan first
      if (a.isCallPlan && !b.isCallPlan) return -1;
      if (!a.isCallPlan && b.isCallPlan) return 1;
      return a.name.localeCompare(b.name);
    });

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.welcomeText}>Halo, {user?.name}</Text>
          <Text style={styles.infoText}>
            {user?.principalName} • {user?.territoryName}
          </Text>
        </View>
        <View style={styles.headerRight}>
          <SyncIndicator 
            pendingOrders={syncStatus.pendingOrders}
            pendingVisits={syncStatus.pendingVisits}
            isSyncing={syncStatus.isSyncing}
          />
          {__DEV__ && (
            <TouchableOpacity style={styles.debugButton} onPress={() => {
              // Navigate to error handling demo
              // This would need navigation prop
              console.log('Navigate to ErrorHandlingDemo');
            }}>
              <Text style={styles.debugButtonText}>🐛 Demo</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Text style={styles.logoutButtonText}>Keluar</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.statsContainer}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Call Plan Hari Ini</Text>
          <Text style={styles.statValue}>{outlets.filter(o => o.isCallPlan).length}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Total Outlet</Text>
          <Text style={styles.statValue}>{outlets.length}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Terakhir Sync</Text>
          <Text style={styles.statValue}>
            {lastSyncTime ? format(new Date(lastSyncTime), 'HH:mm') : 'Belum'}
          </Text>
        </View>
      </View>

      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder="Cari outlet..."
          value={searchText}
          onChangeText={setSearchText}
          placeholderTextColor="#999"
        />
      </View>

      <View style={styles.listContainer}>
        <FlatList
          data={filteredOutlets}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <OutletCard
              outlet={item}
              onPress={() => handleOutletPress(item)}
            />
          )}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>
                {searchText ? 'Tidak ada outlet yang cocok' : 'Belum ada outlet di wilayah Anda'}
              </Text>
            </View>
          }
          contentContainerStyle={styles.listContent}
        />
      </View>
    </SafeAreaView>
  );
};

// Need to import TextInput
import { TextInput } from 'react-native';

const handleOutletPress = (outlet: any) => {
  // Navigate to SelectOutletScreen or directly to InputOrderScreen
  // This will be handled by navigation
  console.log('Outlet pressed:', outlet.name);
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  headerLeft: {
    flex: 1,
  },
  welcomeText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
  },
  infoText: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logoutButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#fee',
    borderRadius: 6,
  },
  logoutButtonText: {
    color: '#c00',
    fontWeight: '600',
    fontSize: 12,
  },
  debugButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#f0f0f0',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  debugButtonText: {
    color: '#666',
    fontWeight: '600',
    fontSize: 12,
  },
  statsContainer: {
    flexDirection: 'row',
    padding: 16,
    gap: 12,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  statLabel: {
    fontSize: 11,
    color: '#999',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    color: '#007AFF',
    marginTop: 4,
  },
  searchContainer: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  searchInput: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#eee',
  },
  listContainer: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    paddingBottom: 100,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  emptyText: {
    fontSize: 16,
    color: '#999',
    textAlign: 'center',
  },
});