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
| **Reports** | 23 reports, each filterable and exportable to **Excel, PDF and CSV**: <ul><li>Sales: daily, monthly, branch, doctor, service, category, product, collections, outstanding, expenses</li><li>Clients: spending, new vs returning, visit frequency</li><li>Clinical: grooming revenue, medicine sales, vaccination compliance, overdue vaccinations, vaccinations given</li><li>Inventory: stock valuation, movement, expiring, low stock</li><li>Follow-ups: calling list</li></ul> |
| **Settings** | <ul><li>Clinic details and branches; users and roles</li><li>Billing categories and services with prices</li><li>Vaccines, protocols and interval presets (set by your vets, nothing hard-coded)</li><li>Reminder message template; audit log; import; backup</li></ul> |

### Honest limitations
- **WhatsApp is manual.** The WhatsApp button opens WhatsApp with the message pre-filled and staff press Send. No message is ever sent automatically, and the app never claims one was. Automatic sending needs a WhatsApp Business API provider account. It can be added once you have one.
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
- **Security:**
  - Passwords are hashed with bcrypt; accounts lock after 5 failed sign-ins.
  - Session cookies are httpOnly and expire after 7 days.
  - Every page and action checks the role's permissions and the user's branch access on the server.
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

1. **Database.** Create a Supabase project (choose the Mumbai region). Then copy *Project Settings → Database → Connection string → Session pooler* (port 5432).
   - On a paid plan, turn on daily backups / point-in-time recovery.
2. **Environment variables.** Set these in Vercel, or in `.env.local` for a local run:
   ```
   DATABASE_URL=postgresql://…           # from step 1
   DATABASE_SSL=no-verify                # for Supabase; leave empty for a local database
   CRON_SECRET=<long random string>      # protects /api/cron
   ```
3. **Create the tables.** Run this from a computer with the repository and `DATABASE_URL` set:
   ```bash
   npm install
   ```
   ```bash
   npm run db:migrate
   ```
   Migrations are safe to re-run, because each one applies only once.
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

**Restore** into a new, empty database. Then point `DATABASE_URL` at it and redeploy.
```bash
psql "$NEW_DATABASE_URL" -c 'create extension if not exists pgcrypto; create extension if not exists pg_trgm;'
```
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
Restoring a dump into a fresh database and comparing record counts has been tested.

**Your data stays yours.** It lives in your own database account, can be exported in full at any time in open formats (SQL, Excel, JSON, CSV), and the application has no other copy.

---

## Development

```bash
npm run typecheck
```
To run the tests, point `DATABASE_URL` at a throwaway database whose name contains "test":
```bash
DATABASE_URL=postgresql://…/vetycos_test npm test
```
```bash
npm run build
```

The tests run against a real Postgres database and cover:
- The main clinic workflows (new client + vaccination; grooming; tick-and-flea dispensed for home; a returning pet's full history).
- Duplicate prevention and merging.
- Expired-stock overrides; insufficient stock rolling back the whole bill.
- Cancellation and refund authorization.
- The reminder lifecycle; transfers and adjustments.
- All three import types, including re-import, and settings guards.

Project layout:
```
db/migrations/        SQL schema, master data, legacy import
scripts/              migrate, create-admin, sample-data, backup
src/server/domain/    business rules (framework-independent, unit-tested)
src/server/           auth, queries, reports, exports, PDF
src/app/(app)/        application pages        src/app/actions/  server actions
src/components/       UI components            tests/            workflow tests
```
