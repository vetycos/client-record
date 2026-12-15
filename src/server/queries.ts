import "server-only";
import { q, one } from "./db";

export const branchesAll = () => q<{ id: number; code: string; name: string; address: string | null; phone: string | null; email: string | null; active: boolean }>("select * from vc.branches order by id");
export const usersByRole = (roles: string[]) => q<{ id: string; name: string; role: string }>("select id, name, role from vc.users where active and role = any($1) order by name", [roles]);
export const staffList = () => q<{ id: string; name: string; role: string }>("select id, name, role from vc.users where active order by name");

/** SQL fragment classifying a reminder due date into dashboard buckets. */
export const BUCKET_SQL = `case when r.status = 'completed' then 'completed'
  when r.due_date < vc.today() then 'overdue' when r.due_date = vc.today() then 'today'
  when r.due_date = vc.today() + 1 then 'tomorrow' when r.due_date <= vc.today() + 7 then 'week'
  when r.due_date <= vc.today() + 30 then 'month' else 'later' end`;

export async function reminderBucketCounts(branchIds: number[]) {
  return q<{ reminder_type: string; bucket: string; n: number }>(
    `select r.reminder_type, ${BUCKET_SQL} as bucket, count(*)::int n from vc.reminders r
      where r.status = 'open' and (r.branch_id is null or r.branch_id = any($1)) group by 1, 2`,
    [branchIds]
  );
}

export async function getClinicSettings() {
  return (await one<{ value: any }>("select value from vc.settings where key = 'clinic'"))?.value ?? { name: "VETYCOS" };
}
