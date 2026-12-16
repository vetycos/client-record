-- Adds a staff list (doctors, groomers, assistants, reception).
-- Safe to run once in the SQL Editor of an existing Vetycos project.
-- Already applied to the VETYCOS-CLOUD project.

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

alter table staff enable row level security;

drop policy if exists "Authenticated users can manage staff" on staff;
create policy "Authenticated users can manage staff" on staff
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
