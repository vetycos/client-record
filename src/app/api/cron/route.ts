import { asSystem, q, one } from "@/server/db";

export const dynamic = "force-dynamic";

/**
 * Daily housekeeping, called by a scheduler (e.g. Vercel Cron) with
 * "Authorization: Bearer $CRON_SECRET". It never deletes business data:
 * it only removes expired login sessions and marks appointments that were
 * never checked in as no-shows the day after.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  // Internal job authenticated by CRON_SECRET: runs without branch restrictions.
  return asSystem(() => housekeeping());
}

async function housekeeping() {
  const sessions = await q("delete from vc.sessions where expires_at < now() returning id");
  const noShows = await q(
    `update vc.appointments set status = 'no_show', updated_at = now()
      where status = 'scheduled' and (scheduled_at at time zone 'Asia/Kolkata')::date < vc.today() - 1 returning id`);
  const open = await one<{ due: number; overdue: number }>(
    "select count(*) filter (where due_date <= vc.today() + 1)::int due, count(*) filter (where due_date < vc.today())::int overdue from vc.reminders where status = 'open'");
  if (noShows.length) {
    await q("insert into vc.audit_log (user_name, action, entity, details) values ('system','no_show','appointment',$1)", [JSON.stringify({ count: noShows.length })]);
  }
  return Response.json({ ok: true, expired_sessions_removed: sessions.length, appointments_marked_no_show: noShows.length, reminders: open });
}
