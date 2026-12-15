import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, hasPerm } from "@/server/auth";
import { q, one } from "@/server/db";
import { movements, MOVEMENT_LABELS } from "@/server/inventory-queries";
import { PageHeader, Card, Empty, KV } from "@/components/ui";
import { ProductForm, OpeningStockForm, AdjustForm } from "@/components/InventoryForms";
import { fmtDate, fmtDateTime, inr, label, addDays, todayIST } from "@/lib/format";

export const metadata = { title: "Product" };

export default async function ProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser("inventory.view");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const p = await one<any>(
    `select p.*, c.name category, c.batch_tracked, s.name supplier from vc.products p join vc.product_categories c on c.id = p.category_id
       left join vc.suppliers s on s.id = p.supplier_id where p.id = $1`, [id]);
  if (!p) notFound();
  const canEdit = hasPerm(user, "inventory.edit");
  const [batches, branches, categories, suppliers, moves, sales] = await Promise.all([
    q<any>(`select b.*, br.name branch, s.name supplier, (b.expiry_date < vc.today()) expired
              from vc.product_batches b join vc.branches br on br.id = b.branch_id left join vc.suppliers s on s.id = b.supplier_id
             where b.product_id = $1 and b.branch_id = any($2) order by br.id, (b.qty > 0) desc, b.expiry_date nulls last`, [id, user.branchIds]),
    q<any>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]),
    q<any>("select id, name, batch_tracked from vc.product_categories order by sort"),
    q<any>("select id, name from vc.suppliers where active or id = (select supplier_id from vc.products where id = $1) order by name", [id]),
    movements(user.branchIds, addDays(todayIST(), -3650), todayIST(), { productId: Number(id), limit: 100 }),
    one<any>(`select coalesce(sum(-qty_change) filter (where movement_type='sale'),0)::float sold, coalesce(sum(-qty_change) filter (where movement_type='administered'),0)::float administered
                from vc.stock_movements where product_id = $1 and branch_id = any($2) and at > now() - interval '90 days'`, [id, user.branchIds]),
  ]);
  const byBranch = branches.map((b) => ({ ...b, qty: batches.filter((x) => x.branch_id === b.id).reduce((s, x) => s + x.qty, 0), usable: batches.filter((x) => x.branch_id === b.id && !x.expired).reduce((s, x) => s + x.qty, 0) }));
  const adjBatches = batches.filter((b) => b.qty !== 0).map((b) => ({ id: b.id, qty: b.qty, label: `${b.branch} · ${b.batch_no || "(no batch)"}${b.expiry_date ? " · exp " + fmtDate(b.expiry_date) : ""}${b.expired ? " · EXPIRED" : ""}` }));

  return (
    <div>
      <PageHeader title={<>{p.name} {!p.active && <span className="badge-gray align-middle">inactive</span>}</>} subtitle={`${p.code} · ${p.category}${p.batch_tracked ? " · batch & expiry tracked" : ""}`}
        actions={<>
          <Link className="btn-secondary" href="/inventory">← Inventory</Link>
          {canEdit && <Link className="btn-primary" href={`/inventory/purchases/new?product=${p.id}`}>+ Stock inward</Link>}
        </>} />
      {sp.new && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Product created. Add stock using Stock inward or Opening stock below.</div>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Details">
          <KV k="Selling price" v={inr(p.selling_price)} /><KV k="Last purchase price" v={inr(p.purchase_price)} /><KV k="Unit" v={p.unit} />
          <KV k="Minimum stock" v={p.min_stock} /><KV k="Manufacturer" v={p.manufacturer} /><KV k="Default supplier" v={p.supplier} />
          <KV k="Barcode" v={p.barcode} /><KV k="Clinical use" v={label(p.clinical_use)} />
          <KV k="Used in last 90 days" v={`${sales!.sold} sold · ${sales!.administered} administered`} />
        </Card>
        <Card title="Stock by branch" className="lg:col-span-2">
          <div className="grid gap-3 sm:grid-cols-2">
            {byBranch.map((b) => (
              <div key={b.id} className="rounded-lg border border-slate-200 p-3">
                <div className="text-xs font-semibold uppercase text-slate-500">{b.name}</div>
                <div className={`text-2xl font-bold ${b.usable <= p.min_stock && p.min_stock > 0 ? "text-amber-600" : "text-navy-800"}`}>{b.usable} <span className="text-sm font-normal text-slate-400">{p.unit} usable</span></div>
                {b.qty !== b.usable && <div className="text-xs text-red-600">+ {b.qty - b.usable} in expired batches</div>}
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card title="Batches" className="mt-4" pad={false}>
        {batches.length === 0 ? <Empty>No stock recorded for this product yet.</Empty> : (
          <table className="tbl"><thead><tr><th>Branch</th><th>Batch</th><th>Expiry</th><th className="num">Qty</th><th className="num">Cost</th><th>Purchased</th><th>Supplier</th></tr></thead>
            <tbody>{batches.map((b) => (
              <tr key={b.id} className={b.qty === 0 ? "text-slate-400" : ""}>
                <td>{b.branch}</td><td>{b.batch_no || "—"}</td>
                <td className={b.expired ? "font-semibold text-red-600" : ""}>{fmtDate(b.expiry_date)}{b.expired && b.qty > 0 && <span className="badge-red ml-1">expired</span>}</td>
                <td className="num font-semibold">{b.qty}</td><td className="num">{b.purchase_price != null ? inr(b.purchase_price) : "—"}</td>
                <td>{fmtDate(b.purchase_date)}</td><td>{b.supplier}</td>
              </tr>
            ))}</tbody></table>
        )}
      </Card>

      {canEdit && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card title="Adjust / write off stock"><div id="adjust" />{adjBatches.length ? <AdjustForm batches={adjBatches} initialBatch={sp.adjust ? Number(sp.adjust) : null} /> : <Empty>No batches to adjust.</Empty>}</Card>
          <Card title="Opening stock"><OpeningStockForm productId={p.id} branches={branches} branchId={user.branchId} batchTracked={p.batch_tracked} unitCost={p.purchase_price} /></Card>
        </div>
      )}

      <Card title="Stock ledger (latest 100)" className="mt-4" pad={false}>
        {moves.length === 0 ? <Empty>No movements yet.</Empty> : (
          <table className="tbl"><thead><tr><th>When</th><th>Branch</th><th>Batch</th><th>Type</th><th className="num">Qty</th><th>Reference</th><th>Notes</th><th>By</th></tr></thead>
            <tbody>{moves.map((m) => (
              <tr key={m.id}><td className="whitespace-nowrap">{fmtDateTime(m.at)}</td><td>{m.branch}</td><td>{m.batch_no || "—"}</td>
                <td>{MOVEMENT_LABELS[m.movement_type]}{m.expired_override && <span className="badge-red ml-1">expired override</span>}</td>
                <td className={`num font-semibold ${m.qty_change < 0 ? "text-red-600" : "text-emerald-700"}`}>{m.qty_change > 0 ? "+" : ""}{m.qty_change}</td>
                <td>{m.invoice_id ? <Link className="link" href={`/billing/invoices/${m.invoice_id}`}>{m.ref_label}</Link> : m.pet_id ? <Link className="link" href={`/pets/${m.pet_id}`}>{m.ref_label}</Link> : m.ref_table === "purchases" ? <Link className="link" href={`/inventory/purchases/${m.ref_id}`}>{m.ref_label}</Link> : m.ref_label}</td>
                <td className="text-xs text-slate-500">{m.notes}</td><td className="text-xs">{m.by_name}</td></tr>
            ))}</tbody></table>
        )}
      </Card>

      {canEdit && <Card title="Edit product" className="mt-4"><ProductForm product={p} categories={categories} suppliers={suppliers} /></Card>}
    </div>
  );
}
