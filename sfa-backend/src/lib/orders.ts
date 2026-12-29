// Order document helpers: line persistence, totals, remaining balance.
import { eq } from 'drizzle-orm';
import { db, schema } from '../db';

// Order lines: one row per product x unit (Karton/Box/PCS).
export async function insertOrderLines(docId: number, rows: unknown[] | undefined): Promise<void> {
  if (!Array.isArray(rows)) return;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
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

export async function replaceOrderLines(docId: number, rows: unknown[] | undefined): Promise<void> {
  if (!Array.isArray(rows)) return;
  await db.delete(schema.orderLines).where(eq(schema.orderLines.documentId, docId));
  await insertOrderLines(docId, rows);
}

// Order totals in rupiah (no cents): subtotal from lines, document discount,
// then PPN at taxRate percent.
export function computeOrderTotals(lines: Array<Record<string, any>>, discountTotal: unknown, taxRate: unknown) {
  const cleanLines = lines.filter((l) => Number(l.qty) > 0);
  const subtotal = Math.round(cleanLines.reduce(
    (s, l) => s + Number(l.qty) * Number(l.unitPrice ?? 0) - Number(l.discount ?? 0), 0,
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
