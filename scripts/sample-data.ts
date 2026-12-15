// Loads realistic DEMO data for training/testing. Refuses to run on a database
// that already has invoices or clients unless --force is given.
import { tx, q, one, pool } from "../src/server/db";
import { createUser } from "../src/server/domain/users";
import { createClient, createPet } from "../src/server/domain/clients";
import { createInvoice } from "../src/server/domain/billing";
import { recordPurchase } from "../src/server/domain/stock";
import { recordVaccination, recordDeworming, recordTickFlea, recordGrooming, saveVisit } from "../src/server/domain/clinical";
import type { Actor } from "../src/server/domain/common";

const pick = <T,>(a: T[], i: number) => a[i % a.length];

async function main() {
  const has = await one<{ n: number }>("select (select count(*) from vc.invoices) + (select count(*) from vc.clients where legacy_id is null) n");
  if (has!.n > 0 && !process.argv.includes("--force")) {
    console.error("Database already has business data; refusing to add demo data. Use --force on a test database only.");
    process.exit(1);
  }
  const branches = (await q<{ id: number }>("select id from vc.branches order by id")).map((b) => b.id);
  const [SN, MM] = branches;
  const actors = await tx(async (db) => {
    const mk = async (email: string, name: string, role: any, br = branches): Promise<Actor> => {
      const existing = await one<{ id: string }>("select id from vc.users where email=$1", [email], db);
      const id = existing?.id ?? (await createUser(db, null, { email, name, role, password: "Vetycos@2026", branchIds: br, mustChange: false }));
      return { id, name, role, branchIds: br };
    };
    return {
      admin: await mk("admin@vetycos.in", "Vetycos Admin", "admin"),
      reception: await mk("reception@vetycos.in", "Simran (Reception)", "reception"),
      bhavya: await mk("bhavya@vetycos.in", "Dr Bhavya", "doctor"),
      kamil: await mk("kamil@vetycos.in", "Dr Kamil", "doctor"),
      inventory: await mk("stock@vetycos.in", "Ravi (Inventory)", "inventory"),
      groomer: await mk("groomer@vetycos.in", "Arjun (Groomer)", "staff", [MM]),
    };
  });

  // Masters with demo prices
  const ids = await tx(async (db) => {
    await q("update vc.service_categories set doctor_id=$1 where name like 'Dr Bhavya%'", [actors.bhavya.id], db);
    await q("update vc.service_categories set doctor_id=$1 where name like 'Dr Kamil%'", [actors.kamil.id], db);
    const cat = async (n: string) => (await one<{ id: number }>("select id from vc.product_categories where name=$1", [n], db))!.id;
    const sup = (await one<{ id: number }>("insert into vc.suppliers (name, contact_person, phone, address) values ('Jammu Vet Distributors','Mr Anil','9419055555','Trikuta Nagar, Jammu') returning id", [], db))!.id;
    const prod = async (name: string, c: string, buy: number, sell: number, min: number, use = "none", unit = "pcs", mfr: string | null = null) =>
      (await one<{ id: number }>(
        `insert into vc.products (name, category_id, purchase_price, selling_price, min_stock, clinical_use, unit, manufacturer, supplier_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (lower(name)) do update set name = excluded.name returning id`,
        [name, await cat(c), buy, sell, min, use, unit, mfr, sup], db))!.id;
    const p = {
      dhppi: await prod("Nobivac DHPPi+L (1 dose)", "Vaccines", 380, 0, 10, "vaccination", "vial", "MSD Animal Health"),
      rabies: await prod("Nobivac Rabies (1 dose)", "Vaccines", 160, 0, 10, "vaccination", "vial", "MSD Animal Health"),
      tricat: await prod("Feligen CRP (1 dose)", "Vaccines", 520, 0, 4, "vaccination", "vial", "Virbac"),
      drontal: await prod("Drontal Plus (tablet)", "Veterinary Medicines", 70, 140, 20, "deworming", "tab", "Elanco"),
      bravecto: await prod("Bravecto 10–20 kg chew", "Veterinary Medicines", 1850, 2650, 3, "tick_flea", "pcs", "MSD"),
      frontline: await prod("Frontline Plus spot-on (M)", "Veterinary Medicines", 420, 610, 5, "tick_flea", "pipette", "Boehringer"),
      ondem: await prod("Inj. Ondansetron 2ml", "Injections", 18, 60, 10, "none", "amp"),
      gloves: await prod("Surgical gloves (pair)", "Surgical Supplies", 12, 0, 50),
      rcPuppy: await prod("Royal Canin Maxi Puppy 4kg", "Pet Food", 2900, 3550, 4),
      whiskas: await prod("Whiskas Adult Tuna 1.2kg", "Pet Food", 330, 420, 6),
      collar: await prod("Nylon collar (M)", "Pet Accessories", 120, 299, 5),
      shampoo: await prod("Medicated shampoo 200ml", "Grooming Products", 190, 340, 4),
    };
    await recordPurchase(db, actors.inventory, { branchId: SN, supplierId: sup, supplierInvoiceNo: "JVD/1122", purchaseDate: "2026-10-01", notes: "Opening stock", items: [
      { productId: p.dhppi, batchNo: "A2611", expiryDate: "2027-09-30", qty: 40, unitCost: 380 },
      { productId: p.rabies, batchNo: "R0921", expiryDate: "2027-03-31", qty: 30, unitCost: 160 },
      { productId: p.rabies, batchNo: "R0410", expiryDate: "2027-01-10", qty: 4, unitCost: 160 },
      { productId: p.tricat, batchNo: "FC88", expiryDate: "2027-05-31", qty: 6, unitCost: 520 },
      { productId: p.drontal, batchNo: "DP551", expiryDate: "2028-02-28", qty: 100, unitCost: 70 },
      { productId: p.bravecto, batchNo: "BV7781", expiryDate: "2028-06-30", qty: 8, unitCost: 1850 },
      { productId: p.frontline, batchNo: "FL300", expiryDate: "2026-12-31", qty: 6, unitCost: 420 },
      { productId: p.ondem, batchNo: "ON12", expiryDate: "2027-08-31", qty: 40, unitCost: 18 },
      { productId: p.gloves, batchNo: null, expiryDate: null, qty: 200, unitCost: 12 },
      { productId: p.rcPuppy, batchNo: null, expiryDate: null, qty: 8, unitCost: 2900 },
      { productId: p.whiskas, batchNo: null, expiryDate: null, qty: 12, unitCost: 330 },
      { productId: p.collar, batchNo: null, expiryDate: null, qty: 15, unitCost: 120 },
      { productId: p.shampoo, batchNo: null, expiryDate: null, qty: 3, unitCost: 190 },
    ]});
    await recordPurchase(db, actors.inventory, { branchId: MM, supplierId: sup, supplierInvoiceNo: "JVD/1123", purchaseDate: "2026-10-01", notes: "Opening stock", items: [
      { productId: p.dhppi, batchNo: "A2611", expiryDate: "2027-09-30", qty: 20, unitCost: 380 },
      { productId: p.rabies, batchNo: "R0921", expiryDate: "2027-03-31", qty: 15, unitCost: 160 },
      { productId: p.drontal, batchNo: "DP551", expiryDate: "2028-02-28", qty: 50, unitCost: 70 },
      { productId: p.frontline, batchNo: "FL300", expiryDate: "2026-12-31", qty: 2, unitCost: 420 },
      { productId: p.rcPuppy, batchNo: null, expiryDate: null, qty: 3, unitCost: 2900 },
      { productId: p.shampoo, batchNo: null, expiryDate: null, qty: 10, unitCost: 190 },
    ]});
    // expired batch for override demos
    await q("insert into vc.product_batches (product_id, branch_id, batch_no, expiry_date, qty, purchase_price) values ($1,$2,'FL-OLD','2026-06-30',2,420)", [p.frontline, SN], db);
    await q("insert into vc.stock_movements (product_id, batch_id, branch_id, qty_change, movement_type, notes) select product_id, id, branch_id, qty, 'opening', 'Demo expired batch' from vc.product_batches where batch_no='FL-OLD'", [], db);

    const vac = async (n: string) => (await one<{ id: number }>("select id from vc.vaccines where name like $1", [n + "%"], db))!.id;
    const vDh = await vac("DHPPi"), vRab = await vac("Rabies"), vTri = await vac("Feline Tricat");
    await q("update vc.vaccines set product_id=$1, default_manufacturer='MSD Animal Health' where id=$2", [p.dhppi, vDh], db);
    await q("update vc.vaccines set product_id=$1, default_manufacturer='MSD Animal Health' where id=$2", [p.rabies, vRab], db);
    await q("update vc.vaccines set product_id=$1, default_manufacturer='Virbac' where id=$2", [p.tricat, vTri], db);
    // DEMO protocol steps (to be reviewed by the clinic's veterinarians)
    await q(`insert into vc.vaccine_protocols (vaccine_id, species, step_label, min_age_weeks, next_due_after_days, notes, sort) values
      ($1,'Dog','Puppy – 1st dose',6,21,'DEMO – review',1),($1,'Dog','Puppy – 2nd dose',9,21,'DEMO – review',2),($1,'Dog','Puppy – 3rd dose',12,365,'DEMO – review',3),($1,'Dog','Annual booster',null,365,'DEMO – review',4),
      ($2,'Dog','Primary',12,365,'DEMO – review',1),($2,'Dog','Annual booster',null,365,'DEMO – review',2),($2,'Cat','Primary',12,365,'DEMO – review',1),
      ($3,'Cat','Kitten – 1st dose',8,21,'DEMO – review',1),($3,'Cat','Annual booster',null,365,'DEMO – review',2)`, [vDh, vRab, vTri], db);
    await q(`insert into vc.interval_presets (kind,label,days,sort) values ('deworming','Puppy/kitten – 2 weeks',14,1),('deworming','Adult – 3 months',90,2),
      ('tick_flea','Monthly product',30,1),('tick_flea','12-week chew',84,2),('grooming','4 weeks',28,1),('grooming','6 weeks',42,2),('follow_up','3 days',3,1),('follow_up','1 week',7,2)`, [], db);

    const sc = async (n: string) => (await one<{ id: number }>("select id from vc.service_categories where name=$1", [n], db))!.id;
    const svc = async (c: string, name: string, price: number, action = "none", vaccine: number | null = null, product: number | null = null) =>
      (await one<{ id: number }>("insert into vc.services (category_id,name,price,clinical_action,vaccine_id,product_id) values ($1,$2,$3,$4,$5,$6) on conflict (category_id,name) do update set price=excluded.price returning id",
        [await sc(c), name, price, action, vaccine, product], db))!.id;
    return {
      p, sup, vDh, vRab, vTri,
      s: {
        consB: await svc("Dr Bhavya – Consultation", "Consultation", 400, "consultation"),
        consK: await svc("Dr Kamil – Consultation", "Consultation", 400, "consultation"),
        followB: await svc("Dr Bhavya – Consultation", "Follow-up consultation", 200, "consultation"),
        dhppi: await svc("Vaccination", "DHPPi+L vaccination", 850, "vaccination", vDh, p.dhppi),
        rabies: await svc("Vaccination", "Anti-rabies vaccination", 450, "vaccination", vRab, p.rabies),
        tricat: await svc("Vaccination", "Feline Tricat vaccination", 1100, "vaccination", vTri, p.tricat),
        groomS: await svc("Grooming", "Bath & blow dry – small", 700, "grooming"),
        groomM: await svc("Grooming", "Full grooming – medium", 1300, "grooming"),
        usg: await svc("Ultrasound", "Abdominal ultrasound", 1500),
        spay: await svc("Surgery", "Spay (OHE) – dog", 6500, "surgery"),
        home: await svc("Home Visit", "Home visit (within city)", 800, "consultation"),
        deworm: await svc("Other Services", "Deworming (in clinic)", 200, "deworming", null, p.drontal),
      },
    };
  });

  const first = ["Rohit","Anjali","Kamal","Neha","Vikram","Pooja","Sahil","Ritu","Arjun","Meenakshi","Tariq","Simran","Deepak","Shweta","Imran","Kavya","Manish","Nisha","Ankit","Sonia"];
  const last = ["Sharma","Gupta","Singh","Raina","Mahajan","Koul","Khajuria","Bhat","Sudan","Jamwal","Dogra","Wani","Abrol","Verma","Mir","Pandita","Kotwal","Sethi","Malhotra","Bali"];
  const dogs = [["Bruno","Labrador"],["Tommy","German Shepherd"],["Coco","Shih Tzu"],["Max","Golden Retriever"],["Leo","Beagle"],["Simba","Indie"],["Rocky","Rottweiler"],["Daisy","Pug"],["Oscar","Lhasa Apso"],["Zara","Husky"]];
  const cats = [["Mishti","Persian"],["Kitty","Indian Domestic"],["Oreo","Siamese"]];

  let n = 0;
  for (let i = 0; i < 24; i++) {
    const actor = actors.reception;
    const branch = i % 3 === 0 ? MM : SN;
    const c = await tx((db) => createClient(db, actor, {
      name: `${pick(first, i)} ${pick(last, i * 7)}`, mobile: `94${String(19000000 + i * 7919).padStart(8, "0")}`, whatsapp: null, altPhone: null,
      email: i % 4 === 0 ? `client${i}@example.com` : null, address: pick(["Gandhi Nagar","Trikuta Nagar","Janipur","Bakshi Nagar","Channi Himmat","Talab Tillo"], i) + ", Jammu",
      preferredBranchId: branch, notes: null, consentReminders: i % 9 !== 0, consentMarketing: i % 3 === 0,
    }, true));
    const isCat = i % 5 === 4;
    const [pname, breed] = isCat ? pick(cats, i) : pick(dogs, i);
    const pet = await tx((db) => createPet(db, actor, {
      clientId: c.id, name: pname, species: isCat ? "Cat" : "Dog", breed, gender: i % 2 ? "Female" : "Male",
      dob: null, dobEstimated: true, ageYears: i % 6, ageMonths: (i * 3) % 12 || 4, colour: pick(["Black","Brown","White","Golden","Fawn"], i), weightKg: isCat ? 4 : 6 + (i % 25),
      microchip: null, sterilized: pick(["Yes","No","Unknown"], i), allergies: i === 3 ? "Chicken protein" : null, conditions: i === 5 ? "Hip dysplasia" : null, medicalNotes: null,
    }));
    // A history of visits over the past ~10 weeks, created through billing
    const visits = 1 + (i % 4);
    for (let v = 0; v < visits; v++) {
      const daysAgo = Math.max(0, 70 - v * 21 - (i % 9));
      const doc = v % 2 ? actors.kamil : actors.bhavya;
      const items: any[] = [{ type: "service", serviceId: v % 2 ? ids.s.consK : ids.s.consB, qty: 1, unitPrice: 400, doctorId: doc.id }];
      if (!isCat && v === 0) items.push({ type: "service", serviceId: ids.s.dhppi, qty: 1, unitPrice: 850, doctorId: doc.id });
      if (isCat && v === 0) items.push({ type: "service", serviceId: ids.s.tricat, qty: 1, unitPrice: 1100, doctorId: doc.id });
      if (i % 3 === 1 && v === visits - 1) items.push({ type: "service", serviceId: ids.s.groomM, qty: 1, unitPrice: 1300 });
      if (i % 4 === 2 && v === 0) items.push({ type: "product", productId: ids.p.bravecto, qty: 1, unitPrice: 2650 });
      if (i % 5 === 0) items.push({ type: "product", productId: isCat ? ids.p.whiskas : ids.p.collar, qty: 1, unitPrice: isCat ? 420 : 299 });
      const total = items.reduce((s, it) => s + it.unitPrice, 0);
      const pays = i % 7 === 3 && v === visits - 1 ? [{ mode: "cash", amount: Math.round(total / 2) }] : [{ mode: pick(["cash", "upi", "upi", "card"], i + v), amount: total }];
      const invBranch = items.some((x) => x.type === "product") ? SN : branch;
      const inv = await tx(async (db) => {
        const r = await createInvoice(db, actor, { branchId: invBranch, clientId: c.id, petId: pet.id, items, payments: pays });
        // Back-date demo history
        await q("update vc.invoices set invoice_date = vc.today() - $2::int, invoice_at = now() - make_interval(days => $2::int) where id = $1", [r.id, daysAgo], db);
        await q("update vc.payments set paid_date = vc.today() - $2::int, paid_at = now() - make_interval(days => $2::int) where invoice_id = $1", [r.id, daysAgo], db);
        await q("update vc.visits set visit_at = now() - make_interval(days => $2::int) where invoice_id = $1", [r.id, daysAgo], db);
        return r;
      });
      const date = (await one<{ d: string }>("select (vc.today() - $1::int)::text d", [daysAgo]))!.d;
      const pending = await q<any>("select * from vc.invoice_items where invoice_id=$1 and clinical_status='pending'", [inv.id]);
      for (const it of pending) {
        if (daysAgo === 0 && i % 2 === 0) continue; // leave some today's items pending for the demo
        if (it.clinical_action === "vaccination") {
          const vid = isCat ? ids.vTri : ids.vDh;
          const batch = await one<{ id: number }>("select id from vc.product_batches where product_id = (select product_id from vc.vaccines where id=$1) and branch_id=$2 and qty>0 and expiry_date > vc.today() order by expiry_date limit 1", [vid, invBranch]);
          const due = (await one<{ d: string }>("select ($1::date + $2::int)::text d", [date, pick([21, 365, 21, 14], i) - (i % 6 === 0 ? 30 : 0) + (i % 2)]))!.d;
          await tx((db) => recordVaccination(db, doc, { petId: pet.id, invoiceItemId: it.id, vaccineId: vid, vaccineName: isCat ? "Feline Tricat (FVRCP)" : "DHPPi/L (combination)",
            manufacturer: isCat ? "Virbac" : "MSD Animal Health", batchId: batch?.id ?? null, batchNo: null, expiryDate: null, administeredOn: date, administeredById: doc.id,
            nextDueDate: due > date ? due : null, branchId: invBranch, notes: null }));
        } else if (it.clinical_action === "grooming") {
          const due = (await one<{ d: string }>("select ($1::date + $2::int)::text d", [date, 28 + (i % 3) * 7 - 20]))!.d;
          await tx((db) => recordGrooming(db, actors.groomer.branchIds.includes(invBranch) ? actors.groomer : actors.reception, { petId: pet.id, invoiceItemId: it.id, groomedOn: date, service: "Full grooming – medium", groomerId: actors.groomer.id, amount: null, nextDueDate: due > date ? due : null, branchId: invBranch, notes: null }));
        } else if (it.clinical_action === "tick_flea") {
          const due = (await one<{ d: string }>("select ($1::date + 84)::text d", [date]))!.d;
          await tx((db) => recordTickFlea(db, actors.reception, { petId: pet.id, invoiceItemId: it.id, mode: i % 8 === 2 ? "administered" : "dispensed", givenOn: date, productId: ids.p.bravecto, batchId: null,
            name: "Bravecto 10–20 kg chew", productCategory: "Oral tablet", dosage: "1 chew", weightKg: null, givenById: null, nextDueDate: due, branchId: invBranch, notes: null }));
        }
      }
      // Clinical notes on the visit
      const visit = await one<{ id: string }>("select id from vc.visits where invoice_id=$1", [inv.id]);
      if (visit) {
        const fu = v === visits - 1 && i % 4 === 0 ? (await one<{ d: string }>("select (vc.today() + $1::int)::text d", [i % 8 === 0 ? 1 : -2]))!.d : null;
        await tx((db) => saveVisit(db, doc, { id: visit.id, petId: pet.id, branchId: invBranch, visitAt: null, visitType: "consultation", doctorId: doc.id,
          purpose: pick(["Annual check-up", "Vaccination", "Skin itching", "Vomiting", "Limping", "Ear infection"], i + v),
          complaint: pick(["Routine", "Scratching for 1 week", "Vomited twice", "Not eating well", "Shaking head"], i + v),
          diagnosis: pick(["Healthy", "Allergic dermatitis", "Gastritis", "Otitis externa", "Mild sprain"], i + v),
          treatment: pick(["—", "Inj. Ondansetron", "Ear cleaning", "Anti-inflammatory"], i + v),
          prescription: pick([null, "Cetirizine 5 mg OD x 7 days", "Pantoprazole 10 mg OD x 5 days"], i + v),
          weightKg: isCat ? 4 : 6 + (i % 25) + v * 0.4, temperatureC: 38.6, doctorNotes: null, followUpDate: fu, followUpReason: fu ? "Review response to treatment" : null }));
        await q("update vc.visits set visit_at = (select invoice_at from vc.invoices where id=$2) where id=$1", [visit.id, inv.id]);
      }
      n++;
    }
    if (i % 3 === 0) {
      await tx(async (db) => recordDeworming(db, actors.bhavya, { petId: pet.id, mode: "administered", givenOn: (await one<{ d: string }>("select (vc.today() - 85)::text d", [], db))!.d,
        productId: ids.p.drontal, batchId: null, name: "Drontal Plus", dosage: "1 tab per 10 kg", weightKg: null, givenById: actors.bhavya.id,
        nextDueDate: (await one<{ d: string }>("select (vc.today() + $1::int)::text d", [(i % 5) - 2], db))!.d, branchId: branch, notes: null, historical: true }));
    }
  }
  // Appointments today/tomorrow
  const somePets = await q<{ id: string; client_id: string }>("select id, client_id from vc.pets order by created_at limit 5");
  for (const [k, pt] of somePets.entries()) {
    await q(`insert into vc.appointments (client_id, pet_id, branch_id, appt_type, scheduled_at, staff_id, created_by)
             values ($1,$2,$3,$4, (vc.today() + $5::int + time '10:30' + make_interval(hours => $6::int)) at time zone 'Asia/Kolkata', $7, $8)`,
      [pt.client_id, pt.id, k % 2 ? MM : SN, pick(["consultation", "grooming", "surgery", "vaccination", "home_visit"], k), k % 2, k, actors.bhavya.id, actors.reception.id]);
  }
  await q("insert into vc.expenses (branch_id, category, description, amount, created_by) values ($1,'Utilities','Electricity bill',4200,$2),($3,'Staff welfare','Tea & snacks',350,$2)", [SN, actors.admin.id, MM]);
  console.log(`Demo data loaded: 24 clients, ${n} invoices. Logins (password Vetycos@2026): admin@vetycos.in, reception@vetycos.in, bhavya@vetycos.in, kamil@vetycos.in, stock@vetycos.in, groomer@vetycos.in`);
  await pool().end();
}
main().catch(async (e) => { console.error(e); await pool().end(); process.exit(1); });
