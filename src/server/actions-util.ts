import "server-only";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AppError, type Actor } from "./domain/common";
import type { SessionUser } from "./auth";

export type ActionState = { ok?: boolean; error?: string; code?: string; message?: string; at?: number; data?: any } | null;

export function actorOf(u: SessionUser): Actor {
  return { id: u.id, name: u.name, role: u.role, branchIds: u.branchIds };
}

function isNextControl(e: unknown) {
  const d = (e as any)?.digest;
  return typeof d === "string" && (d.startsWith("NEXT_REDIRECT") || d.startsWith("NEXT_HTTP_ERROR") || d === "NEXT_NOT_FOUND");
}

/**
 * Wraps a server action body: business errors become a friendly message on
 * the form; a returned string is treated as a redirect target.
 */
export async function run(fn: () => Promise<string | { message?: string; data?: any } | void>, revalidate: string[] = ["/"]): Promise<ActionState> {
  let result: Awaited<ReturnType<typeof fn>>;
  try {
    result = await fn();
  } catch (e) {
    if (isNextControl(e)) throw e;
    if (e instanceof AppError) return { error: e.message, code: e.code, at: Date.now() };
    const msg = (e as Error)?.message ?? "Unexpected error";
    if ((e as any)?.code === "23505") return { error: "This record already exists (duplicate value).", at: Date.now() };
    if ((e as any)?.code === "23503") return { error: "This record is linked to other records and cannot be changed this way.", at: Date.now() };
    console.error(e);
    return { error: "Something went wrong while saving. Nothing was changed. (" + msg.slice(0, 160) + ")", at: Date.now() };
  }
  for (const p of revalidate) revalidatePath(p, "layout");
  if (typeof result === "string") redirect(result);
  return { ok: true, message: (result as any)?.message ?? "Saved.", data: (result as any)?.data, at: Date.now() };
}

export const fv = {
  s: (fd: FormData, k: string) => {
    const v = String(fd.get(k) ?? "").trim();
    return v.length ? v : null;
  },
  n: (fd: FormData, k: string) => {
    const v = String(fd.get(k) ?? "").trim();
    if (!v.length) return null;
    const n = Number(v);
    if (!Number.isFinite(n)) throw new AppError(`"${k.replace(/_/g, " ")}" must be a number.`);
    return n;
  },
  i: (fd: FormData, k: string) => {
    const v = String(fd.get(k) ?? "").trim();
    return v.length ? parseInt(v, 10) : null;
  },
  b: (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true" || fd.get(k) === "1",
  req: (fd: FormData, k: string, label?: string) => {
    const v = String(fd.get(k) ?? "").trim();
    if (!v) throw new AppError(`${label ?? k} is required.`);
    return v;
  },
};
