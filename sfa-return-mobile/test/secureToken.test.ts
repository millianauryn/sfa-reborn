import { describe, expect, test } from 'bun:test';
import {
  AUTH_STORAGE_KEY,
  TOKEN_STORAGE_KEY,
  clearSession,
  restoreSession,
  saveSession,
  type KVStorage,
} from '../src/services/secureToken';

function memStorage(init: Record<string, string> = {}): KVStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(init));
  return {
    data,
    async getItem(k) { return data.get(k) ?? null; },
    async setItem(k, v) { data.set(k, v); },
    async removeItem(k) { data.delete(k); },
  };
}

const USER = { id: 1, username: 'super', role: 'admin' } as any;

describe('secureToken', () => {
  test('migrates a legacy plaintext token into the secure store and strips it', async () => {
    const legacy = memStorage({ [AUTH_STORAGE_KEY]: JSON.stringify({ user: USER, token: 'tok-old' }) });
    const secure = memStorage();
    const restored = await restoreSession(secure, legacy);
    expect(restored).toEqual({ user: USER, token: 'tok-old' });
    expect(secure.data.get(TOKEN_STORAGE_KEY)).toBe('tok-old');
    expect(legacy.data.get(AUTH_STORAGE_KEY)).not.toContain('tok-old');
    expect(JSON.parse(legacy.data.get(AUTH_STORAGE_KEY)!)).toEqual({ user: USER });
  });

  test('secure token wins over a stale legacy token', async () => {
    const legacy = memStorage({ [AUTH_STORAGE_KEY]: JSON.stringify({ user: USER, token: 'tok-stale' }) });
    const secure = memStorage({ [TOKEN_STORAGE_KEY]: 'tok-secure' });
    const restored = await restoreSession(secure, legacy);
    expect(restored).toEqual({ user: USER, token: 'tok-secure' });
    expect(legacy.data.get(AUTH_STORAGE_KEY)).not.toContain('tok-stale');
  });

  test('corrupt legacy JSON → null, no throw', async () => {
    const legacy = memStorage({ [AUTH_STORAGE_KEY]: '{not json' });
    const restored = await restoreSession(memStorage(), legacy);
    expect(restored).toBeNull();
  });

  test('no token anywhere → null', async () => {
    const legacy = memStorage({ [AUTH_STORAGE_KEY]: JSON.stringify({ user: USER }) });
    expect(await restoreSession(memStorage(), legacy)).toBeNull();
  });

  test('saveSession keeps the token out of the legacy blob', async () => {
    const legacy = memStorage();
    const secure = memStorage();
    await saveSession(secure, legacy, USER, 'tok-new');
    expect(secure.data.get(TOKEN_STORAGE_KEY)).toBe('tok-new');
    expect(legacy.data.get(AUTH_STORAGE_KEY)).not.toContain('tok-new');
  });

  test('a failing secure write leaves the legacy token intact', async () => {
    const legacy = memStorage({ [AUTH_STORAGE_KEY]: JSON.stringify({ user: USER, token: 'tok-old' }) });
    const secure = memStorage();
    secure.setItem = async () => { throw new Error('secure store unavailable'); };
    await expect(restoreSession(secure, legacy)).rejects.toThrow();
    // Token must be migrated before the legacy blob is stripped: otherwise a
    // failed secure write destroys the only copy.
    expect(legacy.data.get(AUTH_STORAGE_KEY)).toContain('tok-old');
  });

  test('clearSession removes both stores', async () => {
    const legacy = memStorage({ [AUTH_STORAGE_KEY]: JSON.stringify({ user: USER }) });
    const secure = memStorage({ [TOKEN_STORAGE_KEY]: 'tok' });
    await clearSession(secure, legacy);
    expect(secure.data.size).toBe(0);
    expect(legacy.data.size).toBe(0);
  });
});
