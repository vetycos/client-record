"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safe-redirect";
import { one, q, tx } from "@/server/db";
import { BRANCH_COOKIE, createSession, destroySession, getUser, requireUser, verifyPassword, hashPassword } from "@/server/auth";
import { audit } from "@/server/audit";
import { createUser, passwordProblem } from "@/server/domain/users";
import { run, type ActionState } from "@/server/actions-util";
import { AppError } from "@/server/domain/common";

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const next = String(fd.get("next") ?? "/");
  const u = await one<{ id: string; name: string; password_hash: string; active: boolean; locked_until: string | null; failed_logins: number }>(
    "select id, name, password_hash, active, locked_until, failed_logins from vc.users where lower(email) = $1",
    [email]
  );
  if (u?.locked_until && new Date(u.locked_until) > new Date()) {
    return { error: "Too many failed attempts. This account is locked for 15 minutes.", at: Date.now() };
  }
  if (!u || !u.active || !(await verifyPassword(password, u.password_hash))) {
    if (u) {
      await q(
        "update vc.users set failed_logins = failed_logins + 1, locked_until = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' else null end where id = $1",
        [u.id]
      );
      await audit(undefined, { id: u.id, name: u.name }, "login_failed", "user", u.id, null);
    }
    return { error: "Incorrect email or password.", at: Date.now() };
  }
  await q("update vc.users set failed_logins = 0, locked_until = null, last_login_at = now() where id = $1", [u.id]);
  await createSession(u.id);
  await audit(undefined, { id: u.id, name: u.name }, "login", "user", u.id, null);
  redirect(safeNext(next));
}

export async function logoutAction() {
  const u = await getUser();
  await destroySession();
  if (u) await audit(undefined, u, "logout", "user", u.id, null);
  redirect("/login");
}

/** First-run only: creates the first Admin when no users exist. */
export async function setupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    if (fd.get("password") !== fd.get("password2")) throw new AppError("Passwords do not match.");
    const id = await tx(async (db) => {
      // Serialise concurrent first-run attempts: only one admin can be created this way.
      await q("lock table vc.users in exclusive mode", [], db);
      const count = await one<{ n: number }>("select count(*)::int as n from vc.users", [], db);
      if (count!.n > 0) throw new AppError("Setup has already been completed. Sign in instead.");
      const branches = (await q<{ id: number }>("select id from vc.branches", [], db)).map((b) => b.id);
      return createUser(db, null, {
        email: String(fd.get("email") ?? ""), name: String(fd.get("name") ?? ""), role: "admin",
        password: String(fd.get("password") ?? ""), branchIds: branches, mustChange: false,
      });
    });
    await createSession(id);
    return "/";
  });
}

export async function changePasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const cur = String(fd.get("current") ?? ""), pw = String(fd.get("password") ?? "");
    const row = await one<{ password_hash: string }>("select password_hash from vc.users where id = $1", [user.id]);
    if (!(await verifyPassword(cur, row!.password_hash))) throw new AppError("Current password is incorrect.");
    if (pw !== fd.get("password2")) throw new AppError("New passwords do not match.");
    const p = passwordProblem(pw);
    if (p) throw new AppError(p);
    await q("update vc.users set password_hash = $2, must_change_password = false, updated_at = now() where id = $1", [user.id, await hashPassword(pw)]);
    await q("delete from vc.sessions where user_id = $1", [user.id]);
    await createSession(user.id);
    await audit(undefined, user, "change_password", "user", user.id, null);
    return { message: "Password changed." };
  });
}

export async function setBranchAction(fd: FormData) {
  const user = await requireUser();
  const id = Number(fd.get("branch"));
  if (user.branchIds.includes(id)) {
    (await cookies()).set(BRANCH_COOKIE, String(id), { path: "/", sameSite: "lax", maxAge: 365 * 86400 });
  }
  redirect(String(fd.get("back") ?? "/"));
}
