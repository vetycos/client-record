import Link from "next/link";
import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { PageHeader, Card, Empty } from "@/components/ui";
import { SupplierForm } from "@/components/InventoryForms";
import { fmtDate, inr, telHref } from "@/lib/format";

export const metadata = { title: "Suppliers" };

export default async function SuppliersPage() {
  const user = await requireUser("suppliers");
  const rows = await q<any>(
    `select s.*, (select count(*)::int from vc.purchases where supplier_id = s.id and branch_id = any($1)) purchases,
            (select coalesce(sum(total),0) from vc.purchases where supplier_id = s.id and branch_id = any($1)) spent,
            (select max(purchase_date) from vc.purchases where supplier_id = s.id and branch_id = any($1)) last_purchase,
            (select count(*)::int from vc.products where supplier_id = s.id and active) products
       from vc.suppliers s order by s.active desc, s.name`, [user.branchIds]);
  return (
    <div>
      <PageHeader title="Suppliers" subtitle="Distributors and vendors for medicines, vaccines, food and accessories" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Add supplier"><SupplierForm /></Card>
        <Card title={`Suppliers (${rows.length})`} className="lg:col-span-2" pad={false}>
          {rows.length === 0 ? <Empty>No suppliers yet.</Empty> : (
            <table className="tbl"><thead><tr><th>Name</th><th>Contact</th><th className="num">Products</th><th className="num">Purchases</th><th className="num">Total bought</th><th>Last purchase</th></tr></thead>
              <tbody>{rows.map((s) => (
                <tr key={s.id} className={s.active ? "" : "opacity-50"}>
                  <td><Link className="link" href={`/suppliers/${s.id}`}>{s.name}</Link>{!s.active && <span className="badge-gray ml-1">inactive</span>}<div className="text-xs text-slate-400">{s.gstin}</div></td>
                  <td>{s.contact_person}{s.phone && <div>{telHref(s.phone) ? <a className="link" href={telHref(s.phone)!}>{s.phone}</a> : s.phone}</div>}</td>
                  <td className="num">{s.products}</td><td className="num">{s.purchases}</td><td className="num">{inr(s.spent)}</td><td>{fmtDate(s.last_purchase)}</td>
                </tr>
              ))}</tbody></table>
          )}
        </Card>
      </div>
    </div>
  );
}
