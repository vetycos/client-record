import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { q, one } from "@/server/db";
import { PageHeader, Card, KV } from "@/components/ui";
import PrintButton from "@/components/PrintButton";
import { fmtDate, fmtDateTime, inr } from "@/lib/format";

export const metadata = { title: "Purchase" };

export default async function PurchasePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser("inventory.view");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const p = await one<any>(`select p.*, s.name supplier, b.name branch, u.name by_name from vc.purchases p join vc.branches b on b.id = p.branch_id
      left join vc.suppliers s on s.id = p.supplier_id left join vc.users u on u.id = p.created_by where p.id = $1 and p.branch_id = any($2)`, [id, user.branchIds]);
  if (!p) notFound();
  const items = await q<any>(`select pi.*, pr.name, pr.code, pr.unit from vc.purchase_items pi join vc.products pr on pr.id = pi.product_id where pi.purchase_id = $1 order by pi.id`, [id]);
  return (
    <div className="max-w-5xl">
      <PageHeader title={`Purchase ${p.code}`} subtitle={`${fmtDate(p.purchase_date)} · ${p.branch}`} actions={<><Link className="btn-secondary" href="/inventory/purchases">← Purchases</Link><PrintButton /></>} />
      {sp.new && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Stock inward saved. Stock has been added to {p.branch}.</div>}
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Details"><KV k="Supplier" v={p.supplier_id ? <Link className="link" href={`/suppliers/${p.supplier_id}`}>{p.supplier}</Link> : "—"} /><KV k="Supplier bill no." v={p.supplier_invoice_no} /><KV k="Total" v={inr(p.total)} /><KV k="Entered by" v={p.by_name} /><KV k="Entered at" v={fmtDateTime(p.created_at)} /><KV k="Notes" v={p.notes} /></Card>
        <Card title="Items" className="md:col-span-2" pad={false}>
          <table className="tbl"><thead><tr><th>Product</th><th>Batch</th><th>Expiry</th><th className="num">Qty</th><th className="num">Unit cost</th><th className="num">Total</th></tr></thead>
            <tbody>{items.map((i) => <tr key={i.id}><td><Link className="link" href={`/inventory/products/${i.product_id}`}>{i.name}</Link></td><td>{i.batch_no || "—"}</td><td>{fmtDate(i.expiry_date)}</td><td className="num">{i.qty} {i.unit}</td><td className="num">{inr(i.unit_cost)}</td><td className="num">{inr(i.line_total)}</td></tr>)}</tbody></table>
        </Card>
      </div>
    </div>
  );
}
