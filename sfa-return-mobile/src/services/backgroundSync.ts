// Background sync: drains the offline queue when the OS wakes the app.
// Registered once per session in GeofenceGate.
import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import { drainQueue } from './offlineQueue';

export const BACKGROUND_SYNC_TASK = 'sfa-background-sync';

if (!TaskManager.isTaskDefined(BACKGROUND_SYNC_TASK)) {
  TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
    try {
      // Runs in the app process, so the in-memory auth token is available
      // while the app is backgrounded (not after a cold kill).
      const outcome = await drainQueue();
      return (outcome?.synced ?? 0) > 0
        ? BackgroundFetch.BackgroundFetchResult.NewData
        : BackgroundFetch.BackgroundFetchResult.NoData;
    } catch {
      return BackgroundFetch.BackgroundFetchResult.Failed;
    }
  });
}

export async function registerBackgroundSync(): Promise<boolean> {
  try {
    const status = await BackgroundFetch.getStatusAsync();
    if (status === BackgroundFetch.BackgroundFetchStatus.Denied) return false;
    if (await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK)) return true;
    await BackgroundFetch.registerTaskAsync(BACKGROUND_SYNC_TASK, {
      minimumInterval: 15 * 60, // seconds; the OS may run it less often
      stopOnTerminate: false,
      startOnBoot: true,
    });
    return true;
  } catch {
    return false;
  }
}

// Sync is manual now: remove the background registration if an older build
// installed it.
export async function disableBackgroundSync(): Promise<void> {
  try {
    if (await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK)) {
      await BackgroundFetch.unregisterTaskAsync(BACKGROUND_SYNC_TASK);
    }
  } catch { /* nothing registered */ }
}
