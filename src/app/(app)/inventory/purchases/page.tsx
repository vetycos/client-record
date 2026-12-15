import Link from "next/link";
import { requireUser, hasPerm } from "@/server/auth";
import { q } from "@/server/db";
import { parseRange, branchFilter, type SP } from "@/server/filters";
import { DateBranchFilter } from "@/components/Filters";
import { PageHeader, Empty } from "@/components/ui";
import { fmtDate, inr } from "@/lib/format";

export const metadata = { title: "Purchases" };

export default async function PurchasesPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("inventory.view");
  const sp = await searchParams;
  const range = parseRange(sp, "month");
  const br = branchFilter(user, sp);
  const branches = await q<any>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]);
  const rows = await q<any>(
    `select p.*, s.name supplier, b.name branch, u.name by_name, (select count(*)::int from vc.purchase_items where purchase_id = p.id) items
       from vc.purchases p join vc.branches b on b.id = p.branch_id left join vc.suppliers s on s.id = p.supplier_id left join vc.users u on u.id = p.created_by
      where p.purchase_date between $1 and $2 and p.branch_id = any($3) order by p.purchase_date desc, p.id desc`, [range.from, range.to, br.ids]);
  const total = rows.reduce((s, r) => s + r.total, 0);
  return (
    <div>
      <PageHeader title="Purchases / stock inward" subtitle={`${rows.length} purchase(s) · ${inr(total)}`}
        actions={<><Link className="btn-secondary" href="/inventory">← Inventory</Link>{hasPerm(user, "inventory.edit") && <Link className="btn-primary" href="/inventory/purchases/new">+ Stock inward</Link>}</>} />
      <DateBranchFilter range={range} branch={br.value} branches={branches} />
      <div className="card overflow-x-auto">
        {rows.length === 0 ? <Empty>No purchases in this period.</Empty> : (
          <table className="tbl"><thead><tr><th>Ref</th><th>Date</th><th>Branch</th><th>Supplier</th><th>Supplier bill</th><th className="num">Items</th><th className="num">Total</th><th>By</th></tr></thead>
            <tbody>{rows.map((p) => (
              <tr key={p.id}><td><Link className="link" href={`/inventory/purchases/${p.id}`}>{p.code}</Link></td><td>{fmtDate(p.purchase_date)}</td><td>{p.branch}</td>
                <td>{p.supplier_id ? <Link className="link" href={`/suppliers/${p.supplier_id}`}>{p.supplier}</Link> : "—"}</td><td>{p.supplier_invoice_no}</td><td className="num">{p.items}</td><td className="num">{inr(p.total)}</td><td className="text-xs">{p.by_name}</td></tr>
            ))}</tbody></table>
        )}
      </div>
    </div>
  );
}
