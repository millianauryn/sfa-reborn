// SFA Return — Database connection + auto-migrate
// Driver selection via DB_DRIVER env:
//   sqlite   (default) — bun:sqlite file DB, dev/test
//   mariadb            — MariaDB/MySQL via mysql2 pool, production
// Both paths run idempotent CREATE TABLE IF NOT EXISTS migrations on boot
// (see initSqlite.ts / initMariadb.ts), plus idempotent ALTERs for columns
// added after the first release.
import { mkdirSync } from 'fs';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { drizzle as drizzleMysql2 } from 'drizzle-orm/mysql2';
import { Database } from 'bun:sqlite';
import * as schema from './schema';
import * as mysqlSchema from './schema.mysql';
import { initMariadb } from './initMariadb';
import { initSqlite } from './initSqlite';

export type DbDialect = 'sqlite' | 'mariadb';
export const dbDialect: DbDialect = (process.env.DB_DRIVER || 'sqlite').toLowerCase() as DbDialect;

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: any;
let schemaExport: any;
let mariadbPool: any;

if (dbDialect === 'mariadb') {
  const mysql = (await import('mysql2/promise')).default;
  const pool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'sfa',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'sfa_return',
    connectionLimit: 10,
    multipleStatements: true,
  });
  mariadbPool = pool;
  // Idempotent MariaDB migration (MySQL dialect)
  await initMariadb(mariadbPool);

  db = drizzleMysql2(pool, { schema: mysqlSchema, mode: 'default' });
  schemaExport = mysqlSchema;
} else {
  // ---- SQLite (dev/test) ----
  const DB_PATH = process.env.DATABASE_PATH || './data/sfa.db';
  mkdirSync('./data', { recursive: true });

  const sqlite = new Database(DB_PATH);
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec('PRAGMA journal_mode = WAL');

  // Auto-migrate: buat tabel kalau belum ada (idempotent)
  await initSqlite(sqlite);

  db = drizzle(sqlite, { schema });
  schemaExport = schema;
}

/**
 * Insert returning the new auto-increment id, driver-agnostic.
 * sqlite: bun:sqlite RunResult.lastInsertRowid
 * mariadb: drizzle mysql2 $returningId()
 */
export async function insertReturningId(table: any, values: any): Promise<number> {
  if (dbDialect === 'mariadb') {
    // drizzle mysql $returningId() → [{ id: number }]
    const res = await db.insert(table).values(values).$returningId();
    return Number((res[0] as any).id);
  }
  const result = await db.insert(table).values(values);
  return Number((result as any).lastInsertRowid);
}

export { db, schemaExport as schema };
