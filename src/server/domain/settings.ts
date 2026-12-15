import bcrypt from "bcryptjs";
import { q, one, type Db } from "../db";
import { audit } from "../audit";
import { AppError, assertPerm, str, type Actor } from "./common";
import { passwordProblem } from "./users";
import type { Role } from "@/lib/permissions";

export async function saveSetting(db: Db, actor: Actor, key: string, patch: Record<string, unknown>) {
  assertPerm(actor, "settings");
  if (!["clinic", "billing", "messaging"].includes(key)) throw new AppError("Unknown setting.");
  const before = (await one<{ value: any }>("select value from vc.settings where key = $1", [key], db))?.value ?? {};
  const value = { ...before, ...patch };
  await q(
    `insert into vc.settings (key, value, updated_at, updated_by) values ($1,$2,now(),$3)
     on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`,
    [key, JSON.stringify(value), actor.id],
    db
  );
  await audit(db, actor, "update", "setting", key, { before, after: value });
}

export async function saveBranch(db: Db, actor: Actor, id: number | null, b: { code?: string | null; name: string; address?: string | null; phone?: string | null; email?: string | null; active?: boolean }) {
  assertPerm(actor, "settings");
  if (!b.name?.trim()) throw new AppError("Branch name is required.");
  if (id) {
    if (b.active === false) {
      const others = await one<{ n: number }>("select count(*)::int n from vc.branches where active and id <> $1", [id], db);
      if (!others?.n) throw new AppError("At least one branch must stay active.");
    }
    await q("update vc.branches set name=$1, address=$2, phone=$3, email=$4, active=$5 where id=$6", [b.name.trim(), str(b.address), str(b.phone), str(b.email), b.active ?? true, id], db);
    await audit(db, actor, "update", "branch", id, b);
    return id;
  }
  const code = (b.code ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2,4}$/.test(code)) throw new AppError("Branch code must be 2–4 letters (used in invoice numbers, e.g. SN).");
  const r = (await one<{ id: number }>("insert into vc.branches (code, name, address, phone, email) values ($1,$2,$3,$4,$5) returning id", [code, b.name.trim(), str(b.address), str(b.phone), str(b.email)], db))!;
  await audit(db, actor, "create", "branch", r.id, b);
  return r.id;
}

export async function updateUser(db: Db, actor: Actor, id: string, u: { name: string; role: Role; phone?: string | null; active: boolean; branchIds: number[] }) {
  assertPerm(actor, "users");
  if (!u.name?.trim()) throw new AppError("Name required.");
  if (!["admin", "reception", "doctor", "inventory", "staff"].includes(u.role)) throw new AppError("Invalid role.");
  const before = await one<any>("select id, name, role, active from vc.users where id = $1", [id], db);
  if (!before) throw new AppError("User not found.");
  if (id === actor.id && (u.role !== "admin" || !u.active)) throw new AppError("You cannot remove your own admin access or deactivate yourself.");
  if (before.role === "admin" && (u.role !== "admin" || !u.active)) {
    const admins = await one<{ n: number }>("select count(*)::int n from vc.users where role = 'admin' and active and id <> $1", [id], db);
    if (!admins?.n) throw new AppError("There must always be at least one active administrator.");
  }
  if (u.role !== "admin" && !u.branchIds.length) throw new AppError("Give the user access to at least one branch.");
  await q("update vc.users set name=$1, role=$2, phone=$3, active=$4, updated_at=now() where id=$5", [u.name.trim(), u.role, str(u.phone), u.active, id], db);
  await q("delete from vc.user_branches where user_id = $1", [id], db);
  for (const b of u.branchIds) await q("insert into vc.user_branches (user_id, branch_id) values ($1,$2)", [id, b], db);
  if (!u.active) await q("delete from vc.sessions where user_id = $1", [id], db);
  await audit(db, actor, "update", "user", id, { before, after: u });
}

export async function resetPassword(db: Db, actor: Actor, id: string, password: string) {
  assertPerm(actor, "users");
  const pp = passwordProblem(password);
  if (pp) throw new AppError(pp);
  const r = await one("update vc.users set password_hash=$1, must_change_password=true, failed_logins=0, locked_until=null, updated_at=now() where id=$2 returning id", [await bcrypt.hash(password, 11), id], db);
  if (!r) throw new AppError("User not found.");
  await q("delete from vc.sessions where user_id = $1", [id], db);
  await audit(db, actor, "reset_password", "user", id, null);
}

export async function unlockUser(db: Db, actor: Actor, id: string) {
  assertPerm(actor, "users");
  await q("update vc.users set failed_logins=0, locked_until=null where id=$1", [id], db);
  await audit(db, actor, "unlock", "user", id, null);
}

const KINDS = ["consultation", "grooming", "pet_shop", "medicine", "vaccination", "ultrasound", "surgery", "home_visit", "deworming", "tick_flea", "other"];
const ACTIONS = ["none", "consultation", "vaccination", "deworming", "tick_flea", "grooming", "surgery"];

export async function saveServiceCategory(db: Db, actor: Actor, id: number | null, c: { name: string; kind: string; doctorId?: string | null; sort?: number | null; active?: boolean }) {
  assertPerm(actor, "settings");
  if (!c.name?.trim()) throw new AppError("Category name is required.");
  if (!KINDS.includes(c.kind)) throw new AppError("Choose a category type.");
  const dup = await one("select 1 from vc.service_categories where lower(name) = lower($1) and ($2::int is null or id <> $2)", [c.name.trim(), id], db);
  if (dup) throw new AppError("A billing category with this name already exists.");
  if (id) {
    await q("update vc.service_categories set name=$1, kind=$2, doctor_id=$3, sort=coalesce($4, sort), active=$5 where id=$6", [c.name.trim(), c.kind, c.doctorId || null, c.sort ?? null, c.active ?? true, id], db);
    await audit(db, actor, "update", "service_category", id, c);
    return id;
  }
  const r = (await one<{ id: number }>("insert into vc.service_categories (name, kind, doctor_id, sort) values ($1,$2,$3,coalesce($4,(select coalesce(max(sort),0)+1 from vc.service_categories))) returning id",
    [c.name.trim(), c.kind, c.doctorId || null, c.sort ?? null], db))!;
  await audit(db, actor, "create", "service_category", r.id, c);
  return r.id;
}

export async function saveService(db: Db, actor: Actor, id: number | null, s: { categoryId: number; name: string; price: number; clinicalAction: string; vaccineId?: number | null; productId?: number | null; active?: boolean }) {
  assertPerm(actor, "settings");
  if (!s.name?.trim()) throw new AppError("Service name is required.");
  if (!s.categoryId) throw new AppError("Choose a billing category.");
  if (!(s.price >= 0)) throw new AppError("Price cannot be negative.");
  if (!ACTIONS.includes(s.clinicalAction)) throw new AppError("Invalid clinical action.");
  if (s.clinicalAction !== "vaccination" && s.vaccineId) s.vaccineId = null;
  const vals = [s.categoryId, s.name.trim(), s.price, s.clinicalAction, s.vaccineId ?? null, s.productId ?? null, s.active ?? true];
  if (id) {
    const before = await one("select * from vc.services where id = $1", [id], db);
    await q("update vc.services set category_id=$1, name=$2, price=$3, clinical_action=$4, vaccine_id=$5, product_id=$6, active=$7 where id=$8", [...vals, id], db);
    await audit(db, actor, "update", "service", id, { before, after: s });
    return id;
  }
  const r = (await one<{ id: number }>("insert into vc.services (category_id, name, price, clinical_action, vaccine_id, product_id, active) values ($1,$2,$3,$4,$5,$6,$7) returning id", vals, db))!;
  await audit(db, actor, "create", "service", r.id, s);
  return r.id;
}

export async function saveVaccine(db: Db, actor: Actor, id: number | null, v: { name: string; species: string[]; diseases?: string | null; manufacturer?: string | null; productId?: number | null; notes?: string | null; active?: boolean }) {
  assertPerm(actor, "clinical.config");
  if (!v.name?.trim()) throw new AppError("Vaccine name is required.");
  if (!v.species.length) throw new AppError("Choose at least one species.");
  const vals = [v.name.trim(), v.species, str(v.diseases), str(v.manufacturer), v.productId ?? null, str(v.notes), v.active ?? true];
  if (id) {
    await q("update vc.vaccines set name=$1, species=$2, diseases=$3, default_manufacturer=$4, product_id=$5, notes=$6, active=$7 where id=$8", [...vals, id], db);
    await audit(db, actor, "update", "vaccine", id, v);
    return id;
  }
  if (await one("select 1 from vc.vaccines where lower(name) = lower($1)", [v.name.trim()], db)) throw new AppError("This vaccine already exists.");
  const r = (await one<{ id: number }>("insert into vc.vaccines (name, species, diseases, default_manufacturer, product_id, notes, active) values ($1,$2,$3,$4,$5,$6,$7) returning id", vals, db))!;
  await audit(db, actor, "create", "vaccine", r.id, v);
  return r.id;
}

export async function saveProtocol(db: Db, actor: Actor, id: number | null, p: { vaccineId: number; species: string; stepLabel: string; minAgeWeeks?: number | null; nextDueAfterDays?: number | null; notes?: string | null; sort?: number | null; active?: boolean }) {
  assertPerm(actor, "clinical.config");
  if (!p.vaccineId) throw new AppError("Choose a vaccine.");
  if (!p.species?.trim() || !p.stepLabel?.trim()) throw new AppError("Species and step name are required.");
  if (p.nextDueAfterDays != null && p.nextDueAfterDays <= 0) throw new AppError("Next-due interval must be a positive number of days.");
  const vals = [p.vaccineId, p.species.trim(), p.stepLabel.trim(), p.minAgeWeeks ?? null, p.nextDueAfterDays ?? null, str(p.notes), p.sort ?? 0, p.active ?? true];
  if (id) {
    await q("update vc.vaccine_protocols set vaccine_id=$1, species=$2, step_label=$3, min_age_weeks=$4, next_due_after_days=$5, notes=$6, sort=$7, active=$8 where id=$9", [...vals, id], db);
    await audit(db, actor, "update", "vaccine_protocol", id, p);
    return id;
  }
  const r = (await one<{ id: number }>("insert into vc.vaccine_protocols (vaccine_id, species, step_label, min_age_weeks, next_due_after_days, notes, sort, active) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id", vals, db))!;
  await audit(db, actor, "create", "vaccine_protocol", r.id, p);
  return r.id;
}

export async function savePreset(db: Db, actor: Actor, id: number | null, p: { kind: string; label: string; days: number; sort?: number | null; active?: boolean }) {
  assertPerm(actor, "clinical.config");
  if (!["deworming", "tick_flea", "grooming", "follow_up"].includes(p.kind)) throw new AppError("Invalid preset type.");
  if (!p.label?.trim()) throw new AppError("Label is required.");
  if (!(p.days > 0)) throw new AppError("Days must be greater than zero.");
  const vals = [p.kind, p.label.trim(), Math.round(p.days), p.sort ?? 0, p.active ?? true];
  if (id) {
    await q("update vc.interval_presets set kind=$1, label=$2, days=$3, sort=$4, active=$5 where id=$6", [...vals, id], db);
    await audit(db, actor, "update", "interval_preset", id, p);
    return id;
  }
  const r = (await one<{ id: number }>("insert into vc.interval_presets (kind, label, days, sort, active) values ($1,$2,$3,$4,$5) returning id", vals, db))!;
  await audit(db, actor, "create", "interval_preset", r.id, p);
  return r.id;
}
