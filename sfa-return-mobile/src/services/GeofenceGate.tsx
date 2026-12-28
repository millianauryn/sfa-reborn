// Mounts the automatic geofence stopwatch only when authenticated, and
// stops it on logout. The watcher runs app-wide (no start/stop buttons).
import React, { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useGeofenceStore } from './geofence';
import { startBackgroundTracking, stopBackgroundTracking } from './backgroundLocation';
import { registerBackgroundSync, disableBackgroundSync } from './backgroundSync';

export function GeofenceGate({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const isAuthenticated = user != null;
  const watching = useGeofenceStore((s) => s.watching);
  const fullDayAt = useGeofenceStore((s) => s.fullDayAt);

  useEffect(() => {
    const { startWatching, stopWatching } = useGeofenceStore.getState();
    if (isAuthenticated && !watching) {
      startWatching();
    } else if (!isAuthenticated && watching) {
      stopWatching();
    }
  }, [isAuthenticated, watching]);

  // OS-level background tracking follows the session, not the screen, and
  // only inside the work window: Absen Go until End of Day.
  useEffect(() => {
    if (isAuthenticated && !fullDayAt) {
      startBackgroundTracking();
      // Sync is manual only: make sure no background job stays registered.
      disableBackgroundSync();
    } else {
      stopBackgroundTracking();
    }
  }, [isAuthenticated, fullDayAt]);

  return <>{children}</>;
}
