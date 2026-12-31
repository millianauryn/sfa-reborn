// Mounts the automatic geofence stopwatch only when authenticated, and
// stops it on logout. The watcher runs app-wide (no start/stop buttons).
import React, { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useGeofenceStore } from './geofence';
import { startBackgroundTracking, stopBackgroundTracking } from './backgroundLocation';
import { registerBackgroundSync } from './backgroundSync';

export function GeofenceGate({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const isAuthenticated = user != null;
  const watching = useGeofenceStore((s) => s.watching);
  const fullDayAt = useGeofenceStore((s) => s.fullDayAt);
  const backToOfficeAt = useGeofenceStore((s) => s.backToOfficeAt);

  useEffect(() => {
    const { startWatching, stopWatching } = useGeofenceStore.getState();
    if (isAuthenticated && !watching) {
      startWatching();
    } else if (!isAuthenticated && watching) {
      stopWatching();
    }
  }, [isAuthenticated, watching]);

  // OS-level background tracking follows the session, not the screen, and
  // only inside the recording window: stops at Back to Office (End of Day
  // requires BTO first), not merely at End of Day.
  useEffect(() => {
    if (isAuthenticated && !fullDayAt && !backToOfficeAt) {
      startBackgroundTracking();
      // Auto-sync in background too: the queue drains without any manual tap.
      void registerBackgroundSync();
    } else {
      stopBackgroundTracking();
    }
  }, [isAuthenticated, fullDayAt, backToOfficeAt]);

  return <>{children}</>;
}
