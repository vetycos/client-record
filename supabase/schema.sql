-- Vetycos client record schema
-- Run this once in your Supabase project's SQL Editor (Project -> SQL Editor -> New query).
-- If you already ran an earlier version of this file and have live data,
-- use supabase/migrations/002_clients_and_codes.sql instead — this file is
-- for brand-new projects only.

create extension if not exists "pgcrypto";

create sequence if not exists clients_code_seq;
create sequence if not exists pets_code_seq;

create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('C-' || lpad(nextval('clients_code_seq')::text, 4, '0')),
  name text not null,
  phone text,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists pets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('P-' || lpad(nextval('pets_code_seq')::text, 4, '0')),
  client_id uuid not null references clients(id) on delete cascade,
  name text not null,
  species text not null default 'dog',
  breed text,
  color text,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists visits (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references pets(id) on delete cascade,
  visit_type text not null check (visit_type in ('grooming', 'consultation')),
  visit_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists reminders (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references pets(id) on delete cascade,
  reminder_type text not null check (
    reminder_type in ('vaccination', 'deworming', 'tick_flea', 'follow_up', 'next_grooming')
  ),
  due_date date not null,
  status text not null default 'pending' check (status in ('pending', 'done')),
  notes text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create index if not exists idx_pets_client_id on pets(client_id);
create index if not exists idx_visits_pet_id on visits(pet_id);
create index if not exists idx_reminders_pet_id on reminders(pet_id);
create index if not exists idx_reminders_due_date on reminders(due_date);
create index if not exists idx_reminders_status on reminders(status);

-- Row Level Security: only signed-in users (your staff logins) can read/write.
alter table clients enable row level security;
alter table pets enable row level security;
alter table visits enable row level security;
alter table reminders enable row level security;

create policy "Authenticated users can manage clients" on clients
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "Authenticated users can manage pets" on pets
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "Authenticated users can manage visits" on visits
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "Authenticated users can manage reminders" on reminders
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
