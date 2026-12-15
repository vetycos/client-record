import Link from "next/link";
import { q, one } from "@/server/db";
import { hasPerm, type SessionUser } from "@/server/auth";
import { listReminders, bucketCounts } from "@/server/reminder-queries";
import { branchFilter } from "@/server/filters";
import ReminderTable from "./ReminderTable";
import { Card, Empty, FilterBar, PageHeader, Tabs } from "./ui";
import { DUE_BUCKET_LABELS, CONTACT_STATUSES, CONTACT_STATUS_LABELS } from "@/lib/constants";
import { fmtDate, label } from "@/lib/format";

const SRC = {
  vaccination: { table: "vaccinations", date: "administered_on", name: "vaccine_name", by: "administered_by_name", extra: "batch_no", item: "Vaccine" },
  deworming: { table: "dewormings", date: "given_on", name: "medicine_name", by: "given_by_name", extra: "mode", item: "Medicine" },
  tick_flea: { table: "tick_flea_treatments", date: "given_on", name: "product_name", by: "given_by_name", extra: "mode", item: "Product" },
  grooming: { table: "groomings", date: "groomed_on", name: "service", by: "groomer_name", extra: "amount", item: "Service" },
} as const;

export default async function TrackerView({ type, title, subtitle, basePath, sp, user, recordLabel, recordPerm = "vaccination.record", children }: {
  type: keyof typeof SRC; title: string; subtitle: string; basePath: string; sp: Record<string, string | undefined>; user: SessionUser;
  recordLabel: string; recordPerm?: "vaccination.record" | "grooming.record"; children?: React.ReactNode;
}) {
  const s = SRC[type];
  const bucket = sp.bucket ?? "tomorrow";
  const br = branchFilter(user, sp);
  const branches = await q<any>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]);
  const counts = await bucketCounts([type], br.ids);
  const tpl = (await one<{ value: any }>("select value from vc.settings where key = 'messaging'"))?.value?.whatsapp_template ?? "";
  const qs = (b: string) => `${basePath}?bucket=${b}${br.value !== "all" ? `&branch=${br.value}` : ""}`;

  const extra = await q<{ n: number }>(
    `select count(*)::int n from (select distinct on (x.pet_id) x.* from vc.${s.table} x order by x.pet_id, x.${s.date} desc) l
      where l.next_due_date is null and (l.branch_id is null or l.branch_id = any($1))
        and not exists (select 1 from vc.reminders r where r.pet_id = l.pet_id and r.reminder_type = $2 and r.status = 'open')`, [br.ids, type]);
  const tabs = [
    ...(["overdue", "today", "tomorrow", "week", "month"] as const).map((b) => ({ key: b, label: DUE_BUCKET_LABELS[b], href: qs(b), count: counts[b] ?? 0 })),
    { key: "completed", label: DUE_BUCKET_LABELS.completed, href: qs("completed") },
    { key: "no_due", label: DUE_BUCKET_LABELS.no_due, href: qs("no_due"), count: extra[0].n },
  ];

  let body: React.ReactNode;
  if (bucket === "completed") {
    const days = Number(sp.days ?? 30);
    const rows = await q<any>(
      `select x.*, x.${s.date} as done_on, x.${s.name} as item, x.${s.by} as by_name, p.name pet, c.name client, c.mobile, b.name branch
         from vc.${s.table} x join vc.pets p on p.id = x.pet_id join vc.clients c on c.id = x.client_id left join vc.branches b on b.id = x.branch_id
        where x.${s.date} >= vc.today() - $1::int and (x.branch_id is null or x.branch_id = any($2)) order by x.${s.date} desc, x.created_at desc limit 500`, [days, br.ids]);
    body = rows.length === 0 ? <Empty>No records in the last {days} days.</Empty> : (
      <table className="tbl">
        <thead><tr><th>Date</th><th>Pet</th><th>Owner</th><th>Phone</th><th>{s.item}</th><th>Details</th><th>By</th><th>Branch</th><th>Next due</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}><td>{fmtDate(r.done_on)}</td><td><Link className="link" href={`/pets/${r.pet_id}`}>{r.pet}</Link></td><td>{r.client}</td><td>{r.mobile}</td><td>{r.item}</td>
            <td className="text-xs">{type === "vaccination" ? `Batch ${r.batch_no ?? "—"} · exp ${fmtDate(r.expiry_date)}` : type === "grooming" ? (r.amount ? `₹${r.amount}` : "") : <span className={r.mode === "dispensed" ? "badge-teal" : "badge-green"}>{r.mode}</span>}{r.dosage && ` · ${r.dosage}`}</td>
            <td>{r.by_name ?? "—"}</td><td>{r.branch ?? "—"}</td><td>{fmtDate(r.next_due_date)}</td></tr>
        ))}</tbody>
      </table>
    );
  } else if (bucket === "no_due") {
    const rows = await q<any>(
      `select l.*, l.${s.date} as done_on, l.${s.name} as item, p.name pet, c.name client, c.mobile from
         (select distinct on (x.pet_id) x.* from vc.${s.table} x order by x.pet_id, x.${s.date} desc) l
         join vc.pets p on p.id = l.pet_id join vc.clients c on c.id = l.client_id
        where l.next_due_date is null and p.active and not p.deceased and (l.branch_id is null or l.branch_id = any($1))
          and not exists (select 1 from vc.reminders r where r.pet_id = l.pet_id and r.reminder_type = $2 and r.status = 'open')
        order by l.${s.date} desc limit 500`, [br.ids, type]);
    body = rows.length === 0 ? <Empty>Every pet with a {label(type)} record has a next due date.</Empty> : (
      <table className="tbl">
        <thead><tr><th>Pet</th><th>Owner</th><th>Phone</th><th>Last {s.item.toLowerCase()}</th><th>Last date</th><th /></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}><td><Link className="link" href={`/pets/${r.pet_id}`}>{r.pet}</Link></td><td>{r.client}</td><td>{r.mobile}</td><td>{r.item}</td><td>{fmtDate(r.done_on)}</td>
            <td className="text-xs text-slate-500">No next due date recorded — add one from the pet profile (Upcoming / due) if the vet recommends it.</td></tr>
        ))}</tbody>
      </table>
    );
  } else {
    const rows = await listReminders({ types: [type], bucket, branchIds: br.ids, contactStatus: sp.contact, term: sp.q });
    body = <ReminderTable rows={rows} showType={false} itemLabel={s.item} template={tpl} branches={branches} branchId={user.branchId} />;
  }

  return (
    <div>
      <PageHeader title={title} subtitle={subtitle} actions={hasPerm(user, recordPerm) && <Link className="btn-primary" href={`${basePath}/record`}>{recordLabel}</Link>} />
      {children}
      <Tabs items={tabs} active={bucket} />
      <FilterBar>
        <input type="hidden" name="bucket" value={bucket} />
        <div className="field w-44"><label>Branch</label><select name="branch" defaultValue={br.value}>{branches.length > 1 && <option value="all">All Branches</option>}{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        {bucket !== "completed" && bucket !== "no_due" && <>
          <div className="field w-52"><label>Contact status</label><select name="contact" defaultValue={sp.contact ?? ""}><option value="">Any</option>{CONTACT_STATUSES.map((c) => <option key={c} value={c}>{CONTACT_STATUS_LABELS[c]}</option>)}</select></div>
          <div className="field w-56"><label>Pet / owner / phone</label><input name="q" defaultValue={sp.q ?? ""} /></div>
        </>}
        {bucket === "completed" && <div className="field w-36"><label>Last N days</label><input name="days" type="number" defaultValue={sp.days ?? 30} /></div>}
      </FilterBar>
      <Card pad={false}>{body}</Card>
    </div>
  );
}
