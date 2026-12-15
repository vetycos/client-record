// "Client visit purposes" report: what each client comes to the clinic for.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { resetTestDb, makeActors, endPools, tx, one, q, asBranches, installTestContext } from "./helpers";
import { createClient, createPet } from "../src/server/domain/clients";
import { createInvoice } from "../src/server/domain/billing";
import { recordPurchase } from "../src/server/domain/stock";
import { runReport } from "../src/server/report-runner";

let A: Awaited<ReturnType<typeof makeActors>>;
let SN: number, MM: number;
const svc: Record<string, number> = {};
let food: number, collar: number;

const clientInput = (name: string, mobile: string) => ({
  name, mobile, whatsapp: null, altPhone: null, email: null, address: "Jammu", preferredBranchId: null, notes: null,
  consentReminders: true, consentMarketing: false,
});
const petInput = (clientId: string, name: string) => ({
  clientId, name, species: "Dog", breed: "Indie", gender: "Female", dob: "2025-01-01", dobEstimated: false, colour: null, weightKg: 12,
  microchip: null, sterilized: "No", allergies: null, conditions: null, medicalNotes: null,
});
const admin = () => ({ ...A.admin, email: "admin@test.in", must_change_password: false, branchId: SN }) as any;
const report = (branchIds = [SN, MM]) =>
  asBranches(branchIds, () => runReport({ ...admin(), branchIds }, "client_purposes", { range: "fy" })).then((r) => r!.table.rows as any[]);

async function bill(branchId: number, clientId: string | null, petId: string | null, items: any[], walkInName?: string) {
  const total = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
  return tx((db) => createInvoice(db, A.reception, { branchId, clientId, petId, walkInName, items, payments: total ? [{ mode: "cash", amount: total }] : [] }));
}
const service = (name: string, price: number) => ({ type: "service" as const, serviceId: svc[name], qty: 1, unitPrice: price, doctorId: null });

before(async () => {
  await resetTestDb();
  installTestContext();
  A = await makeActors();
  [SN, MM] = A.branches;
  await tx(async (db) => {
    const cat = async (n: string) => (await one<{ id: number }>("select id from vc.service_categories where name = $1", [n], db))!.id;
    for (const [name, category] of [["Consult", "Dr Bhavya – Consultation"], ["Full grooming", "Grooming"], ["Spay", "Surgery"], ["Home visit", "Home Visit"], ["Rabies shot", "Vaccination"]])
      svc[name] = (await one<{ id: number }>("insert into vc.services (category_id, name, price) values ($1,$2,100) returning id", [await cat(category), name], db))!.id;
    const pcat = async (n: string) => (await one<{ id: number }>("select id from vc.product_categories where name = $1", [n], db))!.id;
    food = (await one<{ id: number }>("insert into vc.products (name, category_id, selling_price) values ('Kibble 3kg', $1, 1500) returning id", [await pcat("Pet Food")], db))!.id;
    collar = (await one<{ id: number }>("insert into vc.products (name, category_id, selling_price) values ('Collar', $1, 300) returning id", [await pcat("Pet Accessories")], db))!.id;
  });
  for (const b of [SN, MM])
    await tx((db) => recordPurchase(db, A.inventory, { branchId: b, supplierId: null, supplierInvoiceNo: null, purchaseDate: "2026-12-01", notes: null,
      items: [{ productId: food, batchNo: null, expiryDate: null, qty: 50, unitCost: 900 }, { productId: collar, batchNo: null, expiryDate: null, qty: 50, unitCost: 100 }] }));
});

after(async () => { await endPools(); });

test("each client's main purpose, breakdown and spend per purpose", async () => {
  // Groomer client: 3 grooming visits, one with pet food
  const g = await tx((db) => createClient(db, A.reception, clientInput("Groom Regular", "94190 10001")));
  const gp = await tx((db) => createPet(db, A.reception, petInput(g.id, "Fluffy")));
  await bill(SN, g.id, gp.id, [service("Full grooming", 1200)]);
  await bill(SN, g.id, gp.id, [service("Full grooming", 1200), { type: "product", productId: food, qty: 1, unitPrice: 1500 }]);
  await bill(SN, g.id, gp.id, [service("Full grooming", 1200)]);
  // Surgery + home-visit client, with an unpaid balance
  const s = await tx((db) => createClient(db, A.reception, clientInput("Surgery Case", "94190 10002")));
  const sp = await tx((db) => createPet(db, A.reception, petInput(s.id, "Rocky")));
  await tx((db) => createInvoice(db, A.reception, { branchId: SN, clientId: s.id, petId: sp.id, items: [service("Spay", 6000)], payments: [{ mode: "upi", amount: 4000 }] }));
  await bill(SN, s.id, sp.id, [service("Home visit", 800)]);
  await bill(SN, s.id, sp.id, [service("Home visit", 800)]);
  // Pet-shop-only client: food vs accessories are separate purposes
  const f = await tx((db) => createClient(db, A.reception, clientInput("Food Buyer", "94190 10003")));
  await bill(SN, f.id, null, [{ type: "product", productId: food, qty: 2, unitPrice: 1500 }, { type: "product", productId: collar, qty: 1, unitPrice: 300 }]);
  // Walk-in sales have no client and are not listed
  await bill(SN, null, null, [{ type: "product", productId: collar, qty: 1, unitPrice: 300 }], "Walk-in");

  const rows = await report();
  const by = (code: string) => rows.find((r) => r.code === code)!;
  const [gc, sc, fc] = await Promise.all([g, s, f].map((c) => one<{ code: string }>("select code from vc.clients where id = $1", [c.id]).then((r) => r!.code)));

  assert.equal(by(gc).main_purpose, "Grooming");
  assert.equal(by(gc).main_times, 3);
  assert.equal(by(gc).main_share, 100);
  assert.equal(by(gc).breakdown, "Grooming ×3, Pet food ×1");
  assert.equal(by(gc).rev_grooming, 3600);
  assert.equal(by(gc).rev_pet_food, 1500);

  assert.equal(by(sc).main_purpose, "Home visit");         // 2 visits beat 1 surgery
  assert.equal(by(sc).breakdown, "Home visit ×2, Surgery ×1");
  assert.equal(by(sc).rev_surgery, 6000);
  assert.equal(by(sc).rev_home_visit, 1600);
  assert.equal(by(sc).due, 2000);

  assert.equal(by(fc).main_purpose, "Pet food");          // same count: higher spend wins
  assert.equal(by(fc).rev_pet_food, 3000);
  assert.equal(by(fc).rev_pet_shop, 300);

  assert.equal(rows.length, 3, "walk-in sale is not a client");
  // per-purpose revenue adds up to what was billed
  for (const r of rows) {
    const sum = Object.keys(r).filter((k) => k.startsWith("rev_")).reduce((t, k) => t + r[k], 0);
    assert.equal(Math.round(sum * 100), Math.round(r.billed * 100), r.client);
  }
});

test("imported historical bills are classified from their text", async () => {
  const c = await tx((db) => createClient(db, A.reception, clientInput("Old Client", "94190 10004")));
  await tx(async (db) => {
    for (const [i, [cat, item, amt]] of ([["Grooming & bath", "Bath + nail trim", 700], ["Old OPD", "Rabies booster", 450], ["Old OPD", "Bath", 500], ["Misc", "Something", 100]] as const).entries()) {
      const inv = (await one<{ id: string }>(
        `insert into vc.invoices (invoice_no, branch_id, client_id, invoice_date, subtotal, total, paid, balance, payment_status, source)
         values ($1, $2, $3, vc.today(), $4, $4, $4, 0, 'paid', 'import') returning id`, [`IMP-T${i}`, SN, c.id, amt], db))!;
      await q(`insert into vc.invoice_items (invoice_id, line_no, item_type, category_name, description, qty, unit_price, line_total)
               values ($1, 1, 'service', $2, $3, 1, $4, $4)`, [inv.id, cat, item, amt], db);
    }
  });
  const code = (await one<{ code: string }>("select code from vc.clients where id = $1", [c.id]))!.code;
  const r = (await report()).find((x) => x.code === code)!;
  assert.equal(r.breakdown, "Grooming ×2, Vaccination ×1, Other ×1");
  assert.equal(r.rev_grooming, 1200);
  assert.equal(r.rev_vaccination, 450);
  assert.equal(r.rev_other, 100);
});

test("branch separation: a Shastri Nagar user does not see Marble Market bills", async () => {
  const c = await tx((db) => createClient(db, A.reception, clientInput("Both Branches", "94190 10005")));
  const p = await tx((db) => createPet(db, A.reception, petInput(c.id, "Tom")));
  await bill(SN, c.id, p.id, [service("Rabies shot", 500)]);
  await bill(MM, c.id, p.id, [service("Full grooming", 1000)]);
  await bill(MM, c.id, p.id, [service("Full grooming", 1000)]);
  const code = (await one<{ code: string }>("select code from vc.clients where id = $1", [c.id]))!.code;
  const all = (await report([SN, MM])).find((x) => x.code === code)!;
  assert.equal(all.main_purpose, "Grooming");
  assert.equal(all.billed, 2500);
  const snOnly = (await report([SN])).find((x) => x.code === code)!;
  assert.equal(snOnly.main_purpose, "Vaccination");
  assert.equal(snOnly.billed, 500);
  assert.equal(snOnly.rev_grooming, 0);
});
