import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, hasPerm } from "@/server/auth";
import { q, one } from "@/server/db";
import { Card, Empty, KV, PageHeader, Stat, StatusBadge } from "@/components/ui";
import MergeForm from "@/components/MergeForm";
import { mergeClientAction } from "@/app/actions/clients";
import { ageFromDob, fmtDate, fmtDateTime, inr, telHref, waHref } from "@/lib/format";
import { REMINDER_TYPE_LABELS } from "@/lib/constants";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("clients.view");
  const { id } = await params;
  const c = await one<any>(
    `select c.*, b.name branch, m.code merged_code, m.id merged_id, u.name created_by_name
       from vc.clients c left join vc.branches b on b.id = c.preferred_branch_id left join vc.clients m on m.id = c.merged_into
       left join vc.users u on u.id = c.created_by where c.id = $1`, [id]);
  if (!c) notFound();
  const fin = hasPerm(user, "billing.view");
  const [pets, stats, invoices, reminders, nextAppt] = await Promise.all([
    q<any>(`select p.*, (select count(*)::int from vc.visits v where v.pet_id = p.id) visits,
              (select max(visit_at) from vc.visits v where v.pet_id = p.id) last_visit from vc.pets p where client_id = $1 order by p.active desc, p.name`, [id]),
    one<any>(`select (select count(*)::int from vc.visits where client_id = $1) visits,
                     (select max(visit_at) from vc.visits where client_id = $1) last_visit,
                     (select coalesce(sum(total - refunded),0) from vc.invoices where client_id = $1 and status = 'active' and branch_id = any($2::int[])) spent,
                     (select coalesce(sum(balance),0) from vc.invoices where client_id = $1 and status = 'active' and branch_id = any($2::int[])) due`, [id, user.branchIds]),
    fin ? q<any>(`select i.*, b.name branch, p.name pet from vc.invoices i join vc.branches b on b.id = i.branch_id left join vc.pets p on p.id = i.pet_id
                  where i.client_id = $1 and i.branch_id = any($2::int[]) order by i.invoice_at desc limit 100`, [id, user.branchIds]) : Promise.resolve([]),
    q<any>(`select r.*, p.name pet from vc.reminders r join vc.pets p on p.id = r.pet_id where r.client_id = $1 and r.status = 'open' order by r.due_date`, [id]),
    one<any>(`select a.*, p.name pet from vc.appointments a left join vc.pets p on p.id = a.pet_id
               where a.client_id = $1 and a.status = 'scheduled' and a.scheduled_at >= now() order by a.scheduled_at limit 1`, [id]),
  ]);
  const wa = waHref(c.whatsapp || c.mobile);
  return (
    <div>
      <PageHeader
        title={<>{c.name} <span className="ml-2 align-middle text-sm font-semibold text-slate-400">{c.code}</span></>}
        subtitle={<>Registered {fmtDate(c.registered_on)}{c.legacy_code && ` · Old ID ${c.legacy_code}`}{c.created_by_name && ` · by ${c.created_by_name}`}</>}
        actions={<>
          {telHref(c.mobile) && <a className="btn-secondary" href={telHref(c.mobile)!}>Call</a>}
          {wa && <a className="btn-secondary" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
          {hasPerm(user, "clients.edit") && <Link className="btn-secondary" href={`/clients/${id}/edit`}>Edit</Link>}
          {hasPerm(user, "pets.edit") && <Link className="btn-secondary" href={`/pets/new?client=${id}`}>+ Add pet</Link>}
          {hasPerm(user, "billing.create") && !c.merged_into && <Link className="btn-teal" href={`/billing?client=${id}`}>New bill</Link>}
        </>}
      />
      {c.merged_into && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">This record was linked into <Link className="link" href={`/clients/${c.merged_id}`}>{c.merged_code}</Link>. Use that record.</div>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Total visits" value={stats.visits} />
        <Stat label="Total spending" value={fin ? inr(stats.spent) : "—"} tone="teal" />
        <Stat label="Outstanding" value={fin ? inr(stats.due) : "—"} tone={stats.due > 0 ? "red" : "green"} />
        <Stat label="Last visit" value={<span className="text-lg">{fmtDate(stats.last_visit)}</span>} />
        <Stat label="Next appointment" value={<span className="text-lg">{nextAppt ? fmtDateTime(nextAppt.scheduled_at) : "None"}</span>} sub={nextAppt?.pet} href="/appointments" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Contact & consent">
          <KV k="Mobile" v={c.mobile} />
          <KV k="WhatsApp" v={c.whatsapp} />
          <KV k="Alternate" v={c.alt_phone} />
          <KV k="Email" v={c.email} />
          <KV k="Address" v={c.address} />
          <KV k="Preferred branch" v={c.branch} />
          <KV k="Reminder consent" v={c.consent_reminders ? <span className="badge-green">Yes</span> : <span className="badge-red">No – do not contact</span>} />
          <KV k="Promotional consent" v={c.consent_marketing ? "Yes" : "No"} />
          <KV k="Consent recorded" v={fmtDateTime(c.consent_recorded_at)} />
          {c.notes && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-sm text-slate-600">{c.notes}</p>}
        </Card>
        <Card title={`Pets (${pets.length})`} className="lg:col-span-2" pad={false}>
          {pets.length === 0 ? <Empty>No pets yet.</Empty> : (
            <table className="tbl">
              <thead><tr><th>Pet</th><th>Species / breed</th><th>Age</th><th className="num">Visits</th><th>Last visit</th></tr></thead>
              <tbody>
                {pets.map((p) => (
                  <tr key={p.id}>
                    <td><Link className="link" href={`/pets/${p.id}`}>{p.name}</Link> <span className="text-xs text-slate-400">{p.code}</span>
                      {!p.active && <span className="badge-gray ml-1">inactive</span>}{p.deceased && <span className="badge-gray ml-1">deceased</span>}</td>
                    <td>{p.species} · {p.breed ?? "—"}</td>
                    <td>{ageFromDob(p.dob, p.dob_estimated)}</td>
                    <td className="num">{p.visits}</td>
                    <td>{fmtDate(p.last_visit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="Upcoming reminders" className="lg:col-span-1" pad={false}>
          {reminders.length === 0 ? <Empty>None open.</Empty> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {reminders.map((r) => (
                <li key={r.id} className="flex justify-between gap-2 px-5 py-2">
                  <span><b>{r.pet}</b> · {REMINDER_TYPE_LABELS[r.reminder_type as keyof typeof REMINDER_TYPE_LABELS]}<div className="text-xs text-slate-400">{r.title}</div></span>
                  <span className="text-right">{fmtDate(r.due_date)}<div><StatusBadge status={r.contact_status} /></div></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {fin && (
          <Card title="Transaction history" className="lg:col-span-2" pad={false}>
            {invoices.length === 0 ? <Empty>No invoices.</Empty> : (
              <div className="max-h-[480px] overflow-y-auto">
                <table className="tbl">
                  <thead><tr><th>Date</th><th>Invoice</th><th>Pet</th><th>Branch</th><th className="num">Total</th><th className="num">Due</th><th>Status</th></tr></thead>
                  <tbody>
                    {invoices.map((i) => (
                      <tr key={i.id}>
                        <td className="whitespace-nowrap">{fmtDate(i.invoice_date)}</td>
                        <td><Link className="link" href={`/billing/invoices/${i.id}`}>{i.invoice_no}</Link></td>
                        <td>{i.pet ?? "—"}</td>
                        <td>{i.branch}</td>
                        <td className="num">{inr(i.total)}</td>
                        <td className="num">{i.balance > 0 ? <span className="text-red-600">{inr(i.balance)}</span> : "—"}</td>
                        <td>{i.status === "cancelled" ? <StatusBadge status="cancelled" /> : <StatusBadge status={i.payment_status} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}
        {hasPerm(user, "clients.merge") && !c.merged_into && (
          <Card title="Link a duplicate record">
            <p className="mb-2 text-xs text-slate-500">If the same person was registered twice, enter the other record's client ID. Pets, bills and history move here; the duplicate is kept as a linked record for traceability.</p>
            <MergeForm action={mergeClientAction.bind(null, id)} />
          </Card>
        )}
      </div>
    </div>
  );
}
