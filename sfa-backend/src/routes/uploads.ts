import { Elysia, t } from 'elysia';
import { mkdirSync } from 'fs';
import { eq, and, desc, asc, sql, inArray, count } from 'drizzle-orm';
import { db, schema, insertReturningId } from '../db';
import { hashPassword, verifyPassword, createToken, hashToken } from '../auth';
import { extractToken, getSessionUser, audit, hasRole, type Role } from '../session';
import { pushToUser } from '../push';
import {
  IS_PROD, DOC_MUTATION_ROLES, PAYMENT_METHODS, APPROVAL_ROLES, APPROVAL_TYPES, ADMIN_ROLES,
  unauthorized, forbidden, publicUser, fmtDurationMs, notify,
} from '../lib/context';
import { insertOrderLines, replaceOrderLines, computeOrderTotals, getDocument, documentOpenAmount } from '../lib/orders';
import { distanceMeters, OUTLET_RADIUS_M, recordLocationPoint, getNameMaps } from '../lib/geo';
import { buildSupervisorDigest, upsertRouteAssignment, generateDailyPlans } from '../lib/callplan';
import { MASTER_ENTITIES, sanitizeMasterValues } from '../lib/master';
import { recordSyncOp } from '../lib/sync';

export const uploadsRoutes = new Elysia()
  // ============ Uploads (visit photos) ============
  .post('/api/uploads', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);

    const file = (body as any)?.file as File | undefined;
    if (!file) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'file wajib' } };
    }
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'file harus gambar (jpg/png/webp)' } };
    }
    if (file.size > 5_000_000) {
      set.status = 413;
      return { error: { code: 'FILE_TOO_LARGE', message: 'Maksimal 5 MB' } };
    }
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const name = `${crypto.randomUUID()}.${ext}`;
    mkdirSync('./data/uploads', { recursive: true });
    await Bun.write(`./data/uploads/${name}`, file);
    await audit(user.id, 'upload.create', 'upload', name, null, { size: file.size, type: file.type });
    set.status = 201;
    return { url: `/api/uploads/${name}` };
  }, { body: t.Object({ file: t.File() }) })

  // Random UUID names are the access key; no auth so <img> works in the web app.
  .get('/api/uploads/:name', async ({ params, set }) => {
    const name = String(params.name);
    if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(name)) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'File not found' } };
    }
    const file = Bun.file(`./data/uploads/${name}`);
    if (!(await file.exists())) {
      set.status = 404;
      return { error: { code: 'NOT_FOUND', message: 'File not found' } };
    }
    return file;
  })
