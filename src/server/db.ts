import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

// DATE columns stay as 'YYYY-MM-DD' strings (no timezone shifting).
types.setTypeParser(1082, (v) => v);
// NUMERIC -> number (money values are stored with 2 decimals).
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
// BIGINT (counts) -> number.
types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));

export type Db = Pick<PoolClient, "query">;

function sslConfig() {
  const mode = process.env.DATABASE_SSL ?? "";
  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, "\n");
  if (mode === "verify") return { rejectUnauthorized: true, ...(ca ? { ca } : {}) };
  if (mode === "require") return true;
  if (mode === "no-verify") return { rejectUnauthorized: false };
  return undefined;
}

function makePool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set. See README → Configuration.");
  return new Pool({ connectionString, max: Number(process.env.DATABASE_POOL_MAX ?? 5), ssl: sslConfig() });
}

const g = globalThis as unknown as { __vcPool?: Pool; __vcAuxPool?: Pool; __vcResolver?: () => Promise<DbContext | null> };
export function pool(): Pool {
  if (!g.__vcPool) g.__vcPool = makePool();
  return g.__vcPool;
}

/**
 * A small separate pool for security bookkeeping that must be committed
 * independently of (and while) a business transaction holds a connection from
 * the main pool, e.g. failed admin-authorisation attempts. Runs as the
 * connecting role (system), never with a user's context.
 */
export function auxPool(): Pool {
  if (!g.__vcAuxPool) {
    g.__vcAuxPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 15000, ssl: sslConfig() });
  }
  return g.__vcAuxPool;
}

export async function endPools() {
  await Promise.all([g.__vcPool?.end(), g.__vcAuxPool?.end()]);
  g.__vcPool = undefined;
  g.__vcAuxPool = undefined;
}

// ---------------------------------------------------------------------------
// Security context (branch isolation)
//
// In the web app every query runs inside a transaction as the restricted
// database role "vetycos_app", with the user's branches and id in transaction
// settings. Row-level security policies (db/migrations/004_security.sql) then
// hide and block rows of other branches at the database level.
//
//  * "user"   — a signed-in user: role vetycos_app, their branches.
//  * "none"   — a web request with nobody signed in: role vetycos_app, no
//               branches (fail closed).
//  * "system" — scripts, migrations, tests and explicit internal jobs
//               (cron, setup): the connecting role, no RLS.
// ---------------------------------------------------------------------------

export type DbContext = { kind: "system" } | { kind: "user"; userId: string | null; branchIds: number[] };

const als = new AsyncLocalStorage<DbContext>();
const SYSTEM: DbContext = { kind: "system" };
const NOBODY: DbContext = { kind: "user", userId: null, branchIds: [] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Registered by the auth module in the web app: resolves the signed-in user's context. */
export function setContextResolver(fn: () => Promise<DbContext | null>) {
  g.__vcResolver = fn;
}

/** Run fn with an explicit security context. */
export function withDbContext<T>(ctx: DbContext, fn: () => Promise<T>): Promise<T> {
  return als.run(ctx, fn);
}

/** Run fn without row-level restrictions. Only for internal jobs and authentication lookups. */
export function asSystem<T>(fn: () => Promise<T>): Promise<T> {
  return als.run(SYSTEM, fn);
}

export async function currentContext(): Promise<DbContext> {
  const explicit = als.getStore();
  if (explicit) return explicit;
  if (g.__vcResolver) return (await asSystem(g.__vcResolver)) ?? NOBODY;
  // Inside the Next.js server without a registered resolver: fail closed.
  if (process.env.NEXT_RUNTIME) return NOBODY;
  return SYSTEM;
}

/** SQL that applies a context to the current transaction (values are validated, not interpolated blindly). */
export function contextSql(ctx: DbContext): string | null {
  if (ctx.kind === "system") return null;
  const ids = ctx.branchIds.filter((n) => Number.isSafeInteger(n) && n > 0);
  if (ids.length !== ctx.branchIds.length) throw new Error("Invalid branch id in security context.");
  if (ctx.userId !== null && !UUID.test(ctx.userId)) throw new Error("Invalid user id in security context.");
  return (
    "select set_config('role', 'vetycos_app', true), " +
    `set_config('vc.branch_ids', '{${ids.join(",")}}', true), ` +
    `set_config('vc.user_id', '${ctx.userId ?? ""}', true)`
  );
}

async function inContext<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const ctx = await currentContext();
  const client = await pool().connect();
  try {
    const set = contextSql(ctx);
    // one round trip: open the transaction and apply the security context together
    await client.query(set ? `begin; ${set}` : "begin");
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

export async function q<T extends QueryResultRow = any>(sql: string, params: unknown[] = [], db?: Db): Promise<T[]> {
  if (db) return (await db.query<T>(sql, params as any[])).rows;
  return inContext(async (c) => (await c.query<T>(sql, params as any[])).rows);
}

export async function one<T extends QueryResultRow = any>(sql: string, params: unknown[] = [], db?: Db): Promise<T | null> {
  const rows = await q<T>(sql, params, db);
  return rows[0] ?? null;
}

/** Run fn inside a single database transaction (in the current security context). Rolls back on any error. */
export async function tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return inContext(fn);
}
