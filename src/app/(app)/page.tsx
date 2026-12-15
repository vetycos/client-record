import Link from "next/link";
import { requireUser, hasPerm } from "@/server/auth";
import { q, one } from "@/server/db";
import { parseRange, branchFilter, type SP } from "@/server/filters";
import { reminderBucketCounts } from "@/server/queries";
import { DateBranchFilter } from "@/components/Filters";
import { Card, Empty, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { fmtDate, fmtTime, inr, label } from "@/lib/format";
import { REMINDER_TYPE_LABELS, type ReminderType } from "@/lib/constants";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("dashboard");
  const sp = await searchParams;
  const range = parseRange(sp);
  const br = branchFilter(user, sp);
  const B = br.ids;
  const fin = hasPerm(user, "dashboard.financial");
  const branches = await q<{ id: number; name: string }>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]);

  const [sales, pays, yday, ops, vacc, groomRec, appts, expenses, stockAlerts, buckets, pendingItems, todayAppts, callList, outstanding] = await Promise.all([
    one(`select coalesce(sum(total),0) total, count(*)::int n, coalesce(sum(balance),0) pending
           from vc.invoices where status='active' and invoice_date between $1 and $2 and branch_id = any($3)`, [range.from, range.to, B]),
    q<{ mode: string; net: number }>(`select mode, sum(case when kind='payment' then amount else -amount end) net from vc.payments
           where paid_date between $1 and $2 and branch_id = any($3) group by mode`, [range.from, range.to, B]),
    one(`select coalesce(sum(total),0) total from vc.invoices where status='active' and invoice_date = vc.today() - 1 and branch_id = any($1)`, [B]),
    one(`select count(distinct client_id)::int clients, count(distinct pet_id)::int pets,
            count(*) filter (where visit_type='consultation')::int consultations,
            count(*) filter (where visit_type='home_visit')::int home_visits,
            count(*) filter (where visit_type='surgery')::int surgeries
           from vc.visits where (visit_at at time zone 'Asia/Kolkata')::date between $1 and $2 and (branch_id = any($3) or branch_id is null)`, [range.from, range.to, B]),
    one(`select count(*)::int n from vc.vaccinations where administered_on between $1 and $2 and (branch_id = any($3) or branch_id is null)`, [range.from, range.to, B]),
    one(`select count(*)::int n from vc.groomings where groomed_on between $1 and $2 and (branch_id = any($3) or branch_id is null)`, [range.from, range.to, B]),
    one(`select count(*) filter (where appt_type='grooming')::int grooming, count(*) filter (where appt_type='surgery')::int surgery,
            count(*) filter (where appt_type='home_visit')::int home
           from vc.appointments where (scheduled_at at time zone 'Asia/Kolkata')::date between $1 and $2 and branch_id = any($3) and status <> 'cancelled'`, [range.from, range.to, B]),
    one(`select coalesce(sum(amount),0) total from vc.expenses where spent_on between $1 and $2 and branch_id = any($3)`, [range.from, range.to, B]),
    one(`with s as (select p.id, b.branch_id, sum(b.qty) qty, p.min_stock from vc.products p join vc.product_batches b on b.product_id = p.id
                     where p.active and b.branch_id = any($1) group by p.id, b.branch_id, p.min_stock)
         select (select count(*)::int from s where qty <= min_stock) low,
                (select count(*)::int from vc.product_batches where branch_id = any($1) and qty > 0 and expiry_date between vc.today() and vc.today() + 60) expiring,
                (select count(*)::int from vc.product_batches where branch_id = any($1) and qty > 0 and expiry_date < vc.today()) expired`, [B]),
    reminderBucketCounts(B),
    q(`select ii.id, ii.description, ii.clinical_action, i.invoice_no, i.id invoice_id, p.name pet, p.id pet_id
         from vc.invoice_items ii join vc.invoices i on i.id = ii.invoice_id left join vc.pets p on p.id = coalesce(ii.pet_id, i.pet_id)
        where ii.clinical_status = 'pending' and i.status = 'active' and i.branch_id = any($1) order by i.invoice_at desc limit 10`, [B]),
    q(`select a.*, c.name client, p.name pet from vc.appointments a join vc.clients c on c.id = a.client_id left join vc.pets p on p.id = a.pet_id
        where (a.scheduled_at at time zone 'Asia/Kolkata')::date = vc.today() and a.branch_id = any($1) and a.status <> 'cancelled' order by a.scheduled_at`, [B]),
    q(`select r.id, r.reminder_type, r.title, r.due_date, r.contact_status, c.name client, c.mobile, p.name pet, p.id pet_id
         from vc.reminders r join vc.clients c on c.id = r.client_id join vc.pets p on p.id = r.pet_id
        where r.status = 'open' and r.due_date = vc.today() + 1 and (r.branch_id is null or r.branch_id = any($1)) order by r.reminder_type limit 12`, [B]),
    one(`select coalesce(sum(balance),0) total, count(*)::int n from vc.invoices where status='active' and balance > 0 and branch_id = any($1)`, [B]),
  ]);

  const mode = (m: string) => pays.find((p) => p.mode === m)?.net ?? 0;
  const bc = (t: string, b: string) => buckets.find((x) => x.reminder_type === t && x.bucket === b)?.n ?? 0;
  const types: { t: ReminderType; href: string }[] = [
    { t: "vaccination", href: "/vaccinations" }, { t: "deworming", href: "/deworming" }, { t: "tick_flea", href: "/tick-flea" },
    { t: "grooming", href: "/grooming" }, { t: "medical_followup", href: "/follow-ups?type=medical_followup" }, { t: "post_surgery", href: "/follow-ups?type=post_surgery" },
  ];

  return (
    <div>
      <PageHeader title="Dashboard" subtitle={`${range.label} · ${br.value === "all" ? "All branches" : branches.find((b) => String(b.id) === br.value)?.name}`} />
      <DateBranchFilter range={range} branch={br.value} branches={branches} />

      {fin && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
          <Stat label="Total sales" value={inr(sales.total)} sub={`${sales.n} invoices`} tone="navy" href={`/billing/invoices?from=${range.from}&to=${range.to}`} />
          <Stat label="Cash" value={inr(mode("cash"))} tone="teal" />
          <Stat label="UPI" value={inr(mode("upi"))} tone="teal" />
          <Stat label="Card" value={inr(mode("card"))} tone="teal" />
          <Stat label="Credit / pending" value={inr(sales.pending)} sub="unpaid on these bills" tone="amber" />
          <Stat label="All outstanding" value={inr(outstanding.total)} sub={`${outstanding.n} invoices`} tone="red" href="/billing/invoices?status=due" />
          <Stat label="Expenses" value={inr(expenses.total)} tone="slate" href="/billing/expenses" />
          <Stat label="Yesterday's sales" value={inr(yday.total)} tone="slate" />
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Stat label="Clients visited" value={ops.clients} />
        <Stat label="Pets treated" value={ops.pets} />
        <Stat label="Consultations" value={ops.consultations} />
        <Stat label="Vaccinations given" value={vacc.n} href="/vaccinations?bucket=completed" />
        <Stat label="Grooming" value={groomRec.n} sub={`${appts.grooming} appointments`} />
        <Stat label="Surgeries" value={ops.surgeries} sub={`${appts.surgery} appointments`} />
        <Stat label="Home visits" value={ops.home_visits} sub={`${appts.home} appointments`} />
        <Stat label="Stock alerts" value={stockAlerts.low + stockAlerts.expiring + stockAlerts.expired} tone={stockAlerts.low + stockAlerts.expired ? "red" : "green"}
          sub={`${stockAlerts.low} low · ${stockAlerts.expiring} expiring · ${stockAlerts.expired} expired`} href="/inventory?view=alerts" />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Upcoming care reminders" className="xl:col-span-2" pad={false} actions={<Link href="/follow-ups" className="btn-secondary btn-sm">Daily calling list</Link>}>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Type</th><th className="num">Overdue</th><th className="num">Today</th><th className="num">Tomorrow</th><th className="num">Next 7 days</th><th className="num">Next 30 days</th></tr></thead>
              <tbody>
                {types.map(({ t, href }) => (
                  <tr key={t}>
                    <td><Link className="link" href={href}>{REMINDER_TYPE_LABELS[t]}</Link></td>
                    {["overdue", "today", "tomorrow", "week", "month"].map((b) => (
                      <td key={b} className="num">
                        <Link href={`${href}${href.includes("?") ? "&" : "?"}bucket=${b}`} className={bc(t, b) ? (b === "overdue" ? "font-bold text-red-600" : b === "tomorrow" || b === "today" ? "font-bold text-amber-600" : "font-semibold text-navy-700") : "text-slate-300"}>
                          {bc(t, b)}
                        </Link>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Today's appointments" pad={false} actions={<Link href="/appointments" className="btn-secondary btn-sm">All</Link>}>
          {todayAppts.length === 0 ? <Empty>No appointments today.</Empty> : (
            <ul className="divide-y divide-slate-100">
              {todayAppts.map((a: any) => (
                <li key={a.id} className="flex items-center justify-between gap-2 px-5 py-2 text-sm">
                  <span><b className="tabular-nums">{fmtTime(a.scheduled_at)}</b> · {a.pet ?? "—"} ({a.client}) <span className="text-slate-400">{label(a.appt_type)}</span></span>
                  <StatusBadge status={a.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Clients to call — due tomorrow" className="xl:col-span-2" pad={false} actions={<Link href="/follow-ups?bucket=tomorrow" className="btn-secondary btn-sm">Open list</Link>}>
          {callList.length === 0 ? <Empty>Nobody is due tomorrow.</Empty> : (
            <table className="tbl">
              <thead><tr><th>Client</th><th>Phone</th><th>Pet</th><th>Reminder</th><th>Status</th></tr></thead>
              <tbody>
                {callList.map((r: any) => (
                  <tr key={r.id}>
                    <td>{r.client}</td>
                    <td><a className="link" href={`tel:${r.mobile}`}>{r.mobile}</a></td>
                    <td><Link className="link" href={`/pets/${r.pet_id}`}>{r.pet}</Link></td>
                    <td>{REMINDER_TYPE_LABELS[r.reminder_type as ReminderType]}<div className="text-xs text-slate-400">{r.title}</div></td>
                    <td><StatusBadge status={r.contact_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Billed — awaiting clinical confirmation" pad={false}>
          {pendingItems.length === 0 ? <Empty>Nothing pending.</Empty> : (
            <ul className="divide-y divide-slate-100">
              {pendingItems.map((i: any) => (
                <li key={i.id} className="px-5 py-2 text-sm">
                  <Link className="link" href={`/billing/invoices/${i.invoice_id}`}>{i.invoice_no}</Link> · {i.pet ?? "—"}
                  <div className="text-xs text-slate-500">{i.description} — <span className="text-amber-700">{label(i.clinical_action)} not yet confirmed</span></div>
                </li>
              ))}
            </ul>
          )}
          <p className="px-5 pb-3 text-[11px] text-slate-400">Billing never marks a treatment as administered. Confirm each item on the invoice.</p>
        </Card>
      </div>
      <p className="mt-4 text-xs text-slate-400">Figures as of {fmtDate(new Date())}. Sales = active invoice totals; Cash/UPI/Card = money received in the period, net of refunds.</p>
    </div>
  );
}
