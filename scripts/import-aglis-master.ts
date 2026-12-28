// Import AGLiS master data (from the local AGLIS_EXP replica exports) into
// the SFA database. Source of truth is the replica, never production AGLiS.
//
// Usage (backend must be STOPPED for SQLite so nothing else writes meanwhile):
//   cd sfa-backend && bun run ../scripts/import-aglis-master.ts
// CSV dir defaults to C:\Users\pbj\AGLiS_Exp_Replica\export (override: AGLIS_EXPORT_DIR).
// Outlets CSV is a one-branch subset (outlets_bpp.csv) for picker performance;
// re-export with another branch filter to import more.
import { eq } from 'drizzle-orm';
import { db, schema } from '../sfa-backend/src/db';
import { hashPassword } from '../sfa-backend/src/auth';

const EXPORT_DIR = process.env.AGLIS_EXPORT_DIR || 'C:\\Users\\pbj\\AGLiS_Exp_Replica\\export';
const DEFAULT_PASSWORD = process.env.AGLIS_IMPORT_PASSWORD || 'sales1234';

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

async function loadCsv(name: string): Promise<Record<string, string>[]> {
  const file = Bun.file(`${EXPORT_DIR}/${name}`);
  if (!(await file.exists())) throw new Error(`Missing export file: ${file.name}`);
  return parseCsv(await file.text());
}

const count = { principals: 0, branches: 0, brands: 0, outlets: 0, users: 0 };

async function ensurePrincipal(code: string, name: string): Promise<number> {
  const found = await db.select().from(schema.principals).where(eq(schema.principals.code, code)).limit(1);
  if (found[0]) {
    if (found[0].name !== name) {
      await db.update(schema.principals).set({ name }).where(eq(schema.principals.id, found[0].id));
    }
    return found[0].id;
  }
  const res: any = await db.insert(schema.principals).values({ code, name, isActive: 1 }).returning().get();
  count.principals++;
  return res.id;
}

async function ensureBranch(code: string): Promise<number> {
  const found = await db.select().from(schema.branches).where(eq(schema.branches.code, code)).limit(1);
  if (found[0]) return found[0].id;
  const res: any = await db.insert(schema.branches).values({ code, name: code, isActive: 1 }).returning().get();
  count.branches++;
  return res.id;
}

async function main(): Promise<void> {
  // Principals (GPCL) + placeholder for products without a principal link.
  const principalRows = await loadCsv('principals.csv');
  const principalByCode = new Map<string, number>();
  for (const r of principalRows) {
    const code = (r.code ?? '').trim();
    const name = (r.name ?? '').trim() || code;
    if (!code) continue;
    principalByCode.set(code, await ensurePrincipal(code, name));
  }
  const umumId = await ensurePrincipal('UMUM', 'Belum Terpetakan (AGLiS)');
  principalByCode.set('', umumId);
  console.log(`principals mapped: ${principalByCode.size} (new ${count.principals})`);

  // Branches from the outlet subset.
  const outletRows = await loadCsv('outlets_bpp.csv');
  const branchByCode = new Map<string, number>();
  for (const r of outletRows) {
    const code = (r.branch_code ?? '').trim();
    if (code && !branchByCode.has(code)) branchByCode.set(code, await ensureBranch(code));
  }
  console.log(`branches mapped: ${branchByCode.size} (new ${count.branches})`);

  // Products -> brands, keyed by external_code (HMITNO). Prices stay null:
  // AGLiS item prices were not decoded in the replica.
  const productRows = await loadCsv('products.csv');
  const existingBrands = await db.select().from(schema.brands);
  const brandByCode = new Map(existingBrands.filter((b: any) => b.externalCode).map((b: any) => [b.externalCode, b.id]));
  const newBrands: Array<Record<string, unknown>> = [];
  for (const r of productRows) {
    const code = (r.code ?? '').trim();
    if (!code) continue;
    const principalId = principalByCode.get((r.principal_code ?? '').trim()) ?? umumId;
    const name = (r.name ?? '').trim() || code;
    const existingId = brandByCode.get(code);
    if (existingId) {
      await db.update(schema.brands)
        .set({ name, principalId, barcode: code })
        .where(eq(schema.brands.id, existingId));
    } else {
      newBrands.push({ name, principalId, barcode: code, externalCode: code, isActive: 1 });
    }
  }
  for (let i = 0; i < newBrands.length; i += 500) {
    await db.insert(schema.brands).values(newBrands.slice(i, i + 500) as any);
  }
  count.brands = newBrands.length;
  console.log(`brands new: ${count.brands} (existing updated: ${productRows.length - newBrands.length})`);

  // Outlets (one-branch subset), keyed by external_code (CMCUNO).
  const existingOutlets = await db.select().from(schema.outlets);
  const outletByCode = new Map(existingOutlets.filter((o: any) => (o as any).externalCode).map((o: any) => [(o as any).externalCode, o.id]));
  const newOutlets: Array<Record<string, unknown>> = [];
  for (const r of outletRows) {
    const code = (r.code ?? '').trim();
    if (!code) continue;
    const branchId = branchByCode.get((r.branch_code ?? '').trim()) ?? null;
    const name = (r.name ?? '').trim() || code;
    const address = (r.address ?? '').trim() || null;
    const phone = (r.phone ?? '').trim() || null;
    const city = (r.area_code ?? '').trim() || null;
    const existingId = outletByCode.get(code);
    if (existingId) {
      await db.update(schema.outlets)
        .set({ name, address, phone, city, branchId })
        .where(eq(schema.outlets.id, existingId));
    } else {
      // AGLiS outlet coordinates are all zero in the replica: stored as 0,0.
      newOutlets.push({ name, address, phone, city, branchId, latitude: 0, longitude: 0, externalCode: code, isActive: 1 });
    }
  }
  for (let i = 0; i < newOutlets.length; i += 500) {
    await db.insert(schema.outlets).values(newOutlets.slice(i, i + 500) as any);
  }
  count.outlets = newOutlets.length;
  console.log(`outlets new: ${count.outlets} (existing updated: ${outletRows.length - newOutlets.length})`);

  // Salesmen -> sales users (GISLTY = 'S' only), username emp<code>.
  const salesmanRows = await loadCsv('salesmen.csv');
  const passwordHash = hashPassword(DEFAULT_PASSWORD);
  for (const r of salesmanRows) {
    const code = (r.code ?? '').trim();
    if (!code) continue;
    const username = `emp${code}`;
    const found = await db.select().from(schema.users).where(eq(schema.users.username, username)).limit(1);
    if (found[0]) continue;
    await db.insert(schema.users).values({
      username,
      passwordHash,
      role: 'sales',
      salesCode: code,
      active: true,
    } as any);
    count.users++;
  }
  console.log(`sales users new: ${count.users} (password default '${DEFAULT_PASSWORD}', change after first login)`);
  console.log('import done:', count);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
