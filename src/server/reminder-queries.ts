import "server-only";
import { q } from "./db";
import { BUCKET_SQL } from "./queries";

export interface ReminderFilter {
  types?: string[] | null;
  bucket?: string | null;          // overdue | today | tomorrow | week | month | later | all
  branchIds: number[];
  contactStatus?: string | null;
  term?: string | null;
  limit?: number;
}

const BUCKET_WHERE: Record<string, string> = {
  overdue: "r.due_date < vc.today()",
  today: "r.due_date = vc.today()",
  tomorrow: "r.due_date = vc.today() + 1",
  week: "r.due_date between vc.today() and vc.today() + 7",
  month: "r.due_date between vc.today() and vc.today() + 30",
  later: "r.due_date > vc.today() + 30",
  due: "r.due_date <= vc.today() + 1",
  all: "true",
};

export async function listReminders(f: ReminderFilter) {
  const where = BUCKET_WHERE[f.bucket ?? "all"] ?? "true";
  return q<any>(
    `select r.*, ${BUCKET_SQL} as bucket, p.name pet, p.code pet_code, p.species, c.name client, c.mobile, c.whatsapp, c.consent_reminders,
            b.name branch, a.scheduled_at appt_at, a.code appt_code,
            (select max(visit_at) from vc.visits v where v.pet_id = r.pet_id) last_visit,
            case r.reminder_type
              when 'vaccination' then (select max(administered_on) from vc.vaccinations x where x.pet_id = r.pet_id)
              when 'deworming' then (select max(given_on) from vc.dewormings x where x.pet_id = r.pet_id)
              when 'tick_flea' then (select max(given_on) from vc.tick_flea_treatments x where x.pet_id = r.pet_id)
              when 'grooming' then (select max(groomed_on) from vc.groomings x where x.pet_id = r.pet_id)
            end last_done,
            (select json_agg(json_build_object('at', rc.contacted_at, 'outcome', rc.outcome, 'channel', rc.channel, 'notes', rc.notes, 'by', rc.user_name) order by rc.contacted_at desc)
               from vc.reminder_contacts rc where rc.reminder_id = r.id) contacts
       from vc.reminders r join vc.pets p on p.id = r.pet_id join vc.clients c on c.id = r.client_id
       left join vc.branches b on b.id = r.branch_id left join vc.appointments a on a.id = r.appointment_id
      where r.status = 'open' and ${where}
        and (r.branch_id is null or r.branch_id = any($1))
        and ($2::text[] is null or r.reminder_type = any($2))
        and ($3::text is null or r.contact_status = $3)
        and ($4::text is null or p.name ilike '%' || $4 || '%' or c.name ilike '%' || $4 || '%' or c.mobile_norm like '%' || $4 || '%')
      order by r.due_date, c.name
      limit $5`,
    [f.branchIds, f.types ?? null, f.contactStatus || null, f.term || null, f.limit ?? 500]
  );
}

export async function bucketCounts(types: string[] | null, branchIds: number[]) {
  const rows = await q<{ bucket: string; n: number }>(
    `select ${BUCKET_SQL} as bucket, count(*)::int n from vc.reminders r
      where r.status = 'open' and (r.branch_id is null or r.branch_id = any($1)) and ($2::text[] is null or r.reminder_type = any($2)) group by 1`,
    [branchIds, types]
  );
  const m: Record<string, number> = {};
  for (const r of rows) m[r.bucket] = r.n;
  m.week = rows.filter((r) => ["today", "tomorrow", "week"].includes(r.bucket)).reduce((s, r) => s + r.n, 0);
  m.month = m.week + (m.month ?? 0);
  return m;
}
