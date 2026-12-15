import Link from "next/link";
import { requireUser } from "@/server/auth";
import { q, one } from "@/server/db";
import { parseRange, branchFilter, type SP } from "@/server/filters";
import { DateBranchFilter } from "@/components/Filters";
import { PageHeader, Empty, StatusBadge, Stat } from "@/components/ui";
import { fmtDateTime, inr } from "@/lib/format";

export const metadata = { title: "Billing history" };

export default async function InvoicesPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("billing.view");
  const sp = await searchParams;
  const range = parseRange(sp, sp.status === "due" ? "fy" : "month");
  const br = branchFilter(user, sp);
  const status = sp.status ?? "";
  const term = (sp.q ?? "").trim();
  const branches = await q<any>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]);
  const where = `i.branch_id = any($1) and ($4 = 'due' or i.invoice_date between $2 and $3)
     and ($4 = '' or ($4 = 'cancelled' and i.status = 'cancelled') or ($4 = 'due' and i.status = 'active' and i.balance > 0) or (i.status = 'active' and i.payment_status = $4))
     and ($5 = '' or i.invoice_no ilike '%' || $5 || '%' or c.name ilike '%' || $5 || '%' or c.mobile_norm like '%' || $5 || '%' or i.walk_in_name ilike '%' || $5 || '%')`;
  const params = [br.ids, range.from, range.to, status, term];
  const [rows, sum] = await Promise.all([
    q<any>(`select i.*, b.code branch_code, c.name client, p.name pet from vc.invoices i join vc.branches b on b.id = i.branch_id
              left join vc.clients c on c.id = i.client_id left join vc.pets p on p.id = i.pet_id where ${where} order by i.invoice_at desc limit 500`, params),
    one<any>(`select coalesce(sum(total) filter (where i.status='active'),0) total, coalesce(sum(balance) filter (where i.status='active'),0) due,
                     coalesce(sum(refunded),0) refunded, count(*)::int n from vc.invoices i left join vc.clients c on c.id = i.client_id where ${where}`, params),
  ]);
  return (
    <div>
      <PageHeader title="Billing history" actions={<Link href="/billing" className="btn-teal">+ New bill</Link>} />
      <DateBranchFilter range={range} branch={br.value} branches={branches} extra={<>
        <div className="field w-40"><label>Status</label>
          <select name="status" defaultValue={status}><option value="">All</option><option value="paid">Paid</option><option value="partial">Partially paid</option>
            <option value="unpaid">Unpaid</option><option value="due">Outstanding (any date)</option><option value="cancelled">Cancelled</option></select></div>
        <div className="field w-56"><label>Invoice / client</label><input name="q" defaultValue={term} /></div>
      </>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Invoices" value={sum.n} /><Stat label="Billed" value={inr(sum.total)} /><Stat label="Outstanding" value={inr(sum.due)} tone="red" /><Stat label="Refunded" value={inr(sum.refunded)} tone="amber" />
      </div>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? <Empty>No invoices for this filter.</Empty> : (
          <table className="tbl">
            <thead><tr><th>Invoice</th><th>Date</th><th>Client</th><th>Pet</th><th className="num">Total</th><th className="num">Paid</th><th className="num">Balance</th><th>Status</th></tr></thead>
            <tbody>{rows.map((i) => (
              <tr key={i.id} className={i.status === "cancelled" ? "opacity-60" : ""}>
                <td><Link className="link" href={`/billing/invoices/${i.id}`}>{i.invoice_no}</Link>{i.source !== "pos" && <span className="badge-gray ml-1">{i.source}</span>}</td>
                <td className="whitespace-nowrap">{fmtDateTime(i.invoice_at)}</td>
                <td>{i.client ?? <span className="text-slate-500">{i.walk_in_name} (walk-in)</span>}</td>
                <td>{i.pet ?? "—"}</td>
                <td className="num">{inr(i.total)}</td><td className="num">{inr(i.paid - i.refunded)}</td>
                <td className={`num ${i.balance > 0 ? "font-semibold text-red-600" : ""}`}>{inr(i.balance)}</td>
                <td>{i.status === "cancelled" ? <StatusBadge status="cancelled" /> : <StatusBadge status={i.payment_status} />}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
