import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { api } from '../utils/api';
import { navigateToScreen } from './navigationRef';

// Push registration is best-effort everywhere: a token failure must never
// block login or any business flow. The in-app inbox remains the fallback.
const TOKEN_KEY = 'sfa_push_token';
let handlerSet = false;
let listenersInit = false;

function setupHandler(): void {
  if (handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function setupAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Umum',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
  });
}

async function postToken(token: string): Promise<void> {
  await AsyncStorage.setItem(TOKEN_KEY, token);
  await api.post('/devices/push-token', { token, platform: Platform.OS });
}

/** Ask permission (once granted by the user) and register this device's token. */
export async function registerPushToken(): Promise<string | null> {
  try {
    setupHandler();
    if (!Device.isDevice) return null;
    await setupAndroidChannel();

    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted' && existing.canAskAgain) {
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== 'granted') return null;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    // Expo token first: delivery uses the FCM credentials stored in EAS.
    // Fall back to the raw FCM token (backend sends FCM v1 directly) when
    // the Expo token cannot be minted.
    let token: string | null = null;
    try {
      token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    } catch {
      token = null;
    }
    if (!token) {
      token = (await Notifications.getDevicePushTokenAsync()).data;
    }
    if (!token) return null;
    await postToken(token);
    return token;
  } catch {
    return null;
  }
}

/** Remove this device's token server-side (call before logout completes). */
export async function unregisterPushToken(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (token) {
      await api.delete(`/devices/push-token?token=${encodeURIComponent(token)}`);
      await AsyncStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Best-effort: a stale token is cleaned server-side when FCM rejects it.
  }
}

/**
 * Handle notification taps: foreground taps navigate immediately; a tap that
 * cold-started the app is replayed from getLastNotificationResponseAsync.
 */
export function initPushNotificationListeners(): void {
  if (listenersInit) return;
  listenersInit = true;
  setupHandler();

  Notifications.addNotificationResponseReceivedListener((response) => {
    const screen = response.notification.request.content.data?.screen;
    if (typeof screen === 'string') navigateToScreen(screen);
  });

  Notifications.getLastNotificationResponseAsync()
    .then((response) => {
      const screen = response?.notification.request.content.data?.screen;
      if (typeof screen === 'string') navigateToScreen(screen);
    })
    .catch(() => { /* no pending notification */ });

  // FCM tokens can rotate; keep the server copy current.
  Notifications.addPushTokenListener(({ data }) => {
    void postToken(data).catch(() => { /* next login re-registers */ });
  });
}
