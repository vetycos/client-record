// Applies db/migrations/*.sql in order, each once, inside a transaction,
// then (re)applies the idempotent privileges in db/security.sql.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pool } from "../src/server/db";

async function main() {
  const p = pool();
  await p.query("create schema if not exists vc");
  await p.query("create table if not exists vc.schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const dir = join(process.cwd(), "db", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const done = new Set((await p.query("select name from vc.schema_migrations")).rows.map((r) => r.name));
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = readFileSync(join(dir, f), "utf8");
    const c = await p.connect();
    try {
      await c.query("begin");
      const res = await c.query(sql);
      await c.query("insert into vc.schema_migrations(name) values ($1)", [f]);
      await c.query("commit");
      const last = Array.isArray(res) ? res[res.length - 1] : res;
      const info = last?.rows?.[0] ? " " + JSON.stringify(last.rows[0]) : "";
      console.log(`applied ${f}${info}`);
    } catch (e) {
      await c.query("rollback");
      console.error(`FAILED ${f}:`, (e as Error).message);
      process.exitCode = 1;
      break;
    } finally {
      c.release();
    }
  }
  // Privileges are (re)applied on every run: idempotent, and needed after restoring a backup.
  if (!process.exitCode) {
    try {
      await p.query(readFileSync(join(process.cwd(), "db", "security.sql"), "utf8"));
      console.log("privileges and row-level security roles ensured (db/security.sql)");
    } catch (e) {
      console.error("FAILED db/security.sql:", (e as Error).message);
      process.exitCode = 1;
    }
  }
  await p.end();
}
main();
