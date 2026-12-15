import ExcelJS from "exceljs";
import Papa from "papaparse";
import { q, one, type Db } from "../db";
import { audit } from "../audit";
import { AppError, assertPerm, round2, type Actor } from "./common";
import { createClient, createPet } from "./clients";
import { recordVaccination } from "./clinical";
import { syncReminderFromRecord } from "./reminders";
import { addStock } from "./stock";
import { normPhone } from "@/lib/format";
import { SPECIES } from "@/lib/constants";

export type ImportKind = "clients_pets" | "products_stock" | "sales";
export interface FieldDef { key: string; label: string; required?: boolean; aliases: string[]; hint?: string }

export const IMPORT_KINDS: Record<ImportKind, { title: string; description: string; fields: FieldDef[] }> = {
  clients_pets: {
    title: "Clients & pets (with optional vaccination history)",
    description: "One row per pet. Rows with the same mobile number become one client with several pets. Existing clients (matched by mobile) are linked, never overwritten.",
    fields: [
      { key: "client_name", label: "Owner name", required: true, aliases: ["owner", "ownername", "client", "clientname", "customer", "customername", "parent", "parentname", "name"] },
      { key: "mobile", label: "Mobile", required: true, aliases: ["mobile", "mobileno", "mobilenumber", "phone", "phoneno", "contact", "contactno", "cell", "ownermobile"] },
      { key: "whatsapp", label: "WhatsApp", aliases: ["whatsapp", "whatsappno"] },
      { key: "alt_phone", label: "Alternate phone", aliases: ["alternate", "altphone", "alternatephone", "phone2", "mobile2"] },
      { key: "email", label: "Email", aliases: ["email", "emailid", "mail"] },
      { key: "address", label: "Address", aliases: ["address", "area", "location", "locality"] },
      { key: "client_notes", label: "Client notes", aliases: ["notes", "remarks", "clientnotes"] },
      { key: "legacy_client_code", label: "Old client ID", aliases: ["clientid", "ownerid", "customerid", "clientcode", "regno", "registrationno"] },
      { key: "registered_on", label: "Registration date", aliases: ["registered", "registeredon", "regdate", "registrationdate", "firstvisit", "joined"] },
      { key: "pet_name", label: "Pet name", aliases: ["pet", "petname", "animal", "animalname", "patient", "patientname"] },
      { key: "species", label: "Species", aliases: ["species", "animaltype", "pettype", "type"], hint: "Dog, Cat… (defaults to Dog when blank)" },
      { key: "breed", label: "Breed", aliases: ["breed"] },
      { key: "gender", label: "Sex", aliases: ["sex", "gender"] },
      { key: "dob", label: "Date of birth", aliases: ["dob", "dateofbirth", "birthdate", "birthday"] },
      { key: "age_years", label: "Age (years)", aliases: ["age", "ageyears", "ageinyears"] },
      { key: "colour", label: "Colour", aliases: ["colour", "color"] },
      { key: "weight_kg", label: "Weight (kg)", aliases: ["weight", "weightkg", "wt"] },
      { key: "microchip", label: "Microchip", aliases: ["microchip", "chip", "chipno", "microchipno"] },
      { key: "sterilized", label: "Sterilized", aliases: ["sterilized", "sterilised", "neutered", "spayed", "castrated"] },
      { key: "allergies", label: "Allergies", aliases: ["allergies", "allergy"] },
      { key: "conditions", label: "Medical conditions", aliases: ["conditions", "medicalconditions", "chronic", "history"] },
      { key: "pet_notes", label: "Pet notes", aliases: ["petnotes", "medicalnotes", "petremarks"] },
      { key: "legacy_pet_code", label: "Old pet ID", aliases: ["petid", "petcode", "patientid"] },
      { key: "vaccine_name", label: "Last vaccine given", aliases: ["vaccine", "vaccinename", "lastvaccine", "vaccination"] },
      { key: "vaccination_date", label: "Last vaccination date", aliases: ["vaccinationdate", "vaccinedate", "lastvaccinationdate", "vaccinatedon", "dateofvaccination"] },
      { key: "next_due_date", label: "Next vaccination due", aliases: ["nextdue", "duedate", "nextduedate", "nextvaccination", "nextvaccinationdate", "boosterdue"] },
    ],
  },
  products_stock: {
    title: "Products & opening stock",
    description: "One row per product (or per batch). Existing products (same name and category) are not changed; only the stock quantity is added.",
    fields: [
      { key: "product_name", label: "Product name", required: true, aliases: ["product", "productname", "item", "itemname", "name", "description"] },
      { key: "category", label: "Category", required: true, aliases: ["category", "group", "type", "department"], hint: "Must match one of the 9 inventory categories" },
      { key: "manufacturer", label: "Manufacturer / brand", aliases: ["manufacturer", "brand", "company", "make"] },
      { key: "unit", label: "Unit", aliases: ["unit", "uom", "pack"] },
      { key: "purchase_price", label: "Purchase price", aliases: ["purchaseprice", "cost", "costprice", "rate", "buyingprice"] },
      { key: "selling_price", label: "Selling price / MRP", aliases: ["sellingprice", "mrp", "price", "saleprice", "retailprice"] },
      { key: "min_stock", label: "Minimum stock", aliases: ["minstock", "minimum", "reorderlevel", "reorder", "minqty"] },
      { key: "barcode", label: "Barcode / SKU", aliases: ["barcode", "sku", "code", "itemcode"] },
      { key: "supplier", label: "Supplier", aliases: ["supplier", "vendor", "distributor", "party"] },
      { key: "batch_no", label: "Batch no", aliases: ["batch", "batchno", "batchnumber", "lot", "lotno"] },
      { key: "expiry_date", label: "Expiry date", aliases: ["expiry", "expirydate", "exp", "expdate", "bestbefore"] },
      { key: "qty", label: "Quantity in stock", aliases: ["qty", "quantity", "stock", "closingstock", "balance", "instock", "openingstock"] },
    ],
  },
  sales: {
    title: "Historical sales",
    description: "One row per invoice line. Lines with the same bill number form one invoice. Imported sales appear in reports but do NOT change stock.",
    fields: [
      { key: "invoice_no", label: "Bill / invoice no", required: true, aliases: ["invoiceno", "invoice", "billno", "bill", "receiptno", "voucherno", "invoicenumber"] },
      { key: "invoice_date", label: "Date", required: true, aliases: ["date", "invoicedate", "billdate", "saledate"] },
      { key: "client_name", label: "Client name", aliases: ["client", "clientname", "customer", "customername", "owner", "name", "party"] },
      { key: "mobile", label: "Mobile", aliases: ["mobile", "phone", "contact", "mobileno"] },
      { key: "pet_name", label: "Pet name", aliases: ["pet", "petname", "animal"] },
      { key: "item", label: "Item / service", required: true, aliases: ["item", "itemname", "service", "description", "particulars", "product"] },
      { key: "category", label: "Billing category", aliases: ["category", "department", "head", "type"] },
      { key: "qty", label: "Qty", aliases: ["qty", "quantity"] },
      { key: "amount", label: "Line amount", required: true, aliases: ["amount", "total", "netamount", "value", "linetotal"] },
      { key: "payment_mode", label: "Payment mode", aliases: ["mode", "paymentmode", "paidby", "payment"] },
      { key: "paid_amount", label: "Amount paid (per bill)", aliases: ["paid", "paidamount", "received", "amountpaid"], hint: "If not mapped, historical bills are treated as fully paid" },
    ],
  },
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function guessMapping(kind: ImportKind, headers: string[]): Record<string, number | null> {
  const used = new Set<number>();
  const out: Record<string, number | null> = {};
  const H = headers.map(norm);
  for (const f of IMPORT_KINDS[kind].fields) {
    let idx = H.findIndex((h, i) => !used.has(i) && (h === norm(f.key) || f.aliases.includes(h)));
    if (idx < 0) idx = H.findIndex((h, i) => !used.has(i) && h.length > 3 && f.aliases.some((a) => a.length > 3 && (h.includes(a) || a.includes(h))));
    out[f.key] = idx >= 0 ? idx : null;
    if (idx >= 0) used.add(idx);
  }
  return out;
}

// ---------------------------------------------------------------------------
// File parsing
// ---------------------------------------------------------------------------

const MAX_ROWS = 20000;

function cellText(v: any): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("result" in v) return cellText(v.result);
    if ("richText" in v) return v.richText.map((r: any) => r.text).join("");
    if ("text" in v) return String(v.text);
    if ("error" in v) return "";
  }
  return String(v).trim();
}

export async function parseUpload(filename: string, data: Buffer): Promise<{ headers: string[]; rows: string[][] }> {
  let grid: string[][] = [];
  if (/\.xlsx$/i.test(filename)) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(data as any);
    const ws = wb.worksheets.find((w) => w.actualRowCount > 0);
    if (!ws) throw new AppError("The workbook has no data.");
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals: string[] = [];
      for (let c = 1; c <= ws.columnCount; c++) vals.push(cellText(row.getCell(c).value));
      grid.push(vals);
    });
  } else if (/\.(csv|txt)$/i.test(filename)) {
    const text = data.toString("utf8").replace(/^﻿/, "");
    const res = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
    grid = res.data.map((r) => r.map((x) => String(x ?? "").trim()));
  } else {
    throw new AppError("Upload an Excel (.xlsx) or CSV file. Old .xls files: open in Excel and “Save As” .xlsx first.");
  }
  grid = grid.filter((r) => r.some((c) => c !== ""));
  if (grid.length < 2) throw new AppError("The file needs a header row and at least one data row.");
  const width = Math.max(...grid.map((r) => r.length));
  const headers = grid[0].map((h, i) => h || `Column ${i + 1}`);
  while (headers.length < width) headers.push(`Column ${headers.length + 1}`);
  const rows = grid.slice(1).map((r) => { const x = [...r]; while (x.length < width) x.push(""); return x; });
  if (rows.length > MAX_ROWS) throw new AppError(`The file has ${rows.length} rows. Please split it into files of at most ${MAX_ROWS} rows.`);
  return { headers, rows };
}

// ---------------------------------------------------------------------------
// Value parsing
// ---------------------------------------------------------------------------

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

function validYmd(y: number, m: number, d: number): string | null {
  if (y < 100) y += y > 50 ? 1900 : 2000;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Dates as written in Indian clinics: DD/MM/YYYY (not US order), ISO, 12-Jan-2025, or Excel serials. */
export function parseDate(s: string): string | null | "invalid" {
  const t = s.trim();
  if (!t) return null;
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return validYmd(+m[1], +m[2], +m[3]) ?? "invalid";
  m = t.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/);
  if (m) return validYmd(+m[3], +m[2], +m[1]) ?? "invalid";
  m = t.match(/^(\d{1,2})[\s\-/]*([A-Za-z]{3,9})[\s\-/,]*(\d{2,4})$/);
  if (m) {
    const mon = MONTHS[m[2].slice(0, 4).toLowerCase()] ?? MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (mon) return validYmd(+m[3], mon, +m[1]) ?? "invalid";
  }
  if (/^\d{5}(\.\d+)?$/.test(t)) {
    const serial = Math.floor(Number(t));
    if (serial > 20000 && serial < 80000) return new Date(Date.UTC(1899, 11, 30) + serial * 86400000).toISOString().slice(0, 10);
  }
  return "invalid";
}

function parseNum(s: string): number | null | "invalid" {
  const t = s.replace(/[₹,\s]|rs\.?|inr/gi, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : "invalid";
}

function gender(s: string) {
  const t = s.trim().toLowerCase();
  if (["m", "male", "boy", "he", "tom"].includes(t)) return "Male";
  if (["f", "female", "girl", "she", "bitch", "queen"].includes(t)) return "Female";
  return t ? "Unknown" : null;
}

function yesNo(s: string) {
  const t = s.trim().toLowerCase();
  if (["y", "yes", "true", "1", "done", "neutered", "spayed", "castrated", "sterilized", "sterilised"].includes(t)) return "Yes";
  if (["n", "no", "false", "0", "intact"].includes(t)) return "No";
  return "Unknown";
}

function species(s: string) {
  const t = s.trim().toLowerCase();
  if (!t) return "Dog";
  const hit = SPECIES.find((x) => x.toLowerCase() === t || x.toLowerCase() + "s" === t);
  if (hit) return hit;
  if (/canine|puppy|pup/.test(t)) return "Dog";
  if (/feline|kitten/.test(t)) return "Cat";
  return s.trim().replace(/\b\w/g, (c) => c.toUpperCase());
}

function payMode(s: string): "cash" | "upi" | "card" | "other" {
  const t = s.trim().toLowerCase();
  if (/cash/.test(t)) return "cash";
  if (/upi|gpay|google|phonepe|paytm|bhim/.test(t)) return "upi";
  if (/card|debit|credit|pos|swipe/.test(t)) return "card";
  return "other";
}

// ---------------------------------------------------------------------------
// Analysis (dry run) — the same code decides what commit will do
// ---------------------------------------------------------------------------

export type RowStatus = "new" | "link" | "skip" | "invalid";
export interface RowResult { row: number; status: RowStatus; message: string; data: Record<string, any> }

function pick(row: string[], mapping: Record<string, number | null>) {
  const o: Record<string, string> = {};
  for (const [k, idx] of Object.entries(mapping)) o[k] = idx == null || idx < 0 ? "" : String(row[idx] ?? "").trim();
  return o;
}

export async function analyze(db: Db, kind: ImportKind, rows: string[][], mapping: Record<string, number | null>, branchId: number | null): Promise<RowResult[]> {
  for (const f of IMPORT_KINDS[kind].fields) if (f.required && (mapping[f.key] == null || mapping[f.key]! < 0)) throw new AppError(`Map a column to “${f.label}” (required).`);
  if (kind === "clients_pets") return analyzeClients(db, rows, mapping);
  if (kind === "products_stock") return analyzeProducts(db, rows, mapping);
  if (!branchId) throw new AppError("Choose the branch these sales belong to.");
  return analyzeSales(db, rows, mapping);
}

async function analyzeClients(db: Db, rows: string[][], mapping: Record<string, number | null>): Promise<RowResult[]> {
  const out: RowResult[] = [];
  const mobiles = [...new Set(rows.map((r) => normPhone(pick(r, mapping).mobile)).filter(Boolean))] as string[];
  const existing = await q<{ id: string; code: string; name: string; mobile_norm: string }>(
    "select id, code, name, mobile_norm from vc.clients where merged_into is null and mobile_norm = any($1) order by created_at", [mobiles], db);
  const byMobile = new Map<string, { id: string; code: string; name: string }>();
  for (const c of existing) if (!byMobile.has(c.mobile_norm)) byMobile.set(c.mobile_norm, c);
  const petRows = existing.length ? await q<{ client_id: string; name: string }>("select client_id, lower(trim(name)) as name from vc.pets where client_id = any($1)", [existing.map((c) => c.id)], db) : [];
  const petsOf = new Set(petRows.map((p) => `${p.client_id}|${p.name}`));
  const ids = existing.map((c) => c.id);
  const vaccsOf = new Set(ids.length ? (await q<{ k: string }>(
    "select v.client_id || '|' || lower(trim(p.name)) || '|' || lower(v.vaccine_name) || '|' || v.administered_on as k from vc.vaccinations v join vc.pets p on p.id = v.pet_id where v.client_id = any($1)", [ids], db)).map((r) => r.k) : []);
  const remindersOf = new Set(ids.length ? (await q<{ k: string }>(
    "select r.client_id || '|' || lower(trim(p.name)) || '|' || r.due_date as k from vc.reminders r join vc.pets p on p.id = r.pet_id where r.client_id = any($1) and r.reminder_type = 'vaccination' and r.status = 'open'", [ids], db)).map((r) => r.k) : []);
  const seenInFile = new Map<string, number>();        // mobile -> first row number
  const petsInFile = new Set<string>();
  const vaccSeen = new Set<string>();

  rows.forEach((r, i) => {
    const v = pick(r, mapping);
    const rowNo = i + 2;
    const errs: string[] = [];
    const mobile = normPhone(v.mobile);
    if (!v.client_name) errs.push("owner name missing");
    if (!mobile || mobile.length !== 10) errs.push(`mobile “${v.mobile}” is not a 10-digit number`);
    const dates: Record<string, string | null> = {};
    for (const k of ["dob", "registered_on", "vaccination_date", "next_due_date"]) {
      const d = parseDate(v[k] ?? "");
      if (d === "invalid") errs.push(`${k.replace(/_/g, " ")} “${v[k]}” is not a valid date (use DD/MM/YYYY)`);
      else dates[k] = d;
    }
    const nums: Record<string, number | null> = {};
    for (const k of ["weight_kg", "age_years"]) {
      const n = parseNum(v[k] ?? "");
      if (n === "invalid" || (typeof n === "number" && n < 0)) errs.push(`${k.replace(/_/g, " ")} “${v[k]}” is not a number`);
      else nums[k] = n;
    }
    if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) errs.push(`email “${v.email}” is not valid`);
    if (v.vaccination_date && !v.vaccine_name) errs.push("vaccination date given without the vaccine name");
    if (dates.vaccination_date && dates.next_due_date && dates.next_due_date <= dates.vaccination_date) errs.push("next due date must be after the vaccination date");
    if (errs.length) return out.push({ row: rowNo, status: "invalid", message: errs.join("; "), data: v });

    const ex = byMobile.get(mobile!);
    const inFile = seenInFile.get(mobile!);
    if (!ex && inFile == null) seenInFile.set(mobile!, rowNo);
    const petKey = v.pet_name ? `${mobile}|${v.pet_name.toLowerCase()}` : "";
    const petExists = !!(v.pet_name && ex && petsOf.has(`${ex.id}|${v.pet_name.toLowerCase().trim()}`));
    const petDupInFile = !!(petKey && petsInFile.has(petKey));
    if (petKey) petsInFile.add(petKey);
    const vaccKey = `${petKey}|${v.vaccine_name.toLowerCase()}|${dates.vaccination_date}`;
    const exPet = ex && v.pet_name ? `${ex.id}|${v.pet_name.toLowerCase().trim()}` : null;
    const vaccOnFile = !!(exPet && vaccsOf.has(`${exPet}|${v.vaccine_name.toLowerCase()}|${dates.vaccination_date}`));
    const vacc = !!(v.pet_name && v.vaccine_name && dates.vaccination_date && !vaccSeen.has(vaccKey) && !vaccOnFile);
    if (vacc) vaccSeen.add(vaccKey);
    const due = !!(v.pet_name && dates.next_due_date && !(exPet && remindersOf.has(`${exPet}|${dates.next_due_date}`)) && (vacc || !dates.vaccination_date));

    const parts: string[] = [];
    parts.push(ex ? `existing client ${ex.code} (${ex.name}) — kept as is` : inFile != null ? `same client as row ${inFile}` : "new client");
    if (v.pet_name) parts.push(petExists ? `pet “${v.pet_name}” already exists — not changed` : petDupInFile ? `pet “${v.pet_name}” repeated in file` : `new pet “${v.pet_name}”`);
    if (vacc) parts.push(`vaccination ${v.vaccine_name} on ${dates.vaccination_date}`);
    if (due) parts.push(`reminder due ${dates.next_due_date}`);
    const addsSomething = !ex || (v.pet_name && !petExists && !petDupInFile) || vacc || due;
    out.push({
      row: rowNo,
      status: !addsSomething ? "skip" : ex || inFile != null ? "link" : "new",
      message: parts.join(" · "),
      data: { ...v, mobile_norm: mobile, ...dates, ...nums, existing_client_id: ex?.id ?? null },
    });
  });
  return out;
}

async function analyzeProducts(db: Db, rows: string[][], mapping: Record<string, number | null>): Promise<RowResult[]> {
  const cats = await q<{ id: number; name: string; batch_tracked: boolean }>("select id, name, batch_tracked from vc.product_categories", [], db);
  const prods = await q<{ id: number; code: string; name: string; category_id: number }>("select id, code, lower(name) as name, category_id from vc.products", [], db);
  const findCat = (s: string) => {
    const t = norm(s);
    if (!t) return null;
    return cats.find((c) => norm(c.name) === t) ?? cats.find((c) => norm(c.name).startsWith(t) || t.startsWith(norm(c.name)))
      ?? cats.find((c) => norm(c.name).includes(t) || (t.length > 4 && t.includes(norm(c.name).slice(0, 6)))) ?? null;
  };
  const seen = new Set<string>();
  return rows.map((r, i) => {
    const v = pick(r, mapping);
    const rowNo = i + 2;
    const errs: string[] = [];
    if (!v.product_name) errs.push("product name missing");
    const cat = findCat(v.category);
    if (!cat) errs.push(`category “${v.category}” does not match any of: ${cats.map((c) => c.name).join(", ")}`);
    const nums: Record<string, number | null> = {};
    for (const k of ["purchase_price", "selling_price", "min_stock", "qty"]) {
      const n = parseNum(v[k] ?? "");
      if (n === "invalid" || (typeof n === "number" && n < 0)) errs.push(`${k.replace(/_/g, " ")} “${v[k]}” must be a positive number`);
      else nums[k] = n;
    }
    const exp = parseDate(v.expiry_date ?? "");
    if (exp === "invalid") errs.push(`expiry “${v.expiry_date}” is not a valid date`);
    if (cat?.batch_tracked && (nums.qty ?? 0) > 0 && (!v.batch_no || !exp)) errs.push(`${cat.name} are batch-tracked: batch no and expiry are required for stock`);
    if (errs.length) return { row: rowNo, status: "invalid" as RowStatus, message: errs.join("; "), data: v };
    const key = `${v.product_name.toLowerCase()}|${cat!.id}`;
    const ex = prods.find((p) => p.name === v.product_name.toLowerCase().trim() && p.category_id === cat!.id);
    const dupInFile = seen.has(key);
    seen.add(key);
    const qty = nums.qty ?? 0;
    const parts = [ex ? `existing product ${ex.code} — details kept` : dupInFile ? "product repeated in file (adds another batch)" : `new product in ${cat!.name}`];
    if (qty > 0) parts.push(`+${qty} stock${v.batch_no ? ` batch ${v.batch_no}` : ""}${exp ? ` exp ${exp}` : ""}`);
    if (exp && exp < new Date().toISOString().slice(0, 10)) parts.push("WARNING: already expired");
    const status: RowStatus = ex || dupInFile ? (qty > 0 ? "link" : "skip") : "new";
    return { row: rowNo, status, message: parts.join(" · "), data: { ...v, ...nums, expiry_date: exp, category_id: cat!.id, existing_product_id: ex?.id ?? null } };
  });
}

async function analyzeSales(db: Db, rows: string[][], mapping: Record<string, number | null>): Promise<RowResult[]> {
  const out: RowResult[] = [];
  const nos = [...new Set(rows.map((r) => pick(r, mapping).invoice_no).filter(Boolean))];
  const existing = new Set((await q<{ invoice_no: string }>("select invoice_no from vc.invoices where invoice_no = any($1)", [nos.map((n) => `IMP-${n}`)], db)).map((r) => r.invoice_no));
  const mobiles = [...new Set(rows.map((r) => normPhone(pick(r, mapping).mobile)).filter(Boolean))] as string[];
  const clients = await q<{ id: string; code: string; mobile_norm: string }>("select id, code, mobile_norm from vc.clients where merged_into is null and mobile_norm = any($1) order by created_at", [mobiles], db);
  const firstRowOf = new Map<string, number>();
  const dateOf = new Map<string, string>();
  rows.forEach((r, i) => {
    const v = pick(r, mapping);
    const rowNo = i + 2;
    const errs: string[] = [];
    if (!v.invoice_no) errs.push("bill number missing");
    const d = parseDate(v.invoice_date);
    if (!d || d === "invalid") errs.push(`date “${v.invoice_date}” is not valid`);
    if (!v.item) errs.push("item missing");
    const amount = parseNum(v.amount), qty = parseNum(v.qty || "1"), paid = parseNum(v.paid_amount ?? "");
    if (amount == null || amount === "invalid" || amount < 0) errs.push(`amount “${v.amount}” is not valid`);
    if (qty === "invalid" || qty == null || qty <= 0) errs.push(`qty “${v.qty}” is not valid`);
    if (paid === "invalid") errs.push(`paid amount “${v.paid_amount}” is not valid`);
    if (v.mobile && normPhone(v.mobile)?.length !== 10) errs.push(`mobile “${v.mobile}” is not a 10-digit number`);
    if (d && d !== "invalid" && v.invoice_no && dateOf.has(v.invoice_no) && dateOf.get(v.invoice_no) !== d) errs.push(`bill ${v.invoice_no} has different dates on different rows`);
    if (errs.length) return out.push({ row: rowNo, status: "invalid", message: errs.join("; "), data: v });
    dateOf.set(v.invoice_no, d as string);
    if (existing.has(`IMP-${v.invoice_no}`)) return out.push({ row: rowNo, status: "skip", message: `bill IMP-${v.invoice_no} was already imported`, data: v });
    const mob = normPhone(v.mobile);
    const cl = mob ? clients.find((c) => c.mobile_norm === mob) : null;
    const first = firstRowOf.get(v.invoice_no);
    if (first == null) firstRowOf.set(v.invoice_no, rowNo);
    out.push({
      row: rowNo, status: first == null ? "new" : "link",
      message: `${first == null ? `bill IMP-${v.invoice_no}` : `line of bill from row ${first}`} · ${v.item} ₹${amount}` + (cl ? ` · client ${cl.code}` : mob && v.client_name ? " · new client" : v.client_name ? " · walk-in" : ""),
      data: { ...v, invoice_date: d, amount, qty, paid_amount: paid, mobile_norm: mob, existing_client_id: cl?.id ?? null },
    });
  });
  // A bill is only imported if every one of its lines is valid.
  const badBills = new Set(out.filter((r) => r.status === "invalid" && r.data.invoice_no).map((r) => r.data.invoice_no));
  for (const r of out) if (r.status !== "invalid" && r.status !== "skip" && badBills.has(r.data.invoice_no)) { r.status = "invalid"; r.message = `another line of bill ${r.data.invoice_no} is invalid, so the whole bill is held back`; }
  return out;
}

export function summarize(res: RowResult[]) {
  const s = { total: res.length, new: 0, link: 0, skip: 0, invalid: 0 };
  for (const r of res) s[r.status]++;
  return s;
}

// ---------------------------------------------------------------------------
// Commit
// ---------------------------------------------------------------------------

export async function commitImport(db: Db, actor: Actor, batchId: string) {
  assertPerm(actor, "import");
  const b = await one<any>("select * from vc.import_batches where id = $1 for update", [batchId], db);
  if (!b) throw new AppError("Import not found.");
  if (b.status === "committed") throw new AppError("This file was already imported.");
  if (b.status === "discarded") throw new AppError("This import was discarded.");
  if (!b.mapping) throw new AppError("Map the columns and preview first.");
  const res = await analyze(db, b.kind, b.rows, b.mapping, b.branch_id);
  const todo = res.filter((r) => r.status === "new" || r.status === "link");
  const done = { clients: 0, pets: 0, vaccinations: 0, reminders: 0, products: 0, stock_rows: 0, invoices: 0, lines: 0, suppliers: 0 };
  const failed: { row: number; error: string }[] = [];
  const source = `Imported from ${b.filename}`;

  const step = async (row: number, fn: () => Promise<void>) => {
    await q("savepoint imp_row", [], db);
    try {
      await fn();
      await q("release savepoint imp_row", [], db);
    } catch (e) {
      await q("rollback to savepoint imp_row", [], db);
      failed.push({ row, error: (e as Error).message });
    }
  };

  if (b.kind === "clients_pets") {
    const clientByMobile = new Map<string, string>();
    const petByKey = new Map<string, string>();
    for (const r of todo) {
      const d = r.data;
      await step(r.row, async () => {
        let clientId = d.existing_client_id ?? clientByMobile.get(d.mobile_norm) ?? null;
        if (!clientId) {
          const c = await createClient(db, actor, {
            name: d.client_name, mobile: d.mobile, whatsapp: d.whatsapp || null, altPhone: d.alt_phone || null, email: d.email || null,
            address: d.address || null, preferredBranchId: b.branch_id, notes: [d.client_notes, source].filter(Boolean).join("\n"), consentReminders: true, consentMarketing: false,
          }, true);
          clientId = c.id;
          await q("update vc.clients set legacy_code = $2, registered_on = coalesce($3::date, registered_on) where id = $1", [c.id, d.legacy_client_code || null, d.registered_on], db);
          done.clients++;
        }
        clientByMobile.set(d.mobile_norm, clientId);
        if (!d.pet_name) return;
        const key = `${clientId}|${d.pet_name.toLowerCase().trim()}`;
        let petId = petByKey.get(key) ?? (await one<{ id: string }>("select id from vc.pets where client_id = $1 and lower(trim(name)) = lower(trim($2))", [clientId, d.pet_name], db))?.id ?? null;
        if (!petId) {
          const p = await createPet(db, actor, {
            clientId, name: d.pet_name, species: species(d.species ?? ""), breed: d.breed || null, gender: gender(d.gender ?? ""), dob: d.dob, dobEstimated: false,
            ageYears: d.dob ? null : d.age_years, colour: d.colour || null, weightKg: d.weight_kg, microchip: d.microchip || null, sterilized: yesNo(d.sterilized ?? ""),
            allergies: d.allergies || null, conditions: d.conditions || null, medicalNotes: [d.pet_notes, source].filter(Boolean).join("\n"),
          });
          petId = p.id;
          if (d.legacy_pet_code) await q("update vc.pets set legacy_code = $2 where id = $1", [p.id, d.legacy_pet_code], db);
          done.pets++;
        }
        petByKey.set(key, petId);
        const vaccine = d.vaccine_name ? await one<{ id: number; name: string }>("select id, name from vc.vaccines where lower(name) = lower($1)", [d.vaccine_name], db) : null;
        if (d.vaccine_name && d.vaccination_date) {
          const dup = await one("select 1 from vc.vaccinations where pet_id = $1 and lower(vaccine_name) = lower($2) and administered_on = $3", [petId, d.vaccine_name, d.vaccination_date], db);
          if (!dup) {
            await recordVaccination(db, actor, {
              petId, vaccineId: vaccine?.id ?? null, vaccineName: vaccine?.name ?? d.vaccine_name, manufacturer: null, batchId: null, batchNo: null, expiryDate: null,
              administeredOn: d.vaccination_date, administeredById: null, nextDueDate: d.next_due_date, branchId: b.branch_id, notes: source, historical: true,
            });
            done.vaccinations++;
            if (d.next_due_date) done.reminders++;
          }
        } else if (d.next_due_date) {
          const name = vaccine?.name ?? d.vaccine_name ?? "Vaccination";
          const open = await one("select 1 from vc.reminders where pet_id = $1 and reminder_type = 'vaccination' and status = 'open' and due_date = $2", [petId, d.next_due_date], db);
          if (!open) {
            await syncReminderFromRecord(db, actor, {
              petId, clientId, branchId: b.branch_id, type: "vaccination", itemKey: vaccine ? `vaccine:${vaccine.id}` : `vaccine:${name.toLowerCase()}`,
              title: `${name} vaccination`, dueDate: d.next_due_date, sourceTable: "import_batches", sourceId: b.id,
            });
            done.reminders++;
          }
        }
      });
    }
  } else if (b.kind === "products_stock") {
    const productByKey = new Map<string, number>();
    const supplierByName = new Map<string, number>();
    const branchId = b.branch_id ?? actor.branchIds[0];
    for (const r of todo) {
      const d = r.data;
      await step(r.row, async () => {
        let supplierId: number | null = null;
        if (d.supplier) {
          const k = d.supplier.toLowerCase();
          supplierId = supplierByName.get(k) ?? (await one<{ id: number }>("select id from vc.suppliers where lower(name) = $1", [k], db))?.id ?? null;
          if (!supplierId) {
            supplierId = (await one<{ id: number }>("insert into vc.suppliers (name, notes) values ($1,$2) returning id", [d.supplier, source], db))!.id;
            done.suppliers++;
          }
          supplierByName.set(k, supplierId);
        }
        const key = `${d.product_name.toLowerCase().trim()}|${d.category_id}`;
        let pid = d.existing_product_id ?? productByKey.get(key) ?? null;
        if (!pid) {
          pid = (await one<{ id: number }>(
            `insert into vc.products (name, category_id, manufacturer, supplier_id, unit, purchase_price, selling_price, min_stock, barcode)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
            [d.product_name.trim(), d.category_id, d.manufacturer || null, supplierId, d.unit || "pcs", d.purchase_price ?? 0, d.selling_price ?? 0, d.min_stock ?? 0, d.barcode || null], db))!.id;
          await audit(db, actor, "create", "product", pid, { name: d.product_name, source });
          done.products++;
        }
        productByKey.set(key, pid);
        if ((d.qty ?? 0) > 0) {
          await addStock(db, { productId: pid, branchId, qty: d.qty, batchNo: d.batch_no || null, expiryDate: d.expiry_date, unitCost: d.purchase_price, supplierId,
            movementType: "import", refTable: "import_batches", refId: b.id, actor, notes: source });
          done.stock_rows++;
        }
      });
    }
  } else {
    const bills = new Map<string, RowResult[]>();
    for (const r of todo) bills.set(r.data.invoice_no, [...(bills.get(r.data.invoice_no) ?? []), r]);
    const clientByMobile = new Map<string, string>();
    for (const [no, lines] of bills) {
      await step(lines[0].row, async () => {
        const h = lines[0].data;
        let clientId: string | null = h.existing_client_id ?? (h.mobile_norm ? clientByMobile.get(h.mobile_norm) : null) ?? null;
        if (!clientId && h.mobile_norm && h.client_name) {
          const c = await createClient(db, actor, { name: h.client_name, mobile: h.mobile, whatsapp: null, altPhone: null, email: null, address: null,
            preferredBranchId: b.branch_id, notes: source, consentReminders: true, consentMarketing: false }, true);
          clientId = c.id;
          done.clients++;
        }
        if (clientId && h.mobile_norm) clientByMobile.set(h.mobile_norm, clientId);
        const petId = clientId && h.pet_name ? (await one<{ id: string }>("select id from vc.pets where client_id = $1 and lower(trim(name)) = lower(trim($2))", [clientId, h.pet_name], db))?.id ?? null : null;
        const total = round2(lines.reduce((s, l) => s + l.data.amount, 0));
        const paidRaw = lines.map((l) => l.data.paid_amount).find((x) => typeof x === "number");
        const paid = Math.min(total, round2(typeof paidRaw === "number" ? paidRaw : total));
        const balance = round2(total - paid);
        const inv = (await one<{ id: string }>(
          `insert into vc.invoices (invoice_no, branch_id, client_id, pet_id, walk_in_name, invoice_at, invoice_date, subtotal, total, paid, balance, payment_status, source, notes, created_by)
           values ($1,$2,$3,$4,$5,($6::date + time '12:00') at time zone 'Asia/Kolkata',$6,$7,$7,$8,$9,$10,'import',$11,$12) returning id`,
          [`IMP-${no}`, b.branch_id, clientId, petId, clientId ? null : h.client_name || "Walk-in (imported)", h.invoice_date, total, paid, balance,
           balance <= 0 ? "paid" : paid > 0 ? "partial" : "unpaid", `${source} (original bill ${no}). Stock not adjusted.`, actor.id], db))!;
        let n = 0;
        for (const l of lines) {
          const d = l.data;
          await q(
            `insert into vc.invoice_items (invoice_id, line_no, item_type, category_name, description, pet_id, qty, unit_price, line_total, clinical_status)
             values ($1,$2,'service',$3,$4,$5,$6,$7,$8,'not_applicable')`,
            [inv.id, ++n, d.category || "Imported sales", d.item, petId, d.qty, round2(d.amount / d.qty), d.amount], db);
          done.lines++;
        }
        if (paid > 0) {
          await q("insert into vc.payments (invoice_id, branch_id, mode, amount, paid_at, paid_date, reference, received_by) values ($1,$2,$3,$4,($5::date + time '12:00') at time zone 'Asia/Kolkata',$5,$6,$7)",
            [inv.id, b.branch_id, payMode(h.payment_mode ?? ""), paid, h.invoice_date, "Imported", actor.id], db);
        }
        done.invoices++;
      });
    }
  }

  const summary = { ...summarize(res), done, failed };
  await q("update vc.import_batches set status = 'committed', committed_at = now(), summary = $2 where id = $1", [b.id, JSON.stringify(summary)], db);
  await audit(db, actor, "import", "import_batch", b.id, { kind: b.kind, file: b.filename, done, failed: failed.length }, b.branch_id);
  return summary;
}
