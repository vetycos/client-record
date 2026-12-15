// Tests for the production-readiness security fixes:
//  F3 branch isolation (database-level RLS + application checks)
//  F4 admin-authorisation lockout and rate limiting
//  F5 upload validation limits
//  F6 safe document removal and medical-record revision history
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resetTestDb, makeActors, endPools, tx, one, q, asSystem, asBranches, installTestContext } from "./helpers";
import { createClient, createPet, mergeClients } from "../src/server/domain/clients";
import { createInvoice, cancelInvoice, refundPayment } from "../src/server/domain/billing";
import { recordPurchase } from "../src/server/domain/stock";
import { recordVaccination, saveVisit } from "../src/server/domain/clinical";
import { uploadDocument, archiveDocument, restoreDocument } from "../src/server/domain/documents";
import { AUTHZ_MAX_FAILURES, AUTHZ_MAX_PER_MINUTE } from "../src/server/domain/authz";
import { checkUpload, MAX_UPLOAD_BYTES, SERVER_ACTION_BODY_LIMIT, VERCEL_MAX_BODY_BYTES, sniffDocument } from "../src/lib/limits";
import { safeNext } from "../src/lib/safe-redirect";
import { loadInvoice } from "../src/server/invoice-data";
import { runReport } from "../src/server/report-runner";
import type { Actor } from "../src/server/domain/common";

let A: Awaited<ReturnType<typeof makeActors>>;
let SN: number, MM: number;
let snRec: Actor, snDoc: Actor; // staff assigned to Shastri Nagar only
let product: number, snBatch: number, mmBatch: number, svcConsult: number;
let client: { id: string }, pet: { id: string };
let snInv: { id: string }, mmInv: { id: string };

const clientInput = (name: string, mobile: string) => ({
  name, mobile, whatsapp: null, altPhone: null, email: null, address: "Jammu", preferredBranchId: null, notes: null,
  consentReminders: true, consentMarketing: false,
});
const petInput = (clientId: string, name: string) => ({
  clientId, name, species: "Dog", breed: "Indie", gender: "Female", dob: "2025-01-01", dobEstimated: false, colour: null, weightKg: 12,
  microchip: null, sterilized: "No", allergies: null, conditions: null, medicalNotes: null,
});
const consult = (branchId: number, clientId: string, petId: string, amount = 500) => ({
  branchId, clientId, petId, items: [{ type: "service" as const, serviceId: svcConsult, qty: 1, unitPrice: amount, doctorId: null }],
  payments: [{ mode: "cash", amount }],
});
const sessionUser = (a: Actor) => ({ ...a, email: "x@test.in", must_change_password: false, branchId: a.branchIds[0] });

before(async () => {
  await resetTestDb();
  installTestContext();
  A = await makeActors();
  [SN, MM] = A.branches;
  const { createUser } = await import("../src/server/domain/users");
  await tx(async (db) => {
    const r = await createUser(db, null, { email: "sn.rec@test.in", name: "SN Reception", role: "reception", password: "Passw0rd!", branchIds: [SN], mustChange: false });
    const d = await createUser(db, null, { email: "sn.doc@test.in", name: "SN Doctor", role: "doctor", password: "Passw0rd!", branchIds: [SN], mustChange: false });
    snRec = { id: r, name: "SN Reception", role: "reception", branchIds: [SN] };
    snDoc = { id: d, name: "SN Doctor", role: "doctor", branchIds: [SN] };
    const cat = (await one<{ id: number }>("select id from vc.product_categories where name='Vaccines'", [], db))!.id;
    product = (await one<{ id: number }>("insert into vc.products (name, category_id, selling_price, purchase_price, min_stock, clinical_use) values ('Rabies vaccine', $1, 400, 200, 1, 'vaccination') returning id", [cat], db))!.id;
    const sc = (await one<{ id: number }>("select id from vc.service_categories order by id limit 1", [], db))!.id;
    svcConsult = (await one<{ id: number }>("insert into vc.services (category_id,name,price,clinical_action) values ($1,'Consultation',500,'consultation') returning id", [sc], db))!.id;
  });
  for (const [b, no] of [[SN, "SN-RAB"], [MM, "MM-RAB"]] as const) {
    await tx((db) => recordPurchase(db, A.inventory, { branchId: b, supplierId: null, supplierInvoiceNo: null, purchaseDate: "2026-12-01", notes: null,
      items: [{ productId: product, batchNo: no, expiryDate: "2028-01-31", qty: 5, unitCost: 200 }] }));
  }
  snBatch = (await one<{ id: number }>("select id from vc.product_batches where batch_no = 'SN-RAB'"))!.id;
  mmBatch = (await one<{ id: number }>("select id from vc.product_batches where batch_no = 'MM-RAB'"))!.id;
  client = await tx((db) => createClient(db, A.reception, clientInput("Asha Gupta", "94190 00001")));
  pet = await tx((db) => createPet(db, A.reception, petInput(client.id, "Moti")));
  snInv = await tx((db) => createInvoice(db, A.reception, consult(SN, client.id, pet.id, 500)));
  mmInv = await tx((db) => createInvoice(db, A.reception, consult(MM, client.id, pet.id, 700)));
  await tx((db) => q("insert into vc.expenses (branch_id, category, amount) values ($1,'Rent',1000), ($2,'Rent',2000)", [SN, MM], db));
});

after(async () => { await endPools(); });

// ---------------------------------------------------------------------------
// F3 — branch isolation
// ---------------------------------------------------------------------------

test("F3: every table in schema vc has row-level security enabled", async () => {
  const off = await asSystem(() => q<{ relname: string }>(
    "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'vc' and c.relkind = 'r' and not c.relrowsecurity"));
  assert.deepEqual(off.map((r) => r.relname), []);
});

test("F3: the application role cannot bypass RLS", async () => {
  const r = await asSystem(() => one("select rolbypassrls, rolsuper from pg_roles where rolname = 'vetycos_app'"));
  assert.deepEqual(r, { rolbypassrls: false, rolsuper: false });
  assert.equal((await one("select current_user u"))!.u, "vetycos_app");
});

test("F3: a Shastri Nagar user sees only Shastri Nagar financial and stock rows, even with unfiltered SQL", async () => {
  await asBranches([SN], async () => {
    for (const [t, col] of [["invoices", "branch_id"], ["payments", "branch_id"], ["expenses", "branch_id"], ["product_batches", "branch_id"],
      ["stock_movements", "branch_id"], ["purchases", "branch_id"]]) {
      const rows = await q<{ b: number }>(`select distinct ${col} b from vc.${t}`);
      assert.ok(rows.length > 0, `${t} should have SN rows`);
      assert.deepEqual(rows.map((r) => r.b), [SN], `${t} leaked another branch`);
    }
    assert.equal((await q("select 1 from vc.invoice_items where invoice_id = $1", [mmInv.id])).length, 0);
    assert.equal((await q("select 1 from vc.purchase_items pi join vc.purchases p on p.id = pi.purchase_id where p.branch_id = $1", [MM])).length, 0);
    assert.equal(await one("select * from vc.invoices where id = $1", [mmInv.id]), null);
  });
  // Clinical records remain shared between branches (patient safety, no duplicate profiles)
  await asBranches([SN], async () => {
    assert.equal((await one("select name from vc.clients where id = $1", [client.id]))!.name, "Asha Gupta");
    assert.ok((await q("select 1 from vc.visits where pet_id = $1", [pet.id])).length >= 2);
  });
});

test("F3: a Shastri Nagar user cannot change or create Marble Market rows at database level", async () => {
  await asBranches([SN], async () => {
    // updates/deletes of invisible rows affect nothing
    const upd = await tx((db) => db.query("update vc.invoices set notes = 'tampered' where id = $1", [mmInv.id]));
    assert.equal(upd.rowCount, 0);
    const upd2 = await tx((db) => db.query("update vc.product_batches set qty = 999 where id = $1", [mmBatch]));
    assert.equal(upd2.rowCount, 0);
    // inserts into another branch are refused by the policy
    await assert.rejects(tx((db) => db.query("insert into vc.expenses (branch_id, category, amount) values ($1,'x',1)", [MM])), /row-level security/);
    await assert.rejects(tx((db) => db.query(
      "insert into vc.stock_movements (product_id, batch_id, branch_id, qty_change, movement_type) values ($1,$2,$3,-1,'damaged')", [product, mmBatch, MM])), /row-level security/);
    await assert.rejects(tx((db) => db.query(
      "insert into vc.payments (invoice_id, branch_id, mode, amount) values ($1,$2,'cash',1)", [mmInv.id, MM])), /row-level security/);
    // moving an own row to the other branch is refused too
    await assert.rejects(tx((db) => db.query("update vc.invoices set branch_id = $2 where id = $1", [snInv.id, MM])), /row-level security/);
    // even if the application-level check were bypassed (forged actor), the database refuses the MM invoice
    const forged: Actor = { ...snRec, branchIds: [SN, MM] };
    await assert.rejects(tx((db) => createInvoice(db, forged, consult(MM, client.id, pet.id))), /row-level security/);
  });
  assert.equal((await one("select notes from vc.invoices where id = $1", [mmInv.id]))!.notes, null);
  assert.equal((await one<{ qty: number }>("select qty from vc.product_batches where id = $1", [mmBatch]))!.qty, 5);
});

test("F3: application checks refuse other-branch billing and stock use", async () => {
  await assert.rejects(tx((db) => createInvoice(db, snRec, consult(MM, client.id, pet.id))), /do not have access to this branch/);
  // recording a vaccination from another branch's batch
  await assert.rejects(asBranches([SN], () => tx((db) => recordVaccination(db, snDoc, {
    petId: pet.id, invoiceItemId: null, visitId: null, vaccineId: null, vaccineName: "Rabies", manufacturer: null, batchId: mmBatch, batchNo: null,
    expiryDate: null, administeredOn: "2026-12-15", administeredById: snDoc.id, nextDueDate: null, branchId: SN, notes: null,
  } as any))), /not found|not in stock at this branch/);
  // a forged actor with both branches still cannot take MM stock for an SN record
  await assert.rejects(tx((db) => recordVaccination(db, { ...snDoc, branchIds: [SN, MM] }, {
    petId: pet.id, invoiceItemId: null, visitId: null, vaccineId: null, vaccineName: "Rabies", manufacturer: null, batchId: mmBatch, batchNo: null,
    expiryDate: null, administeredOn: "2026-12-15", administeredById: snDoc.id, nextDueDate: null, branchId: SN, notes: null,
  } as any)), /not in stock at this branch/);
  assert.equal((await one<{ qty: number }>("select qty from vc.product_batches where id = $1", [mmBatch]))!.qty, 5);
  // own branch works
  await asBranches([SN], () => tx((db) => recordVaccination(db, snDoc, {
    petId: pet.id, invoiceItemId: null, visitId: null, vaccineId: null, vaccineName: "Rabies", manufacturer: null, batchId: snBatch, batchNo: null,
    expiryDate: null, administeredOn: "2026-12-15", administeredById: snDoc.id, nextDueDate: "2027-12-15", branchId: SN, notes: null,
  } as any)));
  assert.equal((await one<{ qty: number }>("select qty from vc.product_batches where id = $1", [snBatch]))!.qty, 4);
});

test("F3: invoice view/print/PDF loader refuses another branch's invoice", async () => {
  assert.ok(await asBranches([SN], () => loadInvoice(snInv.id, [SN])));
  assert.equal(await asBranches([SN], () => loadInvoice(mmInv.id, [SN])), null);
  // database alone also hides it when the caller passes wider branches
  assert.equal(await asBranches([SN], () => loadInvoice(mmInv.id, [SN, MM])), null);
});

test("F3: client profile spend/due and reports only include the user's branches", async () => {
  const spent = () => one<{ s: number }>("select coalesce(sum(total - refunded),0)::float s from vc.invoices where client_id = $1 and status = 'active'", [client.id]);
  assert.equal((await asBranches([SN], spent))!.s, 500);
  assert.equal((await asBranches([MM], spent))!.s, 700);
  assert.equal((await spent())!.s, 1200);
  const report = await asBranches([SN], () => runReport(sessionUser({ ...snRec, role: "admin", branchIds: [SN, MM] }) as any, "branch_sales", { range: "fy" }));
  assert.ok(report);
  assert.deepEqual(report!.table.rows.map((r: any) => r.branch), ["Shastri Nagar"]);
  const exp = await asBranches([SN], () => runReport(sessionUser({ ...snRec, role: "admin", branchIds: [SN, MM] }) as any, "expenses", { range: "fy" }));
  assert.ok(exp!.table.rows.every((r: any) => r.branch === "Shastri Nagar"));
});

test("F3: a web request with nobody signed in sees no branch data", async () => {
  assert.equal((await asBranches([], () => q("select 1 from vc.invoices"))).length, 0);
  assert.equal((await asBranches([], () => q("select 1 from vc.product_batches"))).length, 0);
});

test("F3: merging clients is refused when the duplicate has invoices at a branch the user cannot access", async () => {
  const dup = await tx((db) => createClient(db, A.reception, clientInput("Asha G", "94190 00002")));
  const dupPet = await tx((db) => createPet(db, A.reception, petInput(dup.id, "Moti2")));
  await tx((db) => createInvoice(db, A.reception, consult(MM, dup.id, dupPet.id, 300)));
  // (only administrators may merge; here one whose access is limited to Shastri Nagar)
  const snAdmin: Actor = { ...A.admin, branchIds: [SN] };
  await assert.rejects(asBranches([SN], () => tx((db) => mergeClients(db, snAdmin, client.id, dup.id))), /branch you do not have access to/);
  assert.equal((await one("select merged_into from vc.clients where id = $1", [dup.id]))!.merged_into, null);
  // an administrator (all branches) can merge
  await tx((db) => mergeClients(db, A.admin, client.id, dup.id));
  assert.equal((await one("select count(*)::int n from vc.invoices where client_id = $1", [dup.id]))!.n, 0);
});

test("F3: ledgers are append-only and medical records cannot be hard-deleted by the app role", async () => {
  for (const sql of [
    "update vc.payments set amount = 1",
    "delete from vc.payments",
    "update vc.stock_movements set qty_change = 0",
    "delete from vc.stock_movements",
    "update vc.audit_log set action = 'x'",
    "delete from vc.audit_log",
    "delete from vc.vaccinations",
    "delete from vc.pets",
    "delete from vc.clients",
    "delete from vc.documents",
    "delete from vc.record_revisions",
    "update vc.record_revisions set old_data = '{}'",
    "insert into vc.record_revisions (table_name, record_id, operation, old_data) values ('visits','x','UPDATE','{}')",
    "delete from vc.auth_attempts",
    "select * from vc.schema_migrations",
  ]) {
    await assert.rejects(tx((db) => db.query(sql)), /permission denied/, sql);
  }
});

// ---------------------------------------------------------------------------
// F4 — admin authorisation lockout & rate limiting
// ---------------------------------------------------------------------------

const cancelWith = (actor: Actor, invId: string, password: string, email = "admin@test.in") =>
  tx((db) => cancelInvoice(db, actor, invId, { reason: "Wrong bill", email, password }));
const resetAttempts = () => asSystem(() => q("delete from vc.auth_attempts"));

test("F4: repeated wrong admin passwords lock admin authorisation, even for the correct password", async () => {
  await resetAttempts();
  const inv = await tx((db) => createInvoice(db, A.reception, consult(SN, client.id, pet.id, 200)));
  for (let i = 0; i < AUTHZ_MAX_FAILURES; i++) await assert.rejects(cancelWith(A.reception, inv.id, "guess" + i), /Authorization failed/);
  // failed attempts were recorded although every business transaction rolled back
  assert.equal((await asSystem(() => one("select count(*)::int n from vc.auth_attempts where not success")))!.n, AUTHZ_MAX_FAILURES);
  await assert.rejects(cancelWith(A.reception, inv.id, "Passw0rd!"), /locked; try again in 15 minutes/);
  assert.equal((await one("select status from vc.invoices where id = $1", [inv.id]))!.status, "active");
  assert.ok(await asSystem(() => one("select 1 from vc.audit_log where action = 'authorization_locked'")));
  // refunds and expired-stock overrides use the same protection
  await assert.rejects(tx((db) => refundPayment(db, A.reception, inv.id, { mode: "cash", amount: 10, auth: { reason: "r", email: "admin@test.in", password: "Passw0rd!" } })), /locked/);
  // the lock expires after the window
  await asSystem(() => q("update vc.auth_attempts set at = at - interval '16 minutes'"));
  await cancelWith(A.reception, inv.id, "Passw0rd!");
  assert.equal((await one("select status from vc.invoices where id = $1", [inv.id]))!.status, "cancelled");
});

test("F4: an admin account is locked against guessing from several staff accounts", async () => {
  await resetAttempts();
  const inv = await tx((db) => createInvoice(db, A.reception, consult(SN, client.id, pet.id, 200)));
  const staff = [A.reception, A.inventory, A.doctor, snRec, snDoc];
  for (let i = 0; i < AUTHZ_MAX_FAILURES; i++) {
    const s = staff[i % staff.length];
    await assert.rejects(tx((db) => refundPayment(db, { ...s, role: "reception" }, inv.id, { mode: "cash", amount: 10, auth: { reason: "r", email: "ADMIN@test.in", password: "x" + i } })), /Authorization failed/);
  }
  await assert.rejects(cancelWith(A.reception, inv.id, "Passw0rd!"), /locked/);
});

test("F4: a staff member is locked after guessing across many e-mail addresses", async () => {
  await resetAttempts();
  const inv = await tx((db) => createInvoice(db, A.reception, consult(SN, client.id, pet.id, 200)));
  for (let i = 0; i < AUTHZ_MAX_FAILURES; i++) await assert.rejects(cancelWith(snRec, inv.id, "x", `someone${i}@test.in`), /Authorization failed/);
  await assert.rejects(cancelWith(snRec, inv.id, "Passw0rd!"), /locked/);
  // another staff member is not affected by snRec's lock
  await cancelWith(A.reception, inv.id, "Passw0rd!");
});

test("F4: admin authorisation is rate limited per staff member", async () => {
  await resetAttempts();
  const inv = await tx((db) => createInvoice(db, A.reception, consult(SN, client.id, pet.id, 2000)));
  for (let i = 0; i < AUTHZ_MAX_PER_MINUTE; i++)
    await tx((db) => refundPayment(db, A.reception, inv.id, { mode: "cash", amount: 1, auth: { reason: "r", email: "admin@test.in", password: "Passw0rd!" } }));
  await assert.rejects(tx((db) => refundPayment(db, A.reception, inv.id, { mode: "cash", amount: 1, auth: { reason: "r", email: "admin@test.in", password: "Passw0rd!" } })), /wait a minute/);
  assert.equal((await one<{ r: number }>("select refunded::float r from vc.invoices where id = $1", [inv.id]))!.r, AUTHZ_MAX_PER_MINUTE);
});

test("F4: concurrent wrong guesses cannot race past the limit", async () => {
  await resetAttempts();
  const inv = await tx((db) => createInvoice(db, A.reception, consult(SN, client.id, pet.id, 200)));
  const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => cancelWith(A.reception, inv.id, "race" + i)));
  const failed = await asSystem(() => one<{ n: number }>("select count(*)::int n from vc.auth_attempts where not success"));
  assert.equal(failed!.n, AUTHZ_MAX_FAILURES);
  assert.equal(results.filter((r) => r.status === "rejected" && /locked/.test(String((r as any).reason?.message))).length, 8 - AUTHZ_MAX_FAILURES);
});

test("F4: a successful authorisation resets the failure count; admins need no extra authorisation", async () => {
  await resetAttempts();
  const inv = await tx((db) => createInvoice(db, A.reception, consult(SN, client.id, pet.id, 200)));
  for (let i = 0; i < AUTHZ_MAX_FAILURES - 1; i++) await assert.rejects(cancelWith(A.reception, inv.id, "nope"), /Authorization failed/);
  await tx((db) => refundPayment(db, A.reception, inv.id, { mode: "cash", amount: 5, auth: { reason: "r", email: "admin@test.in", password: "Passw0rd!" } }));
  await assert.rejects(cancelWith(A.reception, inv.id, "nope"), /Authorization failed/); // not yet locked
  await tx((db) => cancelInvoice(db, A.admin, inv.id, { reason: "Admin cancels" }));
});

// ---------------------------------------------------------------------------
// F5 — upload limits
// ---------------------------------------------------------------------------

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const PDF = Buffer.from("%PDF-1.7\n%âãÏÓ\n");

test("F5: limits fit Vercel's 4.5 MB request body limit", () => {
  assert.ok(MAX_UPLOAD_BYTES < SERVER_ACTION_BODY_LIMIT && SERVER_ACTION_BODY_LIMIT < VERCEL_MAX_BODY_BYTES);
  assert.ok(SERVER_ACTION_BODY_LIMIT - MAX_UPLOAD_BYTES >= 100_000, "room for multipart overhead and form fields");
  const cfg = readFileSync("next.config.js", "utf8");
  const m = cfg.match(/bodySizeLimit:\s*([\d_]+)/);
  assert.ok(m, "next.config.js sets a numeric bodySizeLimit");
  assert.equal(Number(m![1].replace(/_/g, "")), SERVER_ACTION_BODY_LIMIT);
});

test("F5: checkUpload enforces size, declared type and real content", () => {
  const f = (name: string, size: number, type: string) => ({ name, size, type });
  assert.equal(checkUpload("document", f("x.png", MAX_UPLOAD_BYTES, "image/png"), PNG), null);
  assert.match(checkUpload("document", f("x.png", MAX_UPLOAD_BYTES + 1, "image/png"), PNG)!, /limit is 4 MB/);
  assert.match(checkUpload("document", f("x.exe", 10, "application/x-msdownload"), null)!, /Only images/);
  assert.match(checkUpload("document", f("x.pdf", 10, "application/pdf"), Buffer.from("<html><script>"))!, /not a valid image or PDF/);
  assert.equal(checkUpload("document", f("scan.pdf", 10, "application/pdf"), PDF), null);
  assert.equal(checkUpload("document", f("IMG_1.HEIC", 10, ""), Buffer.from("0000001866747970686569630000", "hex")), null);
  assert.equal(sniffDocument(Buffer.from("ffd8ffe0", "hex")), "image/jpeg");
  assert.equal(checkUpload("import", f("clients.xlsx", 100, ""), Buffer.from("504b0304", "hex")), null);
  assert.match(checkUpload("import", f("clients.xlsx", 100, ""), Buffer.from("name,mobile"))!, /not a valid .xlsx/);
  assert.match(checkUpload("import", f("big.csv", 4_500_000, "text/csv"), null)!, /Split it/);
  assert.match(checkUpload("import", f("x.pdf", 10, "application/pdf"), null)!, /Excel/);
});

test("F5: document upload stores only validated files, with the detected type", async () => {
  const up = (data: Buffer, declaredType: string, filename = "f") =>
    tx((db) => uploadDocument(db, A.reception, { petId: pet.id, visitId: null, kind: "lab_report", title: null, filename, declaredType, data }));
  const big = Buffer.concat([PDF, Buffer.alloc(MAX_UPLOAD_BYTES)]);
  await assert.rejects(up(big, "application/pdf", "big.pdf"), /limit is 4 MB/);
  await assert.rejects(up(Buffer.from("not really a pdf"), "application/pdf", "fake.pdf"), /not a valid image or PDF/);
  const id = await up(PNG, "image/jpeg", "photo.jpg"); // browser claimed JPEG; real content is PNG
  assert.equal((await one("select mime from vc.documents where id = $1", [id]))!.mime, "image/png");
});

// ---------------------------------------------------------------------------
// F6 — documents are archived, not deleted; visit notes keep their history
// ---------------------------------------------------------------------------

test("F6: removing a document archives it with a reason; only an admin can restore it", async () => {
  const docId = await tx((db) => uploadDocument(db, A.doctor, { petId: pet.id, visitId: null, kind: "xray_scan", title: "Chest X-ray", filename: "xray.pdf", declaredType: "application/pdf", data: PDF }));
  await assert.rejects(tx((db) => archiveDocument(db, A.doctor, docId, pet.id, "  ")), /reason/);
  await assert.rejects(tx((db) => archiveDocument(db, A.reception, docId, pet.id, "Wrong pet")), /does not allow/);
  await tx((db) => archiveDocument(db, A.doctor, docId, pet.id, "Uploaded to the wrong pet"));
  const d = await one("select deleted_at, deleted_by, delete_reason, length(data) n from vc.documents where id = $1", [docId]);
  assert.ok(d!.deleted_at);
  assert.equal(d!.deleted_by, A.doctor.id);
  assert.equal(d!.delete_reason, "Uploaded to the wrong pet");
  assert.equal(d!.n, PDF.length, "file content is kept");
  assert.ok(await one("select 1 from vc.audit_log where action = 'archive' and entity_id = $1", [docId]));
  await assert.rejects(tx((db) => archiveDocument(db, A.doctor, docId, pet.id, "again")), /already removed/);
  await assert.rejects(tx((db) => restoreDocument(db, A.doctor, docId)), /Only an administrator/);
  await tx((db) => restoreDocument(db, A.admin, docId));
  assert.equal((await one("select deleted_at from vc.documents where id = $1", [docId]))!.deleted_at, null);
  // the archive/restore steps are in the revision history too
  assert.equal((await one("select count(*)::int n from vc.record_revisions where table_name = 'documents' and record_id = $1", [docId]))!.n, 2);
  // a hard delete is impossible from the application role
  await assert.rejects(tx((db) => db.query("delete from vc.documents where id = $1", [docId])), /permission denied/);
});

test("F6: editing visit notes keeps every previous version with who changed it", async () => {
  const base = { petId: pet.id, branchId: SN, visitAt: "2026-12-14T10:30", visitType: "consultation", doctorId: A.doctor.id, purpose: "Limping",
    complaint: "Left hind leg", treatment: null, prescription: null, weightKg: 12, temperatureC: 38.6, doctorNotes: null, followUpDate: null, followUpReason: null };
  const id = await asBranches(A.doctor.branchIds, () => tx((db) => saveVisit(db, A.doctor, { ...base, diagnosis: "Sprain" })), A.doctor.id);
  await asBranches(A.doctor.branchIds, () => tx((db) => saveVisit(db, A.doctor, { ...base, id, diagnosis: "Ligament tear" })), A.doctor.id);
  await asBranches(snDoc.branchIds, () => tx((db) => saveVisit(db, snDoc, { ...base, id, diagnosis: "Ligament tear, surgery advised", doctorNotes: "Refer" })), snDoc.id);
  const revs = await q("select old_data, changed_by, operation from vc.record_revisions where table_name = 'visits' and record_id = $1 order by id", [id]);
  assert.equal(revs.length, 2);
  assert.deepEqual(revs.map((r) => r.old_data.diagnosis), ["Sprain", "Ligament tear"]);
  assert.deepEqual(revs.map((r) => r.changed_by), [A.doctor.id, snDoc.id]);
  assert.equal((await one("select diagnosis from vc.visits where id = $1", [id]))!.diagnosis, "Ligament tear, surgery advised");
  // saving unchanged notes does not add noise
  await tx((db) => saveVisit(db, A.doctor, { ...base, id, diagnosis: "Ligament tear, surgery advised", doctorNotes: "Refer" }));
  assert.equal((await one("select count(*)::int n from vc.record_revisions where table_name = 'visits' and record_id = $1", [id]))!.n, 2);
});

test("F6: an automatically removed empty visit (bill cancelled) is kept in the history", async () => {
  const inv = await tx((db) => createInvoice(db, A.reception, consult(SN, client.id, pet.id, 250)));
  const v = await one<{ id: string }>("select id from vc.visits where invoice_id = $1", [inv.id]);
  assert.ok(v);
  await tx((db) => cancelInvoice(db, A.admin, inv.id, { reason: "Duplicate bill" }));
  assert.equal(await one("select 1 from vc.visits where id = $1", [v!.id]), null);
  const r = await one("select operation, old_data from vc.record_revisions where table_name = 'visits' and record_id = $1", [v!.id]);
  assert.equal(r!.operation, "DELETE");
  assert.equal(r!.old_data.invoice_id, inv.id);
});

// ---------------------------------------------------------------------------
// Login redirect hardening
// ---------------------------------------------------------------------------

test("post-login redirect only allows same-site paths", () => {
  assert.equal(safeNext("/clients/1?x=2"), "/clients/1?x=2");
  for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "/\tevil", "", null]) assert.equal(safeNext(bad), "/", String(bad));
});
