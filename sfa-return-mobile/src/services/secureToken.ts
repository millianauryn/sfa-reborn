// Token storage split: the auth token is a secret and lives in the platform
// secure store (expo-secure-store on device); only the non-secret user profile
// is kept in AsyncStorage. Legacy sessions kept both in one AsyncStorage JSON
// blob and are migrated (token moved, blob rewritten without it) on restore.
// The storage handles are injected so this module stays unit-testable.
import type { User } from '../stores';

export const AUTH_STORAGE_KEY = 'sfa_auth_session';
export const TOKEN_STORAGE_KEY = 'sfa_auth_token';

export interface KVStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface RestoredSession {
  user: User;
  token: string;
}

export interface LegacyParse {
  user: User | null;
  tokenToMigrate: string | null;
  legacyRewrite: string | null;
}

/** Parse the legacy {user, token} JSON safely; decide the one-time migration. */
export function parseLegacySession(raw: string | null, hasSecureToken: boolean): LegacyParse {
  if (!raw) return { user: null, tokenToMigrate: null, legacyRewrite: null };
  let parsed: { user?: User; token?: unknown };
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { user: null, tokenToMigrate: null, legacyRewrite: null };
  }
  const user = parsed.user ?? null;
  const legacyToken = typeof parsed.token === 'string' && parsed.token ? parsed.token : null;
  if (!legacyToken) return { user, tokenToMigrate: null, legacyRewrite: null };
  return {
    user,
    tokenToMigrate: hasSecureToken ? null : legacyToken,
    // Always strip the plaintext token, even when the secure copy already exists.
    legacyRewrite: JSON.stringify({ user }),
  };
}

export async function restoreSession(secure: KVStorage, legacy: KVStorage): Promise<RestoredSession | null> {
  const secureToken = await secure.getItem(TOKEN_STORAGE_KEY);
  const raw = await legacy.getItem(AUTH_STORAGE_KEY);
  const parsed = parseLegacySession(raw, secureToken != null);
  // Secure copy first: if the secure write fails, the legacy blob (the only
  // other copy of the token) must still be intact for the next attempt.
  if (parsed.tokenToMigrate) await secure.setItem(TOKEN_STORAGE_KEY, parsed.tokenToMigrate);
  if (parsed.legacyRewrite != null) await legacy.setItem(AUTH_STORAGE_KEY, parsed.legacyRewrite);
  const token = secureToken ?? parsed.tokenToMigrate;
  if (!token || !parsed.user) return null;
  return { user: parsed.user, token };
}

export async function saveSession(
  secure: KVStorage, legacy: KVStorage, user: User, token: string,
): Promise<void> {
  await secure.setItem(TOKEN_STORAGE_KEY, token);
  await legacy.setItem(AUTH_STORAGE_KEY, JSON.stringify({ user }));
}

export async function clearSession(secure: KVStorage, legacy: KVStorage): Promise<void> {
  await secure.removeItem(TOKEN_STORAGE_KEY);
  await legacy.removeItem(AUTH_STORAGE_KEY);
}
