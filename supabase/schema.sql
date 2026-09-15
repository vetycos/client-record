-- Vetycos client record schema
-- Run this once in your Supabase project's SQL Editor (Project -> SQL Editor -> New query).

create extension if not exists "pgcrypto";

create table if not exists pets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  species text not null default 'dog',
  breed text,
  color text,
  owner_name text not null,
  owner_phone text,
  owner_email text,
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

create index if not exists idx_visits_pet_id on visits(pet_id);
create index if not exists idx_reminders_pet_id on reminders(pet_id);
create index if not exists idx_reminders_due_date on reminders(due_date);
create index if not exists idx_reminders_status on reminders(status);

-- Row Level Security: only signed-in users (your staff logins) can read/write.
alter table pets enable row level security;
alter table visits enable row level security;
alter table reminders enable row level security;

create policy "Authenticated users can manage pets" on pets
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "Authenticated users can manage visits" on visits
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "Authenticated users can manage reminders" on reminders
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
