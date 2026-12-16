-- Vetycos client record schema
-- Run this once in your Supabase project's SQL Editor (Project -> SQL Editor -> New query).
-- If you already ran an earlier version of this file and have live data,
-- use supabase/migrations/002_owners_and_codes.sql instead — this file is
-- for brand-new projects only.

create extension if not exists "pgcrypto";

create sequence if not exists owners_code_seq;
create sequence if not exists pets_code_seq;
create sequence if not exists visits_code_seq;
create sequence if not exists reminders_code_seq;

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

create table if not exists pets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('PET-' || lpad(nextval('pets_code_seq')::text, 5, '0')),
  owner_id uuid not null references owners(id) on delete cascade,
  name text not null,
  species text not null default 'Dog',
  breed text,
  sex text,
  dob date,
  colour text,
  weight numeric,
  microchip text,
  allergies text,
  alerts text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists visits (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('VIS-' || lpad(nextval('visits_code_seq')::text, 5, '0')),
  pet_id uuid not null references pets(id) on delete cascade,
  visit_type text not null check (
    visit_type in (
      'consultation', 'grooming', 'vaccination', 'deworming', 'tick_flea',
      'surgery', 'follow_up', 'home_visit', 'pickup_dropoff', 'other'
    )
  ),
  visit_date date not null default current_date,
  staff text,
  amount numeric,
  purpose text,
  findings text,
  treatment text,
  next_action text,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists reminders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('REM-' || lpad(nextval('reminders_code_seq')::text, 5, '0')),
  pet_id uuid not null references pets(id) on delete cascade,
  reminder_type text not null check (
    reminder_type in ('vaccination', 'deworming', 'tick_flea', 'follow_up', 'next_grooming', 'other')
  ),
  title text not null,
  due_date date not null,
  status text not null default 'pending' check (status in ('pending', 'done')),
  assigned_to text,
  notes text,
  contacted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists staff (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  role text not null check (
    role in ('Owner', 'Doctor', 'Groomer', 'Groomer Assistant', 'Medical Assistant', 'Receptionist / Executionist', 'Strategist')
  ),
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pets_owner_id on pets(owner_id);
create index if not exists idx_visits_pet_id on visits(pet_id);
create index if not exists idx_visits_visit_date on visits(visit_date);
create index if not exists idx_reminders_pet_id on reminders(pet_id);
create index if not exists idx_reminders_due_date on reminders(due_date);
create index if not exists idx_reminders_status on reminders(status);

-- Row Level Security: only signed-in users (your staff logins) can read/write.
alter table owners enable row level security;
alter table pets enable row level security;
alter table visits enable row level security;
alter table reminders enable row level security;
alter table staff enable row level security;

create policy "Authenticated users can manage owners" on owners
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "Authenticated users can manage pets" on pets
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "Authenticated users can manage visits" on visits
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "Authenticated users can manage reminders" on reminders
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "Authenticated users can manage staff" on staff
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

-- Newer Supabase projects don't grant table access to signed-in users
-- automatically; RLS policies above still apply on top of these grants.
grant select, insert, update, delete on table owners, pets, visits, reminders, staff to authenticated;
grant usage, select on sequence owners_code_seq, pets_code_seq, visits_code_seq, reminders_code_seq to authenticated;
