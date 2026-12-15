import { requireUser } from "@/server/auth";
import { q, one } from "@/server/db";
import { parseRange, branchFilter, type SP } from "@/server/filters";
import { DateBranchFilter } from "@/components/Filters";
import { Card, Empty, PageHeader } from "@/components/ui";
import ExpenseForm from "@/components/ExpenseForm";
import { fmtDate, inr, todayIST } from "@/lib/format";

export const metadata = { title: "Expenses" };

export default async function ExpensesPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("expenses");
  const sp = await searchParams;
  const range = parseRange(sp, "month");
  const br = branchFilter(user, sp);
  const branches = await q<any>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]);
  const rows = await q<any>(`select e.*, b.name branch, u.name by_name from vc.expenses e join vc.branches b on b.id = e.branch_id left join vc.users u on u.id = e.created_by
     where e.spent_on between $1 and $2 and e.branch_id = any($3) order by e.spent_on desc, e.id desc`, [range.from, range.to, br.ids]);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return (
    <div>
      <PageHeader title="Expenses" subtitle="Recorded expenses appear on the dashboard and in reports" />
      <DateBranchFilter range={range} branch={br.value} branches={branches} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Record expense"><ExpenseForm branches={branches} branchId={user.branchId} today={todayIST()} /></Card>
        <Card title={`Expenses · ${inr(total)}`} className="lg:col-span-2" pad={false}>
          {rows.length === 0 ? <Empty>No expenses in this period.</Empty> : (
            <table className="tbl"><thead><tr><th>Date</th><th>Branch</th><th>Category</th><th>Description</th><th>Mode</th><th className="num">Amount</th><th>By</th></tr></thead>
              <tbody>{rows.map((e) => <tr key={e.id}><td>{fmtDate(e.spent_on)}</td><td>{e.branch}</td><td>{e.category}</td><td>{e.description}</td><td>{e.mode}</td><td className="num">{inr(e.amount)}</td><td>{e.by_name}</td></tr>)}</tbody></table>
          )}
        </Card>
      </div>
    </div>
  );
}
