import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { asSystem, one, q, setContextResolver } from "./db";
import { can, type Permission, type Role } from "@/lib/permissions";

export const SESSION_COOKIE = "vc_session";
export const BRANCH_COOKIE = "vc_branch";
const SESSION_DAYS = 7;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  must_change_password: boolean;
  branchIds: number[];          // branches this user may access
  branchId: number;             // currently selected working branch
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 11);
}
export async function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

export function validatePassword(pw: string): string | null {
  if (pw.length < 8) return "Password must be at least 8 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Password must contain letters and numbers.";
  return null;
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const h = await headers();
  await q(
    "insert into vc.sessions (id, user_id, expires_at, ip, user_agent) values ($1,$2, now() + interval '7 days', $3, $4)",
    [sha256(token), userId, h.get("x-forwarded-for")?.split(",")[0] ?? null, h.get("user-agent")?.slice(0, 300) ?? null]
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await q("delete from vc.sessions where id = $1", [sha256(token)]);
  jar.delete(SESSION_COOKIE);
}

/** Current signed-in user (memoised per request), or null. */
// Authentication lookups run without row-level restrictions (they establish
// the restrictions); everything else runs in the user's branch context.
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return asSystem(() => loadSessionUser(token, jar.get(BRANCH_COOKIE)?.value));
});

async function loadSessionUser(token: string, branchCookie: string | undefined): Promise<SessionUser | null> {
  const row = await one<{ id: string; email: string; name: string; role: Role; must_change_password: boolean }>(
    `select u.id, u.email, u.name, u.role, u.must_change_password
       from vc.sessions s join vc.users u on u.id = s.user_id
      where s.id = $1 and s.expires_at > now() and u.active`,
    [sha256(token)]
  );
  if (!row) return null;
  const branchIds =
    row.role === "admin"
      ? (await q<{ id: number }>("select id from vc.branches where active order by id")).map((b) => b.id)
      : (await q<{ branch_id: number }>(
          "select ub.branch_id from vc.user_branches ub join vc.branches b on b.id = ub.branch_id where ub.user_id = $1 and b.active order by 1",
          [row.id]
        )).map((b) => b.branch_id);
  const selected = Number(branchCookie);
  const branchId = branchIds.includes(selected) ? selected : branchIds[0] ?? 0;
  return { ...row, branchIds, branchId };
}

// Every database query made while serving a request runs with the signed-in
// user's branches (database-level isolation; see src/server/db.ts).
setContextResolver(async () => {
  let user: SessionUser | null = null;
  try {
    user = await getUser();
  } catch {
    return null; // outside a request (no cookies available): no access
  }
  return user ? { kind: "user", userId: user.id, branchIds: user.branchIds } : null;
});

/** Require a signed-in user (and optionally a permission). Use in pages and actions. */
export async function requireUser(perm?: Permission): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  if (perm && !can(user.role, perm)) redirect(`/denied?p=${encodeURIComponent(perm)}`);
  return user;
}

export function hasPerm(user: SessionUser, perm: Permission) {
  return can(user.role, perm);
}

/** Resolve a branch filter value against the user's allowed branches. */
export function allowedBranches(user: SessionUser, requested?: string | null): number[] {
  if (!requested || requested === "all") return user.branchIds;
  const id = Number(requested);
  return user.branchIds.includes(id) ? [id] : user.branchIds;
}

export { verifyAuthorizer } from "./domain/authz";
