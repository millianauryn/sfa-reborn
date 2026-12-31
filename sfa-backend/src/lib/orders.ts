// Order document helpers: line persistence, totals, remaining balance.
import { eq, inArray } from 'drizzle-orm';
import { db, schema } from '../db';

// Server-side price resolution for sales orders: the brand master price
// for the line's UOM wins over any client-supplied unitPrice (price
// tampering must not reach totals). Trusted office roles keep their
// negotiated client price. Lines without a master price keep the client
// price, clamped at >= 0. Line amount is always recomputed.
export async function resolveLinePrices(lines: unknown[] | undefined, forceMaster = false): Promise<Array<Record<string, any>>> {
  if (!Array.isArray(lines)) return [];
  const ids = Array.from(new Set(
    lines.map((l: any) => Number(l?.productId)).filter((n) => Number.isFinite(n) && n > 0),
  ));
  const brands = forceMaster && ids.length
    ? await db.select().from(schema.brands).where(inArray(schema.brands.id, ids))
    : [];
  const byId = new Map((brands as any[]).map((b) => [b.id, b]));
  return lines.map((raw) => {
    const l = { ...(raw as Record<string, any>) };
    const qty = Number(l.qty ?? 0);
    const brand = byId.get(Number(l.productId));
    let unitPrice = Math.max(Number(l.unitPrice ?? 0) || 0, 0);
    if (brand) {
      const uom = String(l.uom ?? '').toLowerCase();
      const master = uom.includes('kart') ? brand.priceKarton : uom.includes('box') ? brand.priceBox : brand.pricePcs;
      if (Number(master) > 0) {
        unitPrice = Number(master);
      } else if ((uom.includes('kart') || uom.includes('box')) && Number(brand.pricePcs) > 0) {
        // No pack price on master: a Karton/Box line may never price below
        // one PCS (tamper floor; legit pack prices are multiples above it).
        unitPrice = Math.max(unitPrice, Number(brand.pricePcs));
      }
    }
    const discount = Math.min(Math.max(Number(l.discount ?? 0) || 0, 0), Math.max(qty, 0) * unitPrice);
    return {
      ...l,
      unitPrice,
      discount,
      amount: Math.round(Math.max(qty, 0) * unitPrice - discount),
    };
  });
}

/** PPN rate: sales orders always carry the standard 11% (client taxRate ignored). */
export function effectiveTaxRate(user: { role?: string }, requested: unknown): unknown {
  return user.role === 'sales' ? 11 : requested;
}

/** Sales may only book into the current month (UTC ±1 tolerance for WITA
 *  month boundaries and late offline syncs of last-month orders). */
export function periodAllowedForSales(period: unknown): boolean {
  const p = String(period ?? '');
  if (!/^\d{4}-\d{2}$/.test(p)) return false;
  const now = new Date();
  return [0, -1, 1].some((off) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + off, 1));
    return p === `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

// Order lines: one row per product x unit (Karton/Box/PCS).
export async function insertOrderLines(docId: number, rows: unknown[] | undefined, forceMaster = false): Promise<void> {
  if (!Array.isArray(rows)) return;
  const resolved = await resolveLinePrices(rows, forceMaster);
  for (let i = 0; i < resolved.length; i++) {
    const row = resolved[i] as Record<string, unknown>;
    const qty = Number(row.qty ?? 0);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    await db.insert(schema.orderLines).values({
      documentId: docId,
      productId: row.productId != null ? Number(row.productId) : null,
      productName: (row.productName as string) ?? null,
      uom: (row.uom as string) ?? null,
      qty: Math.round(qty),
      unitPrice: row.unitPrice != null ? Number(row.unitPrice) : null,
      discount: row.discount != null ? Number(row.discount) : 0,
      amount: row.amount != null ? Number(row.amount) : 0,
      sortOrder: (row.sortOrder as number) ?? i,
    });
  }
}

export async function replaceOrderLines(docId: number, rows: unknown[] | undefined, forceMaster = false): Promise<void> {
  if (!Array.isArray(rows)) return;
  await db.delete(schema.orderLines).where(eq(schema.orderLines.documentId, docId));
  await insertOrderLines(docId, rows, forceMaster);
}

// Order totals in rupiah (no cents): subtotal from lines, document discount,
// then PPN at taxRate percent.
export function computeOrderTotals(lines: Array<Record<string, any>>, discountTotal: unknown, taxRate: unknown) {
  const cleanLines = lines.filter((l) => Number(l.qty) > 0);
  const subtotal = Math.round(cleanLines.reduce(
    (s, l) => s + Number(l.qty) * Math.max(Number(l.unitPrice ?? 0) || 0, 0) - Math.max(Number(l.discount ?? 0) || 0, 0), 0,
  ));
  const requestedDiscount = Math.max(Number(discountTotal ?? 0), 0);
  const discount = Math.min(requestedDiscount, subtotal);
  const rate = Math.min(Math.max(Number(taxRate ?? 0), 0), 100);
  const taxable = subtotal - discount;
  const tax = Math.round((taxable * rate) / 100);
  return {
    subtotal,
    discountTotal: Math.round(discount),
    taxRate: rate,
    taxTotal: tax,
    grandTotal: Math.round(taxable + tax),
    exceedsSubtotal: requestedDiscount > subtotal,
  };
}

export async function getDocument(id: number) {
  const rows = await db.select().from(schema.incentiveDocuments)
    .where(eq(schema.incentiveDocuments.id, id)).limit(1);
  return rows[0];
}

/** Serialize the open-amount check + payment insert per document
 *  (in-process; the backend runs as a single container). Concurrent
 *  payments against one invoice cannot both pass the open check. */
const paymentLocks = new Map<string, Promise<void>>();
export async function withDocumentPaymentLock<T>(documentId: number, fn: () => Promise<T>): Promise<T> {
  const key = String(documentId);
  const prev = paymentLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const chained = prev.then(() => gate);
  paymentLocks.set(key, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    void chained.then(() => {
      if (paymentLocks.get(key) === chained) paymentLocks.delete(key);
    });
  }
}

/** Remaining payable amount on a document, or null when no cap applies (doc missing or no total). */
export async function documentOpenAmount(documentId: number): Promise<number | null> {
  const docs = await db.select().from(schema.incentiveDocuments)
    .where(eq(schema.incentiveDocuments.id, documentId)).limit(1);
  const doc = docs[0];
  const total = doc?.grandTotal;
  if (!doc || total == null) return null;
  const pays = await db.select().from(schema.payments)
    .where(eq(schema.payments.documentId, documentId));
  const paid = pays.reduce((sum: number, p: any) => sum + p.amount, 0);
  return Math.max(0, total - paid);
}
