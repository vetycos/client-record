-- Newer Supabase projects no longer give signed-in users read/write access to
-- tables created with SQL. Without this the app shows
-- "permission denied for table ...". Row Level Security policies still apply
-- on top of these grants; anonymous visitors get no access.
-- Already applied to the VETYCOS-CLOUD project.

grant select, insert, update, delete on table owners, pets, visits, reminders, staff to authenticated;
grant usage, select on sequence owners_code_seq, pets_code_seq, visits_code_seq, reminders_code_seq to authenticated;
