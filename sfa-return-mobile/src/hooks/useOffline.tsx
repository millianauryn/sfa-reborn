import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useOfflineStore } from '../stores';
import { drainQueue, loadQueue, type SyncOutcome, type StoredSyncRecord } from '../services/offlineQueue';

interface OfflineContextType {
  isOnline: boolean;
  pendingSync: number;
  queueCount: number;
  queueLabels: string[];
  lastSyncTime: number | null;
  lastSyncRecord: StoredSyncRecord | null;
  triggerSync: () => Promise<SyncOutcome | null>;
  retryFailed: () => Promise<SyncOutcome | null>;
  refreshQueue: () => Promise<void>;
}

const OfflineContext = createContext<OfflineContextType | null>(null);

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const {
    isOnline,
    pendingSync,
    queueCount,
    lastSyncTime,
    setLastSyncTime,
    setOnlineStatus,
    setQueueCount,
    setPendingSync,
  } = useOfflineStore();
  const [queueLabels, setQueueLabels] = useState<string[]>([]);
  const [lastSyncRecord, setLastSyncRecord] = useState<StoredSyncRecord | null>(null);

  // Queue length + labels straight from storage.
  const refreshQueue = useCallback(async () => {
    const queue = await loadQueue();
    setQueueCount(queue.length);
    setPendingSync(queue.length);
    setQueueLabels(queue.map((op) => op.label));
    return;
  }, [setQueueCount, setPendingSync]);

  // Connectivity via NetInfo (event-driven, no fetch probe needed).
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      setOnlineStatus(state.isConnected === true && state.isInternetReachable !== false);
    });
    NetInfo.fetch().then((state) => {
      setOnlineStatus(state.isConnected === true && state.isInternetReachable !== false);
    });
    refreshQueue();
    return () => unsubscribe();
  }, [setOnlineStatus, refreshQueue]);

  // Re-check when returning to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshQueue();
    });
    return () => sub?.remove();
  }, [refreshQueue]);

  const sync = useCallback(async (): Promise<SyncOutcome | null> => {
    const outcome = await drainQueue();
    await refreshQueue();
    if (outcome) setLastSyncTime(outcome.time);
    setLastSyncRecord({ time: outcome?.time ?? Date.now(), outcome: outcome as SyncOutcome });
    return outcome;
  }, [refreshQueue, setLastSyncTime]);

  const triggerSync = useCallback(async () => {
    if (!isOnline) throw new Error('Tidak ada koneksi internet');
    return sync();
  }, [isOnline, sync]);

  const retryFailed = useCallback(async () => {
    if (!isOnline) throw new Error('Tidak ada koneksi internet');
    return sync();
  }, [isOnline, sync]);

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        pendingSync,
        queueCount,
        queueLabels,
        lastSyncTime,
        lastSyncRecord,
        triggerSync,
        retryFailed,
        refreshQueue,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  const context = useContext(OfflineContext);
  if (!context) {
    throw new Error('useOffline must be used within an OfflineProvider');
  }
  return context;
}

export function useSync() {
  const { triggerSync, retryFailed, ...rest } = useOffline();
  return { ...rest, triggerSync, retryFailed };
}
