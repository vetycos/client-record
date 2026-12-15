import { q, one, type Db } from "../db";
import { audit } from "../audit";
import { AppError, assertPerm, isDate, type Actor } from "./common";
import { normPhone } from "@/lib/format";

export interface ClientInput {
  name: string;
  mobile: string | null;
  whatsapp: string | null;
  altPhone: string | null;
  email: string | null;
  address: string | null;
  preferredBranchId: number | null;
  notes: string | null;
  consentReminders: boolean;
  consentMarketing: boolean;
}

function validateClient(c: ClientInput) {
  if (!c.name?.trim()) throw new AppError("Client name is required.");
  if (!c.mobile?.trim()) throw new AppError("Mobile number is required.");
  const m = normPhone(c.mobile);
  if (!m || m.length !== 10) throw new AppError("Mobile number must have 10 digits.");
  for (const [label, v] of [["WhatsApp", c.whatsapp], ["Alternate", c.altPhone]] as const) {
    if (v && (normPhone(v)?.length ?? 0) < 10) throw new AppError(`${label} number must have 10 digits.`);
  }
  if (c.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email)) throw new AppError("Email address is not valid.");
}

export async function findDuplicateClients(db: Db | undefined, mobile: string | null, excludeId?: string | null) {
  const m = normPhone(mobile);
  if (!m) return [];
  return q<{ id: string; code: string; name: string; mobile: string; pets: string }>(
    `select c.id, c.code, c.name, c.mobile, coalesce(string_agg(p.name, ', '), '') as pets
       from vc.clients c left join vc.pets p on p.client_id = c.id
      where c.merged_into is null and (c.mobile_norm = $1 or right(regexp_replace(coalesce(c.whatsapp,'') || ' ' , '\\D', '', 'g'), 10) = $1
            or right(regexp_replace(coalesce(c.alt_phone,''), '\\D', '', 'g'), 10) = $1)
        and ($2::uuid is null or c.id <> $2)
      group by c.id order by c.created_at`,
    [m, excludeId ?? null],
    db
  );
}

/**
 * Create a client. If another client already has this mobile number the
 * call fails with code "duplicate" unless confirmDuplicate is set, so staff
 * must consciously confirm it is a different person (e.g. family members
 * sharing a phone).
 */
export async function createClient(db: Db, actor: Actor, c: ClientInput, confirmDuplicate = false) {
  assertPerm(actor, "clients.edit");
  validateClient(c);
  const dups = await findDuplicateClients(db, c.mobile);
  if (dups.length && !confirmDuplicate) {
    throw new AppError(
      `A client with this mobile already exists: ${dups.map((d) => `${d.name} (${d.code}${d.pets ? ", pets: " + d.pets : ""})`).join("; ")}. Open the existing record instead, or confirm this is a different person.`,
      "duplicate"
    );
  }
  const r = (await one<{ id: string; code: string }>(
    `insert into vc.clients (name, mobile, mobile_norm, whatsapp, alt_phone, email, address, preferred_branch_id, notes,
       consent_reminders, consent_marketing, consent_recorded_at, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now(),$12) returning id, code`,
    [c.name.trim(), c.mobile!.trim(), normPhone(c.mobile), c.whatsapp || c.mobile, c.altPhone, c.email, c.address, c.preferredBranchId, c.notes,
     c.consentReminders, c.consentMarketing, actor.id],
    db
  ))!;
  await audit(db, actor, "create", "client", r.id, { code: r.code, name: c.name, duplicate_confirmed: dups.length > 0 });
  return r;
}

export async function updateClient(db: Db, actor: Actor, id: string, c: ClientInput) {
  assertPerm(actor, "clients.edit");
  validateClient(c);
  const before = await one("select name, mobile, whatsapp, alt_phone, email, address, consent_reminders, consent_marketing from vc.clients where id = $1", [id], db);
  if (!before) throw new AppError("Client not found.");
  await q(
    `update vc.clients set name=$2, mobile=$3, mobile_norm=$4, whatsapp=$5, alt_phone=$6, email=$7, address=$8, preferred_branch_id=$9, notes=$10,
       consent_reminders=$11, consent_marketing=$12,
       consent_recorded_at = case when consent_reminders <> $11 or consent_marketing <> $12 then now() else consent_recorded_at end,
       updated_at = now()
     where id = $1`,
    [id, c.name.trim(), c.mobile!.trim(), normPhone(c.mobile), c.whatsapp, c.altPhone, c.email, c.address, c.preferredBranchId, c.notes,
     c.consentReminders, c.consentMarketing],
    db
  );
  await audit(db, actor, "update", "client", id, { before, after: c });
}

/**
 * Link a duplicate record into the main record after staff verification:
 * pets, invoices, visits, reminders, appointments and documents move to the
 * main client; the duplicate is kept (marked merged) for traceability.
 */
export async function mergeClients(db: Db, actor: Actor, keepId: string, dupId: string) {
  assertPerm(actor, "clients.merge");
  if (keepId === dupId) throw new AppError("Choose two different clients.");
  const [keep, dup] = await Promise.all([
    one<{ code: string; merged_into: string | null }>("select code, merged_into from vc.clients where id = $1 for update", [keepId], db),
    one<{ code: string; merged_into: string | null; notes: string | null }>("select code, merged_into, notes from vc.clients where id = $1 for update", [dupId], db),
  ]);
  if (!keep || !dup) throw new AppError("Client not found.");
  if (keep.merged_into || dup.merged_into) throw new AppError("One of these clients was already merged.");
  // Invoices of branches the user cannot see would otherwise stay behind on the duplicate.
  const invBranches = (await one<{ b: number[] }>("select vc.client_invoice_branches($1) b", [dupId], db))!.b;
  if (invBranches.some((b) => !actor.branchIds.includes(b)))
    throw new AppError("The duplicate client has invoices at a branch you do not have access to. Ask an administrator to merge these records.", "forbidden");
  const moved: Record<string, number> = {};
  for (const t of ["pets", "invoices", "visits", "reminders", "appointments", "documents", "vaccinations", "dewormings", "tick_flea_treatments", "groomings"]) {
    const r = await (db as any).query(`update vc.${t} set client_id = $1 where client_id = $2`, [keepId, dupId]);
    moved[t] = r.rowCount;
  }
  await q(
    "update vc.clients set merged_into = $1, active = false, notes = concat_ws(E'\\n', notes, $3::text), updated_at = now() where id = $2",
    [keepId, dupId, `Merged into ${keep.code} by ${actor.name}`],
    db
  );
  await audit(db, actor, "merge", "client", keepId, { kept: keep.code, merged: dup.code, moved });
  return moved;
}

export interface PetInput {
  clientId: string;
  name: string;
  species: string;
  breed: string | null;
  gender: string | null;
  dob: string | null;
  dobEstimated: boolean;
  ageYears?: number | null;      // alternative to DOB: approximate age
  ageMonths?: number | null;
  colour: string | null;
  weightKg: number | null;
  microchip: string | null;
  sterilized: string;
  allergies: string | null;
  conditions: string | null;
  medicalNotes: string | null;
  active?: boolean;
  deceased?: boolean;
}

async function resolveDob(db: Db, p: PetInput): Promise<{ dob: string | null; estimated: boolean }> {
  if (p.dob) {
    if (!isDate(p.dob)) throw new AppError("Date of birth is invalid.");
    const t = (await one<{ d: string }>("select vc.today()::text as d", [], db))!.d;
    if (p.dob > t) throw new AppError("Date of birth cannot be in the future.");
    return { dob: p.dob, estimated: p.dobEstimated };
  }
  const months = (Number(p.ageYears) || 0) * 12 + (Number(p.ageMonths) || 0);
  if (months > 0) {
    const r = await one<{ d: string }>("select (vc.today() - make_interval(months => $1::int))::date::text as d", [months], db);
    return { dob: r!.d, estimated: true };
  }
  return { dob: null, estimated: false };
}

async function validatePet(db: Db, p: PetInput, excludeId?: string) {
  if (!p.name?.trim()) throw new AppError("Pet name is required.");
  if (!p.species?.trim()) throw new AppError("Species is required.");
  if (p.weightKg != null && (p.weightKg <= 0 || p.weightKg > 200)) throw new AppError("Weight must be between 0 and 200 kg.");
  if (p.microchip) {
    const other = await one<{ code: string; name: string }>(
      "select code, name from vc.pets where microchip = $1 and ($2::uuid is null or id <> $2)",
      [p.microchip.trim(), excludeId ?? null],
      db
    );
    if (other) throw new AppError(`Microchip ${p.microchip} is already registered to ${other.name} (${other.code}).`);
  }
}

/** Create a pet. Blocks an identical pet name under the same client (likely duplicate) unless confirmed. */
export async function createPet(db: Db, actor: Actor, p: PetInput, confirmDuplicate = false) {
  assertPerm(actor, "pets.edit");
  await validatePet(db, p);
  const client = await one<{ merged_into: string | null }>("select merged_into from vc.clients where id = $1", [p.clientId], db);
  if (!client) throw new AppError("Owner not found.");
  if (client.merged_into) throw new AppError("This client was merged into another record.");
  const same = await one<{ code: string }>("select code from vc.pets where client_id = $1 and lower(trim(name)) = lower(trim($2))", [p.clientId, p.name], db);
  if (same && !confirmDuplicate)
    throw new AppError(`This client already has a pet named "${p.name}" (${same.code}). Open the existing profile instead of creating a new one.`, "duplicate");
  const { dob, estimated } = await resolveDob(db, p);
  const r = (await one<{ id: string; code: string }>(
    `insert into vc.pets (client_id, name, species, breed, gender, dob, dob_estimated, colour, weight_kg, microchip, sterilized, allergies, conditions, medical_notes, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id, code`,
    [p.clientId, p.name.trim(), p.species, p.breed, p.gender, dob, estimated, p.colour, p.weightKg, p.microchip?.trim() || null,
     p.sterilized || "Unknown", p.allergies, p.conditions, p.medicalNotes, actor.id],
    db
  ))!;
  await audit(db, actor, "create", "pet", r.id, { code: r.code, name: p.name });
  return r;
}

export async function updatePet(db: Db, actor: Actor, id: string, p: PetInput) {
  assertPerm(actor, "pets.edit");
  await validatePet(db, p, id);
  const before = await one("select * from vc.pets where id = $1", [id], db);
  if (!before) throw new AppError("Pet not found.");
  const { dob, estimated } = await resolveDob(db, p);
  await q(
    `update vc.pets set name=$2, species=$3, breed=$4, gender=$5, dob=$6, dob_estimated=$7, colour=$8, weight_kg=$9, microchip=$10, sterilized=$11,
       allergies=$12, conditions=$13, medical_notes=$14, active=$15, deceased=$16, updated_at=now()
     where id = $1`,
    [id, p.name.trim(), p.species, p.breed, p.gender, dob, estimated, p.colour, p.weightKg, p.microchip?.trim() || null, p.sterilized || "Unknown",
     p.allergies, p.conditions, p.medicalNotes, p.active ?? true, p.deceased ?? false],
    db
  );
  if (p.deceased || p.active === false) {
    await q("update vc.reminders set status = 'cancelled', notes = concat_ws(E'\\n', notes, 'Pet marked inactive/deceased'), updated_at = now() where pet_id = $1 and status = 'open'", [id], db);
  }
  const { photo_doc_id, ...b } = before as any;
  await audit(db, actor, "update", "pet", id, { before: b, after: p });
}
