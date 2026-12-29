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

export const seedRoutes = new Elysia()
  // ============ Seed ============
  .post('/api/seed', async ({ set, request }) => {
    // In production, seed requires a superadmin session — except on a fresh
    // install (empty users table), where the first superadmin is bootstrapped
    // from SUPERADMIN_PASSWORD. Once any user exists, the exception closes.
    if (IS_PROD) {
      const user = await getSessionUser(request);
      if (!user) {
        const existingUsers = await db.select().from(schema.users).limit(1);
        if (existingUsers.length > 0) return unauthorized(set);
      } else if (!hasRole(user, ADMIN_ROLES)) {
        return forbidden(set);
      }
    }

    const existing = await db.select().from(schema.users).limit(1);
    if (existing.length > 0) {
      set.status = 409;
      return { error: { code: 'CONFLICT', message: 'Database already seeded' } };
    }

    const password = process.env.SUPERADMIN_PASSWORD || (IS_PROD ? null : 'super123');
    if (!password) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'SUPERADMIN_PASSWORD env var is required' } };
    }

    await db.insert(schema.users).values({
      username: 'super',
      passwordHash: hashPassword(password),
      role: 'superadmin',
      active: true,
    });

    await db.insert(schema.documentFormats).values({ name: 'Default', version: '1', active: 1 });
    await db.insert(schema.documentFormats).values({ name: 'Sales', version: '1', active: 1 });
    await db.insert(schema.documentFormats).values({ name: 'SPV', version: '1', active: 1 });

    await db.insert(schema.divisions).values({ name: 'General Trade', code: 'GT', isActive: 1 });
    await db.insert(schema.divisions).values({ name: 'Modern Trade', code: 'MT', isActive: 1 });
    await db.insert(schema.regions).values({ name: 'Kalimantan Selatan', isActive: 1 });
    await db.insert(schema.branches).values({
      name: 'Cabang Banjarmasin', code: 'BJM01', city: 'Banjarmasin', regionId: 1,
      latitude: -3.3186, longitude: 114.5944, isActive: 1,
    });
    await db.insert(schema.principals).values({ name: 'PT Sinar FMCG', code: 'SF', divisionId: 1, isActive: 1 });
    await db.insert(schema.brands).values({
      principalId: 1, name: 'Brand A',
      priceKarton: 85000, priceBox: 32000, pricePcs: 4000,
      promo: 'Discount Gaji 5% s.d. 15 Des',
      isActive: 1,
    });
    await db.insert(schema.brands).values({
      principalId: 1, name: 'Brand B',
      priceKarton: 72000, priceBox: 27000, pricePcs: 3500,
      promo: null,
      isActive: 1,
    });

    // Fixed outlet locations (visit-map anchors around Cabang Banjarmasin)
    await db.insert(schema.outlets).values({ name: 'Toko Sumber Rejeki', ownerName: 'H. Rahmat', phone: '0812-3456-7890', address: 'Jl. Ahmad Yani KM 4.5', city: 'Banjarmasin', branchId: 1, creditLimit: 20_000_000, latitude: -3.3162, longitude: 114.5918 });
    await db.insert(schema.outlets).values({ name: 'Minimarket Berkah Jaya', ownerName: 'Ibu Siti', phone: '0813-1111-2222', address: 'Jl. Lambung Mangkurat', city: 'Banjarmasin', branchId: 1, creditLimit: 15_000_000, latitude: -3.3220, longitude: 114.5860 });
    await db.insert(schema.outlets).values({ name: 'Warung Sinar Martapura', ownerName: 'Pak Darto', phone: '0852-9999-8888', address: 'Jl. Veteran', city: 'Martapura', branchId: 1, creditLimit: 8_000_000, latitude: -3.3290, longitude: 114.8500 });

    await db.insert(schema.positions).values({ name: 'BUDI', positionType: 'BM', branchId: 1, active: 1 });
    await db.insert(schema.positions).values({ name: 'BUDO', positionType: 'SPV', parentPositionId: 1, branchId: 1, active: 1 });
    await db.insert(schema.positions).values({ name: 'SARI', positionType: 'SALES', parentPositionId: 2, branchId: 1, active: 1 });

    await audit(0, 'db.seed', 'system', 'seed');
    return { success: true, message: 'Seed complete' };
  });
