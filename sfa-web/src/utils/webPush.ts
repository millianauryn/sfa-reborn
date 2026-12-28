import { api } from '../api';

// Web Push (VAPID): the browser holds a subscription, the server sends to it.
// Inert unless the browser supports it and the server has keys configured.
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export function webPushSupported(): boolean {
  return (
    typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window
  );
}

async function getRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/sw.js');
  return existing ?? navigator.serviceWorker.register('/sw.js');
}

/** Current subscription for this browser, or null when not subscribed. */
export async function getWebPushSubscription(): Promise<PushSubscription | null> {
  if (!webPushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  if (!reg) return null;
  return reg.pushManager.getSubscription();
}

/** Ask permission and subscribe. Throws with a user-facing message on failure. */
export async function subscribeWebPush(): Promise<void> {
  if (!webPushSupported()) throw new Error('Browser ini tidak mendukung notifikasi push.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Izin notifikasi ditolak di browser.');

  const { publicKey } = await api.get<{ publicKey: string | null }>('/api/push/vapid-public-key');
  if (!publicKey) throw new Error('Push belum dikonfigurasi di server (kunci VAPID kosong).');

  const reg = await getRegistration();
  const subscription = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
  });
  await api.post('/api/web-subscriptions', { subscription: subscription.toJSON() });
}

/** Unsubscribe this browser and remove the server copy. */
export async function unsubscribeWebPush(): Promise<void> {
  const subscription = await getWebPushSubscription();
  if (!subscription) return;
  await api.delete('/api/web-subscriptions', { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}
