import Link from "next/link";
import { requireUser, hasPerm } from "@/server/auth";
import { q } from "@/server/db";
import { branchFilter, parseRange, type SP } from "@/server/filters";
import { stockList, stockAlerts, movements, valuation, MOVEMENT_LABELS, EXPIRY_WINDOW_DAYS } from "@/server/inventory-queries";
import { PageHeader, Card, Empty, Tabs, FilterBar } from "@/components/ui";
import { DateBranchFilter } from "@/components/Filters";
import { fmtDate, fmtDateTime, inr } from "@/lib/format";

export const metadata = { title: "Inventory" };

export default async function InventoryPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("inventory.view");
  const sp = await searchParams;
  const view = sp.view ?? "stock";
  const br = branchFilter(user, sp);
  const branches = await q<{ id: number; name: string }>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]);
  const shownBranches = branches.filter((b) => br.ids.includes(b.id));
  const cats = await q<{ id: number; name: string }>("select id, name from vc.product_categories where active order by sort");
  const alerts = await stockAlerts(br.ids);
  const canEdit = hasPerm(user, "inventory.edit");
  const qs = (v: string) => `/inventory?view=${v}&branch=${br.value}`;

  return (
    <div>
      <PageHeader
        title="Inventory"
        subtitle="Stock is held per branch and per batch. Every change is recorded in the stock ledger."
        actions={canEdit && <>
          <Link className="btn-secondary" href="/inventory/transfers">Branch transfer</Link>
          <Link className="btn-secondary" href="/inventory/purchases">Purchases</Link>
          <Link className="btn-secondary" href="/inventory/purchases/new">+ Stock inward</Link>
          <Link className="btn-primary" href="/inventory/products/new">+ New product</Link>
        </>}
      />
      <Tabs active={view} items={[
        { key: "stock", label: "Stock", href: qs("stock") },
        { key: "alerts", label: "Alerts", href: qs("alerts"), count: alerts.low.length + alerts.expiring.length + alerts.expired.length },
        { key: "movements", label: "Stock movements", href: qs("movements") },
        { key: "valuation", label: "Valuation", href: qs("valuation") },
      ]} />
      {view === "stock" && <StockView sp={sp} br={br} branches={shownBranches} cats={cats} />}
      {view === "alerts" && <AlertsView alerts={alerts} canEdit={canEdit} />}
      {view === "movements" && <MovementsView sp={sp} br={br} branches={branches} />}
      {view === "valuation" && <ValuationView ids={br.ids} br={br} branches={branches} />}
    </div>
  );
}

async function StockView({ sp, br, branches, cats }: { sp: Record<string, string | undefined>; br: { ids: number[]; value: string }; branches: { id: number; name: string }[]; cats: { id: number; name: string }[] }) {
  const rows = await stockList(br.ids, { categoryId: sp.cat ? Number(sp.cat) : null, term: sp.q ?? null, includeInactive: sp.inactive === "1" });
  return (
    <>
      <FilterBar>
        <input type="hidden" name="view" value="stock" />
        <div className="field min-w-[220px] flex-1"><label>Search</label><input name="q" defaultValue={sp.q ?? ""} placeholder="Name, code, barcode, manufacturer" /></div>
        <div className="field w-56"><label>Category</label><select name="cat" defaultValue={sp.cat ?? ""}><option value="">All categories</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="field w-44"><label>Branch</label><select name="branch" defaultValue={br.value}>{branches.length > 0 && <option value="all">All Branches</option>}{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="inactive" value="1" defaultChecked={sp.inactive === "1"} /> Show inactive</label>
      </FilterBar>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? <Empty>No products found. {`Use "+ New product" to add one.`}</Empty> : (
          <table className="tbl">
            <thead><tr><th>Code</th><th>Product</th><th>Category</th>{branches.map((b) => <th key={b.id} className="num">{b.name}</th>)}<th className="num">Total</th><th className="num">Min</th><th>Next expiry</th><th className="num">MRP</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((p) => {
                const low = branches.some((b) => p.min_stock > 0 && Number(p.by_branch[b.id] ?? 0) <= p.min_stock);
                return (
                  <tr key={p.id} className={p.active ? "" : "opacity-50"}>
                    <td className="whitespace-nowrap text-slate-500">{p.code}</td>
                    <td><Link className="link" href={`/inventory/products/${p.id}`}>{p.name}</Link></td>
                    <td className="text-xs text-slate-500">{p.category}</td>
                    {branches.map((b) => <td key={b.id} className="num">{Number(p.by_branch[b.id] ?? 0)}</td>)}
                    <td className="num font-semibold">{p.total} <span className="text-xs font-normal text-slate-400">{p.unit}</span></td>
                    <td className="num text-slate-500">{p.min_stock || "—"}</td>
                    <td className="whitespace-nowrap">{fmtDate(p.next_expiry)}</td>
                    <td className="num">{inr(p.selling_price)}</td>
                    <td className="space-x-1 whitespace-nowrap">
                      {!p.active && <span className="badge-gray">inactive</span>}
                      {p.total <= 0 && <span className="badge-red">out of stock</span>}
                      {p.total > 0 && low && <span className="badge-amber">low</span>}
                      {p.expired_qty > 0 && <span className="badge-red">{p.expired_qty} expired</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function AlertsView({ alerts, canEdit }: { alerts: Awaited<ReturnType<typeof stockAlerts>>; canEdit: boolean }) {
  return (
    <div className="space-y-4">
      <Card title={`Expired stock still on shelf (${alerts.expired.length})`} pad={false}>
        {alerts.expired.length === 0 ? <Empty>No expired stock. </Empty> : (
          <table className="tbl"><thead><tr><th>Product</th><th>Branch</th><th>Batch</th><th>Expired on</th><th className="num">Qty</th><th></th></tr></thead>
            <tbody>{alerts.expired.map((b) => (
              <tr key={b.id}><td><Link className="link" href={`/inventory/products/${b.product_id}`}>{b.name}</Link></td><td>{b.branch}</td><td>{b.batch_no || "—"}</td>
                <td className="text-red-600">{fmtDate(b.expiry_date)} <span className="text-xs">({b.days_ago} days ago)</span></td><td className="num">{b.qty} {b.unit}</td>
                <td>{canEdit && <Link className="btn-secondary btn-sm" href={`/inventory/products/${b.product_id}?adjust=${b.id}#adjust`}>Write off</Link>}</td></tr>
            ))}</tbody></table>
        )}
        <p className="px-4 py-2 text-xs text-slate-500">Expired batches are never picked automatically at billing or administration. Using one needs an authorized override.</p>
      </Card>
      <Card title={`Expiring within ${EXPIRY_WINDOW_DAYS} days (${alerts.expiring.length})`} pad={false}>
        {alerts.expiring.length === 0 ? <Empty>Nothing expiring soon.</Empty> : (
          <table className="tbl"><thead><tr><th>Product</th><th>Branch</th><th>Batch</th><th>Expiry</th><th className="num">Qty</th></tr></thead>
            <tbody>{alerts.expiring.map((b) => (
              <tr key={b.id}><td><Link className="link" href={`/inventory/products/${b.product_id}`}>{b.name}</Link></td><td>{b.branch}</td><td>{b.batch_no || "—"}</td>
                <td className={b.days_left <= 15 ? "font-semibold text-red-600" : "text-amber-700"}>{fmtDate(b.expiry_date)} <span className="text-xs">({b.days_left} days)</span></td><td className="num">{b.qty} {b.unit}</td></tr>
            ))}</tbody></table>
        )}
      </Card>
      <Card title={`Low stock (${alerts.low.length})`} pad={false}>
        {alerts.low.length === 0 ? <Empty>No products below their minimum level.</Empty> : (
          <table className="tbl"><thead><tr><th>Product</th><th>Branch</th><th className="num">Usable qty</th><th className="num">Minimum</th><th></th></tr></thead>
            <tbody>{alerts.low.map((r) => (
              <tr key={`${r.id}-${r.branch_id}`}><td><Link className="link" href={`/inventory/products/${r.id}`}>{r.name}</Link> <span className="text-xs text-slate-400">{r.code}</span></td><td>{r.branch}</td>
                <td className={`num font-semibold ${r.qty <= 0 ? "text-red-600" : "text-amber-700"}`}>{r.qty} {r.unit}</td><td className="num">{r.min_stock}</td>
                <td>{canEdit && <Link className="btn-secondary btn-sm" href={`/inventory/purchases/new?product=${r.id}&branch=${r.branch_id}`}>Reorder / inward</Link>}</td></tr>
            ))}</tbody></table>
        )}
      </Card>
    </div>
  );
}

async function MovementsView({ sp, br, branches }: { sp: Record<string, string | undefined>; br: { ids: number[]; value: string }; branches: { id: number; name: string }[] }) {
  const range = parseRange(sp, "month");
  const rows = await movements(br.ids, range.from, range.to, { productId: sp.product ? Number(sp.product) : null, type: sp.type ?? null });
  return (
    <>
      <DateBranchFilter range={range} branch={br.value} branches={branches} extra={<>
        <input type="hidden" name="view" value="movements" />
        <div className="field w-48"><label>Type</label><select name="type" defaultValue={sp.type ?? ""}><option value="">All types</option>{Object.entries(MOVEMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      </>} />
      <div className="mb-2 flex justify-end"><a className="btn-secondary btn-sm" href={`/api/export?report=stock_movements&format=xlsx&range=${range.key}&from=${range.from}&to=${range.to}&branch=${br.value}`}>Export Excel</a></div>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? <Empty>No stock movements in this period.</Empty> : (
          <table className="tbl"><thead><tr><th>When</th><th>Product</th><th>Branch</th><th>Batch</th><th>Type</th><th className="num">Qty</th><th>Reference</th><th>Notes</th><th>By</th></tr></thead>
            <tbody>{rows.map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap">{fmtDateTime(m.at)}</td>
                <td><Link className="link" href={`/inventory/products/${m.product_id}`}>{m.product}</Link></td>
                <td>{m.branch}</td><td>{m.batch_no || "—"}{m.expiry_date && <div className="text-[11px] text-slate-400">exp {fmtDate(m.expiry_date)}</div>}</td>
                <td>{MOVEMENT_LABELS[m.movement_type] ?? m.movement_type}{m.expired_override && <span className="badge-red ml-1">expired override</span>}</td>
                <td className={`num font-semibold ${m.qty_change < 0 ? "text-red-600" : "text-emerald-700"}`}>{m.qty_change > 0 ? "+" : ""}{m.qty_change}</td>
                <td className="whitespace-nowrap">{m.invoice_id ? <Link className="link" href={`/billing/invoices/${m.invoice_id}`}>{m.ref_label}</Link> : m.pet_id ? <Link className="link" href={`/pets/${m.pet_id}`}>{m.ref_label}</Link> : m.ref_table === "purchases" ? <Link className="link" href={`/inventory/purchases/${m.ref_id}`}>{m.ref_label}</Link> : (m.ref_label ?? "")}</td>
                <td className="text-xs text-slate-500">{m.notes}</td><td className="text-xs">{m.by_name}</td>
              </tr>
            ))}</tbody></table>
        )}
      </div>
      {rows.length === 500 && <p className="mt-2 text-xs text-slate-400">Showing the latest 500 movements. Narrow the period or export to Excel for everything.</p>}
    </>
  );
}

async function ValuationView({ ids, br, branches }: { ids: number[]; br: { value: string }; branches: { id: number; name: string }[] }) {
  const rows = await valuation(ids);
  const tot = rows.reduce((a, r) => ({ cost: a.cost + r.cost_value, retail: a.retail + r.retail_value, expired: a.expired + r.expired_value }), { cost: 0, retail: 0, expired: 0 });
  return (
    <>
      <FilterBar>
        <input type="hidden" name="view" value="valuation" />
        <div className="field w-44"><label>Branch</label><select name="branch" defaultValue={br.value}><option value="all">All Branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
      </FilterBar>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs font-semibold uppercase text-slate-500">Stock at cost</div><div className="text-2xl font-bold text-navy-800">{inr(tot.cost)}</div></div>
        <div className="card p-4"><div className="text-xs font-semibold uppercase text-slate-500">Stock at selling price</div><div className="text-2xl font-bold text-teal-700">{inr(tot.retail)}</div></div>
        <div className="card p-4"><div className="text-xs font-semibold uppercase text-slate-500">Expired stock (cost)</div><div className="text-2xl font-bold text-red-600">{inr(tot.expired)}</div></div>
      </div>
      <div className="mb-2 flex justify-end"><a className="btn-secondary btn-sm" href={`/api/export?report=stock_valuation&format=xlsx&branch=${br.value}`}>Export Excel</a></div>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? <Empty>No stock recorded yet.</Empty> : (
          <table className="tbl"><thead><tr><th>Category</th><th>Branch</th><th className="num">Units</th><th className="num">Cost value</th><th className="num">Retail value</th><th className="num">Expired (cost)</th></tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}><td>{r.category}</td><td>{r.branch}</td><td className="num">{r.qty}</td><td className="num">{inr(r.cost_value)}</td><td className="num">{inr(r.retail_value)}</td><td className="num text-red-600">{r.expired_value ? inr(r.expired_value) : "—"}</td></tr>)}</tbody></table>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">Cost uses each batch&apos;s purchase price (or the product&apos;s last purchase price when a batch has none).</p>
    </>
  );
}
