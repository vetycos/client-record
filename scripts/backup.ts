// Usage: npm run db:backup [-- --out ./backups]
// Writes, into ./backups (git-ignored):
//   vetycos-YYYY-MM-DD-HHMM.sql   full pg_dump of the vc schema (if pg_dump is installed) — restorable with psql
//   vetycos-YYYY-MM-DD-HHMM.json  every table as JSON (no password hashes) — readable without a database
import { mkdirSync, writeFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { pool } from "../src/server/db";
import { backupTables } from "../src/server/backup";

async function main() {
  const i = process.argv.indexOf("--out");
  const dir = i > 0 ? process.argv[i + 1] : "backups";
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).replace(/[: ]/g, "").replace(/(\d{4}-\d{2}-\d{2})(\d{4}).*/, "$1-$2");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");

  const sqlFile = join(dir, `vetycos-${stamp}.sql`);
  const dump = spawnSync("pg_dump", ["--no-owner", "--no-privileges", "--schema=vc", "--file", sqlFile, url], { stdio: "inherit" });
  if (dump.error) console.warn("pg_dump not found — skipping the SQL dump (install the PostgreSQL client tools for a restorable dump).");
  else if (dump.status !== 0) throw new Error("pg_dump failed.");
  else console.log(`SQL dump:  ${sqlFile} (${(statSync(sqlFile).size / 1024).toFixed(0)} KB)`);

  const tables = await backupTables();
  const jsonFile = join(dir, `vetycos-${stamp}.json`);
  writeFileSync(jsonFile, JSON.stringify({ app: "vetycos-cloud", exported_at: new Date().toISOString(), tables: Object.fromEntries(tables.map((t) => [t.title, t.rows])) }));
  console.log(`JSON copy: ${jsonFile} (${tables.reduce((s, t) => s + t.rows.length, 0)} rows in ${tables.length} tables)`);
  await pool().end();
}
main().catch(async (e) => { console.error(e.message); await pool().end().catch(() => {}); process.exit(1); });
