"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import ClientPicker, { type PickedClient } from "./ClientPicker";
import ClientForm from "./ClientForm";
import PetForm from "./PetForm";
import { clientPetsAction } from "@/app/actions/lookup";
import { quickClientAction, quickPetAction } from "@/app/actions/clients";
import { createInvoiceAction } from "@/app/actions/billing";

type Batch = { id: number; batch_no: string; expiry: string | null; qty: number; expired: boolean };
type Service = { id: number; name: string; price: number; clinical_action: string; category: string; kind: string; doctor_id: string | null };
type Product = { id: number; name: string; price: number; unit: string; clinical_use: string; category: string; batches: Batch[] };
type Pet = { id: string; code: string; name: string; species: string; breed: string | null; weight_kg: number | null; allergies: string | null; active: boolean };
type Line = {
  key: string; type: "service" | "product"; refId: number; name: string; category: string; qty: number; unitPrice: number; discount: number;
  petId: string; doctorId: string; batchId: string; expiredOverride: boolean; clinical: string; batches?: Batch[]; unit?: string;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const inr = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const ACTION_LABEL: Record<string, string> = { vaccination: "Vaccination record", deworming: "Deworming record", tick_flea: "Tick & flea record", grooming: "Grooming record" };

export default function POS({ services, products, doctors, branchId, initialClient, initialPets, initialPetId, canOverride, isAdmin }: {
  services: Service[]; products: Product[]; doctors: { id: string; name: string }[]; branchId: number; branches: { id: number; name: string }[];
  initialClient: PickedClient | null; initialPets: Pet[]; initialPetId: string | null; canOverride: boolean; isAdmin: boolean;
}) {
  const [client, setClient] = useState<PickedClient | null>(initialClient);
  const [pets, setPets] = useState<Pet[]>(initialPets);
  const [petId, setPetId] = useState<string>(initialPetId ?? (initialPets.length === 1 ? initialPets[0].id : ""));
  const [walkIn, setWalkIn] = useState("");
  const [showNewClient, setShowNewClient] = useState(false);
  const [showNewPet, setShowNewPet] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState("All");
  const [billDiscount, setBillDiscount] = useState(0);
  const [payments, setPayments] = useState<{ mode: string; amount: number; reference: string }[]>([{ mode: "cash", amount: 0, reference: "" }]);
  const [notes, setNotes] = useState("");
  const [auth, setAuth] = useState({ email: "", password: "", reason: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!client) { setPets([]); setPetId(""); return; }
    if (client.id === initialClient?.id) return;
    clientPetsAction(client.id).then((p) => { setPets(p); setPetId(p.length === 1 ? p[0].id : ""); });
  }, [client?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const catalogue = useMemo(() => {
    const all = [
      ...services.map((s) => ({ key: `s${s.id}`, type: "service" as const, id: s.id, name: s.name, category: s.category, price: s.price, extra: s })),
      ...products.map((p) => ({ key: `p${p.id}`, type: "product" as const, id: p.id, name: p.name, category: p.category, price: p.price, extra: p })),
    ];
    const t = search.trim().toLowerCase();
    return all.filter((x) => (cat === "All" || x.category === cat) && (!t || x.name.toLowerCase().includes(t) || x.category.toLowerCase().includes(t)));
  }, [services, products, search, cat]);
  const cats = useMemo(() => ["All", ...new Set([...services.map((s) => s.category), ...products.map((p) => p.category)])], [services, products]);

  function addItem(x: (typeof catalogue)[number]) {
    if (x.type === "service") {
      const s = x.extra as Service;
      setLines((l) => [...l, { key: crypto.randomUUID(), type: "service", refId: s.id, name: s.name, category: s.category, qty: 1, unitPrice: s.price, discount: 0,
        petId, doctorId: s.doctor_id ?? "", batchId: "", expiredOverride: false, clinical: s.clinical_action }]);
    } else {
      const p = x.extra as Product;
      const existing = lines.find((l) => l.type === "product" && l.refId === p.id && !l.batchId);
      if (existing) { setLines((l) => l.map((y) => (y.key === existing.key ? { ...y, qty: y.qty + 1 } : y))); return; }
      setLines((l) => [...l, { key: crypto.randomUUID(), type: "product", refId: p.id, name: p.name, category: p.category, qty: 1, unitPrice: p.price, discount: 0,
        petId: p.clinical_use !== "none" ? petId : "", doctorId: "", batchId: "", expiredOverride: false, clinical: p.clinical_use, batches: p.batches, unit: p.unit }]);
    }
  }
  const upd = (key: string, patch: Partial<Line>) => setLines((l) => l.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const subtotal = r2(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0));
  const itemDisc = r2(lines.reduce((s, l) => s + (l.discount || 0), 0));
  const total = r2(Math.max(0, subtotal - itemDisc - (billDiscount || 0)));
  const paid = r2(payments.reduce((s, p) => s + (Number(p.amount) || 0), 0));
  const balance = r2(total - paid);
  const needsOverride = lines.some((l) => l.expiredOverride);
  const status = total === 0 ? "—" : balance <= 0 ? "PAID" : paid > 0 ? "PARTIALLY PAID" : "UNPAID (credit)";

  function submit() {
    setError(null);
    start(async () => {
      const res = await createInvoiceAction({
        branchId, clientId: client?.id ?? null, petId: petId || null, walkInName: client ? null : walkIn,
        items: lines.map((l) => ({
          type: l.type, serviceId: l.type === "service" ? l.refId : null, productId: l.type === "product" ? l.refId : null,
          batchId: l.batchId ? Number(l.batchId) : null, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount || 0,
          doctorId: l.doctorId || null, petId: l.petId || null, expiredOverride: l.expiredOverride, description: null,
        })),
        billDiscount: billDiscount || 0,
        payments: payments.filter((p) => Number(p.amount) > 0).map((p) => ({ mode: p.mode, amount: Number(p.amount), reference: p.reference || null })),
        notes: notes || null,
        override: needsOverride ? auth : null,
      });
      if (res?.error) setError(res.error);
    });
  }

  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <div className="space-y-4 xl:col-span-3">
        <section className="card p-4">
          <div className="mb-2 flex items-center justify-between"><h2 className="card-title">1 · Client & pet</h2>
            {!client && <button type="button" className="btn-ghost btn-sm" onClick={() => setShowNewClient(!showNewClient)}>{showNewClient ? "Cancel" : "+ Register new client"}</button>}</div>
          {showNewClient && !client ? (
            <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3">
              <ClientForm compact action={quickClientAction} branches={[]} submitLabel="Register & use"
                onDone={(s) => { if (s?.data) { setClient(s.data); setPets([]); setShowNewClient(false); setShowNewPet(true); } }} />
            </div>
          ) : (
            <ClientPicker value={client} onChange={(c) => { setClient(c); setShowNewPet(false); }} autoFocus={!client} />
          )}
          {!client && !showNewClient && (
            <div className="field mt-2"><label>…or walk-in name (pet-shop sale without registration)</label><input value={walkIn} onChange={(e) => setWalkIn(e.target.value)} placeholder="Customer name" /></div>
          )}
          {client && (
            <div className="mt-3">
              <div className="lbl">Pet</div>
              <div className="flex flex-wrap gap-2">
                {pets.map((p) => (
                  <button key={p.id} type="button" onClick={() => { setPetId(p.id); setLines((ls) => ls.map((l) => (l.petId ? l : { ...l, petId: l.type === "service" || l.clinical !== "none" ? p.id : "" }))); }}
                    className={`rounded-lg border px-3 py-1.5 text-sm ${petId === p.id ? "border-teal-500 bg-teal-50 font-semibold text-teal-800" : "border-slate-200 hover:bg-slate-50"}`}>
                    {p.name} <span className="text-xs text-slate-400">{p.species}{p.breed ? ` · ${p.breed}` : ""}</span>
                  </button>
                ))}
                <button type="button" onClick={() => setPetId("")} className={`rounded-lg border px-3 py-1.5 text-sm ${!petId ? "border-navy-400 bg-navy-50" : "border-slate-200"}`}>No pet (shop sale)</button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setShowNewPet(!showNewPet)}>{showNewPet ? "Cancel" : "+ New pet"}</button>
              </div>
              {pets.find((p) => p.id === petId)?.allergies && <p className="mt-2 text-sm font-semibold text-red-600">⚠ Allergies: {pets.find((p) => p.id === petId)!.allergies}</p>}
              {showNewPet && (
                <div className="mt-3 rounded-lg border border-teal-200 bg-teal-50/40 p-3">
                  <PetForm compact action={quickPetAction} client={client} submitLabel="Register pet"
                    onDone={(s) => { if (s?.data) { setPets((p) => [...p, s.data]); setPetId(s.data.id); setShowNewPet(false); } }} />
                </div>
              )}
            </div>
          )}
        </section>

        <section className="card p-4">
          <h2 className="card-title mb-2">2 · Add services & products</h2>
          <div className="mb-2 flex flex-wrap gap-2">
            <input className="input max-w-xs" placeholder="Search service or product…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="input w-auto" value={cat} onChange={(e) => setCat(e.target.value)}>{cats.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          <div className="grid max-h-80 gap-1.5 overflow-y-auto sm:grid-cols-2">
            {catalogue.map((x) => {
              const stock = x.type === "product" ? (x.extra as Product).batches.filter((b) => !b.expired).reduce((s, b) => s + b.qty, 0) : null;
              return (
                <button key={x.key} type="button" onClick={() => addItem(x)} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:border-teal-400 hover:bg-teal-50">
                  <span><span className="font-medium">{x.name}</span><span className="block text-[11px] text-slate-400">{x.category}{stock != null && <> · stock <b className={stock <= 0 ? "text-red-600" : ""}>{stock}</b></>}</span></span>
                  <span className="whitespace-nowrap font-semibold text-navy-700">{inr(x.price)}</span>
                </button>
              );
            })}
            {catalogue.length === 0 && <p className="p-3 text-sm text-slate-400">Nothing matches. Add services in Settings, products in Inventory.</p>}
          </div>
        </section>
      </div>

      <div className="xl:col-span-2">
        <section className="card sticky top-16 p-4">
          <h2 className="card-title mb-2">3 · Bill</h2>
          {lines.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">No items yet.</p> : (
            <div className="space-y-2">
              {lines.map((l) => {
                const lt = r2(l.qty * l.unitPrice - (l.discount || 0));
                const chosen = l.batches?.find((b) => String(b.id) === l.batchId);
                return (
                  <div key={l.key} className="rounded-lg border border-slate-200 p-2.5 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div><b>{l.name}</b><div className="text-[11px] text-slate-400">{l.category}{ACTION_LABEL[l.clinical] && <span className="ml-1 text-amber-700">· needs {ACTION_LABEL[l.clinical]} after billing</span>}</div></div>
                      <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => setLines((x) => x.filter((y) => y.key !== l.key))} aria-label="Remove">✕</button>
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-1.5">
                      <label className="text-[10px] uppercase text-slate-400">Qty<input type="number" min="0.01" step="any" className="input px-2 py-1" value={l.qty} onChange={(e) => upd(l.key, { qty: Number(e.target.value) })} /></label>
                      <label className="text-[10px] uppercase text-slate-400">Price<input type="number" min="0" step="any" className="input px-2 py-1" value={l.unitPrice} onChange={(e) => upd(l.key, { unitPrice: Number(e.target.value) })} /></label>
                      <label className="text-[10px] uppercase text-slate-400">Disc ₹<input type="number" min="0" step="any" className="input px-2 py-1" value={l.discount} onChange={(e) => upd(l.key, { discount: Number(e.target.value) })} /></label>
                      <div className="text-right text-[10px] uppercase text-slate-400">Amount<div className="pt-1.5 text-sm font-bold text-navy-800">{inr(lt)}</div></div>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {client && pets.length > 0 && (
                        <select className="input px-2 py-1 text-xs" value={l.petId} onChange={(e) => upd(l.key, { petId: e.target.value })}>
                          <option value="">— no pet —</option>{pets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      )}
                      {l.type === "service" && (
                        <select className="input px-2 py-1 text-xs" value={l.doctorId} onChange={(e) => upd(l.key, { doctorId: e.target.value })}>
                          <option value="">— doctor —</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                        </select>
                      )}
                      {l.type === "product" && (
                        <select className="input px-2 py-1 text-xs" value={l.batchId} onChange={(e) => upd(l.key, { batchId: e.target.value, expiredOverride: false })}>
                          <option value="">Auto (earliest expiry first)</option>
                          {l.batches?.map((b) => <option key={b.id} value={b.id}>{b.batch_no || "no batch"} · exp {b.expiry ?? "—"} · {b.qty}{b.expired ? " · EXPIRED" : ""}</option>)}
                        </select>
                      )}
                    </div>
                    {chosen?.expired && (
                      <label className="mt-1.5 flex items-center gap-2 rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">
                        <input type="checkbox" checked={l.expiredOverride} onChange={(e) => upd(l.key, { expiredOverride: e.target.checked })} />
                        This batch EXPIRED on {chosen.expiry}. Sell anyway (authorized override)
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <div className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><span>{inr(subtotal)}</span></div>
            <div className="flex justify-between"><span>Item discounts</span><span>− {inr(itemDisc)}</span></div>
            <div className="flex items-center justify-between"><span>Bill discount</span><input type="number" min="0" className="input w-28 px-2 py-1 text-right" value={billDiscount} onChange={(e) => setBillDiscount(Number(e.target.value))} /></div>
            <div className="flex justify-between text-lg font-bold text-navy-800"><span>Total</span><span>{inr(total)}</span></div>
          </div>
          <div className="mt-3 border-t border-slate-200 pt-3">
            <div className="lbl">Payment (split allowed)</div>
            {payments.map((p, i) => (
              <div key={i} className="mb-1.5 flex gap-1.5">
                <select className="input w-24 px-2 py-1" value={p.mode} onChange={(e) => setPayments((x) => x.map((y, j) => (j === i ? { ...y, mode: e.target.value } : y)))}>
                  <option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="other">Other</option>
                </select>
                <input type="number" min="0" className="input px-2 py-1" value={p.amount || ""} placeholder="Amount" onChange={(e) => setPayments((x) => x.map((y, j) => (j === i ? { ...y, amount: Number(e.target.value) } : y)))} />
                <input className="input px-2 py-1" value={p.reference} placeholder="Ref / UTR" onChange={(e) => setPayments((x) => x.map((y, j) => (j === i ? { ...y, reference: e.target.value } : y)))} />
                <button type="button" className="btn-ghost btn-sm" title="Fill remaining" onClick={() => setPayments((x) => x.map((y, j) => (j === i ? { ...y, amount: r2((y.amount || 0) + Math.max(0, balance)) } : y)))}>=</button>
              </div>
            ))}
            <button type="button" className="btn-ghost btn-sm" onClick={() => setPayments((x) => [...x, { mode: "upi", amount: 0, reference: "" }])}>+ Split payment</button>
            <div className="mt-2 flex justify-between text-sm"><span>Paid {inr(paid)}</span><span className={balance > 0 ? "font-bold text-red-600" : "font-bold text-emerald-600"}>{balance > 0 ? `Balance ${inr(balance)}` : balance < 0 ? `Over by ${inr(-balance)}` : "Fully paid"}</span></div>
            <div className="text-right text-xs font-semibold text-slate-500">{status}</div>
          </div>
          <div className="field mt-2"><label>Notes on invoice</label><input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          {needsOverride && !(canOverride || isAdmin) && (
            <div className="mt-2 space-y-1.5 rounded-lg border border-red-200 bg-red-50 p-2">
              <div className="text-xs font-semibold text-red-700">Admin authorization required for expired stock</div>
              <input className="input px-2 py-1" placeholder="Admin email" value={auth.email} onChange={(e) => setAuth({ ...auth, email: e.target.value })} />
              <input className="input px-2 py-1" type="password" placeholder="Admin password" value={auth.password} onChange={(e) => setAuth({ ...auth, password: e.target.value })} />
            </div>
          )}
          {needsOverride && (
            <input className="input mt-1.5 px-2 py-1" placeholder="Reason for selling expired stock (required)" value={auth.reason} onChange={(e) => setAuth({ ...auth, reason: e.target.value })} />
          )}
          {error && <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <button type="button" className="btn-teal mt-3 w-full py-3 text-base" disabled={pending || lines.length === 0 || balance < 0} onClick={submit}>
            {pending ? "Saving invoice…" : `Generate invoice · ${inr(total)}`}
          </button>
          <p className="mt-2 text-[11px] text-slate-400">Products are deducted from {""}this branch&apos;s stock automatically. Vaccinations and other treatments are NOT marked as given until staff confirm on the invoice.</p>
        </section>
      </div>
    </div>
  );
}
