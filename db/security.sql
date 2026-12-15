-- VETYCOS CLOUD — database privileges (idempotent).
-- Applied by `npm run db:migrate` after the migrations, every time it runs.
-- Re-running it is harmless; it repairs privileges after restoring a backup
-- that was dumped with --no-privileges (as scripts/backup.ts and the nightly
-- GitHub backup do). Row-level security policies themselves live in
-- db/migrations/004_security.sql.

do $check$
begin
  if not exists (select 1 from pg_roles where rolname = 'vetycos_app') then
    raise exception 'Role vetycos_app does not exist.'
      using hint = 'Run the migrations on an empty database, or before restoring a backup create it (see README → Backups & recovery).';
  end if;
end
$check$;

-- ---------------------------------------------------------------------------
-- Privileges for the application role
-- ---------------------------------------------------------------------------
grant usage on schema vc to vetycos_app;
grant select, insert, update, delete on all tables in schema vc to vetycos_app;
grant usage, select on all sequences in schema vc to vetycos_app;
grant execute on all functions in schema vc to vetycos_app;
alter default privileges in schema vc grant select, insert, update, delete on tables to vetycos_app;
alter default privileges in schema vc grant usage, select on sequences to vetycos_app;

-- Migration bookkeeping is not the app's business.
revoke all on vc.schema_migrations from vetycos_app;
-- Legacy import is an administrator task, run from a database console.
revoke execute on function vc.import_legacy() from public, vetycos_app;

-- Append-only ledgers: rows can be added and read, never changed or removed.
revoke update, delete on vc.audit_log, vc.stock_movements, vc.payments, vc.reminder_contacts, vc.auth_attempts from vetycos_app;
-- History is written only by the vc.record_revision() trigger.
revoke insert, update, delete on vc.record_revisions from vetycos_app;
-- Medical records cannot be hard-deleted from the application.
revoke delete on vc.clients, vc.pets, vc.vaccinations, vc.dewormings, vc.tick_flea_treatments, vc.groomings, vc.documents from vetycos_app;

-- ---------------------------------------------------------------------------
-- Supabase API roles: no access to clinic data through the REST/GraphQL APIs.
-- (Their access to the legacy public.* tables is left unchanged here: see
-- db/optional/retire_legacy_access.sql.)
-- ---------------------------------------------------------------------------
do $api$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema vc from %I', r);
      execute format('revoke all on all sequences in schema vc from %I', r);
      execute format('revoke all on all functions in schema vc from %I', r);
      execute format('revoke all on schema vc from %I', r);
    end if;
  end loop;
end
$api$;
revoke all on schema vc from public;
revoke execute on all functions in schema vc from public;
grant execute on all functions in schema vc to vetycos_app;
revoke execute on function vc.import_legacy() from vetycos_app;
