// Shared route context: role policy, auth response helpers, notifications.
// Pure wiring shared by every route module; no business logic lives here.
import { eq } from 'drizzle-orm';
import { db, schema } from '../db';
import type { Role } from '../session';
import { pushToUser } from '../push';

export const IS_PROD = process.env.NODE_ENV === 'production';

// Role policy:
//   superadmin / admin → full management (master data CRUD, user accounts, documents)
//   supervisor        → document mutations + mobile sync (web read/edit on docs)
//   sales             → mobile-app user: sync documents + GPS check-ins
//   officer (legacy)  → same as supervisor
//   direksi / observer → read-only
export const DOC_MUTATION_ROLES: Role[] = ['superadmin', 'admin', 'supervisor', 'sales', 'officer'];
// Methods a collection can be recorded with. Mirrors the ESKA payment types.
export const PAYMENT_METHODS = ['Tunai', 'Transfer', 'Cheq', 'Giro', 'QRIS'];
export const APPROVAL_ROLES: Role[] = ['superadmin', 'admin', 'supervisor', 'direksi'];
export const APPROVAL_TYPES = ['outlet', 'attendance', 'deposit'];
export const ADMIN_ROLES: Role[] = ['superadmin', 'admin'];

export function unauthorized(set: { status?: number | string | undefined }) {
  set.status = 401;
  return { error: { code: 'AUTH_INVALID', message: 'Authentication required' } };
}

export function forbidden(set: { status?: number | string | undefined }) {
  set.status = 403;
  return { error: { code: 'FORBIDDEN', message: 'Insufficient role' } };
}

export async function publicUser(user: typeof schema.users.$inferSelect) {
  const branches = await db.select().from(schema.userBranches)
    .where(eq(schema.userBranches.userId, user.id));
  return {
    id: user.id,
    username: user.username,
    fullName: (user as any).fullName ?? null,
    role: user.role,
    salesCode: user.salesCode,
    deviceId: user.deviceId ?? null,
    positionId: user.positionId,
    branchIds: branches.map((b: any) => b.branchId),
  };
}

export function fmtDurationMs(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} menit`;
  return `${Math.floor(minutes / 60)}j ${minutes % 60}m`;
}

// In-app inbox row. Fire-and-forget on purpose: a notification must never
// fail the business action that triggered it.
export async function notify(userId: number, type: string, title: string, body?: string, screen = 'Inbox'): Promise<void> {
  try {
    await db.insert(schema.notifications).values({ userId, type, title, body: body ?? null });
    // Push is only the doorbell; the inbox row above is the durable copy.
    void pushToUser(userId, title, body, { screen, type });
  } catch { /* inbox is best-effort */ }
}
