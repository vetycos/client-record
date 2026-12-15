import { requireUser } from "@/server/auth";
import { q, one } from "@/server/db";
import { listReminders, bucketCounts } from "@/server/reminder-queries";
import { branchFilter, type SP } from "@/server/filters";
import ReminderTable from "@/components/ReminderTable";
import PrintButton from "@/components/PrintButton";
import { Card, FilterBar, PageHeader, Tabs } from "@/components/ui";
import { CONTACT_STATUSES, CONTACT_STATUS_LABELS, REMINDER_TYPES, REMINDER_TYPE_LABELS } from "@/lib/constants";
import { addDays, fmtDate, todayIST } from "@/lib/format";

export const metadata = { title: "Follow-ups & reminders" };

export default async function FollowUps({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("reminders");
  const sp = await searchParams;
  const bucket = sp.bucket ?? "tomorrow";
  const type = sp.type && REMINDER_TYPES.includes(sp.type as any) ? sp.type : null;
  const br = branchFilter(user, sp);
  const [branches, counts, rows, tpl, byType] = await Promise.all([
    q<any>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]),
    bucketCounts(type ? [type] : null, br.ids),
    listReminders({ types: type ? [type] : null, bucket: bucket === "open" ? "all" : bucket, branchIds: br.ids, contactStatus: sp.contact, term: sp.q }),
    one<{ value: any }>("select value from vc.settings where key = 'messaging'"),
    q<{ reminder_type: string; n: number }>(`select reminder_type, count(*)::int n from vc.reminders r where status = 'open' and due_date = vc.today() + 1
       and (branch_id is null or branch_id = any($1)) group by 1`, [br.ids]),
  ]);
  const qs = (b: string) => `/follow-ups?bucket=${b}${type ? `&type=${type}` : ""}${br.value !== "all" ? `&branch=${br.value}` : ""}`;
  const tabs = [
    { key: "tomorrow", label: "Daily calling list (tomorrow)", href: qs("tomorrow"), count: counts.tomorrow ?? 0 },
    { key: "today", label: "Due today", href: qs("today"), count: counts.today ?? 0 },
    { key: "overdue", label: "Overdue", href: qs("overdue"), count: counts.overdue ?? 0 },
    { key: "week", label: "Next 7 days", href: qs("week"), count: counts.week ?? 0 },
    { key: "month", label: "Next 30 days", href: qs("month"), count: counts.month ?? 0 },
    { key: "open", label: "All open", href: qs("open") },
  ];
  const t = todayIST();
  return (
    <div>
      <PageHeader title="Follow-ups & reminders" subtitle={`One list for vaccination, deworming, tick & flea, grooming, medical and post-surgery follow-ups · tomorrow is ${fmtDate(addDays(t, 1))}`}
        actions={<><PrintButton label="Print calling list" /><a className="btn-secondary" href={`/api/export?report=calling_list&format=xlsx&bucket=${bucket}${type ? `&type=${type}` : ""}`}>Excel</a></>} />
      {bucket === "tomorrow" && (
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          {REMINDER_TYPES.map((rt) => {
            const n = byType.find((b) => b.reminder_type === rt)?.n ?? 0;
            return <span key={rt} className={n ? "badge-blue px-3 py-1 text-sm" : "badge-gray px-3 py-1 text-sm"}>{REMINDER_TYPE_LABELS[rt]}: {n}</span>;
          })}
        </div>
      )}
      <Tabs items={tabs} active={bucket} />
      <FilterBar>
        <input type="hidden" name="bucket" value={bucket} />
        <div className="field w-52"><label>Reminder type</label><select name="type" defaultValue={type ?? ""}><option value="">All types</option>{REMINDER_TYPES.map((r) => <option key={r} value={r}>{REMINDER_TYPE_LABELS[r]}</option>)}</select></div>
        <div className="field w-44"><label>Branch</label><select name="branch" defaultValue={br.value}>{branches.length > 1 && <option value="all">All Branches</option>}{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div className="field w-52"><label>Contact status</label><select name="contact" defaultValue={sp.contact ?? ""}><option value="">Any</option>{CONTACT_STATUSES.map((c) => <option key={c} value={c}>{CONTACT_STATUS_LABELS[c]}</option>)}</select></div>
        <div className="field w-56"><label>Pet / owner / phone</label><input name="q" defaultValue={sp.q ?? ""} /></div>
      </FilterBar>
      <Card pad={false}>
        <ReminderTable rows={rows} template={tpl?.value?.whatsapp_template ?? ""} branches={branches} branchId={user.branchId} />
      </Card>
      <p className="mt-3 text-xs text-slate-500">
        WhatsApp buttons open a pre-written message in WhatsApp on this device; staff send it themselves. No messages are sent automatically
        (WhatsApp Business API is not configured — see Settings → Messaging).
      </p>
    </div>
  );
}
