import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { resetTestDb, makeActors, endPools, tx, one, q } from "./helpers";
import { createClient, createPet, mergeClients } from "../src/server/domain/clients";
import { createInvoice, addPayment, cancelInvoice, refundPayment } from "../src/server/domain/billing";
import { recordPurchase, transferStock, adjustStock } from "../src/server/domain/stock";
import { recordVaccination, recordTickFlea, recordGrooming, saveVisit, recordDeworming } from "../src/server/domain/clinical";
import { logContact, rescheduleReminder, bookAppointmentForReminder } from "../src/server/domain/reminders";

let A: Awaited<ReturnType<typeof makeActors>>;
let SN: number, MM: number;
const today = () => one<{ d: string }>("select vc.today()::text d").then((r) => r!.d);
const plus = (n: number) => one<{ d: string }>("select (vc.today() + $1::int)::text d", [n]).then((r) => r!.d);
const stockOf = (productId: number, branchId: number) =>
  one<{ s: number }>("select coalesce(sum(qty),0)::float s from vc.product_batches where product_id=$1 and branch_id=$2", [productId, branchId]).then((r) => r!.s);

const clientInput = (name: string, mobile: string) => ({
  name, mobile, whatsapp: null, altPhone: null, email: null, address: "Gandhi Nagar, Jammu", preferredBranchId: null, notes: null,
  consentReminders: true, consentMarketing: false,
});
const petInput = (clientId: string, name: string, species = "Dog") => ({
  clientId, name, species, breed: "Labrador", gender: "Male", dob: "2026-08-01", dobEstimated: false, colour: "Golden", weightKg: 8,
  microchip: null, sterilized: "No", allergies: null, conditions: null, medicalNotes: null,
});

let vaccineProduct: number, tickTablet: number, food: number, dewormer: number;
let svcVaccDhppi: number, svcGroom: number, svcConsult: number;

before(async () => {
  await resetTestDb();
  A = await makeActors();
  [SN, MM] = A.branches;
  await tx(async (db) => {
    const cat = async (n: string) => (await one<{ id: number }>("select id from vc.product_categories where name=$1", [n], db))!.id;
    const prod = async (name: string, c: string, price: number, use = "none") =>
      (await one<{ id: number }>("insert into vc.products (name, category_id, selling_price, purchase_price, min_stock, clinical_use) values ($1,$2,$3,$4,2,$5) returning id",
        [name, await cat(c), price, price / 2, use], db))!.id;
    vaccineProduct = await prod("Nobivac DHPPi+L vial", "Vaccines", 900, "vaccination");
    tickTablet = await prod("Bravecto 10-20kg", "Veterinary Medicines", 2800, "tick_flea");
    dewormer = await prod("Drontal Plus tablet", "Veterinary Medicines", 150, "deworming");
    food = await prod("Royal Canin Puppy 3kg", "Pet Food", 2400);
    const vacc = (await one<{ id: number }>("select id from vc.vaccines where name like 'DHPPi%'", [], db))!.id;
    await q("update vc.vaccines set product_id=$1 where id=$2", [vaccineProduct, vacc], db);
    const sc = async (n: string) => (await one<{ id: number }>("select id from vc.service_categories where name=$1", [n], db))!.id;
    svcVaccDhppi = (await one<{ id: number }>("insert into vc.services (category_id,name,price,clinical_action,vaccine_id,product_id) values ($1,'DHPPi/L vaccination',1000,'vaccination',$2,$3) returning id", [await sc("Vaccination"), vacc, vaccineProduct], db))!.id;
    svcGroom = (await one<{ id: number }>("insert into vc.services (category_id,name,price,clinical_action) values ($1,'Full grooming – medium dog',1200,'grooming') returning id", [await sc("Grooming")], db))!.id;
    svcConsult = (await one<{ id: number }>("insert into vc.services (category_id,name,price,clinical_action) values ($1,'Consultation',500,'consultation') returning id", [await sc("Dr Bhavya – Consultation")], db))!.id;
  });
  // Opening stock via purchase (batch-tracked needs batch & expiry)
  await tx(async (db) => recordPurchase(db, A.inventory, { branchId: SN, supplierId: null, supplierInvoiceNo: "S-1", purchaseDate: "2026-12-01", notes: null, items: [
    { productId: vaccineProduct, batchNo: "VAC-A", expiryDate: "2027-06-30", qty: 10, unitCost: 450 },
    { productId: tickTablet, batchNo: "BRV-1", expiryDate: "2028-01-31", qty: 5, unitCost: 1400 },
    { productId: dewormer, batchNo: "DRN-1", expiryDate: "2027-12-31", qty: 20, unitCost: 70 },
    { productId: food, batchNo: null, expiryDate: null, qty: 6, unitCost: 1800 },
  ]}));
});

after(async () => { await endPools(); });

test("batch-tracked purchase requires batch and expiry", async () => {
  await assert.rejects(tx(async (db) => recordPurchase(db, A.inventory, { branchId: SN, supplierId: null, supplierInvoiceNo: null, purchaseDate: "2026-12-01", notes: null,
    items: [{ productId: vaccineProduct, batchNo: null, expiryDate: null, qty: 1, unitCost: 1 }] })), /batch number and expiry/);
});

test("Scenario 1: new client + dog vaccination → bill, payment, administration, batch deduction, reminder", async () => {
  const c = await tx(async (db) => createClient(db, A.reception, clientInput("Rohit Sharma", "94191 12345")));
  const p = await tx(async (db) => createPet(db, A.reception, petInput(c.id, "Bruno")));
  const inv = await tx(async (db) => createInvoice(db, A.reception, {
    branchId: SN, clientId: c.id, petId: p.id,
    items: [{ type: "service", serviceId: svcVaccDhppi, qty: 1, unitPrice: 1000, doctorId: A.doctor.id }],
    payments: [{ mode: "upi", amount: 600 }, { mode: "cash", amount: 400 }],
  }));
  assert.match(inv.invoiceNo, /^SN\/\d\d-\d\d\/00001$/);
  const row = await one("select * from vc.invoices where id=$1", [inv.id]);
  assert.equal(row.payment_status, "paid");
  assert.equal(row.balance, 0);
  // Billing alone must NOT record administration nor deduct the vaccine
  const item = await one("select * from vc.invoice_items where invoice_id=$1", [inv.id]);
  assert.equal(item.clinical_status, "pending");
  assert.equal((await q("select 1 from vc.vaccinations where pet_id=$1", [p.id])).length, 0);
  assert.equal(await stockOf(vaccineProduct, SN), 10);
  // A visit was created in the medical history, linked to the invoice
  const visit = await one("select * from vc.visits where invoice_id=$1", [inv.id]);
  assert.equal(visit.pet_id, p.id);
  assert.equal(visit.visit_type, "vaccination");

  // Doctor confirms administration with batch and approved next due date
  const due = await plus(21);
  const batch = await one<{ id: number }>("select id from vc.product_batches where batch_no='VAC-A'");
  const vid = await tx(async (db) => recordVaccination(db, A.doctor, {
    petId: p.id, invoiceItemId: item.id, vaccineId: null, vaccineName: "DHPPi/L (combination)", manufacturer: "MSD", batchId: batch!.id,
    batchNo: null, expiryDate: null, administeredOn: await today(), administeredById: A.doctor.id, nextDueDate: due, branchId: SN, notes: null,
  }));
  const vac = await one("select * from vc.vaccinations where id=$1", [vid]);
  assert.equal(vac.batch_no, "VAC-A");
  assert.equal(vac.expiry_date, "2027-06-30");
  assert.equal(vac.visit_id, visit.id, "vaccination attaches to the invoice visit");
  assert.equal(await stockOf(vaccineProduct, SN), 9, "vaccine batch deducted on administration");
  assert.equal((await one("select clinical_status from vc.invoice_items where id=$1", [item.id])).clinical_status, "administered");
  const rem = await one("select * from vc.reminders where pet_id=$1 and status='open'", [p.id]);
  assert.equal(rem.reminder_type, "vaccination");
  assert.equal(rem.due_date, due);
  // Cannot record the same billed item twice
  await assert.rejects(tx(async (db) => recordVaccination(db, A.doctor, { petId: p.id, invoiceItemId: item.id, vaccineId: null, vaccineName: "X", manufacturer: null, batchId: null, batchNo: null, expiryDate: null, administeredOn: "2026-12-01", administeredById: null, nextDueDate: null, branchId: SN, notes: null })), /already been recorded/);
});

test("Scenario 2: grooming → invoice, history, next date → appears in grooming reminders (due tomorrow bucket)", async () => {
  const c = await tx(async (db) => createClient(db, A.reception, clientInput("Anjali Gupta", "9906012345")));
  const p = await tx(async (db) => createPet(db, A.reception, petInput(c.id, "Mishti", "Cat")));
  const inv = await tx(async (db) => createInvoice(db, A.reception, { branchId: MM, clientId: c.id, petId: p.id,
    items: [{ type: "service", serviceId: svcGroom, qty: 1, unitPrice: 1200, discount: 200 }], payments: [] }));
  assert.match(inv.invoiceNo, /^MM\//);
  const invRow = await one("select * from vc.invoices where id=$1", [inv.id]);
  assert.equal(invRow.total, 1000);
  assert.equal(invRow.payment_status, "unpaid");
  const item = await one("select id from vc.invoice_items where invoice_id=$1", [inv.id]);
  const tomorrow = await plus(1);
  await tx(async (db) => recordGrooming(db, A.reception, { petId: p.id, invoiceItemId: item.id, groomedOn: await today(), service: "Full grooming", groomerId: null, amount: null, nextDueDate: tomorrow, branchId: MM, notes: null }));
  const g = await one("select * from vc.groomings where pet_id=$1", [p.id]);
  assert.equal(g.amount, 1000, "amount charged comes from the invoice line");
  const due = await q(`select * from vc.reminders where status='open' and reminder_type='grooming' and due_date = vc.today() + 1`);
  assert.ok(due.some((r) => r.pet_id === p.id), "pet is in the Due Tomorrow grooming list");
  // Partial payment later
  await tx(async (db) => addPayment(db, A.reception, inv.id, { mode: "card", amount: 400 }));
  assert.equal((await one("select payment_status, balance from vc.invoices where id=$1", [inv.id])).balance, 600);
  await assert.rejects(tx(async (db) => addPayment(db, A.reception, inv.id, { mode: "cash", amount: 700 })), /exceeds/);
});

test("Scenario 3: tick & flea tablet sold for home use → stock deducted, recorded as DISPENSED, follow-up reminder", async () => {
  const c = await tx(async (db) => createClient(db, A.reception, clientInput("Kamal Singh", "7006123456")));
  const p = await tx(async (db) => createPet(db, A.reception, petInput(c.id, "Sheru")));
  const inv = await tx(async (db) => createInvoice(db, A.reception, { branchId: SN, clientId: c.id, petId: p.id,
    items: [{ type: "product", productId: tickTablet, qty: 1, unitPrice: 2800 }], payments: [{ mode: "cash", amount: 2800 }] }));
  assert.equal(await stockOf(tickTablet, SN), 4, "sale deducts stock immediately");
  const item = await one("select * from vc.invoice_items where invoice_id=$1", [inv.id]);
  assert.equal(item.clinical_status, "pending");
  assert.ok(item.cost_total > 0);
  const due = await plus(84);
  await tx(async (db) => recordTickFlea(db, A.reception, { petId: p.id, invoiceItemId: item.id, mode: "dispensed", givenOn: await today(), productId: tickTablet, batchId: null,
    name: "Bravecto 10-20kg", productCategory: "Oral tablet", dosage: "1 chew", weightKg: 14, givenById: null, nextDueDate: due, branchId: SN, notes: null }));
  const rec = await one("select * from vc.tick_flea_treatments where pet_id=$1", [p.id]);
  assert.equal(rec.mode, "dispensed");
  assert.equal((await one("select clinical_status from vc.invoice_items where id=$1", [item.id])).clinical_status, "dispensed");
  assert.equal(await stockOf(tickTablet, SN), 4, "no double deduction");
  const rem = await one("select * from vc.reminders where pet_id=$1 and status='open'", [p.id]);
  assert.match(rem.title, /dispensed/);
  assert.equal(rem.due_date, due);
});

test("Scenario 4: fifth visit — full history on one pet profile, no duplicate pet", async () => {
  const c = await tx(async (db) => createClient(db, A.reception, clientInput("Neha Raina", "9419000001")));
  const p = await tx(async (db) => createPet(db, A.reception, petInput(c.id, "Coco")));
  await assert.rejects(tx(async (db) => createPet(db, A.reception, petInput(c.id, "coco "))), /already has a pet named/);
  for (let i = 0; i < 5; i++) {
    await tx(async (db) => createInvoice(db, A.reception, { branchId: i % 2 ? MM : SN, clientId: c.id, petId: p.id,
      items: [{ type: "service", serviceId: svcConsult, qty: 1, unitPrice: 500, doctorId: A.doctor.id }], payments: [{ mode: "cash", amount: 500 }] }));
  }
  const visits = await q("select * from vc.visits where pet_id=$1 order by visit_at", [p.id]);
  assert.equal(visits.length, 5);
  assert.ok(visits.every((v) => v.doctor_name === "Dr Bhavya"));
  assert.equal((await q("select 1 from vc.pets where client_id=$1", [c.id])).length, 1);
  // Doctor records clinical notes + follow-up on the 5th visit
  await tx(async (db) => saveVisit(db, A.doctor, { id: visits[4].id, petId: p.id, branchId: SN, visitAt: null, visitType: "consultation", doctorId: A.doctor.id,
    purpose: "Vomiting", complaint: "Vomiting 2 days", diagnosis: "Gastritis", treatment: "Inj. Ondansetron", prescription: "Pantoprazole 10 mg OD x5d",
    weightKg: 9.2, temperatureC: 39.1, doctorNotes: null, followUpDate: await plus(5), followUpReason: "Review gastritis" }));
  const fu = await one("select * from vc.reminders where source_table='visits' and source_id=$1", [visits[4].id]);
  assert.equal(fu.reminder_type, "medical_followup");
  assert.equal((await one("select weight_kg from vc.pets where id=$1", [p.id])).weight_kg, 9.2);
});

test("duplicate client prevention by mobile, and merge of verified duplicates", async () => {
  await assert.rejects(tx(async (db) => createClient(db, A.reception, clientInput("Rohit S", "+91-9419112345"))), (e: any) => e.code === "duplicate");
  const dup = await tx(async (db) => createClient(db, A.reception, clientInput("Rohit S", "+91-9419112345"), true));
  const main = await one<{ id: string }>("select id from vc.clients where name='Rohit Sharma'");
  await tx(async (db) => createPet(db, A.reception, petInput(dup.id, "Tiger")));
  await assert.rejects(tx(async (db) => mergeClients(db, A.reception, main!.id, dup.id)), /does not allow/);
  await tx(async (db) => mergeClients(db, A.admin, main!.id, dup.id));
  assert.equal((await q("select 1 from vc.pets where client_id=$1", [main!.id])).length, 2);
  assert.equal((await one("select merged_into from vc.clients where id=$1", [dup.id])).merged_into, main!.id);
});

test("expired stock cannot be sold without authorized override", async () => {
  await tx(async (db) => {
    await q("insert into vc.product_batches (product_id, branch_id, batch_no, expiry_date, qty) values ($1,$2,'OLD-1','2025-01-01',3)", [dewormer, MM], db);
  });
  const c = await one<{ id: string }>("select id from vc.clients where name='Kamal Singh'");
  const old = await one<{ id: number }>("select id from vc.product_batches where batch_no='OLD-1'");
  // FEFO never picks expired stock automatically
  await assert.rejects(tx(async (db) => createInvoice(db, A.reception, { branchId: MM, clientId: c!.id, petId: null,
    items: [{ type: "product", productId: dewormer, qty: 1, unitPrice: 150 }], payments: [] })), /EXPIRED batches/);
  // explicit expired batch without override
  await assert.rejects(tx(async (db) => createInvoice(db, A.reception, { branchId: MM, clientId: c!.id, petId: null,
    items: [{ type: "product", productId: dewormer, batchId: old!.id, qty: 1, unitPrice: 150 }], payments: [] })), /EXPIRED/);
  // override flag but wrong credentials
  await assert.rejects(tx(async (db) => createInvoice(db, A.reception, { branchId: MM, clientId: c!.id, petId: null,
    items: [{ type: "product", productId: dewormer, batchId: old!.id, qty: 1, unitPrice: 150, expiredOverride: true }], payments: [],
    override: { email: "admin@test.in", password: "wrong", reason: "Owner insists" } })), /Authorization failed/);
  // correct admin authorization
  await tx(async (db) => createInvoice(db, A.reception, { branchId: MM, clientId: c!.id, petId: null,
    items: [{ type: "product", productId: dewormer, batchId: old!.id, qty: 1, unitPrice: 150, expiredOverride: true }], payments: [],
    override: { email: "admin@test.in", password: "Passw0rd!", reason: "Owner insists, informed of expiry" } }));
  assert.equal((await one("select qty from vc.product_batches where id=$1", [old!.id])).qty, 2);
  assert.ok(await one("select 1 from vc.audit_log where action='create' and entity='invoice' and details->>'expired_override_by' is not null"));
});

test("insufficient stock blocks the sale and nothing is saved (atomic)", async () => {
  const c = await one<{ id: string }>("select id from vc.clients where name='Kamal Singh'");
  const before = await one("select count(*)::int n from vc.invoices");
  await assert.rejects(tx(async (db) => createInvoice(db, A.reception, { branchId: SN, clientId: c!.id, petId: null,
    items: [{ type: "product", productId: food, qty: 1, unitPrice: 2400 }, { type: "product", productId: tickTablet, qty: 50, unitPrice: 2800 }], payments: [] })), /Insufficient/);
  assert.equal((await one("select count(*)::int n from vc.invoices")).n, before.n);
  assert.equal(await stockOf(food, SN), 6);
});

test("cancellation with authorization returns stock and refunds; refunds need admin", async () => {
  const c = await one<{ id: string }>("select id from vc.clients where name='Kamal Singh'");
  const inv = await tx(async (db) => createInvoice(db, A.reception, { branchId: SN, clientId: c!.id, petId: null,
    items: [{ type: "product", productId: food, qty: 2, unitPrice: 2400 }], payments: [{ mode: "upi", amount: 4800 }] }));
  assert.equal(await stockOf(food, SN), 4);
  await assert.rejects(tx(async (db) => cancelInvoice(db, A.reception, inv.id, { reason: "Wrong item", email: "rec@test.in", password: "Passw0rd!" })), /Authorization failed/);
  await tx(async (db) => cancelInvoice(db, A.reception, inv.id, { reason: "Wrong item", email: "admin@test.in", password: "Passw0rd!" }));
  assert.equal(await stockOf(food, SN), 6);
  const row = await one("select * from vc.invoices where id=$1", [inv.id]);
  assert.equal(row.status, "cancelled");
  assert.equal(row.refunded, 4800);
  // partial refund on an active invoice by admin
  const inv2 = await tx(async (db) => createInvoice(db, A.reception, { branchId: SN, clientId: c!.id, petId: null,
    items: [{ type: "product", productId: food, qty: 1, unitPrice: 2400 }], payments: [{ mode: "cash", amount: 2400 }] }));
  await assert.rejects(tx(async (db) => refundPayment(db, A.admin, inv2.id, { mode: "cash", amount: 3000, auth: { reason: "x" } })), /exceeds/);
  await tx(async (db) => refundPayment(db, A.admin, inv2.id, { mode: "cash", amount: 400, auth: { reason: "Damaged pack" } }));
  assert.equal((await one("select refunded from vc.invoices where id=$1", [inv2.id])).refunded, 400);
});

test("standalone vaccination with expired batch requires override; doctor role may override", async () => {
  const p = await one<{ id: string }>("select id from vc.pets where name='Sheru'");
  const b = await one<{ id: number }>("insert into vc.product_batches (product_id, branch_id, batch_no, expiry_date, qty) values ($1,$2,'VAC-OLD','2025-05-01',2) returning id", [vaccineProduct, SN]);
  await assert.rejects(tx(async (db) => recordVaccination(db, A.reception, { petId: p!.id, vaccineId: null, vaccineName: "DHPPi", manufacturer: null, batchId: b!.id, batchNo: null, expiryDate: null,
    administeredOn: "2026-12-15", administeredById: null, nextDueDate: null, branchId: SN, notes: null, override: { reason: "x" } })), /authorization/i);
  await tx(async (db) => recordVaccination(db, A.doctor, { petId: p!.id, vaccineId: null, vaccineName: "DHPPi", manufacturer: null, batchId: b!.id, batchNo: null, expiryDate: null,
    administeredOn: "2026-12-15", administeredById: A.doctor.id, nextDueDate: null, branchId: SN, notes: null, override: { reason: "Emergency, no other stock" } }));
  assert.equal((await one("select qty from vc.product_batches where id=$1", [b!.id])).qty, 1);
});

test("reminder engine: new record completes the previous reminder; contact log; reschedule; booking", async () => {
  const p = await one<{ id: string; client_id: string }>("select id, client_id from vc.pets where name='Coco'");
  await tx(async (db) => recordDeworming(db, A.doctor, { petId: p!.id, mode: "administered", givenOn: "2026-09-01", productId: dewormer, batchId: null, name: "Drontal Plus",
    dosage: "1 tab", weightKg: 9, givenById: A.doctor.id, nextDueDate: "2026-12-01", branchId: SN, notes: null, historical: true }));
  const r1 = await one("select * from vc.reminders where pet_id=$1 and reminder_type='deworming' and status='open'", [p!.id]);
  assert.equal(r1.due_date, "2026-12-01");
  const bucket = await one("select case when due_date < vc.today() then 'overdue' end b from vc.reminders where id=$1", [r1.id]);
  assert.equal(bucket.b, "overdue");
  await tx(async (db) => logContact(db, A.reception, { reminderId: r1.id, outcome: "called_no_answer", channel: "call", notes: null }));
  await tx(async (db) => logContact(db, A.reception, { reminderId: r1.id, outcome: "spoke_to_client", channel: "call", notes: "Will come Friday" }));
  await tx(async (db) => rescheduleReminder(db, A.reception, r1.id, await plus(3), null));
  const appt = await tx(async (db) => bookAppointmentForReminder(db, A.reception, r1.id, (await plus(3)) + "T11:00", SN, null));
  assert.equal((await q("select * from vc.reminder_contacts where reminder_id=$1", [r1.id])).length, 4);
  assert.equal((await one("select contact_status from vc.reminders where id=$1", [r1.id])).contact_status, "appointment_booked");
  // Pet comes back: deworming recorded → old reminder completed, appointment completed, new one created
  await tx(async (db) => recordDeworming(db, A.doctor, { petId: p!.id, mode: "administered", givenOn: await today(), productId: dewormer, batchId: null, name: "Drontal Plus",
    dosage: "1 tab", weightKg: 9.5, givenById: A.doctor.id, nextDueDate: await plus(90), branchId: SN, notes: null }));
  assert.equal((await one("select status from vc.reminders where id=$1", [r1.id])).status, "completed");
  assert.equal((await one("select status from vc.appointments where id=$1", [appt.id])).status, "completed");
  assert.equal((await q("select 1 from vc.reminders where pet_id=$1 and reminder_type='deworming' and status='open'", [p!.id])).length, 1);
});

test("stock transfer and adjustment keep the ledger consistent", async () => {
  const b = await one<{ id: number }>("select id from vc.product_batches where batch_no='DRN-1' and branch_id=$1", [SN]);
  const beforeSN = await stockOf(dewormer, SN);
  await tx(async (db) => transferStock(db, A.inventory, { fromBranchId: SN, toBranchId: MM, notes: null, items: [{ batchId: b!.id, qty: 5 }] }));
  assert.equal(await stockOf(dewormer, SN), beforeSN - 5);
  const mmBatch = await one("select * from vc.product_batches where batch_no='DRN-1' and branch_id=$1", [MM]);
  assert.equal(mmBatch.expiry_date, "2027-12-31", "batch & expiry travel with the stock");
  await tx(async (db) => adjustStock(db, A.inventory, { batchId: mmBatch.id, type: "damaged", qtyChange: -1, reason: "Strip torn" }));
  const ledger = await one("select coalesce(sum(qty_change),0)::float s from vc.stock_movements where product_id=$1", [dewormer]);
  const onHand = await one("select coalesce(sum(qty),0)::float s from vc.product_batches where product_id=$1", [dewormer]);
  assert.equal(ledger.s, onHand.s - 3 /* OLD-1 batch inserted directly in a test without ledger */);
});
