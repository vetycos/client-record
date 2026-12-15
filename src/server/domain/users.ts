import bcrypt from "bcryptjs";
import { q, one, type Db } from "../db";
import { audit } from "../audit";
import { AppError, type Actor } from "./common";
import type { Role } from "@/lib/permissions";

export function passwordProblem(pw: string): string | null {
  if (!pw || pw.length < 8) return "Password must be at least 8 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Password must contain letters and numbers.";
  return null;
}

export async function createUser(
  db: Db,
  actor: Actor | null,
  u: { email: string; name: string; role: Role; phone?: string | null; password: string; branchIds: number[]; mustChange?: boolean }
) {
  if (!u.email?.includes("@")) throw new AppError("Valid email required.");
  if (!u.name?.trim()) throw new AppError("Name required.");
  if (!["admin", "reception", "doctor", "inventory", "staff"].includes(u.role)) throw new AppError("Invalid role.");
  const pp = passwordProblem(u.password);
  if (pp) throw new AppError(pp);
  if (await one("select 1 from vc.users where lower(email) = lower($1)", [u.email.trim()], db)) throw new AppError("A user with this email already exists.");
  const r = (await one<{ id: string }>(
    "insert into vc.users (email, name, role, phone, password_hash, must_change_password) values ($1,$2,$3,$4,$5,$6) returning id",
    [u.email.trim().toLowerCase(), u.name.trim(), u.role, u.phone ?? null, await bcrypt.hash(u.password, 11), u.mustChange ?? true],
    db
  ))!;
  for (const b of u.branchIds) await q("insert into vc.user_branches (user_id, branch_id) values ($1,$2) on conflict do nothing", [r.id, b], db);
  await audit(db, actor, "create", "user", r.id, { email: u.email, role: u.role, branches: u.branchIds });
  return r.id;
}
