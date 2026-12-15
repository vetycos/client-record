import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { resetTestDb, makeActors, endPools, tx, one, q } from "./helpers";
import { parseUpload, guessMapping, analyze, summarize, commitImport, parseDate } from "../src/server/domain/import";
import { createClient } from "../src/server/domain/clients";
import { updateUser, saveService, saveProtocol, savePreset } from "../src/server/domain/settings";
import { saveProduct } from "../src/server/domain/products";

let A: Awaited<ReturnType<typeof makeActors>>;

before(async () => {
  await resetTestDb();
  A = await makeActors();
});
after(async () => { await endPools(); });

async function upload(kind: "clients_pets" | "products_stock" | "sales", name: string, data: Buffer, branchId: number | null) {
  const { headers, rows } = await parseUpload(name, data);
  const mapping = guessMapping(kind, headers);
  const r = await one<{ id: string }>("insert into vc.import_batches (kind, filename, branch_id, headers, rows, mapping, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id",
    [kind, name, branchId, JSON.stringify(headers), JSON.stringify(rows), JSON.stringify(mapping), A.admin.id]);
  return { id: r!.id, headers, rows, mapping };
}

test("date parsing follows Indian day-first convention", () => {
  assert.equal(parseDate("05/03/2025"), "2025-03-05");
  assert.equal(parseDate("5-3-25"), "2025-03-05");
  assert.equal(parseDate("2025-03-05"), "2025-03-05");
  assert.equal(parseDate("12 Jan 2026"), "2026-01-12");
  assert.equal(parseDate("31/02/2025"), "invalid");
  assert.equal(parseDate("45000"), "2023-03-15");
  assert.equal(parseDate(""), null);
});

test("clients & pets import: preview, commit, existing data untouched, re-import adds nothing", async () => {
  const SN = A.branches[0];
  // An existing client that the file also contains: must be linked, not overwritten.
  const existing = await tx((db) => createClient(db, A.reception, { name: "Rohit Gupta", mobile: "9419000001", whatsapp: null, altPhone: null, email: null, address: "Old address", preferredBranchId: null, notes: null, consentReminders: true, consentMarketing: false }));
  const csv = [
    "Owner Name,Mobile No,Pet Name,Species,Breed,Sex,DOB,Vaccine,Vaccination Date,Next Due,Address",
    "Rohit G,94190 00001,Bruno,Dog,Labrador,M,01/02/2023,Rabies,10/11/2025,10/11/2026,New address",   // existing client -> link, new pet
    "Anjali Sharma,9419000002,Misty,Cat,Persian,F,,Feline Tricat (FVRCP),15/10/2026,15/10/2027,Gandhi Nagar",
    "Anjali Sharma,9419000002,Coco,Dog,,female,,,,,Gandhi Nagar",                                        // same client, 2nd pet
    "No Phone,12345,Tom,Cat,,,,,,,",                                                                   // invalid mobile
    "Bad Date,9419000003,Max,Dog,,,31/31/2020,,,,",                                                  // invalid date
  ].join("\n");
  const b = await upload("clients_pets", "clients.csv", Buffer.from(csv), SN);
  assert.equal(b.mapping.client_name, 0);
  assert.equal(b.mapping.mobile, 1);
  assert.equal(b.mapping.next_due_date, 9);
  const res = await tx((db) => analyze(db, "clients_pets", b.rows, b.mapping, SN));
  assert.deepEqual(summarize(res), { total: 5, new: 1, link: 2, skip: 0, invalid: 2 });
  const before = await one<{ n: number }>("select count(*)::int n from vc.clients");
  assert.equal(before!.n, 1, "preview must not write anything");

  const s = await tx((db) => commitImport(db, A.admin, b.id));
  assert.equal(s.failed.length, 0);
  assert.deepEqual({ c: s.done.clients, p: s.done.pets, v: s.done.vaccinations, r: s.done.reminders }, { c: 1, p: 3, v: 2, r: 2 });
  const rohit = await one<any>("select name, address from vc.clients where id = $1", [existing.id]);
  assert.deepEqual(rohit, { name: "Rohit Gupta", address: "Old address" }, "existing client must not be overwritten");
  const misty = await one<any>("select p.gender, p.species, c.name from vc.pets p join vc.clients c on c.id = p.client_id where p.name = 'Misty'");
  assert.deepEqual(misty, { gender: "Female", species: "Cat", name: "Anjali Sharma" });
  const rem = await one<any>("select due_date, status from vc.reminders r join vc.pets p on p.id = r.pet_id where p.name = 'Bruno'");
  assert.deepEqual(rem, { due_date: "2026-11-10", status: "open" });
  await assert.rejects(tx((db) => commitImport(db, A.admin, b.id)), /already imported/);

  // Same file again: nothing new.
  const b2 = await upload("clients_pets", "clients-again.csv", Buffer.from(csv), SN);
  const res2 = await tx((db) => analyze(db, "clients_pets", b2.rows, b2.mapping, SN));
  assert.equal(summarize(res2).new + summarize(res2).link, 0);
  const s2 = await tx((db) => commitImport(db, A.admin, b2.id));
  assert.equal((await one<{ n: number }>("select count(*)::int n from vc.pets"))!.n, 3);
  assert.equal((await one<{ n: number }>("select count(*)::int n from vc.vaccinations"))!.n, 2);
  assert.equal(s2.done.pets, 0);
});

test("products & stock import from Excel: batch rules, stock added via ledger, existing product kept", async () => {
  const SN = A.branches[0];
  await tx((db) => saveProduct(db, A.inventory, null, { name: "Drontal Plus", categoryId: 1, sellingPrice: 150, purchasePrice: 70 }));
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Stock");
  ws.addRow(["Item Name", "Category", "MRP", "Cost", "Batch No", "Expiry", "Qty", "Supplier"]);
  ws.addRow(["Drontal Plus", "Veterinary Medicines", 999, 1, "D-9", new Date(Date.UTC(2027, 5, 30)), 12, "Jammu Vet"]);
  ws.addRow(["Pedigree 3kg", "pet food", 750, 600, "", "", 8, "Jammu Vet"]);
  ws.addRow(["Meloxicam inj", "Injections", 120, 60, "", "", 5, ""]);           // batch-tracked without batch -> invalid
  ws.addRow(["Mystery", "Toys", 10, 5, "", "", 1, ""]);                         // unknown category -> invalid
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const b = await upload("products_stock", "stock.xlsx", buf, SN);
  const res = await tx((db) => analyze(db, "products_stock", b.rows, b.mapping, SN));
  assert.deepEqual(summarize(res), { total: 4, new: 1, link: 1, skip: 0, invalid: 2 });
  const s = await tx((db) => commitImport(db, A.admin, b.id));
  assert.equal(s.done.products, 1);
  assert.equal(s.done.stock_rows, 2);
  assert.equal(s.done.suppliers, 1);
  const drontal = await one<any>("select selling_price, purchase_price from vc.products where name = 'Drontal Plus'");
  assert.deepEqual(drontal, { selling_price: 150, purchase_price: 70 }, "existing product prices are not overwritten");
  const mv = await one<any>("select sum(qty_change)::float q from vc.stock_movements where movement_type = 'import'");
  assert.equal(mv.q, 20);
  const batch = await one<any>("select batch_no, expiry_date, qty from vc.product_batches b join vc.products p on p.id = b.product_id where p.name = 'Drontal Plus'");
  assert.deepEqual(batch, { batch_no: "D-9", expiry_date: "2027-06-30", qty: 12 });
});

test("historical sales import: grouped bills, payments, no stock change, bad bill held back", async () => {
  const SN = A.branches[0];
  const stockBefore = await one<any>("select sum(qty)::float q from vc.product_batches");
  const csv = [
    "Bill No,Date,Customer,Mobile,Item,Category,Qty,Amount,Mode,Paid",
    "101,01/04/2025,Anjali Sharma,9419000002,Consultation,Dr Bhavya – Consultation,1,500,UPI,800",
    "101,01/04/2025,Anjali Sharma,9419000002,Drontal Plus,Medicine,2,300,UPI,",
    "102,02/04/2025,Walk in,,Collar,Pet Shop,1,250,cash,",
    "103,03/04/2025,Neha,9419000009,Grooming,Grooming,1,abc,cash,",                // invalid amount
    "103,03/04/2025,Neha,9419000009,Shampoo,Grooming,1,100,cash,",               // held back with its bill
  ].join("\n");
  const b = await upload("sales", "sales.csv", Buffer.from(csv), SN);
  const res = await tx((db) => analyze(db, "sales", b.rows, b.mapping, SN));
  assert.deepEqual(summarize(res), { total: 5, new: 2, link: 1, skip: 0, invalid: 2 });
  const s = await tx((db) => commitImport(db, A.admin, b.id));
  assert.equal(s.done.invoices, 2);
  const inv = await one<any>("select total, paid, balance, payment_status, source, client_id is not null as has_client from vc.invoices where invoice_no = 'IMP-101'");
  assert.deepEqual(inv, { total: 800, paid: 800, balance: 0, payment_status: "paid", source: "import", has_client: true });
  const pay = await one<any>("select mode, amount, paid_date from vc.payments p join vc.invoices i on i.id = p.invoice_id where i.invoice_no = 'IMP-101'");
  assert.deepEqual(pay, { mode: "upi", amount: 800, paid_date: "2025-04-01" });
  const walk = await one<any>("select walk_in_name, client_id from vc.invoices where invoice_no = 'IMP-102'");
  assert.deepEqual(walk, { walk_in_name: "Walk in", client_id: null });
  assert.equal(await one("select 1 from vc.invoices where invoice_no = 'IMP-103'"), null);
  const stockAfter = await one<any>("select sum(qty)::float q from vc.product_batches");
  assert.deepEqual(stockAfter, stockBefore, "historical sales must not move stock");
  // Re-import: bills already present are skipped
  const b2 = await upload("sales", "sales2.csv", Buffer.from(csv), SN);
  const res2 = await tx((db) => analyze(db, "sales", b2.rows, b2.mapping, SN));
  assert.equal(res2.filter((r) => r.status === "skip").length, 3);
});

test("settings guards: last admin protected, services/protocols/presets validated", async () => {
  await assert.rejects(tx((db) => updateUser(db, A.admin, A.admin.id, { name: "Admin", role: "reception", active: true, branchIds: A.branches })), /own admin access/);
  const admin2 = A.reception; // reception cannot manage users
  await assert.rejects(tx((db) => updateUser(db, admin2, A.doctor.id, { name: "X", role: "doctor", active: true, branchIds: A.branches })), /does not allow/);
  await assert.rejects(tx((db) => updateUser(db, A.admin, A.doctor.id, { name: "Dr B", role: "doctor", active: true, branchIds: [] })), /at least one branch/);
  await tx((db) => updateUser(db, A.admin, A.doctor.id, { name: "Dr Bhavya", role: "doctor", active: false, branchIds: [A.branches[0]] }));
  const d = await one<any>("select active from vc.users where id = $1", [A.doctor.id]);
  assert.equal(d.active, false);

  const cat = (await one<{ id: number }>("select id from vc.service_categories where kind = 'grooming'"))!.id;
  await assert.rejects(tx((db) => saveService(db, A.admin, null, { categoryId: cat, name: "Bath", price: -5, clinicalAction: "grooming" })), /negative/);
  const sid = await tx((db) => saveService(db, A.admin, null, { categoryId: cat, name: "Bath", price: 400, clinicalAction: "grooming" }));
  assert.ok(sid);
  const vacc = (await one<{ id: number }>("select id from vc.vaccines where name = 'Rabies'"))!.id;
  await assert.rejects(tx((db) => saveProtocol(db, A.reception, null, { vaccineId: vacc, species: "Dog", stepLabel: "Annual", nextDueAfterDays: 365 })), /does not allow/);
  await tx((db) => saveProtocol(db, A.admin, null, { vaccineId: vacc, species: "Dog", stepLabel: "Annual booster", nextDueAfterDays: 365 }));
  await assert.rejects(tx((db) => savePreset(db, A.admin, null, { kind: "deworming", label: "x", days: 0 })), /greater than zero/);
});
