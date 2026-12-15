import Link from "next/link";
import { requireUser } from "@/server/auth";
import { q, one } from "@/server/db";
import { branchFilter, type SP } from "@/server/filters";
import { Card, Empty, FilterBar, PageHeader, StatusBadge } from "@/components/ui";
import { NewAppointment, ApptStatus } from "@/components/AppointmentForms";
import { addDays, fmtDate, fmtTime, label, todayIST } from "@/lib/format";
import { APPT_TYPES, APPT_STATUSES } from "@/lib/constants";

export const metadata = { title: "Appointments" };

export default async function Appointments({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("appointments");
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayIST();
  const days = Math.min(Number(sp.days ?? 1) || 1, 31);
  const br = branchFilter(user, sp);
  const [branches, staff, rows, client, pets] = await Promise.all([
    q<any>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]),
    q<any>("select id, name from vc.users where active and role in ('doctor','staff','admin') order by name"),
    q<any>(`select a.*, c.name client, c.mobile, p.name pet, p.id pet_id, u.name staff, b.name branch
              from vc.appointments a join vc.clients c on c.id = a.client_id left join vc.pets p on p.id = a.pet_id left join vc.users u on u.id = a.staff_id
              join vc.branches b on b.id = a.branch_id
             where (a.scheduled_at at time zone 'Asia/Kolkata')::date between $1::date and $1::date + ($2::int - 1) and a.branch_id = any($3)
               and ($4::text is null or a.appt_type = $4) and ($5::text is null or a.status = $5)
             order by a.scheduled_at`, [date, days, br.ids, sp.type || null, sp.status || null]),
    sp.client ? one<any>("select id, code, name, mobile from vc.clients where id = $1", [sp.client]) : Promise.resolve(null),
    sp.client ? q<any>("select id, name from vc.pets where client_id = $1 and active order by name", [sp.client]) : Promise.resolve([]),
  ]);
  const nav = (d: string) => `/appointments?date=${d}&days=${days}${sp.type ? `&type=${sp.type}` : ""}${br.value !== "all" ? `&branch=${br.value}` : ""}`;
  return (
    <div>
      <PageHeader title="Appointments" subtitle={days === 1 ? fmtDate(date) : `${fmtDate(date)} – ${fmtDate(addDays(date, days - 1))}`}
        actions={<>
          <Link className="btn-secondary" href={nav(addDays(date, -days))}>← Prev</Link>
          <Link className="btn-secondary" href={nav(todayIST())}>Today</Link>
          <Link className="btn-secondary" href={nav(addDays(date, days))}>Next →</Link>
        </>} />
      <FilterBar>
        <div className="field w-40"><label>Date</label><input type="date" name="date" defaultValue={date} /></div>
        <div className="field w-32"><label>Days</label><select name="days" defaultValue={String(days)}><option value="1">1 day</option><option value="7">7 days</option><option value="31">31 days</option></select></div>
        <div className="field w-40"><label>Type</label><select name="type" defaultValue={sp.type ?? ""}><option value="">All</option>{APPT_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></div>
        <div className="field w-40"><label>Status</label><select name="status" defaultValue={sp.status ?? ""}><option value="">All</option>{APPT_STATUSES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></div>
        <div className="field w-44"><label>Branch</label><select name="branch" defaultValue={br.value}>{branches.length > 1 && <option value="all">All Branches</option>}{branches.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
      </FilterBar>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title={`Schedule (${rows.length})`} className="xl:col-span-2" pad={false}>
          {rows.length === 0 ? <Empty>No appointments.</Empty> : (
            <table className="tbl">
              <thead><tr><th>Time</th><th>Pet / client</th><th>Type</th><th>With</th><th>Branch</th><th>Status</th><th /></tr></thead>
              <tbody>{rows.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap font-semibold">{days > 1 && <div className="text-[11px] font-normal text-slate-400">{fmtDate(a.scheduled_at)}</div>}{fmtTime(a.scheduled_at)}</td>
                  <td>{a.pet_id ? <Link className="link" href={`/pets/${a.pet_id}`}>{a.pet}</Link> : "—"}<div className="text-xs text-slate-500">{a.client} · {a.mobile}</div>{a.notes && <div className="text-xs text-slate-400">{a.notes}</div>}</td>
                  <td>{label(a.appt_type)}</td><td>{a.staff ?? "—"}</td><td>{a.branch}</td>
                  <td><StatusBadge status={a.status} /></td>
                  <td><ApptStatus id={a.id} status={a.status} /></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Book appointment">
          <NewAppointment branches={branches} branchId={user.branchId} staff={staff} initialClient={client} initialPets={pets} initialPetId={sp.pet} initialType={sp.type} defaultDate={date} />
        </Card>
      </div>
    </div>
  );
}
