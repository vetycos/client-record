"use client";

import { useMemo, useState } from "react";
import ActionForm, { SubmitButton } from "./ActionForm";
import DueDateField from "./DueDateField";
import ClientPicker, { type PickedClient } from "./ClientPicker";
import { clientPetsAction } from "@/app/actions/lookup";

type Batch = { id: number; product_id: number; batch_no: string; expiry_date: string | null; qty: number; expired: boolean };
type Staff = { id: string; name: string; role: string };

function PetChooser({ pet }: { pet: any }) {
  const [client, setClient] = useState<PickedClient | null>(null);
  const [pets, setPets] = useState<any[]>([]);
  if (pet) {
    return (
      <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm">
        <input type="hidden" name="pet_id" value={pet.id} />
        <b>{pet.name}</b> ({pet.code}) · {pet.species} · owner {pet.client} · {pet.mobile}
        {pet.allergies && <div className="font-semibold text-red-600">⚠ Allergies: {pet.allergies}</div>}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <ClientPicker value={client} name="_client" onChange={async (c) => { setClient(c); setPets(c ? await clientPetsAction(c.id) : []); }} />
      {client && <select name="pet_id" className="input" required>{pets.length === 0 && <option value="">No pets — register one first</option>}{pets.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.species})</option>)}</select>}
    </div>
  );
}

function ExpiredOverride({ batch, canOverride }: { batch: Batch | undefined; canOverride: boolean }) {
  if (!batch?.expired) return null;
  return (
    <div className="space-y-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm sm:col-span-3">
      <b className="text-red-700">Batch {batch.batch_no} EXPIRED on {batch.expiry_date}.</b> Using it requires an authorized override and is logged in the audit trail.
      <label className="flex items-center gap-2"><input type="checkbox" name="expired_override" /> I understand and want to override</label>
      <input className="input" name="override_reason" placeholder="Reason (required)" />
      {!canOverride && <div className="grid grid-cols-2 gap-2"><input className="input" name="auth_email" placeholder="Admin email" /><input className="input" type="password" name="auth_password" placeholder="Admin password" /></div>}
    </div>
  );
}

export function VaccinationForm({ action, pet, item, soldBatch, vaccines, protocols, batches, staff, me, today, canOverride }: {
  action: any; pet: any; item: any; soldBatch: any; vaccines: any[]; protocols: any[]; batches: Batch[]; staff: Staff[]; me: string; today: string; canOverride: boolean;
}) {
  const initialVaccine = item?.vaccine_id ?? vaccines.find((v) => v.product_id && v.product_id === item?.product_id)?.id ?? "";
  const [vaccineId, setVaccineId] = useState<string>(String(initialVaccine));
  const [date, setDate] = useState(today);
  const [historical, setHistorical] = useState(false);
  const vaccine = vaccines.find((v) => String(v.id) === vaccineId);
  const avail = batches.filter((b) => vaccine?.product_id && b.product_id === vaccine.product_id);
  const [batchId, setBatchId] = useState<string>(soldBatch ? String(soldBatch.id) : "");
  const chosen = avail.find((b) => String(b.id) === batchId);
  const steps = protocols.filter((p) => String(p.vaccine_id) === vaccineId && (!pet || p.species === pet.species));
  const productSold = item?.item_type === "product";
  return (
    <ActionForm action={action} className="space-y-4">
      {item && <input type="hidden" name="item_id" value={item.id} />}
      <div className="field"><label>Pet</label><PetChooser pet={pet} /></div>
      {item && <p className="text-sm text-slate-600">Confirming administration of <b>{item.description}</b> billed on invoice <b>{item.invoice_no}</b>.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="field"><label>Vaccine *</label>
          <select name="vaccine_id" value={vaccineId} onChange={(e) => { setVaccineId(e.target.value); if (!productSold) setBatchId(""); }}>
            <option value="">— other (type below) —</option>{vaccines.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select></div>
        {!vaccineId && <div className="field"><label>Vaccine name *</label><input name="vaccine_name" required /></div>}
        <div className="field"><label>Manufacturer</label><input name="manufacturer" key={vaccineId} defaultValue={vaccine?.default_manufacturer ?? ""} /></div>
        <div className="field"><label>Administration date *</label><input type="date" name="administered_on" value={date} onChange={(e) => setDate(e.target.value)} required max={today} /></div>
        <div className="field"><label>Administered by</label><select name="administered_by" defaultValue={me}><option value="">—</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        {!historical && avail.length > 0 && !productSold ? (
          <div className="field"><label>Batch from stock (deducted on save)</label>
            <select name="batch_id" value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">— not from stock / enter manually —</option>
              {avail.map((b) => <option key={b.id} value={b.id}>{b.batch_no} · exp {b.expiry_date ?? "—"} · {b.qty} left{b.expired ? " · EXPIRED" : ""}</option>)}
            </select></div>
        ) : productSold && soldBatch ? (
          <div className="field"><label>Batch (sold on invoice)</label><input type="hidden" name="batch_id" value={soldBatch.id} /><div className="text-sm">{soldBatch.batch_no} · exp {soldBatch.expiry_date ?? "—"}</div></div>
        ) : null}
        {!batchId && <>
          <div className="field"><label>Batch / lot no.</label><input name="batch_no" /></div>
          <div className="field"><label>Expiry date</label><input type="date" name="expiry_date" /></div>
        </>}
        <ExpiredOverride batch={chosen} canOverride={canOverride} />
        <div className="sm:col-span-2">
          <DueDateField name="next_due_date" label="Next due date (as approved by the veterinarian)" baseDate={date}
            suggestions={steps.filter((s) => s.next_due_after_days).map((s) => ({ label: s.step_label, days: s.next_due_after_days }))}
            hint={steps.length ? "Suggestions come from the protocol configured in Settings. Confirm the date clinically." : "No protocol configured for this vaccine/species — enter the date the vet recommends."} />
        </div>
        <div className="field sm:col-span-3"><label>Notes</label><textarea name="notes" rows={2} /></div>
      </div>
      {!item && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="historical" checked={historical} onChange={(e) => setHistorical(e.target.checked)} /> Historical record (given earlier / elsewhere) — no stock deduction, no visit created</label>}
      {steps.length > 0 && (
        <details className="text-xs text-slate-500"><summary className="cursor-pointer">Configured protocol for {vaccine?.name} ({pet?.species ?? "all species"})</summary>
          <ul className="ml-4 mt-1 list-disc">{steps.map((s) => <li key={s.id}>{s.step_label}{s.min_age_weeks != null && ` · from ${s.min_age_weeks} wk`}{s.next_due_after_days && ` · next after ${s.next_due_after_days} days`}{s.notes && ` · ${s.notes}`}</li>)}</ul>
        </details>
      )}
      <SubmitButton className="btn-teal">Confirm vaccination administered</SubmitButton>
    </ActionForm>
  );
}

export function TreatmentForm({ action, kind, pet, item, soldBatch, products, batches, staff, me, today, presets, canOverride, forms }: {
  action: any; kind: "deworming" | "tick_flea"; pet: any; item: any; soldBatch: any; products: any[]; batches: Batch[]; staff: Staff[]; me: string; today: string;
  presets: { label: string; days: number }[]; canOverride: boolean; forms?: string[];
}) {
  const productSold = item?.item_type === "product";
  const [productId, setProductId] = useState<string>(String(item?.linked_product_id ?? ""));
  const [mode, setMode] = useState(productSold ? "dispensed" : "administered");
  const [date, setDate] = useState(today);
  const [historical, setHistorical] = useState(false);
  const product = products.find((p) => String(p.id) === productId);
  const avail = useMemo(() => batches.filter((b) => String(b.product_id) === productId), [batches, productId]);
  const [batchId, setBatchId] = useState<string>(soldBatch ? String(soldBatch.id) : "");
  const chosen = avail.find((b) => String(b.id) === batchId);
  const noun = kind === "deworming" ? "Medicine" : "Product";
  return (
    <ActionForm action={action} className="space-y-4">
      {item && <input type="hidden" name="item_id" value={item.id} />}
      <div className="field"><label>Pet</label><PetChooser pet={pet} /></div>
      {item && <p className="text-sm text-slate-600">Recording <b>{item.description}</b> from invoice <b>{item.invoice_no}</b>.</p>}
      <div className="flex flex-wrap gap-3 rounded-lg border border-slate-200 p-3 text-sm">
        <label className="flex items-center gap-2"><input type="radio" name="mode" value="administered" checked={mode === "administered"} onChange={() => setMode("administered")} /> <b>Administered in clinic</b></label>
        <label className="flex items-center gap-2"><input type="radio" name="mode" value="dispensed" checked={mode === "dispensed"} onChange={() => setMode("dispensed")} /> <b>Dispensed for home use</b> (not given by us)</label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="field"><label>{noun} from inventory</label>
          <select name="product_id" value={productId} onChange={(e) => { setProductId(e.target.value); setBatchId(""); }}>
            <option value="">— other —</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></div>
        <div className="field"><label>{noun} name *</label><input name="name" key={productId} defaultValue={product?.name ?? item?.description ?? ""} required /></div>
        {forms && <div className="field"><label>Product category</label><select name="product_category">{forms.map((f) => <option key={f}>{f}</option>)}</select></div>}
        <div className="field"><label>Dosage / strength</label><input name="dosage" placeholder="e.g. 1 tab / 10 kg" /></div>
        <div className="field"><label>Weight at treatment (kg)</label><input type="number" step="0.01" name="weight_kg" defaultValue={pet?.weight_kg ?? ""} /></div>
        <div className="field"><label>Date {mode === "dispensed" ? "dispensed" : "administered"} *</label><input type="date" name="given_on" value={date} onChange={(e) => setDate(e.target.value)} max={today} required /></div>
        <div className="field"><label>Responsible staff</label><select name="given_by" defaultValue={me}><option value="">—</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        {!historical && !productSold && avail.length > 0 && (
          <div className="field"><label>Batch (deducted on save)</label>
            <select name="batch_id" value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">— not from stock —</option>{avail.map((b) => <option key={b.id} value={b.id}>{b.batch_no || "no batch"} · exp {b.expiry_date ?? "—"} · {b.qty}{b.expired ? " · EXPIRED" : ""}</option>)}
            </select></div>
        )}
        {productSold && soldBatch && <input type="hidden" name="batch_id" value={soldBatch.id} />}
        <ExpiredOverride batch={chosen} canOverride={canOverride} />
        <div className="sm:col-span-2"><DueDateField name="next_due_date" label="Next recommended date" baseDate={date} suggestions={presets}
          hint={mode === "dispensed" ? "A follow-up reminder is created so staff can check the owner gave it and plan the next dose." : "Set as per the veterinarian's recommendation for this product."} /></div>
        <div className="field sm:col-span-3"><label>Notes</label><textarea name="notes" rows={2} /></div>
      </div>
      {!item && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="historical" checked={historical} onChange={(e) => setHistorical(e.target.checked)} /> Historical record — no stock deduction, no visit created</label>}
      <SubmitButton className="btn-teal">Save {kind === "deworming" ? "deworming" : "tick & flea"} record</SubmitButton>
    </ActionForm>
  );
}

export function GroomingForm({ action, pet, item, staff, me, today, presets }: { action: any; pet: any; item: any; staff: Staff[]; me: string; today: string; presets: { label: string; days: number }[] }) {
  const [date, setDate] = useState(today);
  return (
    <ActionForm action={action} className="space-y-4">
      {item && <input type="hidden" name="item_id" value={item.id} />}
      <div className="field"><label>Pet</label><PetChooser pet={pet} /></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="field"><label>Grooming service *</label><input name="service" defaultValue={item?.description ?? ""} required /></div>
        <div className="field"><label>Date *</label><input type="date" name="groomed_on" value={date} onChange={(e) => setDate(e.target.value)} max={today} required /></div>
        <div className="field"><label>Groomer</label><select name="groomer_id" defaultValue={me}><option value="">—</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="field"><label>Amount charged ₹</label><input type="number" name="amount" step="0.01" defaultValue={item?.line_total ?? ""} /></div>
        <div className="sm:col-span-2"><DueDateField name="next_due_date" label="Next recommended grooming" baseDate={date} suggestions={presets} /></div>
        <div className="field sm:col-span-3"><label>Notes (coat condition, behaviour, skin issues)</label><textarea name="notes" rows={2} /></div>
      </div>
      <SubmitButton className="btn-teal">Save grooming record</SubmitButton>
    </ActionForm>
  );
}
