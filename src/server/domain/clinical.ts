import { q, one, type Db } from "../db";
import { audit } from "../audit";
import { AppError, assertBranch, isDate, userName, type Actor } from "./common";
import { authorize, type Authorization } from "./authz";
import { deductStock } from "./stock";
import { syncReminderFromRecord, updateReminderForSource } from "./reminders";

interface PetCtx { id: string; client_id: string; name: string; weight_kg: number | null }

async function loadPet(db: Db, petId: string): Promise<PetCtx> {
  const pet = await one<PetCtx>("select id, client_id, name, weight_kg from vc.pets where id = $1", [petId], db);
  if (!pet) throw new AppError("Pet not found.");
  return pet;
}

interface ItemCtx {
  id: string; invoice_id: string; item_type: "service" | "product"; product_id: number | null; service_id: number | null;
  pet_id: string | null; inv_pet_id: string | null; clinical_status: string; clinical_action: string; line_total: number;
  description: string; branch_id: number; status: string;
}

async function loadPendingItem(db: Db, itemId: string, petId: string): Promise<ItemCtx> {
  const it = await one<ItemCtx>(
    `select ii.*, i.pet_id as inv_pet_id, i.branch_id, i.status
       from vc.invoice_items ii join vc.invoices i on i.id = ii.invoice_id
      where ii.id = $1 for update of ii`,
    [itemId],
    db
  );
  if (!it) throw new AppError("Invoice item not found.");
  if (it.status === "cancelled") throw new AppError("That invoice has been cancelled.");
  if (it.clinical_status !== "pending") throw new AppError("This invoice item has already been recorded.");
  if ((it.pet_id ?? it.inv_pet_id) !== petId) throw new AppError("This invoice item was billed for a different pet.");
  return it;
}

async function visitForInvoice(db: Db, invoiceId: string, petId: string): Promise<string | null> {
  return (await one<{ id: string }>("select id from vc.visits where invoice_id = $1 and pet_id = $2", [invoiceId, petId], db))?.id ?? null;
}

async function ensureVisit(
  db: Db, actor: Actor, pet: PetCtx, branchId: number | null, type: string, purpose: string, date: string, doctorId: string | null
): Promise<string> {
  // Re-use today's visit at the same branch if one exists, otherwise open one.
  const existing = await one<{ id: string }>(
    `select id from vc.visits where pet_id = $1 and (visit_at at time zone 'Asia/Kolkata')::date = $2::date
       and coalesce(branch_id, 0) = coalesce($3::int, 0) order by visit_at desc limit 1`,
    [pet.id, date, branchId],
    db
  );
  if (existing) return existing.id;
  const isToday = (await one<{ t: boolean }>("select $1::date = vc.today() as t", [date], db))!.t;
  const v = await one<{ id: string }>(
    `insert into vc.visits (pet_id, client_id, branch_id, visit_at, visit_type, doctor_id, doctor_name, purpose, created_by)
     values ($1,$2,$3, case when $9 then now() else ($4::date + time '10:00') at time zone 'Asia/Kolkata' end, $5,$6,$7,$8,$10) returning id`,
    [pet.id, pet.client_id, branchId, date, type, doctorId, await userName(db, doctorId), purpose, isToday, actor.id],
    db
  );
  return v!.id;
}

/**
 * The branch a clinical record belongs to: the billing branch when recorded
 * against an invoice item, otherwise the branch chosen on the form. The user
 * must have access to it, and stock can only be taken from that branch.
 */
function recordBranch(
  actor: Actor,
  item: { branch_id: number } | null,
  requested: number | null,
  batch: { branch_id: number } | null
): number | null {
  const branchId = item?.branch_id ?? requested ?? batch?.branch_id ?? null;
  if (branchId !== null) assertBranch(actor, branchId);
  if (batch && batch.branch_id !== branchId) throw new AppError("The selected batch is not in stock at this branch.", "forbidden");
  return branchId;
}

async function batchInfo(db: Db, batchId: number) {
  return one<{ id: number; product_id: number; branch_id: number; batch_no: string; expiry_date: string | null }>(
    "select id, product_id, branch_id, batch_no, expiry_date from vc.product_batches where id = $1",
    [batchId],
    db
  );
}

/** Batch the invoice already deducted for a product line (used to pre-fill administration). */
export async function soldBatchForItem(db: Db, itemId: string) {
  return one<{ batch_id: number; batch_no: string; expiry_date: string | null }>(
    `select m.batch_id, b.batch_no, b.expiry_date from vc.stock_movements m join vc.product_batches b on b.id = m.batch_id
      where m.ref_table = 'invoice_items' and m.ref_id = $1 and m.qty_change < 0 order by m.id limit 1`,
    [itemId],
    db
  );
}

async function checkExpiry(
  db: Db, actor: Actor, expiry: string | null, onDate: string, override: Authorization | null | undefined, what: string, ref: string
): Promise<boolean> {
  if (!expiry || expiry >= onDate) return false;
  const by = await authorize(db, actor, "inventory.override_expiry", override, `${what} using an expired batch`);
  await audit(db, actor, "expired_override", what, ref, { expiry, onDate, authorized_by: by, reason: override?.reason });
  return true;
}

// ---------------------------------------------------------------------------
// Vaccination
// ---------------------------------------------------------------------------

export interface VaccinationInput {
  petId: string;
  invoiceItemId?: string | null;
  visitId?: string | null;
  vaccineId: number | null;
  vaccineName: string;
  manufacturer: string | null;
  batchId: number | null;        // inventory batch (stock is deducted on administration)
  batchNo: string | null;
  expiryDate: string | null;
  administeredOn: string;
  administeredById: string | null;
  nextDueDate: string | null;
  branchId: number | null;
  notes: string | null;
  historical?: boolean;          // record of a past vaccination (e.g. from another clinic): no stock, no visit
  override?: Authorization | null;
}

export async function recordVaccination(db: Db, actor: Actor, input: VaccinationInput) {
  const pet = await loadPet(db, input.petId);
  if (!input.vaccineName?.trim()) throw new AppError("Vaccine name is required.");
  if (!isDate(input.administeredOn)) throw new AppError("Administration date is required.");
  if (input.nextDueDate && !isDate(input.nextDueDate)) throw new AppError("Next due date is invalid.");
  if (input.nextDueDate && input.nextDueDate <= input.administeredOn) throw new AppError("Next due date must be after the administration date.");

  const item = input.invoiceItemId ? await loadPendingItem(db, input.invoiceItemId, pet.id) : null;
  let batchNo = input.batchNo, expiry = input.expiryDate;
  let vBatch: { branch_id: number } | null = null;
  if (input.batchId) {
    const b = await batchInfo(db, input.batchId);
    if (!b) throw new AppError("Selected batch not found.");
    batchNo = b.batch_no; expiry = b.expiry_date; vBatch = b;
  }
  const branchId = recordBranch(actor, item, input.branchId, vBatch);
  const expiredOverride = await checkExpiry(db, actor, expiry, input.administeredOn, input.override, "vaccination", pet.id);

  let visitId = input.visitId ?? null;
  if (!visitId && item) visitId = await visitForInvoice(db, item.invoice_id, pet.id);
  if (!visitId && !input.historical)
    visitId = await ensureVisit(db, actor, pet, branchId, "vaccination", `Vaccination – ${input.vaccineName}`, input.administeredOn, input.administeredById);

  const v = (await one<{ id: string }>(
    `insert into vc.vaccinations (pet_id, client_id, visit_id, invoice_item_id, vaccine_id, vaccine_name, manufacturer, batch_id, batch_no, expiry_date,
       administered_on, administered_by, administered_by_name, next_due_date, branch_id, expired_override, notes, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) returning id`,
    [pet.id, pet.client_id, visitId, item?.id ?? null, input.vaccineId, input.vaccineName.trim(), input.manufacturer, input.batchId, batchNo, expiry,
     input.administeredOn, input.administeredById, await userName(db, input.administeredById), input.nextDueDate, branchId, expiredOverride, input.notes, actor.id],
    db
  ))!;

  // Stock: a vaccine billed as a *product* was already deducted at sale.
  // Otherwise (billed as a service, or given without a bill) deduct the batch now.
  if (input.batchId && !input.historical && item?.item_type !== "product") {
    const b = (await batchInfo(db, input.batchId))!;
    await deductStock(db, { productId: b.product_id, branchId: b.branch_id, qty: 1, batchId: b.id, allowExpired: expiredOverride, movementType: "administered", refTable: "vaccinations", refId: v.id, actor });
  }
  if (item) await q("update vc.invoice_items set clinical_status = 'administered', clinical_record_id = $2 where id = $1", [item.id, v.id], db);

  await syncReminderFromRecord(db, actor, {
    petId: pet.id, clientId: pet.client_id, branchId, type: "vaccination",
    itemKey: input.vaccineId ? `vaccine:${input.vaccineId}` : `vaccine:${input.vaccineName.trim().toLowerCase()}`,
    title: `${input.vaccineName.trim()} vaccination`, dueDate: input.nextDueDate, sourceTable: "vaccinations", sourceId: v.id,
    legacyMatch: input.vaccineName.trim().split(/[\s/(]/)[0].toLowerCase(),
  });
  await audit(db, actor, "create", "vaccination", v.id, { pet: pet.name, vaccine: input.vaccineName, batch: batchNo, next_due: input.nextDueDate, invoice_item: item?.id }, branchId);
  return v.id;
}

// ---------------------------------------------------------------------------
// Deworming & tick/flea (administered in clinic, or dispensed for home use)
// ---------------------------------------------------------------------------

export interface TreatmentInput {
  petId: string;
  invoiceItemId?: string | null;
  visitId?: string | null;
  mode: "administered" | "dispensed";
  givenOn: string;
  productId: number | null;
  batchId: number | null;
  name: string;
  productCategory?: string | null;  // tick/flea form
  dosage: string | null;
  weightKg: number | null;
  givenById: string | null;
  nextDueDate: string | null;
  branchId: number | null;
  notes: string | null;
  historical?: boolean;
  override?: Authorization | null;
}

async function recordTreatment(db: Db, actor: Actor, kind: "deworming" | "tick_flea", input: TreatmentInput) {
  const pet = await loadPet(db, input.petId);
  const label = kind === "deworming" ? "Deworming" : "Tick & flea treatment";
  if (!input.name?.trim()) throw new AppError(`${kind === "deworming" ? "Medicine" : "Product"} name is required.`);
  if (!isDate(input.givenOn)) throw new AppError("Date is required.");
  if (!["administered", "dispensed"].includes(input.mode)) throw new AppError("Choose administered or dispensed.");
  if (input.nextDueDate && !isDate(input.nextDueDate)) throw new AppError("Next due date is invalid.");
  if (input.nextDueDate && input.nextDueDate <= input.givenOn) throw new AppError("Next due date must be after the treatment date.");

  const item = input.invoiceItemId ? await loadPendingItem(db, input.invoiceItemId, pet.id) : null;
  const tBatch = input.batchId ? await batchInfo(db, input.batchId) : null;
  if (input.batchId && !tBatch) throw new AppError("Selected batch not found.");
  const branchId = recordBranch(actor, item, input.branchId, tBatch);
  const expiredOverride = tBatch ? await checkExpiry(db, actor, tBatch.expiry_date, input.givenOn, input.override, kind, pet.id) : false;
  let visitId = input.visitId ?? null;
  if (!visitId && item) visitId = await visitForInvoice(db, item.invoice_id, pet.id);
  if (!visitId && !input.historical && input.mode === "administered")
    visitId = await ensureVisit(db, actor, pet, branchId, kind, `${label} – ${input.name}`, input.givenOn, input.givenById);

  const table = kind === "deworming" ? "dewormings" : "tick_flea_treatments";
  const nameCol = kind === "deworming" ? "medicine_name" : "product_name";
  const extraCol = kind === "tick_flea" ? ", product_category" : "";
  const extraVal = kind === "tick_flea" ? ", $18" : "";
  const params: unknown[] = [pet.id, pet.client_id, visitId, item?.id ?? null, input.mode, input.givenOn, input.productId, input.batchId,
    input.name.trim(), input.dosage, input.weightKg, input.givenById, await userName(db, input.givenById), input.nextDueDate, branchId, input.notes, actor.id];
  if (kind === "tick_flea") params.push(input.productCategory ?? null);
  const rec = (await one<{ id: string }>(
    `insert into vc.${table} (pet_id, client_id, visit_id, invoice_item_id, mode, given_on, product_id, batch_id, ${nameCol}, dosage, weight_kg,
       given_by, given_by_name, next_due_date, branch_id, notes, created_by${extraCol})
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17${extraVal}) returning id`,
    params,
    db
  ))!;

  if (input.batchId && !input.historical && item?.item_type !== "product") {
    const b = (await batchInfo(db, input.batchId))!;
    await deductStock(db, { productId: b.product_id, branchId: b.branch_id, qty: 1, batchId: b.id, allowExpired: expiredOverride, movementType: "administered", refTable: table, refId: rec.id, actor });
  }
  if (item) await q("update vc.invoice_items set clinical_status = $2, clinical_record_id = $3 where id = $1", [item.id, input.mode, rec.id], db);
  if (input.weightKg) await q("update vc.pets set weight_kg = $2, updated_at = now() where id = $1", [pet.id, input.weightKg], db);

  await syncReminderFromRecord(db, actor, {
    petId: pet.id, clientId: pet.client_id, branchId, type: kind, itemKey: kind,
    title: input.mode === "dispensed" ? `${label} due (last dose dispensed for home use – confirm with owner)` : `${label} due`,
    dueDate: input.nextDueDate, sourceTable: table, sourceId: rec.id,
  });
  await audit(db, actor, "create", kind, rec.id, { pet: pet.name, name: input.name, mode: input.mode, next_due: input.nextDueDate }, branchId);
  return rec.id;
}

export const recordDeworming = (db: Db, actor: Actor, input: TreatmentInput) => recordTreatment(db, actor, "deworming", input);
export const recordTickFlea = (db: Db, actor: Actor, input: TreatmentInput) => recordTreatment(db, actor, "tick_flea", input);

// ---------------------------------------------------------------------------
// Grooming
// ---------------------------------------------------------------------------

export interface GroomingInput {
  petId: string;
  invoiceItemId?: string | null;
  groomedOn: string;
  service: string;
  groomerId: string | null;
  amount: number | null;
  nextDueDate: string | null;
  branchId: number | null;
  notes: string | null;
}

export async function recordGrooming(db: Db, actor: Actor, input: GroomingInput) {
  const pet = await loadPet(db, input.petId);
  if (!input.service?.trim()) throw new AppError("Grooming service is required.");
  if (!isDate(input.groomedOn)) throw new AppError("Grooming date is required.");
  if (input.nextDueDate && (!isDate(input.nextDueDate) || input.nextDueDate <= input.groomedOn))
    throw new AppError("Next grooming date must be a valid date after the grooming date.");
  const item = input.invoiceItemId ? await loadPendingItem(db, input.invoiceItemId, pet.id) : null;
  const branchId = recordBranch(actor, item, input.branchId, null);
  let visitId = item ? await visitForInvoice(db, item.invoice_id, pet.id) : null;
  if (!visitId) visitId = await ensureVisit(db, actor, pet, branchId, "grooming", `Grooming – ${input.service}`, input.groomedOn, null);
  const rec = (await one<{ id: string }>(
    `insert into vc.groomings (pet_id, client_id, visit_id, invoice_item_id, groomed_on, service, groomer_id, groomer_name, amount, next_due_date, branch_id, notes, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
    [pet.id, pet.client_id, visitId, item?.id ?? null, input.groomedOn, input.service.trim(), input.groomerId, await userName(db, input.groomerId),
     input.amount ?? item?.line_total ?? null, input.nextDueDate, branchId, input.notes, actor.id],
    db
  ))!;
  if (item) await q("update vc.invoice_items set clinical_status = 'recorded', clinical_record_id = $2 where id = $1", [item.id, rec.id], db);
  await syncReminderFromRecord(db, actor, {
    petId: pet.id, clientId: pet.client_id, branchId, type: "grooming", itemKey: "grooming",
    title: "Grooming due", dueDate: input.nextDueDate, sourceTable: "groomings", sourceId: rec.id,
  });
  await audit(db, actor, "create", "grooming", rec.id, { pet: pet.name, service: input.service, next_due: input.nextDueDate }, branchId);
  return rec.id;
}

/** Staff confirm that a billed clinical item was NOT given (e.g. pet unwell, owner declined). */
export async function declineClinicalItem(db: Db, actor: Actor, itemId: string, reason: string) {
  if (!reason.trim()) throw new AppError("Please give a reason.");
  const it = await one<{ clinical_status: string; invoice_id: string }>("select clinical_status, invoice_id from vc.invoice_items where id = $1 for update", [itemId], db);
  if (!it || it.clinical_status !== "pending") throw new AppError("Item is not pending.");
  await q("update vc.invoice_items set clinical_status = 'declined' where id = $1", [itemId], db);
  await audit(db, actor, "clinical_declined", "invoice_item", itemId, { reason, invoice_id: it.invoice_id });
}

// ---------------------------------------------------------------------------
// Visits (consultation / medical history)
// ---------------------------------------------------------------------------

export interface VisitInput {
  id?: string | null;
  petId: string;
  branchId: number | null;
  visitAt: string | null;           // datetime-local (IST) or ISO
  visitType: string;
  doctorId: string | null;
  purpose: string | null;
  complaint: string | null;
  diagnosis: string | null;
  treatment: string | null;
  prescription: string | null;
  weightKg: number | null;
  temperatureC: number | null;
  doctorNotes: string | null;
  followUpDate: string | null;
  followUpReason: string | null;
  completeReminderIds?: string[];
}

export async function saveVisit(db: Db, actor: Actor, input: VisitInput) {
  const pet = await loadPet(db, input.petId);
  if (input.followUpDate && !isDate(input.followUpDate)) throw new AppError("Follow-up date is invalid.");
  const at = input.visitAt ? new Date(input.visitAt.length === 16 ? input.visitAt + ":00+05:30" : input.visitAt) : new Date();
  if (Number.isNaN(at.getTime())) throw new AppError("Visit date/time is invalid.");
  if (input.branchId !== null) assertBranch(actor, input.branchId);
  const doctorName = await userName(db, input.doctorId);
  const vals = [input.branchId, at.toISOString(), input.visitType, input.doctorId, doctorName, input.purpose, input.complaint, input.diagnosis,
    input.treatment, input.prescription, input.weightKg, input.temperatureC, input.doctorNotes, input.followUpDate, input.followUpReason];
  let id = input.id ?? null;
  if (id) {
    const ok = await one("select 1 from vc.visits where id = $1 and pet_id = $2", [id, pet.id], db);
    if (!ok) throw new AppError("Visit not found for this pet.");
    await q(
      `update vc.visits set branch_id=$2, visit_at=$3, visit_type=$4, doctor_id=$5, doctor_name=coalesce($6, doctor_name), purpose=$7, complaint=$8, diagnosis=$9,
         treatment=$10, prescription=$11, weight_kg=$12, temperature_c=$13, doctor_notes=$14, follow_up_date=$15, follow_up_reason=$16, updated_at=now()
       where id = $1`,
      [id, ...vals],
      db
    );
    await audit(db, actor, "update", "visit", id, { pet: pet.name, diagnosis: input.diagnosis, follow_up: input.followUpDate }, input.branchId);
  } else {
    id = (await one<{ id: string }>(
      `insert into vc.visits (pet_id, client_id, branch_id, visit_at, visit_type, doctor_id, doctor_name, purpose, complaint, diagnosis, treatment, prescription,
         weight_kg, temperature_c, doctor_notes, follow_up_date, follow_up_reason, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) returning id`,
      [pet.id, pet.client_id, ...vals, actor.id],
      db
    ))!.id;
    await audit(db, actor, "create", "visit", id, { pet: pet.name, type: input.visitType }, input.branchId);
  }
  if (input.weightKg) {
    await q(
      `update vc.pets set weight_kg = $2, updated_at = now() where id = $1
         and not exists (select 1 from vc.visits v where v.pet_id = $1 and v.weight_kg is not null and v.visit_at > $3)`,
      [pet.id, input.weightKg, at.toISOString()],
      db
    );
  }
  const type = input.visitType === "surgery" ? "post_surgery" : "medical_followup";
  await updateReminderForSource(db, actor, "visits", id, input.followUpDate, {
    petId: pet.id, clientId: pet.client_id, branchId: input.branchId, type,
    itemKey: `visit:${id}`, title: input.followUpReason || (type === "post_surgery" ? "Post-surgery follow-up" : "Follow-up consultation"),
    dueDate: input.followUpDate, sourceTable: "visits", sourceId: id,
  });
  for (const rid of input.completeReminderIds ?? []) {
    await q(
      `update vc.reminders set status='completed', contact_status='completed', completed_at=now(), completed_by_source=$2, updated_at=now()
        where id = $1 and pet_id = $3 and status = 'open'`,
      [rid, `visits:${id}`, pet.id],
      db
    );
  }
  return id;
}
