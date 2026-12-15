# VETYCOS CLOUD

Clinic management system for **VETYCOS** (Shastri Nagar and Marble Market branches, Jammu). It covers billing, client and pet records, medical history, vaccination/deworming/tick-flea/grooming tracking, reminders and follow-ups, inventory, suppliers, reports, and imports. Everything is stored in a PostgreSQL database. The browser never holds the data.

---

## What it does

| Area | Highlights |
|---|---|
| **Dashboard** | <ul><li>Today/yesterday/week/month/custom, per branch or all</li><li>Sales by cash/UPI/card/credit; consultations, vaccinations, grooming, surgeries and home visits</li><li>Expenses and stock alerts</li><li>Upcoming care and pending follow-ups</li></ul> |
| **Billing / POS** | <ul><li>Client and pet search, plus inline registration</li><li>Multiple items, item and bill discounts, cash/UPI/card/split payments, paid/partial/unpaid</li><li>Unique numbers per branch and financial year (`SN/26-27/00001`), A4 print and PDF</li><li>Balance collection; refunds and cancellations need a reason and admin authorization</li><li>Products deduct stock automatically (FEFO by batch). The expense book is included.</li></ul> |
| **Clinical safety** | <ul><li>A billed vaccination or treatment stays **pending** until staff confirm it was administered or dispensed. Billing alone never marks it given.</li><li>A vaccine billed as a service is deducted from stock only when administration is confirmed.</li></ul> |
| **Clients (CRM)** | <ul><li>Unique IDs; duplicate prevention by mobile/WhatsApp/alternate number; merging of verified duplicates</li><li>Profile shows spend, outstanding, last visit, next appointment, reminders and transactions</li><li>Consent flags</li></ul> |
| **Pets & medical history** | <ul><li>Full profile, photo and documents</li><li>"At a glance": first visit, visit count, purposes, doctors, vaccinations, treatments, charges, expected return</li><li>Chronological visit timeline and visit notes with follow-up</li></ul> |
| **Vaccinations / Deworming / Tick & Flea / Grooming** | <ul><li>Trackers with Overdue, Today, Tomorrow, 7 days, 30 days, Completed and "No next due date" buckets</li><li>Quick actions: Call, WhatsApp, Mark contacted, Book appointment, Reschedule, Notes</li><li>Batch and expiry recorded; expired stock blocked without authorized override</li></ul> |
| **Follow-ups** | <ul><li>One daily calling list across all reminder types</li><li>Every attempt logged with date, time and outcome</li><li>Printable, with Excel export</li></ul> |
| **Appointments** | Booking, rescheduling and status. Booking from a reminder links the two. |
| **Inventory** | <ul><li>9 categories with per-branch, per-batch stock</li><li>Stock inward (purchases), branch transfers, count adjustments, damaged/expired write-offs, opening stock</li><li>Immutable stock ledger; low/expiring/expired alerts; valuation</li></ul> |
| **Suppliers** | Supplier records with purchase history. |
| **Reports** | 24 reports, each filterable and exportable to **Excel, PDF and CSV**: <ul><li>Sales: daily, monthly, branch, doctor, service, category, product, collections, outstanding, expenses</li><li>Clients: spending, visit purposes (what each client comes for most, with spend per purpose and amount due), new vs returning, visit frequency</li><li>Clinical: grooming revenue, medicine sales, vaccination compliance, overdue vaccinations, vaccinations given</li><li>Inventory: stock valuation, movement, expiring, low stock</li><li>Follow-ups: calling list</li></ul> |
| **Settings** | <ul><li>Clinic details and branches; users and roles</li><li>Billing categories and services with prices</li><li>Vaccines, protocols and interval presets (set by your vets, nothing hard-coded)</li><li>Reminder message template; audit log; import; backup</li></ul> |

### Honest limitations
- **WhatsApp is manual.** The WhatsApp button opens WhatsApp with the message pre-filled and staff press Send. No message is ever sent automatically, and the app never claims one was. Automatic sending needs a WhatsApp Business API provider account. It can be added once you have one.
- **Clinical records are shared between the two branches; money and stock are not.** Clients, pets, visits, vaccinations, treatments, reminders and documents are visible at both branches, so a patient's history is available wherever they are seen and duplicate profiles are avoided. Invoices, payments, refunds, expenses, stock, purchases, transfers and the related reports are separated per branch in the database itself (see *Security*).
- **Uploads are limited to 4 MB per file** (the hosting platform, Vercel, accepts at most 4.5 MB per request). Scan documents at a lower resolution or split large Excel files.
- **No vaccine protocols or prices ship with the system.** Your veterinarians configure them under *Settings → Vaccines & intervals* and *Settings → Billing categories & services*. The demo data (`npm run db:sample`) contains clearly labelled **DEMO** protocols and prices for trying the system only.

---

## Architecture

```
Browser ──► Next.js 16 (App Router, server components + server actions) ──► PostgreSQL (schema "vc")
              │  src/proxy.ts               cookie gate + security headers
              │  src/server/auth.ts         sessions (httpOnly cookie, hashed token), roles, branch access
              │  src/server/domain/*.ts     all business rules (billing, stock, clinical, reminders, import…)
              │  src/app/(app)/…            pages;  src/app/actions/… form actions
              │  src/app/api/…              PDF invoices, exports/backups, documents, cron
```

- **Database:** plain SQL migrations in `db/migrations`. All tables are in the `vc` schema. Each important operation runs in one transaction, so either everything saves or nothing does. Stock rows are locked (`SELECT … FOR UPDATE`) so two tills cannot sell the same last item. Invoice numbers come from a locked counter.
- **Ledger and audit:** stock changes go only through `vc.stock_movements`. Creates, updates, cancellations, refunds, overrides, merges, imports and exports are written to `vc.audit_log`, which the app never edits or deletes.
- **No silent deletion:** cancelled invoices, merged clients, inactive pets and users are kept and marked, never removed.
  - **Documents** (lab reports, X-rays, prescriptions…) are never deleted. *Remove* asks for a reason and archives the file: it leaves the pet's file but is kept, and an administrator can view and restore it from the pet page.
  - **Medical-record history:** every change to a visit, vaccination, deworming, tick/flea or grooming record, pet, client or document is copied by the database into `vc.record_revisions` (previous version, who, when). Edited visit notes show a *History* link with every earlier version.
- **Security:**
  - Passwords are hashed with bcrypt; accounts lock after 5 failed sign-ins.
  - Session cookies are httpOnly and expire after 7 days.
  - Every page and action checks the role's permissions and the user's branch access on the server.
  - **Branch isolation in the database.** Every query made for a signed-in user runs as the restricted database role `vetycos_app` with that user's branches attached to the transaction. PostgreSQL row-level security (`db/migrations/004_security.sql`) then hides and refuses rows of other branches in invoices, invoice items, payments, expenses, stock batches, stock movements, purchases, transfers and imports. This holds even for a query that forgets to filter by branch. The app also checks the branch itself (invoice view/print/PDF, client profile, clinical recording, stock use). Internal jobs (cron, full admin backup) and command-line scripts run without these restrictions.
  - **Append-only records.** The app role cannot change or delete payments, the stock ledger, the audit log, reminder contact logs or revision history, and cannot delete clients, pets, medical records or documents.
  - **Admin authorization lockout.** Refunds, cancellations and expired-stock overrides approved with an admin's email and password are locked for 15 minutes after 5 wrong passwords. The count is kept per staff member and per admin account, the lock also applies to a correct password, and the lock is written to the audit log. There is also a limit of 10 attempts per staff member per minute. This lock is separate from the sign-in lock.
  - **Uploads** are checked by size (4 MB) and by their actual content (real JPG/PNG/WEBP/GIF/HEIC/PDF, real .xlsx/CSV), not just the file name; the browser refuses oversized files before sending them.
  - The Supabase API roles (`anon`, `authenticated`) have no access to the `vc` schema.
- **Roles:**

  | Role | Access |
  |---|---|
  | Admin | Everything |
  | Reception | Billing, clients, pets, appointments, reminders, expenses |
  | Doctor | Medical records, vaccinations, clinical reports, vaccine protocols, expired-vaccine override |
  | Inventory | Stock, suppliers, inventory reports |
  | Staff | Clients/pets view, appointments, reminders, grooming |

  Exact lists are under *Settings → Users & roles*.

---

## Setting up (production)

You need a hosted PostgreSQL database and a Node.js host. A recommended low-maintenance setup is **Supabase (database) + Vercel (website)**. Any Postgres 14+ and any Node 20+ host also works.

1. **Database.** Create a Supabase project (choose the Mumbai region, and put the Vercel project in the same region, `bom1`, so database round trips stay short). From *Project Settings → Database → Connection string* you need two URIs:
   - **Session pooler** (port 5432), for running the migrations.
   - **Transaction pooler** (port 6543), for the website on Vercel.
   - Also download the **SSL certificate** on the same page.
   - On a paid plan, turn on daily backups / point-in-time recovery.
   - Under *Authentication*, turn off public sign-ups. VETYCOS CLOUD has its own logins and does not use Supabase Auth.
2. **Environment variables.** Set these in Vercel (*Settings → Environment Variables*):
   ```
   DATABASE_URL=postgresql://…:6543/postgres   # transaction pooler URI from step 1
   DATABASE_POOL_MAX=2
   DATABASE_SSL=verify                          # encrypted, with the server certificate checked
   DATABASE_CA_CERT=-----BEGIN CERTIFICATE-----\n…   # contents of the SSL certificate from step 1
   CRON_SECRET=<long random string>             # protects /api/cron
   ```
   `DATABASE_SSL=no-verify` still works, but it encrypts without checking the certificate; use it only if you cannot set `DATABASE_CA_CERT`. See `.env.example` for all options.
3. **Create or update the tables — always before deploying new code.** Run this from a computer with the repository, using the *session pooler* URI:
   ```bash
   npm install
   ```
   ```bash
   DATABASE_URL='postgresql://…:5432/postgres' DATABASE_SSL=verify DATABASE_CA_CERT="$(cat path/to/downloaded-certificate.crt)" npm run db:migrate
   ```
   - Each migration applies only once, so re-running is safe. Every run also re-applies the database privileges (`db/security.sql`).
   - Migration `004_security.sql` creates the restricted role `vetycos_app`, turns on row-level security and adds the revision history. It changes no existing rows.
   - Run the migrations **before** deploying this version: the new code expects the `vetycos_app` role, while the previous code keeps working on the migrated database.
   - The migrations work with Supabase's standard `extensions` schema (and with plain PostgreSQL).
4. **Deploy.**
   - Import the GitHub repository in Vercel and deploy.
   - `vercel.json` schedules the nightly housekeeping job. It removes expired sessions and marks old unattended appointments as no-shows. It never deletes clinic data.
5. **First admin.** Open `https://<your-site>/setup` and create the first administrator. The page only works while no user exists. Alternatively:
   ```bash
   npm run db:create-admin -- you@example.com "Your Name" 'StrongPassw0rd'
   ```
6. **Configure:**
   - *Settings → Clinic & branches*: details printed on invoices.
   - *Users & roles*: create staff accounts. Each gets a temporary password they must change.
   - *Billing categories & services*: your prices.
   - *Vaccines & intervals*: your protocols.
   - Then add products and stock through *Inventory*, or import them.

### Running locally
```bash
npm install
```
```bash
cp .env.example .env.local
```
Edit `.env.local`, then:
```bash
npm run db:migrate
```
```bash
npm run dev
```
Then open http://localhost:3000/setup.

For a demo database, run `npm run db:sample`. It refuses to run if real data exists. Every demo user's password is `Vetycos@2026`: `admin@`, `reception@`, `bhavya@`, `kamil@`, `stock@` and `groomer@vetycos.in`.

---

## Importing existing records (Excel / CSV)

*Settings → Import data* handles three kinds of file:
- **Clients & pets**, optionally with last vaccination and next due date.
- **Products & opening stock.**
- **Historical sales.** These appear in reports and outstanding balances but never change stock.

1. Upload a `.xlsx` or `.csv` file (old `.xls`: open it in Excel and *Save As* `.xlsx`).
2. Match your columns to the system's fields. Likely matches are pre-selected.
3. **Preview.** Every row is marked *new*, *link/add*, *already present* or *invalid* with the reason. Nothing has been saved yet.
4. **Import.** Valid rows are saved; any row that fails on its own is rolled back individually and listed.

Rules that protect existing data:
- **Matching:** clients are matched by mobile number, pets by name under the same owner, and products by name and category.
- **No overwrites:** existing records are linked, never changed.
- **Safe re-imports:** importing the same file twice adds nothing.
- **Dates:** read as **DD/MM/YYYY** (Indian format), ISO dates, `31-Jan-2025`, or Excel dates.

## Earlier version of this app (Supabase tables)

The previous version stored owners, pets, visits and reminders in `public.*` tables. Migration `003_legacy_import.sql` copies them into the new system **without modifying or deleting the originals**:
- The old IDs are kept as `legacy_code`.
- Old reminders stay open on the follow-up lists.

Sign-ins from the old system are not carried over: create the first admin via `/setup`, then add staff.

**Retiring the old app (recommended at cutover).** The old tables still carry the old Supabase policies, which let *any* signed-in Supabase Auth user read, change or delete every old record through Supabase's public API, with no branch separation. Once the old app is no longer used:
1. Turn off sign-ups in Supabase Auth.
2. Run `select vc.import_legacy();` once more (as an administrator in the Supabase SQL editor), so nothing entered in the old app is missed.
3. Run `db/optional/retire_legacy_access.sql` in the SQL editor.

That script removes the API roles' access. It deletes and changes no data, and it can be undone (see the file). It is deliberately not part of the automatic migrations, because the old app may still be in use.

---

## Backups & recovery

Three independent layers:

1. **Database provider backups.** Enable daily backups / point-in-time recovery in Supabase (or your Postgres host). This is the primary safety net.
2. **Nightly encrypted copy (GitHub Actions).** `.github/workflows/backup.yml` runs `pg_dump` every night and stores an AES-256 encrypted dump as a private workflow artifact for 90 days.
   - To enable it, add the repository secrets `DATABASE_URL` and `BACKUP_PASSPHRASE`.
   - Keep the passphrase safe: without it the dump cannot be opened.
3. **Manual downloads:**
   - *Settings → Backup & export* downloads every table as an Excel workbook or JSON (admins only; each download is audited; password hashes are never included).
   - `npm run db:backup` writes a full SQL dump (`pg_dump`) and a JSON copy into `backups/`.

**Restore** into a new, empty database, then point `DATABASE_URL` at it and redeploy.

1. Create the extensions, in the same schema as in the database the backup came from. On Supabase they are already in the `extensions` schema; just enable *pg_trgm* under *Database → Extensions*. On plain PostgreSQL:
```bash
psql "$NEW_DATABASE_URL" -c 'create extension if not exists pgcrypto; create extension if not exists pg_trgm;'
```
2. Create the application role, which the restored security policies refer to:
```bash
psql "$NEW_DATABASE_URL" -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'vetycos_app') then create role vetycos_app nologin noinherit; end if; end \$\$;" -c "grant vetycos_app to current_user"
```
3. Load the backup (one of the two below).
For an SQL dump from `npm run db:backup`:
```bash
psql "$NEW_DATABASE_URL" -v ON_ERROR_STOP=1 -f backups/vetycos-YYYY-MM-DD-HHMM.sql
```
For the encrypted nightly artifact:
```bash
gpg --decrypt vetycos-YYYY-MM-DD.dump.gpg > vetycos.dump
```
```bash
pg_restore --no-owner -d "$NEW_DATABASE_URL" vetycos.dump
```
4. Re-apply the database privileges (backups are taken without them):
```bash
DATABASE_URL="$NEW_DATABASE_URL" npm run db:migrate
```
Restoring a dump into a fresh database this way, then comparing record counts and checking that branch isolation works on the restored copy, has been tested.

**Your data stays yours.** It lives in your own database account, can be exported in full at any time in open formats (SQL, Excel, JSON, CSV), and the application has no other copy.

---

## Development

```bash
npm run typecheck
```
To run the tests, point `DATABASE_URL` at a throwaway database whose name contains "test". The migration test also needs a user that can create databases and roles, e.g. the local `postgres` superuser:
```bash
DATABASE_URL=postgresql://…/vetycos_test npm test
```
```bash
npm run audit
```
```bash
npm run build
```

The tests run as the restricted `vetycos_app` role under row-level security, just like the website.

The tests run against a real Postgres database and cover:
- The main clinic workflows (new client + vaccination; grooming; tick-and-flea dispensed for home; a returning pet's full history).
- Duplicate prevention and merging.
- Expired-stock overrides; insufficient stock rolling back the whole bill.
- Cancellation and refund authorization.
- The reminder lifecycle; transfers and adjustments.
- All three import types, including re-import, and settings guards.
- Security (`tests/security.test.ts`):
  - branch isolation at database level, including forged requests and unfiltered SQL;
  - append-only tables;
  - admin-authorization lockout, rate limit and concurrent attempts;
  - upload limits and content checks;
  - document archive/restore;
  - visit revision history.
- Migrations (`tests/migration.test.ts`): run on freshly created Supabase-like databases (non-superuser owner, `extensions` schema, with and without pg_trgm pre-enabled), checking RLS and that the API roles have no access.
- Dependencies (`tests/dependencies.test.ts`): the installed versions include the security fixes.

Project layout:
```
db/migrations/        SQL schema, master data, legacy import, security (RLS, revisions)
db/security.sql       database privileges, re-applied by every db:migrate
db/optional/          hand-run scripts (retiring the old app's API access)
scripts/              migrate, create-admin, sample-data, backup
src/server/domain/    business rules (framework-independent, unit-tested)
src/server/           auth, queries, reports, exports, PDF
src/app/(app)/        application pages        src/app/actions/  server actions
src/components/       UI components            tests/            workflow tests
```
