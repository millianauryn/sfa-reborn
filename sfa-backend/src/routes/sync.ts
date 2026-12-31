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
import { insertOrderLines, replaceOrderLines, computeOrderTotals, resolveLinePrices, effectiveTaxRate, periodAllowedForSales, withDocumentPaymentLock, getDocument, documentOpenAmount } from '../lib/orders';
import { distanceMeters, OUTLET_RADIUS_M, recordLocationPoint, getNameMaps } from '../lib/geo';
import { buildSupervisorDigest, upsertRouteAssignment, generateDailyPlans, isOutletOnRoute } from '../lib/callplan';
import { MASTER_ENTITIES, sanitizeMasterValues } from '../lib/master';
import { recordSyncOp } from '../lib/sync';

export const syncRoutes = new Elysia()
  // ============ Sync Queue (mobile offline) ============
  .post('/api/sync/batch', async ({ body, set, request }) => {
    const user = await getSessionUser(request);
    if (!user) return unauthorized(set);
    if (!hasRole(user, DOC_MUTATION_ROLES)) return forbidden(set);

    const input = body as { deviceId?: string; operations?: Array<Record<string, any>> };
    const operations = input.operations;
    if (!Array.isArray(operations) || operations.length === 0) {
      set.status = 422;
      return { error: { code: 'VALIDATION_ERROR', message: 'operations array required' } };
    }

    const deviceId = String(input.deviceId || 'unknown-device');

    const results: Array<Record<string, unknown>> = [];
    for (const op of operations) {
      const base = { id: op.id, entity: op.entity, operation: op.operation };
      try {
        // Idempotency: a replay of an already-synced op id is answered from the
        // recorded result instead of running the write again (network retries
        // after a committed insert must not double-pay or double-create).
        // shortcut: the replay key is global (unique index on op_id); a
        // colliding id from another device returns that device's serverId.
        // Scope by device_id if client ids ever stop being random.
        // shortcut: the key is recorded after the insert, not in the same
        // transaction; a crash between insert and record can still double-apply.
        // Wrap both in a transaction if this ever matters.
        if (op.id) {
          const prior = await db.select().from(schema.syncQueue)
            .where(and(eq(schema.syncQueue.opId, String(op.id)), eq(schema.syncQueue.status, 'synced')))
            .limit(1);
          if (prior.length > 0) {
            results.push({
              ...base, status: 'synced',
              serverId: prior[0].serverId ?? undefined,
              skipped: true,
            });
            continue;
          }
        }
        if (op.entity === 'document' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!p.period || !p.formatId) throw new Error('payload.period dan payload.formatId wajib');
          // Sales may only order at outlets on their own route.
          if (user.role === 'sales' && p.outletId != null
            && !(await isOutletOnRoute(user.username, Number(p.outletId)))) {
            throw new Error('Outlet bukan rute Anda dan tidak bisa diorder');
          }

          if (user.role === 'sales' && !periodAllowedForSales(p.period)) {
            await recordSyncOp(deviceId, user.id, 'create', 'document', op.payload, 'failed', op.id ? String(op.id) : undefined);
            results.push({ ...base, status: 'conflict', error: 'PERIOD_DILARANG: periode order harus bulan berjalan' });
            continue;
          }
          const lineInput = await resolveLinePrices(Array.isArray(p.orderLines) ? p.orderLines : [], user.role === 'sales');
          const totals = lineInput.length ? computeOrderTotals(lineInput, p.discountTotal, effectiveTaxRate(user, p.taxRate)) : null;
          if (totals?.exceedsSubtotal) throw new Error('Diskon melebihi subtotal order');

          const docId = await insertReturningId(schema.incentiveDocuments, {
            ownerId: user.id,
            formatId: p.formatId,
            divisionId: p.divisionId ?? null,
            salesman: user.role === 'sales' ? user.username : (p.salesman ?? null),
            product: p.product ?? null,
            period: p.period,
            periodEnd: p.periodEnd ?? null,
            docKind: p.docKind || 'sales',
            nonPjp: p.nonPjp ? 1 : 0,
            positionId: p.positionId ?? null,
            outletId: p.outletId != null ? Number(p.outletId) : null,
            status: 'Final',
            wilayah: p.wilayah ?? null,
            subtotal: totals?.subtotal ?? null,
            discountTotal: totals?.discountTotal ?? null,
            taxRate: totals?.taxRate ?? null,
            taxTotal: totals?.taxTotal ?? null,
            grandTotal: totals?.grandTotal ?? null,
            photoUrl: p.photoUrl ?? null,
            kwitansi: p.kwitansi ? JSON.stringify(p.kwitansi) : null,
            divisi: p.divisi ?? null,
          });

          await insertOrderLines(docId, lineInput, user.role === 'sales');

          // GPS captured with the document feeds the live map.
          // Attribution comes from the session — payload salesman is advisory only.
          if (p.gps && typeof p.gps.latitude === 'number' && typeof p.gps.longitude === 'number') {
            await recordLocationPoint(p.gps, {
              salesman: user.username,
              positionId: user.positionId ?? null,
              outletId: p.outletId ?? null,
              source: 'order',
              label: `DOC-${docId}`,
            });
          }

          await recordSyncOp(deviceId, user.id, 'create', 'document', op.payload, 'synced', op.id ? String(op.id) : undefined, docId);

          // Offline-origin order: confirm it landed in the database, and if
          // the outlet is today's visited PJP plan, report EC progress.
          {
            let title = 'Order tersimpan di server';
            let body = `DOC-${docId} tersimpan`;
            if (p.outletId != null) {
              const todayStr = new Date().toISOString().slice(0, 10);
              const plans = await db.select().from(schema.callPlans)
                .where(and(
                  eq(schema.callPlans.salesman, user.username),
                  eq(schema.callPlans.planDate, todayStr),
                  eq(schema.callPlans.isPjp, 1),
                ));
              const visitedPjp = plans.filter((pl: any) => pl.status === 'visited');
              if (visitedPjp.some((pl: any) => pl.outletId === Number(p.outletId))) {
                const myDocs = await db.select().from(schema.incentiveDocuments)
                  .where(eq(schema.incentiveDocuments.salesman, user.username));
                const ecOutlets = new Set(
                  visitedPjp
                    .filter((pl: any) => myDocs.some((d: any) => d.outletId === pl.outletId && (d.grandTotal ?? 0) > 0 && String(d.createdAt ?? '').startsWith(todayStr)))
                    .map((pl: any) => pl.outletId),
                );
                title = `Effective Call ${ecOutlets.size}/${plans.length} PJP`;
              }
            }
            await notify(user.id, 'order', title, body, 'Orders');
          }
          results.push({ ...base, status: 'synced', serverId: docId });
        } else if (op.entity === 'document' && op.operation === 'update') {
          const p = op.payload ?? {};
          const docId = Number(p.id);
          const doc = await getDocument(docId);
          if (!doc) throw new Error(`Document ${docId} not found`);
          if (user.role === 'sales' && doc.salesman !== user.username && doc.ownerId !== user.id) {
            await recordSyncOp(deviceId, user.id, 'update', 'document', op.payload, 'failed', op.id ? String(op.id) : undefined);
            results.push({ ...base, status: 'conflict', error: 'FORBIDDEN: dokumen milik salesman lain' });
            continue;
          }
          const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
          for (const field of ['salesman', 'product', 'period', 'periodEnd', 'wilayah', 'divisi'] as const) {
            if (p[field] === undefined) continue;
            if (user.role === 'sales' && (field === 'salesman' || field === 'period' || field === 'periodEnd')) continue;
            updates[field] = p[field];
          }
          if (p.nonPjp !== undefined) updates.nonPjp = p.nonPjp ? 1 : 0;
          if (p.photoUrl !== undefined) updates.photoUrl = p.photoUrl;
          if (p.kwitansi !== undefined) updates.kwitansi = JSON.stringify(p.kwitansi);
          if (p.orderLines !== undefined || p.discountTotal !== undefined || p.taxRate !== undefined) {
            const rawLines = Array.isArray(p.orderLines) ? p.orderLines
              : await db.select().from(schema.orderLines).where(eq(schema.orderLines.documentId, docId));
            const lines = await resolveLinePrices(rawLines, user.role === 'sales');
            if (lines.length > 0) {
              const totals = computeOrderTotals(lines as any[], p.discountTotal ?? doc.discountTotal, effectiveTaxRate(user, p.taxRate ?? doc.taxRate));
              if (totals.exceedsSubtotal) throw new Error('Diskon melebihi subtotal order');
              updates.subtotal = totals.subtotal;
              updates.discountTotal = totals.discountTotal;
              updates.taxRate = totals.taxRate;
              updates.taxTotal = totals.taxTotal;
              updates.grandTotal = totals.grandTotal;
            }
          }
          await db.update(schema.incentiveDocuments).set(updates)
            .where(eq(schema.incentiveDocuments.id, docId));
          await replaceOrderLines(docId, p.orderLines, user.role === 'sales');

          await recordSyncOp(deviceId, user.id, 'update', 'document', op.payload, 'synced', op.id ? String(op.id) : undefined, docId);
          results.push({ ...base, status: 'synced', serverId: docId });
        } else if (op.entity === 'outlet' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!p.name || typeof p.latitude !== 'number' || typeof p.longitude !== 'number') {
            throw new Error('payload.name, payload.latitude, payload.longitude wajib');
          }
          const outletId = await insertReturningId(schema.outlets, {
            name: String(p.name).trim(),
            ownerName: p.ownerName ?? null,
            phone: p.phone ?? null,
            address: p.address ?? null,
            city: p.city ?? null,
            branchId: p.branchId != null ? Number(p.branchId) : null,
            creditLimit: p.creditLimit ?? null,
            latitude: p.latitude,
            longitude: p.longitude,
            isActive: 1,
          });
          await audit(user.id, 'outlet.create', 'outlet', outletId, null, { name: p.name });
          await recordSyncOp(deviceId, user.id, 'create', 'outlet', op.payload, 'synced', op.id ? String(op.id) : undefined, outletId);
          results.push({ ...base, status: 'synced', serverId: outletId });
        } else if (op.entity === 'payment' && op.operation === 'create') {
          const p = op.payload ?? {};
          const amount = Number(p.amount);
          if (p.outletId == null || !Number.isFinite(amount) || amount <= 0) {
            throw new Error('payload.outletId dan payload.amount (> 0) wajib');
          }
          if (p.method != null && !PAYMENT_METHODS.includes(p.method)) {
            throw new Error(`payload.method harus salah satu: ${PAYMENT_METHODS.join(', ')}`);
          }
          const tendersJson = Array.isArray(p.tenders) && p.tenders.length
            ? JSON.stringify(p.tenders.map((t: any) => ({
                method: String(t?.method ?? ''),
                amount: Number(t?.amount ?? 0),
                reference: t?.reference ?? null,
              })))
            : null;
          // Open check + insert serialized per document (mutex): concurrent
          // payments (REST + sync) cannot both pass against one invoice.
          const insertPayment = async (): Promise<number | 'EXCEEDS'> => {
            if (p.documentId != null) {
              const open = await documentOpenAmount(Number(p.documentId));
              if (open != null && amount > open) return 'EXCEEDS';
            }
            return insertReturningId(schema.payments, {
              outletId: Number(p.outletId),
              documentId: p.documentId != null ? Number(p.documentId) : null,
              amount,
              method: tendersJson && p.tenders.length > 1 ? 'Multi' : (p.method ?? null),
              tenders: tendersJson,
              reference: p.reference ?? null,
              dueDate: p.dueDate ?? null,
              materai: p.materai != null ? Number(p.materai) : null,
              proofUrl: p.proofUrl ?? null,
              note: p.note ?? null,
              createdById: user.id,
            });
          };
          const paymentId = p.documentId != null
            ? await withDocumentPaymentLock(Number(p.documentId), insertPayment)
            : await insertPayment();
          if (paymentId === 'EXCEEDS') {
            const open = await documentOpenAmount(Number(p.documentId));
            // Conflict, not failure: retrying the same payload can never succeed.
            await recordSyncOp(deviceId, user.id, 'create', 'payment', op.payload, 'failed');
            results.push({ ...base, status: 'conflict', error: `amount melebihi sisa tagihan (${open})` });
            continue;
          }
          await audit(user.id, 'payment.create', 'payment', paymentId, null, {
            outletId: p.outletId, amount,
          });
          await recordSyncOp(deviceId, user.id, 'create', 'payment', op.payload, 'synced', op.id ? String(op.id) : undefined, paymentId);
          results.push({ ...base, status: 'synced', serverId: paymentId });
        } else if (op.entity === 'checkin' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (typeof p.latitude !== 'number' || typeof p.longitude !== 'number') {
            throw new Error('payload.latitude dan payload.longitude wajib (angka)');
          }
          // Recording-window backstop for devices recording outside
          // Start Visit → Back to Office (pre-window builds): refusal is a
          // conflict (permanent — retrying the same point can never help).
          // Manual outlet check-ins (outletId set) open the window
          // themselves, so they skip the session check but not day-close.
          const clientAt = typeof p.at === 'number' && Number.isFinite(p.at) && p.at > 0 ? p.at : null;
          const refMs = clientAt ?? Date.now();
          const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
          // Device-local date can be a day ahead of UTC (WITA): accept both.
          const localDates = [utcDay(refMs), utcDay(refMs + 86_400_000)];
          const rejectWindow = async (reason: string) => {
            await recordSyncOp(deviceId, user.id, 'create', 'checkin', op.payload, 'failed', op.id ? String(op.id) : undefined);
            results.push({ ...base, status: 'conflict', error: reason });
          };
          const closedDays = (await db.select().from(schema.syncQueue)
            .where(and(eq(schema.syncQueue.userId, user.id), eq(schema.syncQueue.entity, 'day_close'), eq(schema.syncQueue.status, 'synced'))))
            .map((r: any) => { try { return String(JSON.parse(r.payload)?.date ?? ''); } catch { return ''; } });
          if (localDates.some((d) => closedDays.includes(d))) {
            await rejectWindow('DAY_CLOSED: hari sudah ditutup');
            continue;
          }
          if (clientAt != null && p.outletId == null) {
            const daySessions = await db.select().from(schema.timeSessions)
              .where(and(eq(schema.timeSessions.salesman, user.username), inArray(schema.timeSessions.sessionDate, localDates)));
            if (daySessions.length > 0) {
              const firstStart = Math.min(...daySessions.map((s: any) => Number(s.startedAt)));
              if (clientAt < firstStart - 300_000) {
                await rejectWindow('BEFORE_START_VISIT: sebelum Start Visit');
                continue;
              }
            }
          }
          await recordLocationPoint(
            { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy ?? null },
            {
              salesman: user.username,
              positionId: user.positionId ?? null,
              outletId: p.outletId ?? null,
              source: 'checkin',
              label: p.label ?? 'Check-in GPS',
              at: clientAt,
            },
          );
          await recordSyncOp(deviceId, user.id, 'create', 'checkin', op.payload, 'synced', op.id ? String(op.id) : undefined);
          results.push({ ...base, status: 'synced' });
        } else if (op.entity === 'time_session' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!p.id || !p.type || typeof p.startedAt !== 'number' || typeof p.durationMs !== 'number') {
            throw new Error('payload.id, payload.type, payload.startedAt, payload.durationMs wajib');
          }
          const sessionDate = String(p.date || new Date(Number(p.startedAt)).toISOString().slice(0, 10));
          const row = {
            userId: user.id,
            salesman: user.username,
            type: String(p.type),
            outletId: p.outletId != null ? Number(p.outletId) : null,
            outletName: p.outletName ?? null,
            sessionDate,
            startedAt: Number(p.startedAt),
            endedAt: p.endedAt != null ? Number(p.endedAt) : null,
            durationMs: Math.max(0, Math.round(Number(p.durationMs))),
          };
          // Upsert by client id: replays (app restarts re-queue unsynced rows) are harmless.
          const existing = await db.select().from(schema.timeSessions)
            .where(eq(schema.timeSessions.id, String(p.id))).limit(1);
          if (existing.length > 0) {
            await db.update(schema.timeSessions)
              .set({ endedAt: row.endedAt, durationMs: row.durationMs })
              .where(eq(schema.timeSessions.id, String(p.id)));
          } else {
            await db.insert(schema.timeSessions).values({ id: String(p.id), ...row });
          }
          // Notify when a segment closes (new closed row, or an open row
          // being ended by this replay) — never twice for the same segment.
          const justClosed = row.endedAt != null && (!existing[0] || existing[0].endedAt == null);
          if (justClosed) {
            if (row.type === 'visit') {
              await notify(user.id, 'visit', 'Kunjungan selesai', `${row.outletName ?? 'Outlet'} • ${fmtDurationMs(row.durationMs)}`, 'ActivityProgress');
            } else if (row.type === 'travel' && row.durationMs >= 600_000) {
              await notify(user.id, 'travel', 'Perjalanan selesai', fmtDurationMs(row.durationMs), 'ActivityProgress');
            } else if (row.type === 'break') {
              await notify(user.id, 'break', 'Istirahat selesai', fmtDurationMs(row.durationMs), 'ActivityProgress');
            }
          }
          await recordSyncOp(deviceId, user.id, 'create', 'time_session', op.payload, 'synced', op.id ? String(op.id) : undefined);
          results.push({ ...base, status: 'synced' });
        } else if (op.entity === 'approval' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!APPROVAL_TYPES.includes(p.type)) {
            throw new Error(`payload.type harus salah satu: ${APPROVAL_TYPES.join(', ')}`);
          }
          const approvalId = await insertReturningId(schema.approvalRequests, {
            type: p.type,
            payload: JSON.stringify(p.payload ?? {}),
            requestedById: user.id,
            requestedBy: user.username,
            note: p.note ?? null,
          });
          await recordSyncOp(deviceId, user.id, 'create', 'approval', op.payload, 'synced', op.id ? String(op.id) : undefined, approvalId);
          results.push({ ...base, status: 'synced', serverId: approvalId });
        } else if (op.entity === 'return' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!p.reason) throw new Error('payload.reason wajib');
          const amount = Number(p.amount ?? 0);
          if (!Number.isFinite(amount) || amount < 0) throw new Error('payload.amount harus angka >= 0');
          const returnId = await insertReturningId(schema.returnsTable, {
            outletId: p.outletId != null ? Number(p.outletId) : null,
            outletName: p.outletName ?? null,
            documentId: p.documentId != null ? Number(p.documentId) : null,
            salesman: p.salesman ?? user.username,
            product: p.product ?? null,
            reason: p.reason,
            amount,
            note: p.note ?? null,
            createdById: user.id,
          });
          await recordSyncOp(deviceId, user.id, 'create', 'return', op.payload, 'synced', op.id ? String(op.id) : undefined, returnId);
          results.push({ ...base, status: 'synced', serverId: returnId });
        } else if (op.entity === 'outlet_stock' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (p.outletId == null || p.productId == null || !Number.isFinite(Number(p.qty))) {
            throw new Error('payload.outletId, payload.productId, payload.qty wajib');
          }
          const outletId = Number(p.outletId);
          const productId = Number(p.productId);
          const qty = Math.max(0, Math.round(Number(p.qty)));
          const now = new Date().toISOString();
          const existing = await db.select().from(schema.outletStocks)
            .where(and(eq(schema.outletStocks.outletId, outletId), eq(schema.outletStocks.productId, productId)))
            .limit(1);
          let stockId: number;
          if (existing[0]) {
            stockId = existing[0].id;
            await db.update(schema.outletStocks)
              .set({ qty, productName: p.productName ?? existing[0].productName, updatedById: user.id, updatedAt: now })
              .where(eq(schema.outletStocks.id, stockId));
          } else {
            stockId = await insertReturningId(schema.outletStocks, {
              outletId, productId, productName: p.productName ?? null, qty, updatedById: user.id, updatedAt: now,
            });
          }
          await recordSyncOp(deviceId, user.id, 'create', 'outlet_stock', op.payload, 'synced', op.id ? String(op.id) : undefined, stockId);
          results.push({ ...base, status: 'synced', serverId: stockId });
        } else if (op.entity === 'call_plan' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (!p.planDate || p.outletId == null) throw new Error('payload.planDate dan payload.outletId wajib');
          const salesman = p.salesman ?? user.username;
          const existing = await db.select().from(schema.callPlans)
            .where(and(
              eq(schema.callPlans.salesman, salesman),
              eq(schema.callPlans.planDate, p.planDate),
              eq(schema.callPlans.outletId, Number(p.outletId)),
            )).limit(1);
          const planId = existing[0]?.id ?? await insertReturningId(schema.callPlans, {
            salesman,
            planDate: p.planDate,
            outletId: Number(p.outletId),
            outletName: p.outletName ?? null,
            isPjp: p.isPjp === false ? 0 : 1,
            createdById: user.id,
          });
          await upsertRouteAssignment(salesman, Number(p.outletId), p.outletName ?? null, p.isPjp === false ? 0 : 1, user.id);
          await recordSyncOp(deviceId, user.id, 'create', 'call_plan', op.payload, 'synced', op.id ? String(op.id) : undefined, planId);
          results.push({ ...base, status: 'synced', serverId: planId });
        } else if (op.entity === 'visit_merch' && op.operation === 'create') {
          const p = op.payload ?? {};
          if (p.outletId == null) throw new Error('payload.outletId wajib');
          const merchId = await insertReturningId(schema.visitMerch, {
            salesman: user.username,
            outletId: Number(p.outletId),
            outletName: p.outletName ?? null,
            callPlanId: p.callPlanId != null ? Number(p.callPlanId) : null,
            photoUrl: p.photoUrl ?? null,
            posmInstalled: p.posmInstalled ?? null,
            competitorActivity: p.competitorActivity ?? null,
            competitorNote: p.competitorNote ?? null,
            createdById: user.id,
          });
          await recordSyncOp(deviceId, user.id, 'create', 'visit_merch', op.payload, 'synced', op.id ? String(op.id) : undefined, merchId);
          results.push({ ...base, status: 'synced', serverId: merchId });
        } else if (op.entity === 'day_close' && op.operation === 'create') {
          const p = op.payload ?? {};
          const date = String(p.date || new Date().toISOString().slice(0, 10));
          const digest = await buildSupervisorDigest(date);
          const mine = digest.rows.find((r: any) => r.salesman === user.username);
          const body = mine
            ? `${user.username}: EC ${mine.ec}/${mine.pjp} PJP • ${mine.visited}/${mine.planned} visited • tidak order ${mine.noOrder ?? 0} • ${mine.km ?? 0} km • koleksi Rp${mine.collection.toLocaleString('id-ID')}`
            : `${user.username} menutup hari`;
          const approvers = await db.select().from(schema.users);
          for (const approver of approvers) {
            if (hasRole(approver, APPROVAL_ROLES) && approver.id !== user.id) {
              await notify(approver.id, 'digest', `Digest akhir hari ${date}`, body, 'Inbox');
            }
          }
          await recordSyncOp(deviceId, user.id, 'create', 'day_close', op.payload, 'synced', op.id ? String(op.id) : undefined);
          results.push({ ...base, status: 'synced' });
        } else {
          throw new Error(`Unsupported entity/operation: ${String(op.entity)}/${String(op.operation)}`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const operation: 'create' | 'update' | 'delete'
          = op.operation === 'update' ? 'update' : op.operation === 'delete' ? 'delete' : 'create';
        await recordSyncOp(deviceId, user.id, operation, String(op.entity ?? 'unknown'), op.payload, 'failed');
        results.push({ ...base, status: 'failed', error: message });
      }
    }

    const synced = results.filter((r) => r.status === 'synced').length;
    await audit(user.id, 'sync.batch', 'sync', deviceId, null, { total: results.length, synced });

    return { results, synced };
  })
