import bcrypt from "bcryptjs";
import { one, type Db } from "../db";
import { can, type Permission } from "@/lib/permissions";
import { AppError, type Actor } from "./common";

/**
 * Verify an authorizing admin's credentials (used for cancellations, refunds
 * and expired-stock overrides by non-admin staff). Returns the admin's id.
 */
export async function verifyAuthorizer(email: string, password: string, db?: Db): Promise<string> {
  const u = await one<{ id: string; password_hash: string; role: string }>(
    "select id, password_hash, role from vc.users where lower(email) = lower($1) and active",
    [String(email ?? "").trim()],
    db
  );
  if (!u || u.role !== "admin" || !(await bcrypt.compare(String(password ?? ""), u.password_hash))) {
    throw new AppError("Authorization failed: an active Admin's email and password are required.", "auth");
  }
  return u.id;
}

export interface Authorization {
  email?: string | null;
  password?: string | null;
  reason?: string | null;
}

/**
 * Returns the id of the person authorizing a sensitive action: the actor
 * themselves if their role has the permission, otherwise an admin whose
 * credentials were supplied.
 */
export async function authorize(db: Db, actor: Actor, perm: Permission, auth: Authorization | null | undefined, what: string): Promise<string> {
  if (!auth?.reason?.trim()) throw new AppError(`A reason is required to ${what}.`);
  if (can(actor.role, perm) && actor.role === "admin") return actor.id;
  if (perm === "inventory.override_expiry" && can(actor.role, perm)) return actor.id;
  if (!auth.email || !auth.password) throw new AppError(`Admin authorization (email + password) is required to ${what}.`, "auth");
  return verifyAuthorizer(auth.email, auth.password, db);
}
