import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { q, one } from "@/server/db";
import { PageHeader, Card, Empty } from "@/components/ui";
import { SupplierForm } from "@/components/InventoryForms";
import { fmtDate, inr } from "@/lib/format";

export const metadata = { title: "Supplier" };

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("suppliers");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const s = await one<any>("select * from vc.suppliers where id = $1", [id]);
  if (!s) notFound();
  const [purchases, products] = await Promise.all([
    q<any>(`select p.*, b.name branch from vc.purchases p join vc.branches b on b.id = p.branch_id where p.supplier_id = $1 and p.branch_id = any($2) order by p.purchase_date desc, p.id desc limit 200`, [id, user.branchIds]),
    q<any>("select id, code, name, purchase_price from vc.products where supplier_id = $1 order by name", [id]),
  ]);
  return (
    <div>
      <PageHeader title={s.name} subtitle={[s.contact_person, s.phone, s.email].filter(Boolean).join(" · ")} actions={<Link className="btn-secondary" href="/suppliers">← Suppliers</Link>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Edit supplier"><SupplierForm supplier={s} /></Card>
        <div className="space-y-4 lg:col-span-2">
          <Card title={`Purchase history (${purchases.length}) · ${inr(purchases.reduce((a, p) => a + p.total, 0))}`} pad={false}>
            {purchases.length === 0 ? <Empty>No purchases from this supplier yet.</Empty> : (
              <table className="tbl"><thead><tr><th>Ref</th><th>Date</th><th>Branch</th><th>Bill no.</th><th className="num">Total</th></tr></thead>
                <tbody>{purchases.map((p) => <tr key={p.id}><td><Link className="link" href={`/inventory/purchases/${p.id}`}>{p.code}</Link></td><td>{fmtDate(p.purchase_date)}</td><td>{p.branch}</td><td>{p.supplier_invoice_no}</td><td className="num">{inr(p.total)}</td></tr>)}</tbody></table>
            )}
          </Card>
          <Card title="Products supplied by default" pad={false}>
            {products.length === 0 ? <Empty>None.</Empty> : (
              <table className="tbl"><thead><tr><th>Code</th><th>Product</th><th className="num">Last cost</th></tr></thead>
                <tbody>{products.map((p) => <tr key={p.id}><td>{p.code}</td><td><Link className="link" href={`/inventory/products/${p.id}`}>{p.name}</Link></td><td className="num">{inr(p.purchase_price)}</td></tr>)}</tbody></table>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
