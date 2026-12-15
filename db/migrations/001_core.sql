-- VETYCOS CLOUD — core schema
-- Everything lives in the "vc" schema so that the legacy public.owners /
-- public.pets / public.visits / public.reminders tables are never modified.

-- Extensions. Supabase keeps extensions in a dedicated "extensions" schema
-- (and may already have pgcrypto installed there); plain Postgres uses public.
-- Install into "extensions" when that schema exists, then put whichever
-- schema actually holds pg_trgm on this migration's search_path so that the
-- gin_trgm_ops operator class below resolves in both setups.
do $ext$
begin
  if exists (select 1 from pg_namespace where nspname = 'extensions') then
    create extension if not exists pgcrypto with schema extensions;
    create extension if not exists pg_trgm with schema extensions;
  else
    create extension if not exists pgcrypto;
    create extension if not exists pg_trgm;
  end if;
end
$ext$;

create schema if not exists vc;
select set_config('search_path',
  'vc, public' || coalesce((select ', ' || quote_ident(n.nspname)
                             from pg_extension e join pg_namespace n on n.oid = e.extnamespace
                            where e.extname = 'pg_trgm' and n.nspname not in ('vc', 'public')), ''),
  true);

-- Clinic "today" is always computed in Indian Standard Time.
create or replace function vc.today() returns date language sql stable as
$$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- ---------------------------------------------------------------------------
-- Organisation, users, sessions, settings, audit
-- ---------------------------------------------------------------------------

create table vc.branches (
  id serial primary key,
  code text not null unique,
  name text not null,
  address text,
  phone text,
  email text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table vc.users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  role text not null check (role in ('admin','reception','doctor','inventory','staff')),
  phone text,
  password_hash text not null,
  active boolean not null default true,
  must_change_password boolean not null default false,
  failed_logins int not null default 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index users_email_uq on vc.users (lower(email));

-- Non-admin users only see the branches they are assigned to.
create table vc.user_branches (
  user_id uuid not null references vc.users(id) on delete cascade,
  branch_id int not null references vc.branches(id) on delete cascade,
  primary key (user_id, branch_id)
);

create table vc.sessions (
  id text primary key,              -- sha256 of the cookie token, never the token itself
  user_id uuid not null references vc.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ip text,
  user_agent text
);
create index sessions_user_idx on vc.sessions(user_id);

create table vc.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references vc.users(id)
);

create table vc.audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id uuid references vc.users(id),
  user_name text,
  action text not null,
  entity text not null,
  entity_id text,
  branch_id int references vc.branches(id),
  details jsonb
);
create index audit_at_idx on vc.audit_log(at desc);
create index audit_entity_idx on vc.audit_log(entity, entity_id);

-- Atomic counters (invoice numbers per branch & financial year, etc.)
create table vc.counters (
  key text primary key,
  value bigint not null
);

create sequence vc.client_code_seq;
create sequence vc.pet_code_seq;
create sequence vc.visit_code_seq;
create sequence vc.appointment_code_seq;
create sequence vc.product_code_seq;
create sequence vc.purchase_code_seq;
create sequence vc.transfer_code_seq;

-- ---------------------------------------------------------------------------
-- Clients & pets
-- ---------------------------------------------------------------------------

create table vc.clients (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('C-' || lpad(nextval('vc.client_code_seq')::text, 5, '0')),
  name text not null check (length(trim(name)) > 0),
  mobile text,
  mobile_norm text,                         -- last 10 digits, used for duplicate detection
  whatsapp text,
  alt_phone text,
  email text,
  address text,
  preferred_branch_id int references vc.branches(id),
  notes text,
  consent_reminders boolean not null default true,
  consent_marketing boolean not null default false,
  consent_recorded_at timestamptz,
  registered_on date not null default vc.today(),
  merged_into uuid references vc.clients(id),   -- set when this record was linked into another
  active boolean not null default true,
  legacy_code text,
  legacy_id uuid unique,
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index clients_mobile_idx on vc.clients(mobile_norm);
create index clients_name_trgm on vc.clients using gin (name gin_trgm_ops);

create table vc.documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references vc.clients(id) on delete cascade,
  pet_id uuid,
  visit_id uuid,
  kind text not null check (kind in ('pet_photo','prescription','lab_report','photo','xray_scan','consent_form','other')),
  title text,
  filename text not null,
  mime text not null,
  size_bytes int not null,
  data bytea not null,
  uploaded_by uuid references vc.users(id),
  created_at timestamptz not null default now()
);

create table vc.pets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('P-' || lpad(nextval('vc.pet_code_seq')::text, 5, '0')),
  client_id uuid not null references vc.clients(id),
  name text not null check (length(trim(name)) > 0),
  species text not null default 'Dog',
  breed text,
  gender text check (gender in ('Male','Female','Unknown')),
  dob date,
  dob_estimated boolean not null default false,
  colour text,
  weight_kg numeric(7,2),
  microchip text,
  sterilized text not null default 'Unknown' check (sterilized in ('Yes','No','Unknown')),
  allergies text,
  conditions text,
  medical_notes text,
  photo_doc_id uuid references vc.documents(id) on delete set null,
  deceased boolean not null default false,
  active boolean not null default true,
  legacy_code text,
  legacy_id uuid unique,
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pets_client_idx on vc.pets(client_id);
create index pets_name_trgm on vc.pets using gin (name gin_trgm_ops);
create unique index pets_microchip_uq on vc.pets(microchip) where microchip is not null and microchip <> '';

alter table vc.documents add constraint documents_pet_fk foreign key (pet_id) references vc.pets(id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Inventory
-- ---------------------------------------------------------------------------

create table vc.product_categories (
  id serial primary key,
  name text not null unique,
  batch_tracked boolean not null default false,  -- medicines/vaccines/injections: batch & expiry required
  sort int not null default 0,
  active boolean not null default true
);

create table vc.suppliers (
  id serial primary key,
  name text not null,
  contact_person text,
  phone text,
  email text,
  address text,
  gstin text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table vc.products (
  id serial primary key,
  code text not null unique default ('PR-' || lpad(nextval('vc.product_code_seq')::text, 5, '0')),
  name text not null,
  category_id int not null references vc.product_categories(id),
  manufacturer text,
  supplier_id int references vc.suppliers(id),
  unit text not null default 'pcs',
  purchase_price numeric(12,2) not null default 0,
  selling_price numeric(12,2) not null default 0,
  min_stock numeric(12,2) not null default 0,
  barcode text,
  -- Whether selling/using this product can lead to a clinical record (never automatic).
  clinical_use text not null default 'none' check (clinical_use in ('none','vaccination','deworming','tick_flea')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index products_name_uq on vc.products(lower(name));

create table vc.product_batches (
  id serial primary key,
  product_id int not null references vc.products(id),
  branch_id int not null references vc.branches(id),
  batch_no text not null default '',
  expiry_date date,
  qty numeric(12,2) not null default 0,
  purchase_price numeric(12,2),
  purchase_date date,
  supplier_id int references vc.suppliers(id),
  created_at timestamptz not null default now()
);
create unique index batches_uq on vc.product_batches(product_id, branch_id, batch_no, coalesce(expiry_date, '9999-12-31'::date));
create index batches_product_branch_idx on vc.product_batches(product_id, branch_id);

create table vc.purchases (
  id serial primary key,
  code text not null unique default ('PO-' || lpad(nextval('vc.purchase_code_seq')::text, 5, '0')),
  supplier_id int references vc.suppliers(id),
  branch_id int not null references vc.branches(id),
  supplier_invoice_no text,
  purchase_date date not null default vc.today(),
  total numeric(12,2) not null default 0,
  notes text,
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now()
);

create table vc.purchase_items (
  id serial primary key,
  purchase_id int not null references vc.purchases(id) on delete cascade,
  product_id int not null references vc.products(id),
  batch_id int references vc.product_batches(id),
  batch_no text,
  expiry_date date,
  qty numeric(12,2) not null check (qty > 0),
  unit_cost numeric(12,2) not null default 0,
  line_total numeric(12,2) not null default 0
);

create table vc.stock_transfers (
  id serial primary key,
  code text not null unique default ('TR-' || lpad(nextval('vc.transfer_code_seq')::text, 5, '0')),
  from_branch_id int not null references vc.branches(id),
  to_branch_id int not null references vc.branches(id),
  transferred_on date not null default vc.today(),
  notes text,
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now(),
  check (from_branch_id <> to_branch_id)
);

-- Every change in stock is recorded here (immutable ledger).
create table vc.stock_movements (
  id bigserial primary key,
  at timestamptz not null default now(),
  product_id int not null references vc.products(id),
  batch_id int references vc.product_batches(id),
  branch_id int not null references vc.branches(id),
  qty_change numeric(12,2) not null,
  movement_type text not null check (movement_type in (
    'opening','import','purchase','sale','sale_reversal','administered','administered_reversal',
    'transfer_out','transfer_in','adjustment','damaged','expired','return_to_supplier')),
  ref_table text,
  ref_id text,
  unit_cost numeric(12,2),
  expired_override boolean not null default false,
  notes text,
  user_id uuid references vc.users(id)
);
create index movements_product_idx on vc.stock_movements(product_id, at desc);
create index movements_ref_idx on vc.stock_movements(ref_table, ref_id);
create index movements_at_idx on vc.stock_movements(at desc);

-- ---------------------------------------------------------------------------
-- Clinical masters
-- ---------------------------------------------------------------------------

create table vc.vaccines (
  id serial primary key,
  name text not null unique,
  species text[] not null default '{Dog}',
  diseases text,
  default_manufacturer text,
  product_id int references vc.products(id),   -- inventory item that is used when administered
  notes text,
  active boolean not null default true
);

-- Veterinarian-configurable protocol steps. These are *suggestions* only:
-- the next due date is always entered/approved by staff when recording.
create table vc.vaccine_protocols (
  id serial primary key,
  vaccine_id int not null references vc.vaccines(id) on delete cascade,
  species text not null,
  step_label text not null,
  min_age_weeks int,
  next_due_after_days int,
  notes text,
  sort int not null default 0,
  active boolean not null default true
);

-- Suggested re-treatment intervals for deworming, tick/flea and grooming products/services.
create table vc.interval_presets (
  id serial primary key,
  kind text not null check (kind in ('deworming','tick_flea','grooming','follow_up')),
  label text not null,
  days int not null check (days > 0),
  sort int not null default 0,
  active boolean not null default true
);

-- ---------------------------------------------------------------------------
-- Billing
-- ---------------------------------------------------------------------------

create table vc.service_categories (
  id serial primary key,
  name text not null unique,
  kind text not null check (kind in ('consultation','grooming','pet_shop','medicine','vaccination','ultrasound','surgery','home_visit','deworming','tick_flea','other')),
  doctor_id uuid references vc.users(id),   -- e.g. "Dr Bhavya – Consultation"
  sort int not null default 0,
  active boolean not null default true
);

create table vc.services (
  id serial primary key,
  category_id int not null references vc.service_categories(id),
  name text not null,
  price numeric(12,2) not null default 0,
  -- What clinical record the item may lead to after billing. Never recorded automatically:
  clinical_action text not null default 'none' check (clinical_action in ('none','consultation','vaccination','deworming','tick_flea','grooming','surgery')),
  vaccine_id int references vc.vaccines(id),
  product_id int references vc.products(id),   -- consumed product, if any (e.g. vaccine vial)
  active boolean not null default true,
  unique (category_id, name)
);

create table vc.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null unique,
  branch_id int not null references vc.branches(id),
  client_id uuid references vc.clients(id),
  pet_id uuid references vc.pets(id),
  walk_in_name text,
  invoice_at timestamptz not null default now(),
  invoice_date date not null default vc.today(),
  subtotal numeric(12,2) not null default 0,
  item_discount numeric(12,2) not null default 0,
  bill_discount numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  paid numeric(12,2) not null default 0,       -- total payments received
  refunded numeric(12,2) not null default 0,   -- total refunded to the client
  balance numeric(12,2) not null default 0,
  payment_status text not null default 'unpaid' check (payment_status in ('paid','partial','unpaid')),
  status text not null default 'active' check (status in ('active','cancelled')),
  source text not null default 'pos' check (source in ('pos','import','legacy')),
  notes text,
  cancelled_at timestamptz,
  cancel_reason text,
  cancelled_by uuid references vc.users(id),
  cancel_authorized_by uuid references vc.users(id),
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now()
);
create index invoices_date_idx on vc.invoices(invoice_date);
create index invoices_client_idx on vc.invoices(client_id);
create index invoices_pet_idx on vc.invoices(pet_id);

create table vc.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references vc.invoices(id) on delete cascade,
  line_no int not null,
  item_type text not null check (item_type in ('service','product')),
  service_id int references vc.services(id),
  product_id int references vc.products(id),
  category_name text,                  -- billing category at time of sale (for reports)
  category_kind text,
  description text not null,
  pet_id uuid references vc.pets(id),
  doctor_id uuid references vc.users(id),
  qty numeric(12,2) not null check (qty > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  line_total numeric(12,2) not null,
  cost_total numeric(12,2) not null default 0,
  clinical_action text not null default 'none',
  clinical_status text not null default 'not_applicable'
    check (clinical_status in ('not_applicable','pending','administered','dispensed','declined','recorded')),
  clinical_record_id uuid,
  expired_override boolean not null default false
);
create index invoice_items_invoice_idx on vc.invoice_items(invoice_id);
create index invoice_items_pending_idx on vc.invoice_items(clinical_status) where clinical_status = 'pending';

create table vc.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references vc.invoices(id),
  branch_id int not null references vc.branches(id),
  kind text not null default 'payment' check (kind in ('payment','refund')),
  mode text not null check (mode in ('cash','upi','card','other')),
  amount numeric(12,2) not null check (amount > 0),
  paid_at timestamptz not null default now(),
  paid_date date not null default vc.today(),
  reference text,
  reason text,
  authorized_by uuid references vc.users(id),
  received_by uuid references vc.users(id),
  created_at timestamptz not null default now()
);
create index payments_date_idx on vc.payments(paid_date);
create index payments_invoice_idx on vc.payments(invoice_id);

create table vc.expenses (
  id serial primary key,
  branch_id int not null references vc.branches(id),
  spent_on date not null default vc.today(),
  category text not null,
  description text,
  amount numeric(12,2) not null check (amount > 0),
  mode text not null default 'cash' check (mode in ('cash','upi','card','bank','other')),
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Medical history
-- ---------------------------------------------------------------------------

create table vc.visits (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('V-' || lpad(nextval('vc.visit_code_seq')::text, 6, '0')),
  pet_id uuid not null references vc.pets(id),
  client_id uuid not null references vc.clients(id),
  branch_id int references vc.branches(id),
  visit_at timestamptz not null default now(),
  visit_type text not null default 'consultation' check (visit_type in (
    'consultation','vaccination','deworming','tick_flea','grooming','surgery','ultrasound',
    'follow_up','home_visit','pet_shop','other')),
  doctor_id uuid references vc.users(id),
  doctor_name text,
  purpose text,
  complaint text,
  diagnosis text,
  treatment text,
  prescription text,
  weight_kg numeric(7,2),
  temperature_c numeric(4,1),
  doctor_notes text,
  follow_up_date date,
  follow_up_reason text,
  invoice_id uuid references vc.invoices(id),
  legacy_amount numeric(12,2),
  legacy_id uuid unique,
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index visits_pet_idx on vc.visits(pet_id, visit_at desc);
create index visits_at_idx on vc.visits(visit_at);
create index visits_invoice_idx on vc.visits(invoice_id);

alter table vc.documents add constraint documents_visit_fk foreign key (visit_id) references vc.visits(id) on delete set null;

create table vc.vaccinations (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references vc.pets(id),
  client_id uuid not null references vc.clients(id),
  visit_id uuid references vc.visits(id),
  invoice_item_id uuid references vc.invoice_items(id),
  vaccine_id int references vc.vaccines(id),
  vaccine_name text not null,
  manufacturer text,
  batch_id int references vc.product_batches(id),
  batch_no text,
  expiry_date date,
  administered_on date not null,
  administered_by uuid references vc.users(id),
  administered_by_name text,
  next_due_date date,
  branch_id int references vc.branches(id),
  expired_override boolean not null default false,
  notes text,
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now()
);
create index vaccinations_pet_idx on vc.vaccinations(pet_id, administered_on desc);

create table vc.dewormings (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references vc.pets(id),
  client_id uuid not null references vc.clients(id),
  visit_id uuid references vc.visits(id),
  invoice_item_id uuid references vc.invoice_items(id),
  mode text not null default 'administered' check (mode in ('administered','dispensed')),
  given_on date not null,
  product_id int references vc.products(id),
  batch_id int references vc.product_batches(id),
  medicine_name text not null,
  dosage text,
  weight_kg numeric(7,2),
  given_by uuid references vc.users(id),
  given_by_name text,
  next_due_date date,
  branch_id int references vc.branches(id),
  notes text,
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now()
);
create index dewormings_pet_idx on vc.dewormings(pet_id, given_on desc);

create table vc.tick_flea_treatments (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references vc.pets(id),
  client_id uuid not null references vc.clients(id),
  visit_id uuid references vc.visits(id),
  invoice_item_id uuid references vc.invoice_items(id),
  mode text not null default 'administered' check (mode in ('administered','dispensed')),
  given_on date not null,
  product_id int references vc.products(id),
  batch_id int references vc.product_batches(id),
  product_name text not null,
  product_category text,   -- oral tablet, spot-on, collar, spray, shampoo, injection
  dosage text,
  weight_kg numeric(7,2),
  given_by uuid references vc.users(id),
  given_by_name text,
  next_due_date date,
  branch_id int references vc.branches(id),
  notes text,
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now()
);
create index tickflea_pet_idx on vc.tick_flea_treatments(pet_id, given_on desc);

create table vc.groomings (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references vc.pets(id),
  client_id uuid not null references vc.clients(id),
  visit_id uuid references vc.visits(id),
  invoice_item_id uuid references vc.invoice_items(id),
  groomed_on date not null,
  service text not null,
  groomer_id uuid references vc.users(id),
  groomer_name text,
  amount numeric(12,2),
  next_due_date date,
  branch_id int references vc.branches(id),
  notes text,
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now()
);
create index groomings_pet_idx on vc.groomings(pet_id, groomed_on desc);

-- ---------------------------------------------------------------------------
-- Appointments & the reminder engine
-- ---------------------------------------------------------------------------

create table vc.appointments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('A-' || lpad(nextval('vc.appointment_code_seq')::text, 5, '0')),
  client_id uuid not null references vc.clients(id),
  pet_id uuid references vc.pets(id),
  branch_id int not null references vc.branches(id),
  appt_type text not null check (appt_type in ('consultation','vaccination','deworming','tick_flea','grooming','surgery','ultrasound','home_visit','follow_up','other')),
  scheduled_at timestamptz not null,
  duration_min int not null default 30,
  staff_id uuid references vc.users(id),
  status text not null default 'scheduled' check (status in ('scheduled','checked_in','completed','cancelled','no_show')),
  reminder_id uuid,
  notes text,
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index appointments_at_idx on vc.appointments(scheduled_at);

-- Reminders are generated automatically from the next-due dates of clinical
-- records (vaccination, deworming, tick/flea, grooming, visit follow-ups).
create table vc.reminders (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references vc.pets(id),
  client_id uuid not null references vc.clients(id),
  branch_id int references vc.branches(id),
  reminder_type text not null check (reminder_type in ('vaccination','deworming','tick_flea','grooming','medical_followup','post_surgery','other')),
  title text not null,
  item_key text,                 -- e.g. vaccine id / product name: a new record of the same item completes the old reminder
  due_date date not null,
  original_due_date date not null,
  source_table text,
  source_id uuid,
  status text not null default 'open' check (status in ('open','completed','cancelled')),
  contact_status text not null default 'not_contacted' check (contact_status in (
    'not_contacted','called_no_answer','spoke_to_client','whatsapp_sent','appointment_booked',
    'client_declined','rescheduled','completed')),
  last_contacted_at timestamptz,
  appointment_id uuid references vc.appointments(id),
  notes text,
  completed_at timestamptz,
  completed_by_source text,
  legacy_id uuid unique,
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reminders_due_idx on vc.reminders(status, due_date);
create index reminders_pet_idx on vc.reminders(pet_id);

alter table vc.appointments add constraint appointments_reminder_fk foreign key (reminder_id) references vc.reminders(id) on delete set null;

create table vc.reminder_contacts (
  id uuid primary key default gen_random_uuid(),
  reminder_id uuid not null references vc.reminders(id) on delete cascade,
  contacted_at timestamptz not null default now(),
  channel text not null default 'call' check (channel in ('call','whatsapp','in_person','sms','other')),
  outcome text not null,
  notes text,
  user_id uuid references vc.users(id),
  user_name text
);
create index reminder_contacts_idx on vc.reminder_contacts(reminder_id, contacted_at desc);

-- ---------------------------------------------------------------------------
-- Data import staging (Excel/CSV preview before commit)
-- ---------------------------------------------------------------------------

create table vc.import_batches (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('clients_pets','products_stock','sales')),
  filename text not null,
  branch_id int references vc.branches(id),
  headers jsonb not null,
  rows jsonb not null,
  mapping jsonb,
  summary jsonb,
  status text not null default 'uploaded' check (status in ('uploaded','previewed','committed','discarded')),
  created_by uuid references vc.users(id),
  created_at timestamptz not null default now(),
  committed_at timestamptz
);
