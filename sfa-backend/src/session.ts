// SFA Return — Session helpers: token extraction, validation (with expiry), audit
import { eq } from 'drizzle-orm';
import { db, schema } from './db';
import { hashToken } from './auth';

export type Role = 'superadmin' | 'admin' | 'supervisor' | 'direksi' | 'sales' | 'officer' | 'observer';

export interface SessionUser {
  id: number;
  username: string;
  role: Role;
  salesCode: string | null;
  positionId: number | null;
  active: boolean;
}

/** Extract the session token from the session_token cookie or Authorization: Bearer header. */
export function extractToken(request: Request): string | null {
  const cookieHeader = request.headers.get('cookie') || '';
  const tokenMatch = cookieHeader.match(/session_token=([^;]+)/);
  const bearer = request.headers.get('authorization')?.split(' ')[1];
  return tokenMatch?.[1] || bearer || null;
}

/**
 * Validate the request's session token.
 * Returns the owning user when the session exists, is unexpired, and the user is active.
 * Expired sessions are deleted on sight.
 * Async: works on both the sqlite (sync driver, awaited transparently) and
 * mariadb (async driver) paths.
 */
export async function getSessionUser(request: Request): Promise<SessionUser | null> {
  const token = extractToken(request);
  if (!token) return null;

  const tokenHash = hashToken(token);
  const sessions = await db.select().from(schema.sessions)
    .where(eq(schema.sessions.tokenHash, tokenHash)).limit(1);
  const session = sessions[0];
  if (!session) return null;

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await db.delete(schema.sessions).where(eq(schema.sessions.id, session.id)).run();
    return null;
  }

  const users = await db.select().from(schema.users)
    .where(eq(schema.users.id, session.userId)).limit(1);
  const user = users[0];
  if (!user || !user.active) return null;

  return {
    id: user.id,
    username: user.username,
    role: user.role,
    salesCode: user.salesCode,
    positionId: user.positionId,
    active: user.active,
  };
}

/** Write an audit log row. oldValue/newValue are JSON-serialized when provided. */
export async function audit(
  actorId: number,
  action: string,
  entityType: string,
  entityId: string | number,
  oldValue?: unknown,
  newValue?: unknown,
): Promise<void> {
  await db.insert(schema.auditLogs).values({
    actorId,
    action,
    entityType,
    entityId: String(entityId),
    oldValue: oldValue === undefined ? null : JSON.stringify(oldValue),
    newValue: newValue === undefined ? null : JSON.stringify(newValue),
  }).run();
}

/** Role guard: true when the user's role is in the allowed list. */
export function hasRole(user: SessionUser, allowed: Role[]): boolean {
  return allowed.includes(user.role);
}
