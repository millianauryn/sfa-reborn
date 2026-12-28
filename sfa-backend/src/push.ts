// Push dispatch: FCM HTTP v1 direct (Android tokens) + Expo Push (legacy
// ExponentPushToken) + Web Push/VAPID (browser).
// Best-effort like the inbox itself: a failed send never fails the caller,
// dead tokens/subscriptions are deleted when the provider rejects them.
import { eq } from 'drizzle-orm';
import { createRequire } from 'module';
import { createSign } from 'crypto';
import { readFileSync } from 'fs';
import { db, schema } from './db';

const requireFn = createRequire(import.meta.url);

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const isTest = process.env.NODE_ENV === 'test';

export interface PushData {
  screen?: string;
  [key: string]: unknown;
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

// ---------- FCM HTTP v1 (direct, service-account key on this server) ----------

function loadServiceAccount(): any | null {
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (raw) return JSON.parse(raw);
    const path = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || './data/firebase-service-account.json';
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

let fcmAccessToken: { token: string; expiresAt: number } | null = null;

async function getFcmAccessToken(sa: any): Promise<string> {
  if (fcmAccessToken && Date.now() < fcmAccessToken.expiresAt - 60_000) {
    return fcmAccessToken.token;
  }
  const now = Math.floor(Date.now() / 1000);
  const encode = (obj: unknown) => base64url(JSON.stringify(obj));
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`;
  const signed = createSign('RSA-SHA256').update(unsigned).sign(sa.private_key);
  const assertion = `${unsigned}.${base64url(signed)}`;

  const res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  const json: any = await res.json().catch(() => null);
  if (!res.ok || !json?.access_token) {
    throw new Error(`FCM token exchange failed (${res.status})`);
  }
  fcmAccessToken = {
    token: json.access_token,
    expiresAt: Date.now() + Number(json.expires_in ?? 3600) * 1000,
  };
  return fcmAccessToken.token;
}

async function sendFcmTokens(tokens: string[], title: string, body: string | undefined, data: PushData): Promise<void> {
  const sa = loadServiceAccount();
  if (!sa?.project_id || !sa?.client_email || !sa?.private_key) return;
  const accessToken = await getFcmAccessToken(sa);
  const stringData = Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, String(v ?? '')]),
  );
  for (const token of tokens) {
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            notification: { title, body: body ?? '' },
            data: stringData,
            android: { priority: 'high', notification: { channel_id: 'default' } },
          },
        }),
      },
    );
    if (!res.ok) {
      const json: any = await res.json().catch(() => null);
      if (json?.error?.status === 'UNREGISTERED') {
        await db.delete(schema.deviceTokens).where(eq(schema.deviceTokens.token, token));
      }
    }
  }
}

// ---------- Expo Push (tokens minted before the direct-FCM switch) ----------

async function sendExpoTokens(tokens: string[], title: string, body: string | undefined, data: PushData): Promise<void> {
  const messages = tokens.map((token) => ({
    to: token,
    title,
    body: body ?? '',
    data,
    sound: 'default',
    channelId: 'default',
    priority: 'high',
  }));

  // Expo accepts at most 100 messages per request.
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const accessToken = process.env.EXPO_ACCESS_TOKEN;
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(chunk),
    });
    const json: any = await res.json().catch(() => null);
    const tickets: any[] = Array.isArray(json?.data) ? json.data : [];
    // Tickets line up 1:1 with messages; drop tokens the device no longer has.
    for (let j = 0; j < tickets.length; j++) {
      const target = chunk[j]?.to;
      if (target && tickets[j]?.status === 'error' && tickets[j]?.details?.error === 'DeviceNotRegistered') {
        await db.delete(schema.deviceTokens).where(eq(schema.deviceTokens.token, target));
      }
    }
  }
}

async function sendMobilePush(userId: number, title: string, body: string | undefined, data: PushData): Promise<void> {
  if (isTest) return;
  const rows = await db.select().from(schema.deviceTokens)
    .where(eq(schema.deviceTokens.userId, userId));
  if (rows.length === 0) return;
  const tokens: string[] = rows.map((r: any) => r.token as string);
  const expoTokens = tokens.filter((t) => t.startsWith('ExponentPushToken['));
  const fcmTokens = tokens.filter((t) => !t.startsWith('ExponentPushToken['));
  if (expoTokens.length > 0) await sendExpoTokens(expoTokens, title, body, data);
  if (fcmTokens.length > 0) await sendFcmTokens(fcmTokens, title, body, data);
}

// ---------- Web Push (VAPID) ----------

let webpushLib: any = null;
async function sendWebPush(userId: number, title: string, body: string | undefined, data: PushData): Promise<void> {
  if (isTest) return;
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY;
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY;
  if (!publicKey || !privateKey) return;

  webpushLib ??= requireFn('web-push');
  webpushLib.setVapidDetails(
    process.env.WEB_PUSH_SUBJECT || 'mailto:admin@localhost',
    publicKey,
    privateKey,
  );

  const subs = await db.select().from(schema.webSubscriptions)
    .where(eq(schema.webSubscriptions.userId, userId));
  const payload = JSON.stringify({ title, body: body ?? '', data, url: '/' });
  for (const sub of subs) {
    try {
      await webpushLib.sendNotification(
        { endpoint: sub.endpoint, keys: JSON.parse(sub.keys) },
        payload,
      );
    } catch (e: any) {
      // 404/410: subscription is gone (browser cleared it) — stop retrying it.
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await db.delete(schema.webSubscriptions).where(eq(schema.webSubscriptions.endpoint, sub.endpoint));
      }
    }
  }
}

/** Send to every registered device/browser of this user. Never throws. */
export async function pushToUser(
  userId: number,
  title: string,
  body?: string,
  data: PushData = {},
): Promise<void> {
  try { await sendMobilePush(userId, title, body, data); } catch { /* best-effort */ }
  try { await sendWebPush(userId, title, body, data); } catch { /* best-effort */ }
}
