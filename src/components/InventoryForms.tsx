"use client";
import { useState } from "react";
import ActionForm, { SubmitButton } from "./ActionForm";
import { saveProductAction, adjustAction, openingStockAction, saveSupplierAction } from "@/app/actions/inventory";

type Opt = { id: number; name: string };

export function ProductForm({ product, categories, suppliers }: { product?: any; categories: (Opt & { batch_tracked: boolean })[]; suppliers: Opt[] }) {
  const p = product ?? {};
  return (
    <ActionForm action={saveProductAction.bind(null, p.id ?? null)} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="field sm:col-span-2"><label>Product name *</label><input name="name" defaultValue={p.name} required /></div>
        <div className="field"><label>Category *</label>
          <select name="category_id" defaultValue={p.category_id ?? ""} required><option value="">Choose…</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.batch_tracked ? " (batch & expiry tracked)" : ""}</option>)}</select></div>
        <div className="field"><label>Manufacturer / brand</label><input name="manufacturer" defaultValue={p.manufacturer ?? ""} /></div>
        <div className="field"><label>Default supplier</label><select name="supplier_id" defaultValue={p.supplier_id ?? ""}><option value="">—</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="field"><label>Unit</label><input name="unit" defaultValue={p.unit ?? "pcs"} list="units" /><datalist id="units">{["pcs", "vial", "dose", "tablet", "strip", "bottle", "ml", "kg", "g", "pack", "tube"].map((u) => <option key={u} value={u} />)}</datalist></div>
        <div className="field"><label>Purchase price ₹</label><input type="number" step="0.01" min="0" name="purchase_price" defaultValue={p.purchase_price ?? ""} /></div>
        <div className="field"><label>Selling price (MRP) ₹</label><input type="number" step="0.01" min="0" name="selling_price" defaultValue={p.selling_price ?? ""} /></div>
        <div className="field"><label>Minimum stock level</label><input type="number" step="0.01" min="0" name="min_stock" defaultValue={p.min_stock ?? ""} /></div>
        <div className="field"><label>Barcode / SKU</label><input name="barcode" defaultValue={p.barcode ?? ""} /></div>
        <div className="field"><label>Clinical use</label>
          <select name="clinical_use" defaultValue={p.clinical_use ?? "none"}>
            <option value="none">None (retail / consumable)</option>
            <option value="vaccination">Vaccine – offer vaccination record</option>
            <option value="deworming">Dewormer – offer deworming record</option>
            <option value="tick_flea">Tick/flea product – offer treatment record</option>
          </select></div>
        {p.id && <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="active" defaultChecked={p.active} /> Active (uncheck to hide from billing)</label>}
      </div>
      <p className="text-xs text-slate-500">Clinical use only offers a record at billing. Staff still confirm administration; nothing is marked as given automatically.</p>
      <SubmitButton>{p.id ? "Save changes" : "Create product"}</SubmitButton>
    </ActionForm>
  );
}

export function OpeningStockForm({ productId, branches, branchId, batchTracked, unitCost }: { productId: number; branches: Opt[]; branchId: number; batchTracked: boolean; unitCost: number }) {
  return (
    <ActionForm action={openingStockAction.bind(null, productId)} resetOnSuccess className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div className="field"><label>Branch</label><select name="branch_id" defaultValue={branchId}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div className="field"><label>Quantity *</label><input type="number" step="0.01" min="0.01" name="qty" required /></div>
        <div className="field"><label>Batch no{batchTracked && " *"}</label><input name="batch_no" required={batchTracked} /></div>
        <div className="field"><label>Expiry{batchTracked && " *"}</label><input type="date" name="expiry_date" required={batchTracked} /></div>
        <div className="field"><label>Unit cost ₹</label><input type="number" step="0.01" min="0" name="unit_cost" defaultValue={unitCost || ""} /></div>
        <div className="field"><label>Note</label><input name="notes" placeholder="Opening stock" /></div>
      </div>
      <SubmitButton className="btn-secondary">Add opening stock</SubmitButton>
      <p className="text-xs text-slate-500">For stock already on the shelf before VETYCOS Cloud. New supplies should go through Stock inward so the purchase is recorded.</p>
    </ActionForm>
  );
}

export function AdjustForm({ batches, initialBatch }: { batches: { id: number; label: string; qty: number }[]; initialBatch?: number | null }) {
  const [type, setType] = useState("adjustment");
  return (
    <ActionForm action={adjustAction} resetOnSuccess className="space-y-2" confirm="Record this stock change? It will be logged in the audit trail.">
      <div className="grid grid-cols-2 gap-2">
        <div className="field col-span-2"><label>Batch *</label><select name="batch_id" defaultValue={initialBatch ?? ""} required><option value="">Choose batch…</option>{batches.map((b) => <option key={b.id} value={b.id}>{b.label} — {b.qty} in stock</option>)}</select></div>
        <div className="field"><label>Type</label><select name="type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="adjustment">Stock count correction</option><option value="damaged">Damaged</option><option value="expired">Expired write-off</option><option value="return_to_supplier">Return to supplier</option></select></div>
        {type === "adjustment" ? (
          <div className="field"><label>Direction</label><select name="direction"><option value="out">Reduce (−)</option><option value="in">Increase (+)</option></select></div>
        ) : <div className="field"><label>Direction</label><input value="Reduce (−)" disabled /></div>}
        <div className="field"><label>Quantity *</label><input type="number" step="0.01" min="0.01" name="qty" required /></div>
        <div className="field"><label>Reason *</label><input name="reason" required placeholder="e.g. physical count 12/12" /></div>
      </div>
      <SubmitButton className="btn-secondary">Record adjustment</SubmitButton>
    </ActionForm>
  );
}

export function SupplierForm({ supplier }: { supplier?: any }) {
  const s = supplier ?? {};
  return (
    <ActionForm action={saveSupplierAction.bind(null, s.id ?? null)} resetOnSuccess={!s.id} className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="field sm:col-span-2"><label>Supplier name *</label><input name="name" defaultValue={s.name} required /></div>
        <div className="field"><label>Contact person</label><input name="contact_person" defaultValue={s.contact_person ?? ""} /></div>
        <div className="field"><label>Phone</label><input name="phone" defaultValue={s.phone ?? ""} /></div>
        <div className="field"><label>Email</label><input type="email" name="email" defaultValue={s.email ?? ""} /></div>
        <div className="field"><label>GSTIN</label><input name="gstin" defaultValue={s.gstin ?? ""} /></div>
        <div className="field sm:col-span-2"><label>Address</label><input name="address" defaultValue={s.address ?? ""} /></div>
        <div className="field sm:col-span-2"><label>Notes</label><textarea name="notes" rows={2} defaultValue={s.notes ?? ""} /></div>
        {s.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={s.active} /> Active</label>}
      </div>
      <SubmitButton>{s.id ? "Save supplier" : "Add supplier"}</SubmitButton>
    </ActionForm>
  );
}
