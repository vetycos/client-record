-- VETYCOS CLOUD — database-level security
--
-- 1. Branch isolation enforced by PostgreSQL row-level security (RLS).
--    Every request from the web app runs its queries as the restricted role
--    "vetycos_app" with the signed-in user's branches in the transaction
--    setting vc.branch_ids (see src/server/db.ts). Financial and stock rows
--    of a branch the user is not assigned to are invisible and cannot be
--    written, even by a buggy or forgotten query.
--    Clinical records (clients, pets, visits, vaccinations, ...) remain shared
--    between the two branches on purpose: a patient's medical history must be
--    available wherever the patient is seen, and shared client records are
--    what prevents duplicate client/pet profiles.
-- 2. Medical records can no longer be hard-deleted by the app; documents are
--    archived (soft-deleted) instead, and every change to a medical record is
--    kept in vc.record_revisions.
-- 3. vc.auth_attempts records admin-authorisation attempts for lockout and
--    rate limiting.
-- 4. Supabase API roles (anon, authenticated) get no access to schema vc.

-- ---------------------------------------------------------------------------
-- Application role
-- ---------------------------------------------------------------------------
do $role$
begin
  if not exists (select 1 from pg_roles where rolname = 'vetycos_app') then
    create role vetycos_app nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
  end if;
  -- The connecting (migration) role must be able to switch to it per transaction
  -- (SET ROLE). On PostgreSQL 16+ a non-superuser that creates a role becomes a
  -- member with ADMIN but *without* the SET option (Supabase's postgres role is
  -- such a user), so the SET option is granted explicitly.
  if current_setting('server_version_num')::int >= 160000 then
    if not pg_has_role(current_user, 'vetycos_app', 'SET') then
      begin
        execute format('grant vetycos_app to %I with set true, inherit false', current_user);
      exception when insufficient_privilege then
        raise exception 'Role vetycos_app exists but % cannot be granted it.', current_user
          using hint = format('As a superuser/admin run: grant vetycos_app to %I with set true; then re-run the migrations.', current_user);
      end;
    end if;
  elsif not pg_has_role(current_user, 'vetycos_app', 'MEMBER') then
    begin
      execute format('grant vetycos_app to %I', current_user);
    exception when insufficient_privilege then
      raise exception 'Role vetycos_app exists but % cannot be granted it.', current_user
        using hint = format('As a superuser/admin run: grant vetycos_app to %I; then re-run the migrations.', current_user);
    end;
  end if;
end
$role$;

-- Branches the current request may access, e.g. '{1,2}'. Empty = none.
create or replace function vc.allowed_branches() returns int[]
language sql stable as $$
  select coalesce(nullif(current_setting('vc.branch_ids', true), '')::int[], '{}'::int[])
$$;

create or replace function vc.current_user_id() returns uuid
language sql stable as $$
  select nullif(current_setting('vc.user_id', true), '')::uuid
$$;

-- Branches in which a client has invoices (branch ids only, no amounts).
-- Used to stop a user from merging clients whose invoices they cannot see.
create or replace function vc.client_invoice_branches(p_client uuid) returns int[]
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(array_agg(distinct branch_id order by branch_id), '{}'::int[]) from vc.invoices where client_id = p_client
$$;

-- ---------------------------------------------------------------------------
-- Admin authorisation attempts (refunds, cancellations, stock overrides)
-- ---------------------------------------------------------------------------
create table if not exists vc.auth_attempts (
  id bigserial primary key,
  at timestamptz not null default now(),
  kind text not null default 'admin_authorization',
  actor_id uuid references vc.users(id),
  target_email text,
  success boolean not null,
  action text,
  ip text
);
create index if not exists auth_attempts_actor_idx on vc.auth_attempts(kind, actor_id, at desc);
create index if not exists auth_attempts_target_idx on vc.auth_attempts(kind, lower(target_email), at desc);

-- ---------------------------------------------------------------------------
-- Documents: archive instead of delete
-- ---------------------------------------------------------------------------
alter table vc.documents add column if not exists deleted_at timestamptz;
alter table vc.documents add column if not exists deleted_by uuid references vc.users(id);
alter table vc.documents add column if not exists delete_reason text;
create index if not exists documents_pet_idx on vc.documents(pet_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Revision history of medical records
-- ---------------------------------------------------------------------------
create table if not exists vc.record_revisions (
  id bigserial primary key,
  table_name text not null,
  record_id text not null,
  operation text not null check (operation in ('UPDATE','DELETE')),
  changed_at timestamptz not null default now(),
  changed_by uuid,
  old_data jsonb not null,
  new_data jsonb
);
create index if not exists record_revisions_idx on vc.record_revisions(table_name, record_id, changed_at desc);

-- Runs as the table owner so that the app role itself has no write access
-- to the history table (it can only read it).
create or replace function vc.record_revision() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare
  o jsonb := to_jsonb(old) - 'data';
  n jsonb;
begin
  if tg_op = 'UPDATE' then
    n := to_jsonb(new) - 'data';
    if (o - 'updated_at') = (n - 'updated_at') then
      return new;   -- nothing but the timestamp changed
    end if;
  end if;
  insert into vc.record_revisions (table_name, record_id, operation, changed_by, old_data, new_data)
  values (tg_table_name, o ->> 'id', tg_op,
          nullif(current_setting('vc.user_id', true), '')::uuid, o, n);
  return coalesce(new, old);
end
$fn$;

do $trg$
declare t text;
begin
  foreach t in array array['clients','pets','visits','vaccinations','dewormings','tick_flea_treatments','groomings','documents'] loop
    execute format('drop trigger if exists %I on vc.%I', t || '_revision', t);
    execute format('create trigger %I after update or delete on vc.%I for each row execute function vc.record_revision()', t || '_revision', t);
  end loop;
end
$trg$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
-- RLS is enabled on every table in schema vc (tests verify this, so a new
-- table cannot be added without a policy decision). The migration/owner role
-- is not subject to RLS; the app role always is.
do $rls$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'vc' and c.relkind = 'r' loop
    execute format('alter table vc.%I enable row level security', t);
  end loop;
end
$rls$;

-- Branch-scoped tables.
do $pol$
declare t text;
begin
  foreach t in array array['invoices','payments','expenses','product_batches','stock_movements','purchases'] loop
    execute format('drop policy if exists branch_isolation on vc.%I', t);
    execute format($f$create policy branch_isolation on vc.%I to vetycos_app
                     using (branch_id = any ((select vc.allowed_branches())::int[]))
                     with check (branch_id = any ((select vc.allowed_branches())::int[]))$f$, t);
  end loop;
end
$pol$;

drop policy if exists branch_isolation on vc.invoice_items;
create policy branch_isolation on vc.invoice_items to vetycos_app
  using (exists (select 1 from vc.invoices i where i.id = invoice_items.invoice_id and i.branch_id = any ((select vc.allowed_branches())::int[])))
  with check (exists (select 1 from vc.invoices i where i.id = invoice_items.invoice_id and i.branch_id = any ((select vc.allowed_branches())::int[])));

drop policy if exists branch_isolation on vc.purchase_items;
create policy branch_isolation on vc.purchase_items to vetycos_app
  using (exists (select 1 from vc.purchases p where p.id = purchase_items.purchase_id and p.branch_id = any ((select vc.allowed_branches())::int[])))
  with check (exists (select 1 from vc.purchases p where p.id = purchase_items.purchase_id and p.branch_id = any ((select vc.allowed_branches())::int[])));

-- A transfer is visible to both ends but can only be created by a user of both branches.
drop policy if exists branch_isolation on vc.stock_transfers;
create policy branch_isolation on vc.stock_transfers to vetycos_app
  using (from_branch_id = any ((select vc.allowed_branches())::int[]) or to_branch_id = any ((select vc.allowed_branches())::int[]))
  with check (from_branch_id = any ((select vc.allowed_branches())::int[]) and to_branch_id = any ((select vc.allowed_branches())::int[]));

drop policy if exists branch_isolation on vc.import_batches;
create policy branch_isolation on vc.import_batches to vetycos_app
  using (branch_id is null or branch_id = any ((select vc.allowed_branches())::int[]))
  with check (branch_id is null or branch_id = any ((select vc.allowed_branches())::int[]));

-- Remaining tables are shared between branches (clinical records, masters,
-- users, settings); role permissions are enforced in the application layer.
do $shared$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'vc' and c.relkind = 'r'
              and c.relname not in ('invoices','payments','expenses','product_batches','stock_movements','purchases',
                                    'invoice_items','purchase_items','stock_transfers','import_batches','schema_migrations') loop
    execute format('drop policy if exists app_access on vc.%I', t);
    execute format('create policy app_access on vc.%I to vetycos_app using (true) with check (true)', t);
  end loop;
end
$shared$;

-- Privileges for vetycos_app and the Supabase API roles are set by
-- db/security.sql, which `npm run db:migrate` (re)applies after every run, so
-- they are also restored after loading a backup made with --no-privileges.
