import { one, q, type Db } from "../db";
import type { Role } from "@/lib/permissions";
import { can, type Permission } from "@/lib/permissions";

export interface Actor {
  id: string;
  name: string;
  role: Role;
  branchIds: number[];
}

/** A user-facing validation/business-rule error (safe to show in the UI). */
export class AppError extends Error {
  constructor(message: string, public code = "invalid") {
    super(message);
    this.name = "AppError";
  }
}

export function assertPerm(actor: Actor, perm: Permission) {
  if (!can(actor.role, perm)) throw new AppError(`Your role does not allow this action (${perm}).`, "forbidden");
}

export function assertBranch(actor: Actor, branchId: number) {
  if (!actor.branchIds.includes(branchId)) throw new AppError("You do not have access to this branch.", "forbidden");
}

export async function getSetting<T = any>(db: Db | undefined, key: string): Promise<T> {
  const r = await one<{ value: T }>("select value from vc.settings where key = $1", [key], db);
  return (r?.value ?? {}) as T;
}

export async function today(db?: Db): Promise<string> {
  return (await one<{ d: string }>("select vc.today()::text as d", [], db))!.d;
}

export function str(v: unknown): string | null {
  const s = String(v ?? "").trim();
  return s.length ? s : null;
}

export function num(v: unknown): number | null {
  const s = String(v ?? "").trim();
  if (!s.length) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function isDate(s: string | null | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

export async function userName(db: Db, id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  return (await one<{ name: string }>("select name from vc.users where id = $1", [id], db))?.name ?? null;
}

export { q, one };
