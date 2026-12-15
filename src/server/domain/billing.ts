import { q, one, type Db } from "../db";
import { audit } from "../audit";
import { AppError, assertBranch, assertPerm, round2, userName, type Actor } from "./common";
import { authorize, type Authorization } from "./authz";
import { deductStock, reverseStock } from "./stock";
import { PAYMENT_MODES } from "@/lib/constants";

export interface InvoiceItemInput {
  type: "service" | "product";
  serviceId?: number | null;
  productId?: number | null;
  batchId?: number | null;
  description?: string | null;
  qty: number;
  unitPrice: number;
  discount?: number;
  doctorId?: string | null;
  petId?: string | null;
  expiredOverride?: boolean;
}

export interface PaymentInput {
  mode: string;
  amount: number;
  reference?: string | null;
}

export interface InvoiceInput {
  branchId: number;
  clientId: string | null;
  petId: string | null;
  walkInName?: string | null;
  items: InvoiceItemInput[];
  billDiscount?: number;
  payments: PaymentInput[];
  notes?: string | null;
  override?: Authorization | null;   // needed only if an expired batch is being sold
}

/** Indian financial year label, e.g. 2026-12-15 → "26-27". */
export function fyLabel(date: string) {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(2)}-${String(start + 1).slice(2)}`;
}

export async function nextInvoiceNo(db: Db, branchId: number, date: string) {
  const b = await one<{ code: string }>("select code from vc.branches where id = $1", [branchId], db);
  if (!b) throw new AppError("Unknown branch.");
  const fy = fyLabel(date);
  const r = await one<{ value: number }>(
    `insert into vc.counters (key, value) values ($1, 1)
     on conflict (key) do update set value = vc.counters.value + 1 returning value`,
    [`invoice:${b.code}:${fy}`],
    db
  );
  return `${b.code}/${fy}/${String(r!.value).padStart(5, "0")}`;
}

const KIND_TO_VISIT: Record<string, string> = {
  consultation: "consultation", grooming: "grooming", vaccination: "vaccination", ultrasound: "ultrasound", surgery: "surgery",
  home_visit: "home_visit", deworming: "deworming", tick_flea: "tick_flea", medicine: "consultation", pet_shop: "pet_shop", other: "other",
};

function paymentStatus(total: number, paid: number) {
  if (total - paid <= 0.004) return "paid";
  return paid > 0 ? "partial" : "unpaid";
}

export async function createInvoice(db: Db, actor: Actor, input: InvoiceInput) {
  assertPerm(actor, "billing.create");
  assertBranch(actor, input.branchId);
  if (!input.items?.length) throw new AppError("Add at least one service or product.");
  if (!input.clientId && !input.walkInName?.trim()) throw new AppError("Select a client (or enter a walk-in name for pet-shop sales).");

  let clientPets = new Set<string>();
  if (input.clientId) {
    const c = await one<{ merged_into: string | null }>("select merged_into from vc.clients where id = $1", [input.clientId], db);
    if (!c) throw new AppError("Client not found.");
    if (c.merged_into) throw new AppError("This client record was merged into another; bill the main record.");
    clientPets = new Set((await q<{ id: string }>("select id from vc.pets where client_id = $1", [input.clientId], db)).map((p) => p.id));
  }
  if (input.petId && !clientPets.has(input.petId)) throw new AppError("The selected pet does not belong to this client.");

  // Resolve and validate each line.
  const today = (await one<{ d: string }>("select vc.today()::text as d", [], db))!.d;
  const lines: any[] = [];
  let needsOverride = false;
  for (const [i, it] of input.items.entries()) {
    const qty = Number(it.qty), price = Number(it.unitPrice), disc = Number(it.discount ?? 0);
    if (!(qty > 0)) throw new AppError(`Line ${i + 1}: quantity must be greater than zero.`);
    if (!(price >= 0)) throw new AppError(`Line ${i + 1}: price cannot be negative.`);
    if (disc < 0 || disc > qty * price) throw new AppError(`Line ${i + 1}: discount must be between 0 and the line amount.`);
    const petId = it.petId || input.petId || null;
    if (petId && !clientPets.has(petId)) throw new AppError(`Line ${i + 1}: pet does not belong to this client.`);
    let line: any;
    if (it.type === "service") {
      const s = await one<any>(
        `select s.id, s.name, s.clinical_action, c.name as category_name, c.kind, c.doctor_id
           from vc.services s join vc.service_categories c on c.id = s.category_id where s.id = $1 and s.active`,
        [it.serviceId],
        db
      );
      if (!s) throw new AppError(`Line ${i + 1}: service not found or inactive.`);
      line = { item_type: "service", service_id: s.id, product_id: null, category_name: s.category_name, category_kind: s.kind,
        description: it.description?.trim() || s.name, doctor_id: it.doctorId || s.doctor_id || null, clinical_action: s.clinical_action };
    } else {
      const p = await one<any>(
        `select p.id, p.name, p.clinical_use, c.name as category_name from vc.products p join vc.product_categories c on c.id = p.category_id
          where p.id = $1 and p.active`,
        [it.productId],
        db
      );
      if (!p) throw new AppError(`Line ${i + 1}: product not found or inactive.`);
      if (it.batchId) {
        const b = await one<{ expiry_date: string | null }>("select expiry_date from vc.product_batches where id = $1", [it.batchId], db);
        if (b?.expiry_date && b.expiry_date < today) {
          if (!it.expiredOverride) throw new AppError(`Line ${i + 1}: batch of ${p.name} is EXPIRED (${b.expiry_date}). Tick the override and get authorization to sell it.`, "expired");
          needsOverride = true;
        }
      }
      const kind = p.category_name === "Vaccines" ? "vaccination" : ["Pet Food", "Pet Accessories", "General Pet Shop Products", "Grooming Products"].includes(p.category_name) ? "pet_shop" : "medicine";
      line = { item_type: "product", service_id: null, product_id: p.id, category_name: p.category_name, category_kind: kind,
        description: it.description?.trim() || p.name, doctor_id: it.doctorId || null, clinical_action: p.clinical_use };
    }
    const clinical = ["vaccination", "deworming", "tick_flea", "grooming"].includes(line.clinical_action);
    // Services that are clinical need a patient; an over-the-counter product sale without a pet is plain retail.
    if (clinical && !petId && line.item_type === "service") throw new AppError(`Line ${i + 1} (${line.description}) must be linked to a pet.`);
    lines.push({ ...line, input: it, pet_id: petId, qty, unit_price: price, discount: disc, line_total: round2(qty * price - disc),
      clinical_status: clinical && petId ? "pending" : "not_applicable" });
  }

  let overrideBy: string | null = null;
  if (needsOverride) {
    overrideBy = await authorize(db, actor, "inventory.override_expiry", input.override, "sell an expired batch");
  }

  const subtotal = round2(lines.reduce((s, l) => s + l.qty * l.unit_price, 0));
  const itemDiscount = round2(lines.reduce((s, l) => s + l.discount, 0));
  const billDiscount = round2(Number(input.billDiscount ?? 0));
  if (billDiscount < 0 || billDiscount > subtotal - itemDiscount) throw new AppError("Bill discount must be between 0 and the bill amount.");
  const total = round2(subtotal - itemDiscount - billDiscount);

  const payments = (input.payments ?? []).filter((p) => Number(p.amount) > 0);
  for (const p of payments) if (!PAYMENT_MODES.includes(p.mode as any)) throw new AppError(`Unknown payment mode: ${p.mode}`);
  const paid = round2(payments.reduce((s, p) => s + Number(p.amount), 0));
  if (paid - total > 0.004) throw new AppError(`Payments (₹${paid}) exceed the bill total (₹${total}). Enter the amount actually kept; give change separately.`);

  const invoiceNo = await nextInvoiceNo(db, input.branchId, today);
  const inv = (await one<{ id: string }>(
    `insert into vc.invoices (invoice_no, branch_id, client_id, pet_id, walk_in_name, subtotal, item_discount, bill_discount, total, paid, balance,
       payment_status, notes, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
    [invoiceNo, input.branchId, input.clientId, input.petId ?? lines.find((l) => l.pet_id)?.pet_id ?? null, input.walkInName?.trim() || null,
     subtotal, itemDiscount, billDiscount, total, paid, round2(total - paid), paymentStatus(total, paid), input.notes ?? null, actor.id],
    db
  ))!;

  for (const [i, l] of lines.entries()) {
    const item = (await one<{ id: string }>(
      `insert into vc.invoice_items (invoice_id, line_no, item_type, service_id, product_id, category_name, category_kind, description, pet_id, doctor_id,
         qty, unit_price, discount, line_total, clinical_action, clinical_status, expired_override)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) returning id`,
      [inv.id, i + 1, l.item_type, l.service_id, l.product_id, l.category_name, l.category_kind, l.description, l.pet_id, l.doctor_id,
       l.qty, l.unit_price, l.discount, l.line_total, l.clinical_action, l.clinical_status, !!l.input.expiredOverride],
      db
    ))!;
    // AUTOMATION: every product sold is deducted from that branch's stock.
    if (l.item_type === "product") {
      const allocs = await deductStock(db, {
        productId: l.product_id, branchId: input.branchId, qty: l.qty, batchId: l.input.batchId ?? null,
        allowExpired: !!l.input.expiredOverride && !!overrideBy, movementType: "sale", refTable: "invoice_items", refId: item.id, actor,
        notes: invoiceNo,
      });
      const cost = round2(allocs.reduce((s, a) => s + a.qty * a.unitCost, 0));
      await q("update vc.invoice_items set cost_total = $2 where id = $1", [item.id, cost], db);
    }
  }

  for (const p of payments) {
    await q(
      "insert into vc.payments (invoice_id, branch_id, kind, mode, amount, reference, received_by) values ($1,$2,'payment',$3,$4,$5,$6)",
      [inv.id, input.branchId, p.mode, round2(Number(p.amount)), p.reference ?? null, actor.id],
      db
    );
  }

  // Each treated pet gets a visit in its medical history, linked to this invoice.
  const petIds = [...new Set(lines.filter((l) => l.pet_id && l.category_kind !== "pet_shop").map((l) => l.pet_id as string))];
  for (const petId of petIds) {
    const petLines = lines.filter((l) => l.pet_id === petId);
    const main = petLines.find((l) => l.item_type === "service") ?? petLines[0];
    const doctorId = petLines.find((l) => l.doctor_id)?.doctor_id ?? null;
    await q(
      `insert into vc.visits (pet_id, client_id, branch_id, visit_type, doctor_id, doctor_name, purpose, invoice_id, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [petId, input.clientId, input.branchId, KIND_TO_VISIT[main.category_kind] ?? "other", doctorId, await userName(db, doctorId),
       petLines.map((l) => l.description).join(", "), inv.id, actor.id],
      db
    );
  }

  await audit(db, actor, "create", "invoice", inv.id, { invoice_no: invoiceNo, total, paid, lines: lines.length, expired_override_by: overrideBy }, input.branchId);
  return { id: inv.id, invoiceNo, total, paid };
}

async function recalc(db: Db, invoiceId: string) {
  await q(
    `update vc.invoices i set
        paid = coalesce((select sum(amount) from vc.payments where invoice_id = i.id and kind = 'payment'), 0),
        refunded = coalesce((select sum(amount) from vc.payments where invoice_id = i.id and kind = 'refund'), 0)
      where id = $1`,
    [invoiceId],
    db
  );
  await q(
    `update vc.invoices set
        balance = case when status = 'cancelled' then 0 else greatest(total - paid, 0) end,
        payment_status = case when status = 'cancelled' then payment_status
                              when total - paid <= 0.004 then 'paid' when paid > 0 then 'partial' else 'unpaid' end
      where id = $1`,
    [invoiceId],
    db
  );
}

export async function addPayment(db: Db, actor: Actor, invoiceId: string, p: PaymentInput) {
  assertPerm(actor, "billing.collect");
  const inv = await one<{ branch_id: number; balance: number; status: string; invoice_no: string }>(
    "select branch_id, balance, status, invoice_no from vc.invoices where id = $1 for update",
    [invoiceId],
    db
  );
  if (!inv) throw new AppError("Invoice not found.");
  assertBranch(actor, inv.branch_id);
  if (inv.status === "cancelled") throw new AppError("Invoice is cancelled.");
  const amount = round2(Number(p.amount));
  if (!(amount > 0)) throw new AppError("Enter an amount greater than zero.");
  if (amount - inv.balance > 0.004) throw new AppError(`Amount exceeds the outstanding balance (₹${inv.balance}).`);
  if (!PAYMENT_MODES.includes(p.mode as any)) throw new AppError("Choose a payment mode.");
  await q(
    "insert into vc.payments (invoice_id, branch_id, kind, mode, amount, reference, received_by) values ($1,$2,'payment',$3,$4,$5,$6)",
    [invoiceId, inv.branch_id, p.mode, amount, p.reference ?? null, actor.id],
    db
  );
  await recalc(db, invoiceId);
  await audit(db, actor, "payment", "invoice", invoiceId, { invoice_no: inv.invoice_no, mode: p.mode, amount }, inv.branch_id);
}

export async function refundPayment(db: Db, actor: Actor, invoiceId: string, input: { mode: string; amount: number; auth: Authorization }) {
  assertPerm(actor, "billing.cancel");
  const inv = await one<{ branch_id: number; paid: number; refunded: number; invoice_no: string }>(
    "select branch_id, paid, refunded, invoice_no from vc.invoices where id = $1 for update",
    [invoiceId],
    db
  );
  if (!inv) throw new AppError("Invoice not found.");
  assertBranch(actor, inv.branch_id);
  const amount = round2(Number(input.amount));
  if (!(amount > 0)) throw new AppError("Enter a refund amount.");
  if (amount - (inv.paid - inv.refunded) > 0.004) throw new AppError(`Refund exceeds the amount received (₹${round2(inv.paid - inv.refunded)}).`);
  if (!PAYMENT_MODES.includes(input.mode as any)) throw new AppError("Choose a refund mode.");
  const by = await authorize(db, actor, "billing.cancel", input.auth, "record a refund");
  await q(
    "insert into vc.payments (invoice_id, branch_id, kind, mode, amount, reason, authorized_by, received_by) values ($1,$2,'refund',$3,$4,$5,$6,$7)",
    [invoiceId, inv.branch_id, input.mode, amount, input.auth.reason, by, actor.id],
    db
  );
  await recalc(db, invoiceId);
  await audit(db, actor, "refund", "invoice", invoiceId, { invoice_no: inv.invoice_no, amount, mode: input.mode, reason: input.auth.reason, authorized_by: by }, inv.branch_id);
}

/**
 * Cancel an invoice: stock is returned to the same batches, money received is
 * recorded as refunded in the original modes, pending clinical items are
 * closed. Already-recorded medical records are kept (they are medical facts).
 */
export async function cancelInvoice(db: Db, actor: Actor, invoiceId: string, auth: Authorization) {
  assertPerm(actor, "billing.cancel");
  const inv = await one<{ branch_id: number; status: string; invoice_no: string }>(
    "select branch_id, status, invoice_no from vc.invoices where id = $1 for update",
    [invoiceId],
    db
  );
  if (!inv) throw new AppError("Invoice not found.");
  assertBranch(actor, inv.branch_id);
  if (inv.status === "cancelled") throw new AppError("Invoice is already cancelled.");
  const by = await authorize(db, actor, "billing.cancel", auth, "cancel an invoice");

  const items = await q<{ id: string; item_type: string }>("select id, item_type from vc.invoice_items where invoice_id = $1", [invoiceId], db);
  for (const it of items) {
    if (it.item_type === "product") await reverseStock(db, "invoice_items", it.id, "sale_reversal", actor, `Cancelled ${inv.invoice_no}`);
  }
  await q("update vc.invoice_items set clinical_status = 'not_applicable' where invoice_id = $1 and clinical_status = 'pending'", [invoiceId], db);

  const net = await q<{ mode: string; net: number }>(
    `select mode, sum(case when kind = 'payment' then amount else -amount end) as net from vc.payments where invoice_id = $1 group by mode`,
    [invoiceId],
    db
  );
  for (const n of net) {
    if (n.net > 0.004) {
      await q(
        "insert into vc.payments (invoice_id, branch_id, kind, mode, amount, reason, authorized_by, received_by) values ($1,$2,'refund',$3,$4,$5,$6,$7)",
        [invoiceId, inv.branch_id, n.mode, round2(n.net), `Cancellation: ${auth.reason}`, by, actor.id],
        db
      );
    }
  }
  // Remove auto-created visits that hold no clinical information.
  await q(
    `delete from vc.visits v where v.invoice_id = $1 and v.diagnosis is null and v.complaint is null and v.treatment is null
        and v.doctor_notes is null and v.prescription is null and v.follow_up_date is null
        and not exists (select 1 from vc.vaccinations x where x.visit_id = v.id)
        and not exists (select 1 from vc.dewormings x where x.visit_id = v.id)
        and not exists (select 1 from vc.tick_flea_treatments x where x.visit_id = v.id)
        and not exists (select 1 from vc.groomings x where x.visit_id = v.id)
        and not exists (select 1 from vc.documents x where x.visit_id = v.id)`,
    [invoiceId],
    db
  );
  await q(
    "update vc.invoices set status = 'cancelled', cancelled_at = now(), cancel_reason = $2, cancelled_by = $3, cancel_authorized_by = $4 where id = $1",
    [invoiceId, auth.reason, actor.id, by],
    db
  );
  await recalc(db, invoiceId);
  await audit(db, actor, "cancel", "invoice", invoiceId, { invoice_no: inv.invoice_no, reason: auth.reason, authorized_by: by, authorizer: await userName(db, by) }, inv.branch_id);
}
