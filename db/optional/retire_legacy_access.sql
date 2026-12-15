-- OPTIONAL — run by hand, only when the earlier VETYCOS app is retired.
-- Not part of db/migrations and never applied automatically.
--
-- Why: the earlier app's tables (public.owners, pets, visits, reminders) have
-- Supabase RLS policies "Authenticated users can manage …" that allow ANY
-- signed-in Supabase Auth user to read, change and delete every row through
-- Supabase's public REST API (no branch separation). If public sign-ups are
-- enabled in Supabase Auth, anyone could create such a user.
--
-- What this does: removes the Supabase API roles' access to those tables.
-- It does NOT delete, change or move any data, and it does not drop the
-- tables or their policies. VETYCOS CLOUD does not use these roles, so it is
-- unaffected. The data stays readable from the database console and by
-- `select vc.import_legacy();`.
--
-- Before running:
--   1. Stop using the old app and switch off sign-ups (Supabase → Authentication → Providers / Sign In settings).
--   2. Re-run the import once so nothing entered in the old app is missed:
--        select vc.import_legacy();
--   3. Take a backup.
--
-- Option A (recommended at cutover): no API access at all.
do $$
declare t text;
begin
  foreach t in array array['owners','pets','visits','reminders'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;

-- Option B (interim, if staff still need to LOOK at the old app for a while):
-- comment out Option A above and use this instead — read-only through the API.
-- do $$
-- declare t text;
-- begin
--   foreach t in array array['owners','pets','visits','reminders'] loop
--     if to_regclass('public.' || t) is not null then
--       execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
--     end if;
--   end loop;
-- end $$;

-- To undo Option A (re-enable the old app):
--   grant select, insert, update, delete on public.owners, public.pets, public.visits, public.reminders to authenticated;
