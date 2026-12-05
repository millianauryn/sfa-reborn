import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { AppState } from 'react-native';
import { useOfflineStore } from '../stores';
import { api } from '../utils/api';

interface OfflineContextType {
  isOnline: boolean;
  pendingSync: number;
  queueCount: number;
  lastSyncTime: number | null;
  triggerSync: () => Promise<void>;
  retryFailed: () => Promise<void>;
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
  } = useOfflineStore();
  const [probeDone, setProbeDone] = useState(false);

  // Simple connectivity probe on mount + when app returns to foreground
  const checkOnline = useCallback(async () => {
    try {
      // Health endpoint as connectivity probe (no auth needed)
      await fetch('https://www.google.com/generate_204', {
        method: 'HEAD',
        signal: AbortSignal.timeout?.(5000) ?? undefined,
      });
      setOnlineStatus(true);
    } catch {
      setOnlineStatus(false);
    } finally {
      setProbeDone(true);
    }
  }, [setOnlineStatus]);

  useEffect(() => {
    checkOnline();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkOnline();
    });
    return () => sub?.remove();
  }, [checkOnline]);

  const triggerSync = useCallback(async () => {
    try {
      await api.post('/sync/trigger');
      setLastSyncTime(Date.now());
    } catch (error) {
      throw error;
    }
  }, [setLastSyncTime]);

  const retryFailed = useCallback(async () => {
    try {
      await api.post('/sync/retry-failed');
    } catch (error) {
      throw error;
    }
  }, []);

  return (
    <OfflineContext.Provider
      value={{ isOnline, pendingSync, queueCount, lastSyncTime, triggerSync, retryFailed }}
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