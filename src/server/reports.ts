import "server-only";
import { q } from "./db";
import type { Permission } from "@/lib/permissions";
import { listReminders } from "./reminder-queries";
import { EXPIRY_WINDOW_DAYS } from "./inventory-queries";

export type ColType = "text" | "int" | "num" | "money" | "date" | "pct" | "datetime";
export interface Col { key: string; header: string; type?: ColType; total?: boolean; width?: number }
export interface ReportCtx { from: string; to: string; branchIds: number[]; params: Record<string, string | undefined> }
export interface ReportDef {
  key: string;
  title: string;
  group: "Sales" | "Clients" | "Clinical" | "Inventory" | "Follow-ups";
  description: string;
  perms: Permission[];          // any of
  usesRange: boolean;
  defaultRange?: "today" | "month" | "last30" | "fy";
  columns: Col[];
  run: (c: ReportCtx) => Promise<any[]>;
}

/** Invoice lines with bill-level discount apportioned, for line-level revenue reports. */
const LINES = `
  with lines as (
    select ii.*, i.invoice_no, i.invoice_date, i.branch_id, i.client_id,
           round(ii.line_total - case when (i.subtotal - i.item_discount) > 0
                 then i.bill_discount * ii.line_total / (i.subtotal - i.item_discount) else 0 end, 2) net
      from vc.invoice_items ii join vc.invoices i on i.id = ii.invoice_id
     where i.status = 'active' and i.invoice_date between $1 and $2 and i.branch_id = any($3))`;

const PAY_COLS = `
  coalesce(sum(p.amount) filter (where p.kind='payment' and p.mode='cash'),0) - coalesce(sum(p.amount) filter (where p.kind='refund' and p.mode='cash'),0) cash,
  coalesce(sum(p.amount) filter (where p.kind='payment' and p.mode='upi'),0) - coalesce(sum(p.amount) filter (where p.kind='refund' and p.mode='upi'),0) upi,
  coalesce(sum(p.amount) filter (where p.kind='payment' and p.mode='card'),0) - coalesce(sum(p.amount) filter (where p.kind='refund' and p.mode='card'),0) card,
  coalesce(sum(p.amount) filter (where p.kind='payment' and p.mode='other'),0) - coalesce(sum(p.amount) filter (where p.kind='refund' and p.mode='other'),0) other`;

const SALES_COLS: Col[] = [
  { key: "invoices", header: "Invoices", type: "int", total: true },
  { key: "gross", header: "Gross", type: "money", total: true },
  { key: "discount", header: "Discount", type: "money", total: true },
  { key: "net", header: "Net sales", type: "money", total: true },
  { key: "cash", header: "Cash", type: "money", total: true },
  { key: "upi", header: "UPI", type: "money", total: true },
  { key: "card", header: "Card", type: "money", total: true },
  { key: "other", header: "Other", type: "money", total: true },
  { key: "credit", header: "Credit (unpaid)", type: "money", total: true },
];

function salesBy(groupExpr: string, label: string) {
  // Sales are dated by invoice date; payment split comes from the payments made against those invoices.
  return `
    select ${groupExpr} as ${label}, count(distinct i.id)::int invoices,
           sum(distinct_sub.subtotal)::float gross, sum(distinct_sub.disc)::float discount, sum(distinct_sub.total)::float net,
           sum(pp.cash)::float cash, sum(pp.upi)::float upi, sum(pp.card)::float card, sum(pp.other)::float other,
           sum(distinct_sub.balance)::float credit
      from vc.invoices i
      join vc.branches b on b.id = i.branch_id
      cross join lateral (select i.subtotal, i.item_discount + i.bill_discount disc, i.total, i.balance) distinct_sub
      cross join lateral (select ${PAY_COLS} from vc.payments p where p.invoice_id = i.id) pp
     where i.status = 'active' and i.invoice_date between $1 and $2 and i.branch_id = any($3)
     group by 1 order by 1`;
}

/**
 * Purposes a client comes for, derived from each bill line. Uses the billing
 * kind stored on the line at the time of sale (so renaming a category later
 * does not change history); pet food is split out from other pet-shop items;
 * imported historical bills (no kind) are recognised from their category /
 * item text.
 */
export const PURPOSES: { key: string; label: string }[] = [
  { key: "consultation", label: "Consultation" },
  { key: "vaccination", label: "Vaccination" },
  { key: "grooming", label: "Grooming" },
  { key: "medicine", label: "Medicines" },
  { key: "pet_food", label: "Pet food" },
  { key: "pet_shop", label: "Pet shop & accessories" },
  { key: "surgery", label: "Surgery" },
  { key: "home_visit", label: "Home visit" },
  { key: "parasite", label: "Deworming / tick & flea" },
  { key: "ultrasound", label: "Ultrasound" },
  { key: "other", label: "Other" },
];

const PURPOSE_OF_LINE = `
  case
    when coalesce(pc.name, l.category_name) ilike 'pet food%' then 'pet_food'
    when coalesce(l.category_kind, sc.kind) in ('deworming', 'tick_flea') then 'parasite'
    when coalesce(l.category_kind, sc.kind) in ('consultation','grooming','pet_shop','medicine','vaccination','ultrasound','surgery','home_visit') then coalesce(l.category_kind, sc.kind)
    when coalesce(l.category_kind, sc.kind) is null then
      case
        when concat_ws(' ', l.category_name, l.description) ~* 'groom|bath|hair ?cut|nail' then 'grooming'
        when concat_ws(' ', l.category_name, l.description) ~* 'vacc|rabies|dhpp|booster' then 'vaccination'
        when concat_ws(' ', l.category_name, l.description) ~* 'surg|spay|neuter|castrat|operation' then 'surgery'
        when concat_ws(' ', l.category_name, l.description) ~* 'home ?visit' then 'home_visit'
        when concat_ws(' ', l.category_name, l.description) ~* 'ultra ?sound|usg|sonograph' then 'ultrasound'
        when concat_ws(' ', l.category_name, l.description) ~* 'deworm|tick|flea' then 'parasite'
        when concat_ws(' ', l.category_name, l.description) ~* 'food|kibble|treat' then 'pet_food'
        when concat_ws(' ', l.category_name, l.description) ~* 'consult|check ?up|opd' then 'consultation'
        when concat_ws(' ', l.category_name, l.description) ~* 'medic|inject|tablet|syrup|drug' then 'medicine'
        when concat_ws(' ', l.category_name, l.description) ~* 'shop|accessor|collar|leash|toy|bowl|shampoo' then 'pet_shop'
        else 'other'
      end
    else 'other'
  end`;

const CLIENT_PURPOSES_SQL = `${LINES},
  t as (
    select l.client_id, l.invoice_id, l.net, ${PURPOSE_OF_LINE} purpose
      from lines l
      left join vc.service_categories sc on l.category_kind is null and sc.name = l.category_name
      left join vc.products pr on pr.id = l.product_id
      left join vc.product_categories pc on pc.id = pr.category_id
     where l.client_id is not null),
  labels(purpose, label) as (values ${PURPOSES.map((p) => `('${p.key}', '${p.label}')`).join(", ")}),
  per as (
    select t.client_id, t.purpose, lb.label, count(distinct t.invoice_id)::int times, sum(t.net) rev
      from t join labels lb on lb.purpose = t.purpose group by 1, 2, 3),
  main as (
    select distinct on (client_id) client_id, label, times, rev from per order by client_id, times desc, rev desc),
  bills as (
    select client_id, count(*)::int bills, sum(total) billed, sum(balance) due, max(invoice_date) last
      from vc.invoices where status = 'active' and client_id is not null and invoice_date between $1 and $2 and branch_id = any($3)
     group by 1)
  select cl.code, cl.name client, cl.mobile,
         (select string_agg(p.name, ', ' order by p.name) from vc.pets p where p.client_id = cl.id and p.active) pets,
         b.bills, b.billed::float billed, b.due::float due, b.last,
         m.label main_purpose, m.times main_times,
         (100.0 * m.times / nullif(b.bills, 0))::float main_share,
         (select string_agg(x.label || ' ×' || x.times, ', ' order by x.times desc, x.rev desc) from per x where x.client_id = cl.id) breakdown,
         ${PURPOSES.map((p) => `coalesce((select x.rev from per x where x.client_id = cl.id and x.purpose = '${p.key}'), 0)::float "rev_${p.key}"`).join(",\n         ")}
    from bills b
    join vc.clients cl on cl.id = b.client_id
    left join main m on m.client_id = b.client_id
   order by b.bills desc, b.billed desc
   limit 5000`;

export const REPORTS: ReportDef[] = [
  {
    key: "daily_sales", title: "Daily sales", group: "Sales", perms: ["reports.financial"], usesRange: true, defaultRange: "month",
    description: "Invoices, discounts and collection by payment mode for each day.",
    columns: [{ key: "day", header: "Date", type: "date" }, ...SALES_COLS],
    run: (c) => q(salesBy("i.invoice_date", "day"), [c.from, c.to, c.branchIds]),
  },
  {
    key: "monthly_sales", title: "Monthly sales", group: "Sales", perms: ["reports.financial"], usesRange: true, defaultRange: "fy",
    description: "Sales summary per calendar month.",
    columns: [{ key: "month", header: "Month" }, ...SALES_COLS],
    run: (c) => q(salesBy("to_char(i.invoice_date, 'YYYY-MM')", "month"), [c.from, c.to, c.branchIds]),
  },
  {
    key: "branch_sales", title: "Branch-wise sales", group: "Sales", perms: ["reports.financial"], usesRange: true, defaultRange: "month",
    description: "Compare Shastri Nagar and Marble Market.",
    columns: [{ key: "branch", header: "Branch" }, ...SALES_COLS],
    run: (c) => q(salesBy("b.name", "branch"), [c.from, c.to, c.branchIds]),
  },
  {
    key: "collections", title: "Collections & refunds", group: "Sales", perms: ["reports.financial"], usesRange: true, defaultRange: "today",
    description: "Money actually received (and refunded) by date of payment, including payments against older invoices.",
    columns: [
      { key: "paid_date", header: "Date", type: "date" }, { key: "branch", header: "Branch" }, { key: "invoice_no", header: "Invoice" },
      { key: "client", header: "Client" }, { key: "kind", header: "Type" }, { key: "mode", header: "Mode" },
      { key: "amount", header: "Amount", type: "money", total: true }, { key: "reference", header: "Reference" }, { key: "by_name", header: "Received by" },
    ],
    run: (c) => q(`select p.paid_date, b.name branch, i.invoice_no, coalesce(cl.name, i.walk_in_name) client, p.kind, p.mode,
                          (case when p.kind='refund' then -p.amount else p.amount end)::float amount, coalesce(p.reference, p.reason) reference, u.name by_name
                     from vc.payments p join vc.invoices i on i.id = p.invoice_id join vc.branches b on b.id = p.branch_id
                     left join vc.clients cl on cl.id = i.client_id left join vc.users u on u.id = p.received_by
                    where p.paid_date between $1 and $2 and p.branch_id = any($3) order by p.paid_at`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "doctor_sales", title: "Doctor-wise revenue", group: "Sales", perms: ["reports.financial"], usesRange: true, defaultRange: "month",
    description: "Revenue from billed items attributed to each doctor (bill discounts apportioned).",
    columns: [{ key: "doctor", header: "Doctor" }, { key: "category", header: "Category" }, { key: "items", header: "Items", type: "num", total: true }, { key: "revenue", header: "Revenue", type: "money", total: true }],
    run: (c) => q(`${LINES} select coalesce(u.name, 'Not assigned') doctor, l.category_name category, sum(l.qty)::float items, sum(l.net)::float revenue
                     from lines l left join vc.users u on u.id = l.doctor_id group by 1,2 order by 1, 4 desc`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "service_sales", title: "Service-wise sales", group: "Sales", perms: ["reports.financial"], usesRange: true, defaultRange: "month",
    description: "Revenue per billing category and service.",
    columns: [{ key: "category", header: "Category" }, { key: "item", header: "Service / item" }, { key: "qty", header: "Qty", type: "num", total: true }, { key: "revenue", header: "Revenue", type: "money", total: true }],
    run: (c) => q(`${LINES} select coalesce(l.category_name, 'Uncategorised') category, l.description item, sum(l.qty)::float qty, sum(l.net)::float revenue
                     from lines l where l.item_type = 'service' group by 1,2 order by 1, 4 desc`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "category_sales", title: "Sales by billing category", group: "Sales", perms: ["reports.financial"], usesRange: true, defaultRange: "month",
    description: "Consultations, grooming, pet shop, medicine, vaccination, ultrasound, surgery, home visits…",
    columns: [{ key: "category", header: "Category" }, { key: "lines", header: "Lines", type: "int", total: true }, { key: "revenue", header: "Revenue", type: "money", total: true }, { key: "share", header: "Share", type: "pct" }],
    run: (c) => q(`${LINES} select coalesce(l.category_name, 'Uncategorised') category, count(*)::int lines, sum(l.net)::float revenue,
                          (100.0 * sum(l.net) / nullif(sum(sum(l.net)) over (), 0))::float share
                     from lines l group by 1 order by 3 desc`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "product_sales", title: "Product-wise sales", group: "Sales", perms: ["reports.financial"], usesRange: true, defaultRange: "month",
    description: "Units sold, revenue, cost and margin per product.",
    columns: [{ key: "code", header: "Code" }, { key: "product", header: "Product" }, { key: "category", header: "Category" }, { key: "qty", header: "Qty", type: "num", total: true },
      { key: "revenue", header: "Revenue", type: "money", total: true }, { key: "cost", header: "Cost", type: "money", total: true }, { key: "margin", header: "Margin", type: "money", total: true }],
    run: (c) => q(`${LINES} select p.code, p.name product, pc.name category, sum(l.qty)::float qty, sum(l.net)::float revenue, sum(l.cost_total)::float cost, (sum(l.net) - sum(l.cost_total))::float margin
                     from lines l join vc.products p on p.id = l.product_id join vc.product_categories pc on pc.id = p.category_id
                    where l.item_type = 'product' group by 1,2,3 order by 5 desc`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "grooming_revenue", title: "Grooming revenue", group: "Sales", perms: ["reports.financial"], usesRange: true, defaultRange: "month",
    description: "Grooming billing per day and branch.",
    columns: [{ key: "day", header: "Date", type: "date" }, { key: "branch", header: "Branch" }, { key: "services", header: "Services", type: "num", total: true }, { key: "revenue", header: "Revenue", type: "money", total: true }],
    run: (c) => q(`${LINES} select l.invoice_date as day, b.name branch, sum(l.qty)::float services, sum(l.net)::float revenue
                     from lines l join vc.branches b on b.id = l.branch_id where l.category_kind = 'grooming' or l.clinical_action = 'grooming' group by 1,2 order by 1,2`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "medicine_sales", title: "Medicine sales", group: "Sales", perms: ["reports.financial"], usesRange: true, defaultRange: "month",
    description: "Medicines and injections sold or billed, with cost and margin.",
    columns: [{ key: "item", header: "Item" }, { key: "qty", header: "Qty", type: "num", total: true }, { key: "revenue", header: "Revenue", type: "money", total: true }, { key: "cost", header: "Cost", type: "money", total: true }],
    run: (c) => q(`${LINES} select l.description item, sum(l.qty)::float qty, sum(l.net)::float revenue, sum(l.cost_total)::float cost
                     from lines l left join vc.products p on p.id = l.product_id left join vc.product_categories pc on pc.id = p.category_id
                    where l.category_kind = 'medicine' or pc.name in ('Veterinary Medicines', 'Injections') group by 1 order by 3 desc`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "outstanding", title: "Outstanding payments", group: "Sales", perms: ["reports.financial", "billing.collect"], usesRange: false,
    description: "All active invoices with a balance due (all dates).",
    columns: [{ key: "invoice_no", header: "Invoice" }, { key: "invoice_date", header: "Date", type: "date" }, { key: "branch", header: "Branch" }, { key: "client", header: "Client" },
      { key: "mobile", header: "Mobile" }, { key: "total", header: "Total", type: "money", total: true }, { key: "paid", header: "Paid", type: "money", total: true },
      { key: "balance", header: "Balance", type: "money", total: true }, { key: "age_days", header: "Days", type: "int" }],
    run: (c) => q(`select i.invoice_no, i.invoice_date, b.name branch, coalesce(cl.name, i.walk_in_name) client, cl.mobile, i.total::float, (i.paid - i.refunded)::float paid, i.balance::float,
                          (vc.today() - i.invoice_date) age_days
                     from vc.invoices i join vc.branches b on b.id = i.branch_id left join vc.clients cl on cl.id = i.client_id
                    where i.status = 'active' and i.balance > 0 and i.branch_id = any($1) order by i.invoice_date`, [c.branchIds]),
  },
  {
    key: "expenses", title: "Expenses", group: "Sales", perms: ["reports.financial"], usesRange: true, defaultRange: "month",
    description: "Expenses by category, with net (sales − expenses) context.",
    columns: [{ key: "category", header: "Category" }, { key: "branch", header: "Branch" }, { key: "entries", header: "Entries", type: "int", total: true }, { key: "amount", header: "Amount", type: "money", total: true }],
    run: (c) => q(`select e.category, b.name branch, count(*)::int entries, sum(e.amount)::float amount from vc.expenses e join vc.branches b on b.id = e.branch_id
                    where e.spent_on between $1 and $2 and e.branch_id = any($3) group by 1,2 order by 4 desc`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "client_spending", title: "Client spending", group: "Clients", perms: ["reports.financial"], usesRange: true, defaultRange: "fy",
    description: "Clients ranked by billed amount in the period.",
    columns: [{ key: "code", header: "Client ID" }, { key: "client", header: "Client" }, { key: "mobile", header: "Mobile" }, { key: "invoices", header: "Invoices", type: "int", total: true },
      { key: "spent", header: "Billed", type: "money", total: true }, { key: "balance", header: "Outstanding", type: "money", total: true }, { key: "last", header: "Last bill", type: "date" }],
    run: (c) => q(`select cl.code, cl.name client, cl.mobile, count(*)::int invoices, sum(i.total)::float spent, sum(i.balance)::float balance, max(i.invoice_date) last
                     from vc.invoices i join vc.clients cl on cl.id = i.client_id
                    where i.status = 'active' and i.invoice_date between $1 and $2 and i.branch_id = any($3) group by cl.id order by 5 desc limit 1000`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "client_purposes", title: "Client visit purposes", group: "Clients", perms: ["reports.financial"], usesRange: true, defaultRange: "fy",
    description: "For each client: what they come to you for most (consultation, vaccination, grooming, medicines, pet food, surgery, home visit…), how often, spend per purpose and amount still due.",
    columns: [
      { key: "code", header: "Client ID" }, { key: "client", header: "Client" }, { key: "mobile", header: "Mobile" }, { key: "pets", header: "Pets" },
      { key: "main_purpose", header: "Comes mostly for" }, { key: "main_times", header: "Times (main purpose)", type: "int" },
      { key: "main_share", header: "% of their bills", type: "pct" }, { key: "breakdown", header: "All purposes (number of bills)" },
      { key: "bills", header: "Bills", type: "int", total: true }, { key: "billed", header: "Billed", type: "money", total: true },
      { key: "due", header: "Outstanding", type: "money", total: true }, { key: "last", header: "Last bill", type: "date" },
      ...PURPOSES.map((p): Col => ({ key: `rev_${p.key}`, header: p.label, type: "money", total: true })),
    ],
    run: (c) => q(CLIENT_PURPOSES_SQL, [c.from, c.to, c.branchIds]),
  },
  {
    key: "new_vs_returning", title: "New vs returning clients", group: "Clients", perms: ["reports.financial", "reports.clinical"], usesRange: true, defaultRange: "fy",
    description: "Per month: clients seen for the first time vs clients who had visited/billed before.",
    columns: [{ key: "month", header: "Month" }, { key: "active", header: "Clients seen", type: "int", total: true }, { key: "new_clients", header: "New", type: "int", total: true }, { key: "returning", header: "Returning", type: "int", total: true }, { key: "new_pct", header: "% new", type: "pct" }],
    run: (c) => q(`with acts as (
                       select client_id, invoice_date d, branch_id from vc.invoices where status = 'active' and client_id is not null
                       union all select client_id, (visit_at at time zone 'Asia/Kolkata')::date, branch_id from vc.visits),
                     firsts as (select client_id, min(d) first_d from acts group by 1),
                     seen as (select distinct to_char(a.d, 'YYYY-MM') m, a.client_id from acts a where a.d between $1 and $2 and (a.branch_id is null or a.branch_id = any($3)))
                   select s.m as month, count(*)::int active,
                          count(*) filter (where to_char(f.first_d, 'YYYY-MM') = s.m)::int as new_clients,
                          count(*) filter (where to_char(f.first_d, 'YYYY-MM') < s.m)::int as "returning",
                          (100.0 * count(*) filter (where to_char(f.first_d, 'YYYY-MM') = s.m) / count(*))::float new_pct
                     from seen s join firsts f on f.client_id = s.client_id group by 1 order by 1`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "visit_frequency", title: "Visit frequency", group: "Clients", perms: ["reports.financial", "reports.clinical"], usesRange: true, defaultRange: "fy",
    description: "How often each client's pets visited in the period.",
    columns: [{ key: "code", header: "Client ID" }, { key: "client", header: "Client" }, { key: "mobile", header: "Mobile" }, { key: "pets", header: "Pets" }, { key: "visits", header: "Visits", type: "int", total: true },
      { key: "first_visit", header: "First visit", type: "date" }, { key: "last_visit", header: "Last visit", type: "date" }, { key: "avg_gap", header: "Avg days between", type: "int" }],
    run: (c) => q(`with v as (select v.client_id, (v.visit_at at time zone 'Asia/Kolkata')::date d, p.name pet from vc.visits v join vc.pets p on p.id = v.pet_id
                              where (v.visit_at at time zone 'Asia/Kolkata')::date between $1 and $2 and (v.branch_id is null or v.branch_id = any($3)))
                   select cl.code, cl.name client, cl.mobile, string_agg(distinct v.pet, ', ') pets, count(*)::int visits, min(v.d) first_visit, max(v.d) last_visit,
                          case when count(distinct v.d) > 1 then ((max(v.d) - min(v.d)) / (count(distinct v.d) - 1))::int end avg_gap
                     from v join vc.clients cl on cl.id = v.client_id group by cl.id order by 5 desc limit 2000`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "vaccination_compliance", title: "Vaccination compliance", group: "Clinical", perms: ["reports.clinical", "reports.financial"], usesRange: true, defaultRange: "fy",
    description: "Of vaccinations that fell due in the period: done on time (within 7 days), done late, or still pending.",
    columns: [{ key: "vaccine", header: "Vaccine / reminder" }, { key: "due", header: "Fell due", type: "int", total: true }, { key: "on_time", header: "On time", type: "int", total: true },
      { key: "late", header: "Late", type: "int", total: true }, { key: "pending", header: "Still pending", type: "int", total: true }, { key: "cancelled", header: "Cancelled", type: "int", total: true }, { key: "compliance", header: "Compliance", type: "pct" }],
    run: (c) => q(`select r.title vaccine, count(*)::int due,
                          count(*) filter (where r.status='completed' and (r.completed_at at time zone 'Asia/Kolkata')::date <= r.original_due_date + 7)::int on_time,
                          count(*) filter (where r.status='completed' and (r.completed_at at time zone 'Asia/Kolkata')::date > r.original_due_date + 7)::int late,
                          count(*) filter (where r.status='open')::int pending, count(*) filter (where r.status='cancelled')::int cancelled,
                          (100.0 * count(*) filter (where r.status='completed') / nullif(count(*) filter (where r.status <> 'cancelled'), 0))::float compliance
                     from vc.reminders r where r.reminder_type = 'vaccination' and r.original_due_date between $1 and $2 and (r.branch_id is null or r.branch_id = any($3))
                    group by 1 order by 2 desc`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "overdue_vaccinations", title: "Overdue vaccinations", group: "Clinical", perms: ["reports.clinical", "reminders"], usesRange: false,
    description: "Open vaccination reminders past their due date.",
    columns: [{ key: "pet", header: "Pet" }, { key: "owner", header: "Owner" }, { key: "phone", header: "Phone" }, { key: "vaccine", header: "Vaccine" }, { key: "due_date", header: "Due date", type: "date" },
      { key: "days", header: "Days overdue", type: "int" }, { key: "last_vacc", header: "Last vaccination", type: "date" }, { key: "status", header: "Reminder status" }],
    run: (c) => q(`select p.name || ' (' || p.code || ')' pet, cl.name owner, cl.mobile phone, r.title vaccine, r.due_date, (vc.today() - r.due_date) days,
                          (select max(administered_on) from vc.vaccinations x where x.pet_id = r.pet_id) last_vacc, replace(r.contact_status, '_', ' ') status
                     from vc.reminders r join vc.pets p on p.id = r.pet_id join vc.clients cl on cl.id = r.client_id
                    where r.reminder_type = 'vaccination' and r.status = 'open' and r.due_date < vc.today() and (r.branch_id is null or r.branch_id = any($1))
                    order by r.due_date`, [c.branchIds]),
  },
  {
    key: "vaccinations_given", title: "Vaccinations administered", group: "Clinical", perms: ["reports.clinical"], usesRange: true, defaultRange: "month",
    description: "Every vaccination recorded as administered, with batch traceability.",
    columns: [{ key: "administered_on", header: "Date", type: "date" }, { key: "pet", header: "Pet" }, { key: "owner", header: "Owner" }, { key: "vaccine_name", header: "Vaccine" },
      { key: "batch_no", header: "Batch" }, { key: "expiry_date", header: "Expiry", type: "date" }, { key: "by_name", header: "Administered by" }, { key: "next_due_date", header: "Next due", type: "date" }, { key: "branch", header: "Branch" }],
    run: (c) => q(`select v.administered_on, p.name || ' (' || p.code || ')' pet, cl.name owner, v.vaccine_name, v.batch_no, v.expiry_date,
                          coalesce(u.name, v.administered_by_name) by_name, v.next_due_date, b.name branch
                     from vc.vaccinations v join vc.pets p on p.id = v.pet_id join vc.clients cl on cl.id = v.client_id
                     left join vc.users u on u.id = v.administered_by left join vc.branches b on b.id = v.branch_id
                    where v.administered_on between $1 and $2 and (v.branch_id is null or v.branch_id = any($3)) order by v.administered_on`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "stock_valuation", title: "Stock valuation", group: "Inventory", perms: ["reports.inventory", "reports.financial"], usesRange: false,
    description: "Current stock by product and branch at cost and selling price.",
    columns: [{ key: "code", header: "Code" }, { key: "product", header: "Product" }, { key: "category", header: "Category" }, { key: "branch", header: "Branch" }, { key: "qty", header: "Qty", type: "num", total: true },
      { key: "cost_value", header: "Cost value", type: "money", total: true }, { key: "retail_value", header: "Retail value", type: "money", total: true }, { key: "expired_qty", header: "Expired qty", type: "num", total: true }],
    run: (c) => q(`select p.code, p.name product, pc.name category, br.name branch, sum(b.qty)::float qty,
                          sum(b.qty * coalesce(b.purchase_price, p.purchase_price))::float cost_value, sum(b.qty * p.selling_price)::float retail_value,
                          coalesce(sum(b.qty) filter (where b.expiry_date < vc.today()), 0)::float expired_qty
                     from vc.product_batches b join vc.products p on p.id = b.product_id join vc.product_categories pc on pc.id = p.category_id join vc.branches br on br.id = b.branch_id
                    where b.branch_id = any($1) group by p.id, pc.sort, pc.name, br.id, br.name having sum(b.qty) <> 0 order by pc.sort, p.name, br.id`, [c.branchIds]),
  },
  {
    key: "stock_movements", title: "Stock movement", group: "Inventory", perms: ["reports.inventory"], usesRange: true, defaultRange: "month",
    description: "Opening, inward, sales, administration, transfers and write-offs per product.",
    columns: [{ key: "product", header: "Product" }, { key: "branch", header: "Branch" }, { key: "purchased", header: "Inward", type: "num", total: true }, { key: "sold", header: "Sold", type: "num", total: true },
      { key: "administered", header: "Administered", type: "num", total: true }, { key: "transfer_net", header: "Transfers (net)", type: "num", total: true },
      { key: "written_off", header: "Written off", type: "num", total: true }, { key: "adjusted", header: "Adjusted", type: "num", total: true }, { key: "net", header: "Net change", type: "num", total: true }],
    run: (c) => q(`select p.name product, br.name branch,
                          coalesce(sum(m.qty_change) filter (where m.movement_type in ('purchase','opening','import')),0)::float purchased,
                          coalesce(-sum(m.qty_change) filter (where m.movement_type in ('sale','sale_reversal')),0)::float sold,
                          coalesce(-sum(m.qty_change) filter (where m.movement_type in ('administered','administered_reversal')),0)::float administered,
                          coalesce(sum(m.qty_change) filter (where m.movement_type in ('transfer_in','transfer_out')),0)::float transfer_net,
                          coalesce(-sum(m.qty_change) filter (where m.movement_type in ('damaged','expired','return_to_supplier')),0)::float written_off,
                          coalesce(sum(m.qty_change) filter (where m.movement_type = 'adjustment'),0)::float adjusted,
                          sum(m.qty_change)::float net
                     from vc.stock_movements m join vc.products p on p.id = m.product_id join vc.branches br on br.id = m.branch_id
                    where (m.at at time zone 'Asia/Kolkata')::date between $1 and $2 and m.branch_id = any($3)
                    group by p.name, br.id, br.name order by p.name, br.id`, [c.from, c.to, c.branchIds]),
  },
  {
    key: "expiring_products", title: "Expiring & expired products", group: "Inventory", perms: ["reports.inventory", "inventory.view"], usesRange: false,
    description: `Batches in stock that are expired or expire within ${EXPIRY_WINDOW_DAYS} days.`,
    columns: [{ key: "product", header: "Product" }, { key: "branch", header: "Branch" }, { key: "batch_no", header: "Batch" }, { key: "expiry_date", header: "Expiry", type: "date" },
      { key: "days_left", header: "Days left", type: "int" }, { key: "qty", header: "Qty", type: "num", total: true }, { key: "cost_value", header: "Cost value", type: "money", total: true }],
    run: (c) => q(`select p.name product, br.name branch, b.batch_no, b.expiry_date, (b.expiry_date - vc.today()) days_left, b.qty::float,
                          (b.qty * coalesce(b.purchase_price, p.purchase_price))::float cost_value
                     from vc.product_batches b join vc.products p on p.id = b.product_id join vc.branches br on br.id = b.branch_id
                    where b.branch_id = any($1) and b.qty > 0 and b.expiry_date <= vc.today() + ${EXPIRY_WINDOW_DAYS} order by b.expiry_date`, [c.branchIds]),
  },
  {
    key: "low_stock", title: "Low stock", group: "Inventory", perms: ["reports.inventory", "inventory.view"], usesRange: false,
    description: "Products at or below their minimum level (expired stock not counted).",
    columns: [{ key: "code", header: "Code" }, { key: "name", header: "Product" }, { key: "branch", header: "Branch" }, { key: "qty", header: "Usable qty", type: "num" }, { key: "min_stock", header: "Minimum", type: "num" }],
    run: async (c) => (await import("./inventory-queries")).stockAlerts(c.branchIds).then((a) => a.low),
  },
  {
    key: "calling_list", title: "Daily calling list", group: "Follow-ups", perms: ["reminders"], usesRange: false,
    description: "Clients to call for due/overdue care, with last attempt. Uses the Follow-ups filters (bucket, type).",
    columns: [{ key: "pet", header: "Pet" }, { key: "owner", header: "Owner" }, { key: "phone", header: "Phone" }, { key: "type", header: "Type" }, { key: "item", header: "Vaccine / item" },
      { key: "due_date", header: "Due date", type: "date" }, { key: "last_done", header: "Last done", type: "date" }, { key: "status", header: "Reminder status" }, { key: "last_attempt", header: "Last attempt" }, { key: "notes", header: "Notes" }],
    run: async (c) => {
      const rows = await listReminders({ branchIds: c.branchIds, bucket: c.params.bucket ?? "due", types: c.params.type ? [c.params.type] : null, limit: 2000 });
      return rows.map((r: any) => ({
        pet: `${r.pet} (${r.pet_code})`, owner: r.client + (r.consent_reminders === false ? " [no reminder consent]" : ""), phone: r.mobile, type: String(r.reminder_type).replace(/_/g, " "),
        item: r.title, due_date: r.due_date, last_done: r.last_done, status: String(r.contact_status).replace(/_/g, " "),
        last_attempt: r.contacts?.[0] ? `${String(r.contacts[0].outcome).replace(/_/g, " ")} (${String(r.contacts[0].at).slice(0, 10)})` : "", notes: r.notes ?? "",
      }));
    },
  },
];

export function getReport(key: string) {
  return REPORTS.find((r) => r.key === key) ?? null;
}
