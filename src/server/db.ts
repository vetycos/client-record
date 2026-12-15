import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

// DATE columns stay as 'YYYY-MM-DD' strings (no timezone shifting).
types.setTypeParser(1082, (v) => v);
// NUMERIC -> number (money values are stored with 2 decimals).
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
// BIGINT (counts) -> number.
types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));

export type Db = Pick<PoolClient, "query">;

function makePool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set. See README → Configuration.");
  const sslMode = process.env.DATABASE_SSL ?? "";
  return new Pool({
    connectionString,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    ssl: sslMode === "no-verify" ? { rejectUnauthorized: false } : sslMode === "require" ? true : undefined,
  });
}

const g = globalThis as unknown as { __vcPool?: Pool };
export function pool(): Pool {
  if (!g.__vcPool) g.__vcPool = makePool();
  return g.__vcPool;
}

export async function q<T extends QueryResultRow = any>(sql: string, params: unknown[] = [], db?: Db): Promise<T[]> {
  const res = await (db ?? pool()).query<T>(sql, params as any[]);
  return res.rows;
}

export async function one<T extends QueryResultRow = any>(sql: string, params: unknown[] = [], db?: Db): Promise<T | null> {
  const rows = await q<T>(sql, params, db);
  return rows[0] ?? null;
}

/** Run fn inside a single database transaction. Rolls back on any error. */
export async function tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("begin");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
