// SFA Return — Auth utilities (scrypt + session token)
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'crypto';

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${derived.toString('hex')}`;
}

export function verifyPassword(password: string, encoded: string): boolean {
  const [saltHex, keyHex] = String(encoded || '').split(':');
  if (!saltHex || !keyHex) return false;
  const salt = Buffer.from(saltHex, 'hex');
  const key = Buffer.from(keyHex, 'hex');
  if (salt.length === 0 || key.length !== 64) return false;
  const derived = scryptSync(password, salt, 64);
  return key.length === derived.length && timingSafeEqual(key, derived);
}

export function createToken(): { token: string; tokenHash: string; expiresAt: string } {
  const token = randomBytes(32).toString('hex');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  return { token, tokenHash, expiresAt };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
