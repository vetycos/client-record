-- Migration for an already-live Vetycos database:
-- adds a real Clients table, short reference codes (C-0001 / P-0001) for
-- clients and pets, and links each pet to a client instead of storing
-- owner info directly on the pet.
--
-- Safe to run once against your existing Supabase project's SQL Editor.
-- Existing pets and their owner info are preserved and migrated automatically.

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

alter table clients enable row level security;

drop policy if exists "Authenticated users can manage clients" on clients;
create policy "Authenticated users can manage clients" on clients
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

-- Create one client per distinct existing pet owner.
insert into clients (name, phone, email)
select distinct owner_name, owner_phone, owner_email
from pets
where owner_name is not null;

-- Link pets to their new client record.
alter table pets add column if not exists client_id uuid references clients(id);

update pets
set client_id = clients.id
from clients
where pets.client_id is null
  and pets.owner_name = clients.name
  and coalesce(pets.owner_phone, '') = coalesce(clients.phone, '')
  and coalesce(pets.owner_email, '') = coalesce(clients.email, '');

alter table pets alter column client_id set not null;

-- Give every pet a short reference code.
alter table pets add column if not exists code text unique default ('P-' || lpad(nextval('pets_code_seq')::text, 4, '0'));

-- Owner info now lives on clients; drop the old duplicated columns on pets.
alter table pets drop column if exists owner_name;
alter table pets drop column if exists owner_phone;
alter table pets drop column if exists owner_email;

create index if not exists idx_pets_client_id on pets(client_id);
