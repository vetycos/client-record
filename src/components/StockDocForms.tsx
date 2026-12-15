"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { purchaseAction, transferAction } from "@/app/actions/inventory";

type Opt = { id: number; name: string };
type Prod = { id: number; code: string; name: string; unit: string; purchase_price: number; batch_tracked: boolean; category: string };
type Line = { key: string; productId: number; batchNo: string; expiryDate: string; qty: string; unitCost: string };
const inr = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

function ProductSearch({ products, onPick }: { products: Prod[]; onPick: (p: Prod) => void }) {
  const [t, setT] = useState("");
  const hits = useMemo(() => {
    const s = t.trim().toLowerCase();
    if (!s) return [];
    return products.filter((p) => p.name.toLowerCase().includes(s) || p.code.toLowerCase().startsWith(s)).slice(0, 12);
  }, [t, products]);
  return (
    <div className="relative">
      <input className="w-full" placeholder="Search product to add…" value={t} onChange={(e) => setT(e.target.value)} aria-label="Search product" />
      {hits.length > 0 && (
        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {hits.map((p) => (
            <button type="button" key={p.id} className="block w-full px-3 py-2 text-left text-sm hover:bg-teal-50" onClick={() => { onPick(p); setT(""); }}>
              <span className="font-medium">{p.name}</span> <span className="text-xs text-slate-400">{p.code} · {p.category}{p.batch_tracked ? " · batch tracked" : ""}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function PurchaseForm({ products, suppliers, branches, branchId, today, initialProduct }: { products: Prod[]; suppliers: Opt[]; branches: Opt[]; branchId: number; today: string; initialProduct?: number | null }) {
  const router = useRouter();
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const mk = (p: Prod): Line => ({ key: Math.random().toString(36).slice(2), productId: p.id, batchNo: "", expiryDate: "", qty: "", unitCost: p.purchase_price ? String(p.purchase_price) : "" });
  const [lines, setLines] = useState<Line[]>(() => { const p = initialProduct ? byId.get(initialProduct) : null; return p ? [mk(p)] : []; });
  const [head, setHead] = useState({ branchId, supplierId: "", supplierInvoiceNo: "", purchaseDate: today, notes: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...patch } : l)));
  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.unitCost) || 0), 0);

  function submit() {
    setError(null);
    if (!lines.length) return setError("Add at least one product.");
    for (const l of lines) {
      const p = byId.get(l.productId)!;
      if (!(Number(l.qty) > 0)) return setError(`Enter a quantity for ${p.name}.`);
      if (p.batch_tracked && (!l.batchNo.trim() || !l.expiryDate)) return setError(`${p.name} needs a batch number and expiry date.`);
    }
    start(async () => {
      const r = await purchaseAction({
        branchId: Number(head.branchId), supplierId: head.supplierId ? Number(head.supplierId) : null, supplierInvoiceNo: head.supplierInvoiceNo || null,
        purchaseDate: head.purchaseDate, notes: head.notes || null,
        items: lines.map((l) => ({ productId: l.productId, batchNo: l.batchNo.trim() || null, expiryDate: l.expiryDate || null, qty: Number(l.qty), unitCost: Number(l.unitCost) || 0 })),
      });
      if (r?.error) setError(r.error);
      else router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="field"><label>Branch receiving stock</label><select value={head.branchId} onChange={(e) => setHead({ ...head, branchId: Number(e.target.value) })}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div className="field"><label>Supplier</label><select value={head.supplierId} onChange={(e) => setHead({ ...head, supplierId: e.target.value })}><option value="">— none —</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="field"><label>Supplier bill no.</label><input value={head.supplierInvoiceNo} onChange={(e) => setHead({ ...head, supplierInvoiceNo: e.target.value })} /></div>
        <div className="field"><label>Date</label><input type="date" value={head.purchaseDate} onChange={(e) => setHead({ ...head, purchaseDate: e.target.value })} /></div>
        <div className="field"><label>Notes</label><input value={head.notes} onChange={(e) => setHead({ ...head, notes: e.target.value })} /></div>
      </div>
      <div className="card p-4">
        <ProductSearch products={products} onPick={(p) => setLines((ls) => [...ls, mk(p)])} />
        <div className="mt-3 overflow-x-auto">
          {lines.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">Search and add the products received.</p> : (
            <table className="tbl">
              <thead><tr><th>Product</th><th>Batch no</th><th>Expiry</th><th className="num">Qty</th><th className="num">Unit cost ₹</th><th className="num">Line total</th><th></th></tr></thead>
              <tbody>{lines.map((l) => {
                const p = byId.get(l.productId)!;
                return (
                  <tr key={l.key}>
                    <td>{p.name}<div className="text-[11px] text-slate-400">{p.code}{p.batch_tracked && " · batch & expiry required"}</div></td>
                    <td><input className="w-28" value={l.batchNo} onChange={(e) => set(l.key, { batchNo: e.target.value })} aria-label="Batch no" /></td>
                    <td><input type="date" value={l.expiryDate} onChange={(e) => set(l.key, { expiryDate: e.target.value })} aria-label="Expiry" /></td>
                    <td className="num"><input className="w-20 text-right" type="number" min="0" step="0.01" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} aria-label="Quantity" /> <span className="text-xs text-slate-400">{p.unit}</span></td>
                    <td className="num"><input className="w-24 text-right" type="number" min="0" step="0.01" value={l.unitCost} onChange={(e) => set(l.key, { unitCost: e.target.value })} aria-label="Unit cost" /></td>
                    <td className="num">{inr((Number(l.qty) || 0) * (Number(l.unitCost) || 0))}</td>
                    <td><button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>Remove</button></td>
                  </tr>
                );
              })}</tbody>
            </table>
          )}
        </div>
        <div className="mt-3 flex items-center justify-between">
          <div className="text-lg font-bold text-navy-800">Total {inr(total)}</div>
          <button type="button" className="btn-primary" disabled={pending} onClick={submit}>{pending ? "Saving…" : "Save stock inward"}</button>
        </div>
        {error && <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      </div>
    </div>
  );
}

type TBatch = { id: number; product_id: number; product: string; unit: string; branch_id: number; batch_no: string; expiry_date: string | null; qty: number; expired: boolean };

export function TransferForm({ batches, branches, branchId }: { batches: TBatch[]; branches: Opt[]; branchId: number }) {
  const router = useRouter();
  const [from, setFrom] = useState(branchId);
  const [to, setTo] = useState(branches.find((b) => b.id !== branchId)?.id ?? branchId);
  const [items, setItems] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState("");
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const avail = batches.filter((b) => b.branch_id === from && b.qty > 0 && (!filter || b.product.toLowerCase().includes(filter.toLowerCase())));
  const chosen = Object.entries(items).filter(([, v]) => Number(v) > 0);

  function submit() {
    setMsg({});
    if (from === to) return setMsg({ error: "Choose two different branches." });
    if (!chosen.length) return setMsg({ error: "Enter a quantity for at least one batch." });
    start(async () => {
      const r = await transferAction({ fromBranchId: from, toBranchId: to, notes: notes || null, items: chosen.map(([id, v]) => ({ batchId: Number(id), qty: Number(v) })) });
      if (r?.error) setMsg({ error: r.error });
      else { setItems({}); setNotes(""); setMsg({ ok: r?.message ?? "Saved." }); router.refresh(); }
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="field"><label>From branch</label><select value={from} onChange={(e) => { setFrom(Number(e.target.value)); setItems({}); }}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div className="field"><label>To branch</label><select value={to} onChange={(e) => setTo(Number(e.target.value))}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div className="field"><label>Filter products</label><input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Type a name" /></div>
        <div className="field"><label>Notes</label><input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      </div>
      <div className="max-h-[420px] overflow-auto rounded-lg border border-slate-200">
        {avail.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">No stock at this branch.</p> : (
          <table className="tbl"><thead><tr><th>Product</th><th>Batch</th><th>Expiry</th><th className="num">Available</th><th className="num">Transfer qty</th></tr></thead>
            <tbody>{avail.map((b) => (
              <tr key={b.id}><td>{b.product}</td><td>{b.batch_no || "—"}</td><td className={b.expired ? "text-red-600" : ""}>{b.expiry_date ?? "—"}{b.expired && " (expired)"}</td><td className="num">{b.qty} {b.unit}</td>
                <td className="num"><input className="w-24 text-right" type="number" min="0" max={b.qty} step="0.01" value={items[b.id] ?? ""} onChange={(e) => setItems({ ...items, [b.id]: e.target.value })} aria-label={`Transfer qty ${b.product}`} /></td></tr>
            ))}</tbody></table>
        )}
      </div>
      <div className="flex items-center justify-between">
        <span className="text-sm text-slate-500">{chosen.length} batch(es) selected</span>
        <button type="button" className="btn-primary" disabled={pending} onClick={submit}>{pending ? "Saving…" : "Transfer stock"}</button>
      </div>
      {msg.error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{msg.error}</div>}
      {msg.ok && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{msg.ok}</div>}
    </div>
  );
}
