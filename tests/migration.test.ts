// F1: migrations must run on a fresh Supabase-compatible database.
//
// Supabase differs from plain PostgreSQL in ways that matter here:
//  * extensions live in a dedicated "extensions" schema (pgcrypto is already
//    installed there), which is on the database's default search_path;
//  * the "postgres" role used for migrations is NOT a superuser (it can
//    create roles and has BYPASSRLS);
//  * the API roles anon / authenticated / service_role exist and get default
//    privileges on new objects in schema public.
// This test builds such a database from scratch, runs every migration as a
// non-superuser owner, and checks the result. It then drops the database.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { Client } from "pg";

const base = process.env.DATABASE_URL!;
// Two fresh projects: one as created, one where pg_trgm was already enabled from
// the Supabase dashboard (which installs it into the "extensions" schema).
const VARIANTS = [
  { db: "vetycos_supabase_sim_test", preinstalled: ["pgcrypto"] },
  { db: "vetycos_supabase_trgm_test", preinstalled: ["pgcrypto", "pg_trgm"] },
];
const OWNER = "vc_supabase_sim_owner";
const url = (db: string, user?: string) => {
  const u = new URL(base);
  u.pathname = "/" + db;
  if (user) { u.username = user; u.password = ""; }
  return u.toString();
};
async function admin<T>(fn: (c: Client) => Promise<T>, db = new URL(base).pathname.slice(1)) {
  const c = new Client({ connectionString: url(db) });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}
const migrate = (DB: string) =>
  execFileSync("npx", ["tsx", "scripts/migrate.ts"], { env: { ...process.env, DATABASE_URL: url(DB, OWNER) }, encoding: "utf8" });

before(async () => {
  if (!/test/.test(base)) throw new Error("Refusing to run against a database whose name does not contain 'test'.");
  for (const { db: DB, preinstalled } of VARIANTS) {
  await admin(async (c) => {
    await c.query(`drop database if exists ${DB}`);
    for (const r of ["anon", "authenticated", "service_role"])
      await c.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = '${r}') then create role ${r} nologin; end if; end $$`);
    await c.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = '${OWNER}') then
                     create role ${OWNER} login createrole bypassrls nosuperuser; end if; end $$`);
    await c.query(`create database ${DB} owner ${OWNER}`);
    // Roles are cluster-wide. On a new Supabase project vetycos_app does not exist yet and the
    // migration owner (a non-superuser with CREATEROLE) creates it. On PostgreSQL 16+ that makes
    // the owner a member WITH ADMIN but WITHOUT the SET option — reproduce exactly that state, so
    // the migration must grant itself SET to be able to switch to the role.
    await c.query(`do $$ begin if exists (select 1 from pg_roles where rolname = 'vetycos_app') then
                     revoke vetycos_app from ${OWNER} cascade;
                     grant vetycos_app to ${OWNER} with admin true, set false, inherit false; end if; end $$`);
  });
  await admin(async (c) => {
    // what a new Supabase project looks like before our migrations
    await c.query("create schema extensions");
    await c.query(`grant usage, create on schema extensions to ${OWNER}`);
    for (const e of preinstalled) await c.query(`create extension ${e} with schema extensions`);
    await c.query(`alter database ${DB} set search_path = "$user", public, extensions`);
    await c.query("grant usage on schema public to anon, authenticated, service_role");
    await c.query(`alter default privileges for role ${OWNER} in schema public grant all on tables to anon, authenticated, service_role`);
    // the legacy app's tables, which must stay untouched
    await c.query(`create table public.owners (id uuid primary key default extensions.gen_random_uuid(), name text, phone text, created_at timestamptz default now())`);
    await c.query(`alter table public.owners owner to ${OWNER}`);
  }, DB);
  }
});

after(async () => {
  await admin(async (c) => {
    for (const { db } of VARIANTS) await c.query(`drop database if exists ${db} with (force)`);
    await c.query(`drop owned by ${OWNER}`).catch(() => {});
  });
});

for (const { db: DB, preinstalled } of VARIANTS) {
const label = preinstalled.includes("pg_trgm") ? "pg_trgm pre-enabled" : "new project";
test(`F1 [${label}]: all migrations apply on a fresh Supabase-like database as a non-superuser`, async () => {
  const out = migrate(DB);
  for (const f of ["001_core.sql", "002_seed_masters.sql", "003_legacy_import.sql", "004_security.sql"]) assert.match(out, new RegExp(`applied ${f}`));
  assert.doesNotMatch(out, /FAILED/);
  // running again is a no-op
  const again = migrate(DB);
  assert.doesNotMatch(again, /applied \d|FAILED/);
  assert.match(again, /privileges and row-level security roles ensured/);
});

test(`F1 [${label}]: extensions are in the extensions schema and the trigram indexes exist`, async () => {
  await admin(async (c) => {
    const ext = await c.query("select e.extname, n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname in ('pg_trgm','pgcrypto') order by 1");
    assert.deepEqual(ext.rows, [{ extname: "pg_trgm", nspname: "extensions" }, { extname: "pgcrypto", nspname: "extensions" }]);
    const idx = await c.query("select indexname from pg_indexes where schemaname = 'vc' and indexname like '%trgm' order by 1");
    assert.deepEqual(idx.rows.map((r) => r.indexname), ["clients_name_trgm", "pets_name_trgm"]);
    const owner = await c.query("select rolsuper from pg_roles where rolname = $1", [OWNER]);
    assert.equal(owner.rows[0].rolsuper, false, "migrations ran as a non-superuser");
  }, DB);
});

test(`F1 [${label}]: RLS is on, the Supabase API roles cannot read clinic data, legacy tables untouched`, async () => {
  await admin(async (c) => {
    const noRls = await c.query("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'vc' and c.relkind = 'r' and not relrowsecurity");
    assert.deepEqual(noRls.rows, []);
    for (const role of ["anon", "authenticated"]) {
      const s = await c.query("select has_schema_privilege($1, 'vc', 'USAGE') u", [role]);
      assert.equal(s.rows[0].u, false, `${role} has usage on vc`);
      const t = await c.query(
        `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'vc' and c.relkind = 'r' and (has_table_privilege($1, c.oid, 'SELECT') or has_table_privilege($1, c.oid, 'INSERT'))`, [role]);
      assert.deepEqual(t.rows, [], `${role} has table privileges`);
    }
    const legacy = await c.query("select count(*)::int n from information_schema.columns where table_schema = 'public' and table_name = 'owners'");
    assert.equal(legacy.rows[0].n, 4);
  }, DB);
});

test(`F1 [${label}]: the migration owner can switch to the RLS-restricted application role`, async () => {
  const c = new Client({ connectionString: url(DB, OWNER) });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('role','vetycos_app',true), set_config('vc.branch_ids','{1}',true)");
    const r = await c.query("select current_user u, (select count(*)::int from vc.branches) b");
    assert.deepEqual(r.rows[0], { u: "vetycos_app", b: 2 });
    await assert.rejects(c.query("insert into vc.expenses (branch_id, category, amount) values (2, 'x', 1)"), /row-level security/);
    await c.query("rollback");
  } finally {
    await c.end();
  }
});

}

test("F1: migrations also apply on plain PostgreSQL (no extensions schema)", async () => {
  // the regular test database is plain PostgreSQL and was migrated by the other test files' setup
  await admin(async (c) => {
    const r = await c.query("select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm'");
    assert.equal(r.rows.length, 1);
    assert.equal((await c.query("select count(*)::int n from vc.schema_migrations")).rows[0].n, 4);
  });
});
