-- Migration for an already-live Vetycos database (the version with a plain
-- `pets` table storing owner_name/owner_phone/owner_email directly).
-- Upgrades it to the Owners-based design with OWN-/PET-/VIS-/REM- reference
-- codes and the expanded pet/visit/reminder fields. Safe to run once against
-- your existing Supabase project's SQL Editor — existing data is preserved.

create sequence if not exists owners_code_seq;
create sequence if not exists pets_code_seq;
create sequence if not exists visits_code_seq;
create sequence if not exists reminders_code_seq;

-- Owners -----------------------------------------------------------------

create table if not exists owners (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('OWN-' || lpad(nextval('owners_code_seq')::text, 5, '0')),
  name text not null,
  mobile text,
  whatsapp text,
  email text,
  address text,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

alter table owners enable row level security;

drop policy if exists "Authenticated users can manage owners" on owners;
create policy "Authenticated users can manage owners" on owners
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

-- Create one owner per distinct existing pet owner.
insert into owners (name, mobile, email)
select distinct owner_name, owner_phone, owner_email
from pets
where owner_name is not null;

-- Pets ---------------------------------------------------------------------

alter table pets add column if not exists owner_id uuid references owners(id);

update pets
set owner_id = owners.id
from owners
where pets.owner_id is null
  and pets.owner_name = owners.name
  and coalesce(pets.owner_phone, '') = coalesce(owners.mobile, '')
  and coalesce(pets.owner_email, '') = coalesce(owners.email, '');

alter table pets alter column owner_id set not null;

alter table pets add column if not exists code text unique default ('PET-' || lpad(nextval('pets_code_seq')::text, 5, '0'));
alter table pets add column if not exists sex text;
alter table pets add column if not exists dob date;
alter table pets add column if not exists weight numeric;
alter table pets add column if not exists microchip text;
alter table pets add column if not exists allergies text;
alter table pets add column if not exists alerts text;
alter table pets add column if not exists active boolean not null default true;

do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'pets' and column_name = 'color')
     and not exists (select 1 from information_schema.columns where table_name = 'pets' and column_name = 'colour') then
    alter table pets rename column color to colour;
  end if;
end $$;

alter table pets drop column if exists owner_name;
alter table pets drop column if exists owner_phone;
alter table pets drop column if exists owner_email;

create index if not exists idx_pets_owner_id on pets(owner_id);

-- Visits ---------------------------------------------------------------------

alter table visits add column if not exists code text unique default ('VIS-' || lpad(nextval('visits_code_seq')::text, 5, '0'));
alter table visits add column if not exists staff text;
alter table visits add column if not exists amount numeric;
alter table visits add column if not exists purpose text;
alter table visits add column if not exists findings text;
alter table visits add column if not exists treatment text;
alter table visits add column if not exists next_action text;

alter table visits drop constraint if exists visits_visit_type_check;
alter table visits add constraint visits_visit_type_check check (
  visit_type in (
    'consultation', 'grooming', 'vaccination', 'deworming', 'tick_flea',
    'surgery', 'follow_up', 'home_visit', 'pickup_dropoff', 'other'
  )
);

-- Reminders ---------------------------------------------------------------------

alter table reminders add column if not exists code text unique default ('REM-' || lpad(nextval('reminders_code_seq')::text, 5, '0'));
alter table reminders add column if not exists title text;
update reminders set title = initcap(replace(reminder_type, '_', ' ')) where title is null;
alter table reminders alter column title set not null;
alter table reminders add column if not exists assigned_to text;
alter table reminders add column if not exists contacted_at timestamptz;

alter table reminders drop constraint if exists reminders_reminder_type_check;
alter table reminders add constraint reminders_reminder_type_check check (
  reminder_type in ('vaccination', 'deworming', 'tick_flea', 'follow_up', 'next_grooming', 'other')
);

create index if not exists idx_visits_visit_date on visits(visit_date);
