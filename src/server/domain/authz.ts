import bcrypt from "bcryptjs";
import { auxPool, type Db } from "../db";
import { can, type Permission } from "@/lib/permissions";
import { AppError, type Actor } from "./common";

/**
 * Brute-force protection for admin authorisation (refunds, cancellations and
 * expired-stock overrides approved with an admin's email + password).
 *
 *  * Lockout: after AUTHZ_MAX_FAILURES failed attempts within
 *    AUTHZ_LOCK_MINUTES, further attempts are refused for AUTHZ_LOCK_MINUTES —
 *    counted both per requesting staff member and per admin account, so
 *    guessing one admin's password from several staff logins is also stopped.
 *    The lock applies even if the next password is correct.
 *  * Rate limit: at most AUTHZ_MAX_PER_MINUTE attempts per staff member per
 *    minute, successful or not.
 *
 * Attempts are written in their own short transaction on a separate pool
 * (see auxPool), so a failed attempt is never lost when the business
 * transaction rolls back. Checks for the same staff member / admin account
 * are serialised with transaction-level advisory locks (safe behind
 * Supabase's transaction pooler) so parallel requests cannot race past the
 * limit. This lockout is separate from the login lockout.
 */
export const AUTHZ_MAX_FAILURES = 5;
export const AUTHZ_LOCK_MINUTES = 15;
export const AUTHZ_MAX_PER_MINUTE = 10;

const FAILED = "Authorization failed: an active Admin's email and password are required.";
// Compared against when the e-mail is unknown, so response time does not reveal which e-mails are admins.
const DUMMY_HASH = "$2b$11$ZIkYVlB/mzErVupkUUs2ieJCGP1GQP/aBYygKMGBFdQLCCcQO9vyK";

export async function verifyAuthorizer(
  email: string,
  password: string,
  ctx: { actorId: string; action: string }
): Promise<string> {
  const target = String(email ?? "").trim().toLowerCase();
  const client = await auxPool().connect();
  let error: AppError | null = null;
  let adminId: string | null = null;
  try {
    await client.query("begin");
    for (const k of [`authz:actor:${ctx.actorId}`, `authz:target:${target}`].sort())
      await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [k]);

    const { rows: [st] } = await client.query<{ actor_fail: number; target_fail: number; recent: number; unlock_at: Date | null }>(
      `with a as (
         select coalesce(max(at) filter (where success), '-infinity') last_ok from vc.auth_attempts
          where kind = 'admin_authorization' and actor_id = $1),
       t as (
         select coalesce(max(at) filter (where success), '-infinity') last_ok from vc.auth_attempts
          where kind = 'admin_authorization' and lower(target_email) = $2),
       fa as (
         select at from vc.auth_attempts, a where kind = 'admin_authorization' and actor_id = $1 and not success
            and at > now() - make_interval(mins => $3) and at > a.last_ok),
       ft as (
         select at from vc.auth_attempts, t where kind = 'admin_authorization' and lower(target_email) = $2 and not success
            and at > now() - make_interval(mins => $3) and at > t.last_ok)
       select (select count(*) from fa)::int actor_fail,
              (select count(*) from ft)::int target_fail,
              (select count(*) from vc.auth_attempts where kind = 'admin_authorization' and actor_id = $1 and at > now() - interval '1 minute')::int recent,
              (select max(at) from (select at from fa union all select at from ft) x) + make_interval(mins => $3) unlock_at`,
      [ctx.actorId, target, AUTHZ_LOCK_MINUTES]
    );

    if (st.actor_fail >= AUTHZ_MAX_FAILURES || st.target_fail >= AUTHZ_MAX_FAILURES) {
      const mins = Math.max(1, Math.ceil(((st.unlock_at?.getTime() ?? Date.now()) - Date.now()) / 60000));
      error = new AppError(`Too many failed admin authorization attempts. Admin authorization is locked; try again in ${mins} minute${mins === 1 ? "" : "s"}.`, "locked");
    } else if (st.recent >= AUTHZ_MAX_PER_MINUTE) {
      error = new AppError("Too many admin authorization attempts. Please wait a minute and try again.", "rate_limited");
    } else {
      const { rows: [u] } = await client.query<{ id: string; password_hash: string; role: string }>(
        "select id, password_hash, role from vc.users where lower(email) = $1 and active", [target]);
      const passwordOk = await bcrypt.compare(String(password ?? ""), u?.password_hash ?? DUMMY_HASH);
      const ok = !!u && u.role === "admin" && passwordOk;
      await client.query(
        "insert into vc.auth_attempts (kind, actor_id, target_email, success, action) values ('admin_authorization', $1, $2, $3, $4)",
        [ctx.actorId, target.slice(0, 200), ok, ctx.action.slice(0, 200)]
      );
      if (!ok && (st.actor_fail + 1 >= AUTHZ_MAX_FAILURES || st.target_fail + 1 >= AUTHZ_MAX_FAILURES)) {
        await client.query(
          "insert into vc.audit_log (user_id, action, entity, entity_id, details) values ($1, 'authorization_locked', 'user', $2, $3)",
          [ctx.actorId, u?.id ?? null, JSON.stringify({ target_email: target, minutes: AUTHZ_LOCK_MINUTES, action: ctx.action })]
        );
      }
      if (ok) adminId = u!.id;
      else error = new AppError(FAILED, "auth");
    }
    await client.query("commit");
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  if (error) throw error;
  return adminId!;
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
export async function authorize(_db: Db, actor: Actor, perm: Permission, auth: Authorization | null | undefined, what: string): Promise<string> {
  if (!auth?.reason?.trim()) throw new AppError(`A reason is required to ${what}.`);
  if (can(actor.role, perm) && actor.role === "admin") return actor.id;
  if (perm === "inventory.override_expiry" && can(actor.role, perm)) return actor.id;
  if (!auth.email || !auth.password) throw new AppError(`Admin authorization (email + password) is required to ${what}.`, "auth");
  return verifyAuthorizer(auth.email, auth.password, { actorId: actor.id, action: what });
}
