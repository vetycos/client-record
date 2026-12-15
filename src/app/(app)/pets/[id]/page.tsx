import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, hasPerm } from "@/server/auth";
import { q, one } from "@/server/db";
import { Card, Empty, KV, PageHeader, StatusBadge } from "@/components/ui";
import { UploadForm, ReminderForm, ConfirmButton, ArchiveDocumentButton } from "@/components/SmallForms";
import { uploadDocumentAction, addReminderAction, deleteDocumentAction, restoreDocumentAction } from "@/app/actions/clients";
import { ageFromDob, fmtDate, fmtDateTime, inr, label, telHref, waHref } from "@/lib/format";
import { REMINDER_TYPE_LABELS, type ReminderType } from "@/lib/constants";

export default async function PetPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("pets.view");
  const { id } = await params;
  const pet = await one<any>(
    `select p.*, c.name client, c.code client_code, c.mobile, c.whatsapp, c.consent_reminders from vc.pets p join vc.clients c on c.id = p.client_id where p.id = $1`, [id]);
  if (!pet) notFound();
  const med = hasPerm(user, "medical.view");
  const fin = hasPerm(user, "billing.view");

  const [visits, vacc, dew, tf, groom, reminders, docs, appts, charged] = await Promise.all([
    q<any>(`select v.*, b.name branch, i.invoice_no, i.status inv_status,
              (select count(*)::int from vc.record_revisions r where r.table_name = 'visits' and r.record_id = v.id::text) revisions,
              (select coalesce(sum(line_total),0) from vc.invoice_items ii where ii.invoice_id = v.invoice_id and coalesce(ii.pet_id, i.pet_id) = v.pet_id) charged
              from vc.visits v left join vc.branches b on b.id = v.branch_id left join vc.invoices i on i.id = v.invoice_id
             where v.pet_id = $1 order by v.visit_at desc`, [id]),
    q<any>(`select x.*, b.name branch from vc.vaccinations x left join vc.branches b on b.id = x.branch_id where pet_id = $1 order by administered_on desc`, [id]),
    q<any>(`select * from vc.dewormings where pet_id = $1 order by given_on desc`, [id]),
    q<any>(`select * from vc.tick_flea_treatments where pet_id = $1 order by given_on desc`, [id]),
    q<any>(`select * from vc.groomings where pet_id = $1 order by groomed_on desc`, [id]),
    q<any>(`select * from vc.reminders where pet_id = $1 and status = 'open' order by due_date`, [id]),
    q<any>(`select d.id, d.kind, d.title, d.filename, d.mime, d.size_bytes, d.created_at, d.visit_id, d.deleted_at, d.delete_reason, u.name deleted_by_name
              from vc.documents d left join vc.users u on u.id = d.deleted_by where d.pet_id = $1 order by d.created_at desc`, [id]),
    q<any>(`select * from vc.appointments where pet_id = $1 and status = 'scheduled' and scheduled_at >= now() order by scheduled_at limit 3`, [id]),
    one<any>(`select coalesce(sum(ii.line_total),0) total from vc.invoice_items ii join vc.invoices i on i.id = ii.invoice_id
               where i.status = 'active' and coalesce(ii.pet_id, i.pet_id) = $1`, [id]),
  ]);
  const activeDocs = docs.filter((d) => !d.deleted_at);
  const archivedDocs = docs.filter((d) => d.deleted_at);
  const legacyCharged = visits.reduce((s, v) => s + (v.legacy_amount ?? 0), 0);
  const firstVisit = visits[visits.length - 1];
  const doctors = [...new Set(visits.map((v) => v.doctor_name).filter(Boolean))];
  const nextDue = reminders[0];
  const byVisit = (arr: any[]) => {
    const m = new Map<string, any[]>();
    for (const r of arr) if (r.visit_id) m.set(r.visit_id, [...(m.get(r.visit_id) ?? []), r]);
    return m;
  };
  const vV = byVisit(vacc), vD = byVisit(dew), vT = byVisit(tf), vG = byVisit(groom), vDoc = byVisit(activeDocs);
  // Records not linked to a visit (e.g. historical entries) also appear on the timeline.
  const loose = [
    ...vacc.filter((x) => !x.visit_id).map((x) => ({ date: x.administered_on, kind: "Vaccination (record)", text: `${x.vaccine_name}${x.batch_no ? ` · batch ${x.batch_no}` : ""}${x.next_due_date ? ` · next due ${fmtDate(x.next_due_date)}` : ""}`, by: x.administered_by_name })),
    ...dew.filter((x) => !x.visit_id).map((x) => ({ date: x.given_on, kind: `Deworming (${x.mode})`, text: `${x.medicine_name}${x.dosage ? ` · ${x.dosage}` : ""}${x.next_due_date ? ` · next due ${fmtDate(x.next_due_date)}` : ""}`, by: x.given_by_name })),
    ...tf.filter((x) => !x.visit_id).map((x) => ({ date: x.given_on, kind: `Tick & flea (${x.mode})`, text: `${x.product_name}${x.next_due_date ? ` · next due ${fmtDate(x.next_due_date)}` : ""}`, by: x.given_by_name })),
  ];
  const canRecord = hasPerm(user, "vaccination.record");
  const wa = waHref(pet.whatsapp || pet.mobile, `Hello ${pet.client}, this is VETYCOS regarding ${pet.name}.`);

  return (
    <div>
      <PageHeader
        title={<span className="flex items-center gap-3">
          {pet.photo_doc_id ? <img src={`/api/documents/${pet.photo_doc_id}`} alt="" className="h-14 w-14 rounded-xl object-cover ring-2 ring-teal-200" />
            : <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-navy-100 text-xl font-bold text-navy-600">{pet.name[0]}</span>}
          <span>{pet.name} <span className="text-sm font-semibold text-slate-400">{pet.code}{pet.legacy_code && ` · old ${pet.legacy_code}`}</span>
            <span className="block text-sm font-normal text-slate-500">{pet.species} · {pet.breed ?? "—"} · {pet.gender ?? "—"} · {ageFromDob(pet.dob, pet.dob_estimated)} · {pet.weight_kg ? `${pet.weight_kg} kg` : "weight —"}</span></span>
        </span>}
        actions={<>
          {hasPerm(user, "billing.create") && <Link className="btn-teal" href={`/billing?client=${pet.client_id}&pet=${id}`}>New bill</Link>}
          {hasPerm(user, "medical.edit") && <Link className="btn-primary" href={`/pets/${id}/visit`}>+ Visit / consultation</Link>}
          {hasPerm(user, "pets.edit") && <Link className="btn-secondary" href={`/pets/${id}/edit`}>Edit</Link>}
        </>}
      />
      {(pet.allergies || pet.conditions) && (
        <div className="mb-4 flex flex-wrap gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
          {pet.allergies && <span><b>⚠ Allergies:</b> {pet.allergies}</span>}
          {pet.conditions && <span><b>Conditions:</b> {pet.conditions}</span>}
        </div>
      )}
      {(!pet.active || pet.deceased) && <div className="mb-4 rounded-lg bg-slate-100 px-4 py-2 text-sm">This pet is marked {pet.deceased ? "deceased" : "inactive"}. Reminders are stopped.</div>}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title="At a glance">
            <div className="grid gap-x-8 sm:grid-cols-2">
              <KV k="First visit to Vetycos" v={firstVisit ? fmtDate(firstVisit.visit_at) : "—"} />
              <KV k="Total visits" v={visits.length} />
              <KV k="Doctors seen" v={doctors.join(", ") || "—"} />
              <KV k="Vaccinations received" v={vacc.length ? [...new Set(vacc.map((v) => v.vaccine_name))].join(", ") : "None recorded"} />
              <KV k="Total charged" v={fin ? inr(charged.total + legacyCharged) : "—"} />
              <KV k="Last visit" v={visits[0] ? `${fmtDate(visits[0].visit_at)} · ${visits[0].purpose ?? label(visits[0].visit_type)}` : "—"} />
              <KV k="Expected to return" v={nextDue ? <span>{fmtDate(nextDue.due_date)} <span className="text-slate-400">({nextDue.title})</span></span> : appts[0] ? fmtDateTime(appts[0].scheduled_at) : "No due date recorded"} />
              <KV k="Owner" v={<Link className="link" href={`/clients/${pet.client_id}`}>{pet.client} ({pet.client_code})</Link>} />
            </div>
          </Card>

          {med && canRecord && (
            <div className="no-print flex flex-wrap gap-2">
              <Link className="btn-secondary btn-sm" href={`/vaccinations/record?pet=${id}`}>Record vaccination</Link>
              <Link className="btn-secondary btn-sm" href={`/deworming/record?pet=${id}`}>Record deworming</Link>
              <Link className="btn-secondary btn-sm" href={`/tick-flea/record?pet=${id}`}>Record tick & flea</Link>
              {hasPerm(user, "grooming.record") && <Link className="btn-secondary btn-sm" href={`/grooming/record?pet=${id}`}>Record grooming</Link>}
              <Link className="btn-secondary btn-sm" href={`/appointments?new=1&client=${pet.client_id}&pet=${id}`}>Book appointment</Link>
            </div>
          )}

          <Card title={`Medical history timeline (${visits.length} visits)`} pad={false}>
            {!med ? <Empty>Your role cannot view medical history.</Empty> : visits.length === 0 && loose.length === 0 ? <Empty>No visits yet.</Empty> : (
              <ol className="relative ml-6 border-l-2 border-teal-100 py-3">
                {visits.map((v, idx) => (
                  <li key={v.id} id={`visit-${v.id}`} className="mb-5 ml-5 mr-5 scroll-mt-20">
                    <span className="absolute -left-[9px] mt-1.5 h-4 w-4 rounded-full border-2 border-white bg-teal-500 ring-2 ring-teal-100" />
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <span className="font-bold text-navy-800">{fmtDateTime(v.visit_at)}</span>
                        <span className="ml-2 badge-blue">{label(v.visit_type)}</span>
                        <span className="ml-2 text-xs text-slate-500">Visit #{visits.length - idx} · {v.branch ?? "—"} · {v.doctor_name ?? "doctor not recorded"}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        {v.invoice_no && <Link className="link" href={`/billing/invoices/${v.invoice_id}`}>{v.invoice_no}</Link>}
                        {fin && (v.charged > 0 || v.legacy_amount) && <b>{inr(v.charged || v.legacy_amount)}</b>}
                        {v.inv_status === "cancelled" && <span className="badge-gray">bill cancelled</span>}
                        {hasPerm(user, "medical.edit") && <Link className="btn-ghost btn-sm" href={`/pets/${id}/visit?id=${v.id}`}>Edit notes</Link>}
                        {v.revisions > 0 && <Link className="btn-ghost btn-sm" href={`/pets/${id}/visits/${v.id}/history`}>History ({v.revisions})</Link>}
                      </div>
                    </div>
                    <div className="mt-1 rounded-lg border border-slate-100 bg-slate-50/60 p-3 text-sm">
                      {v.purpose && <p><b>Purpose:</b> {v.purpose}</p>}
                      {v.complaint && <p><b>Complaint:</b> {v.complaint}</p>}
                      {v.diagnosis && <p><b>Diagnosis:</b> {v.diagnosis}</p>}
                      {v.treatment && <p><b>Treatment:</b> {v.treatment}</p>}
                      {v.prescription && <p className="whitespace-pre-wrap"><b>Prescription:</b> {v.prescription}</p>}
                      {(v.weight_kg || v.temperature_c) && <p><b>Vitals:</b> {v.weight_kg && `${v.weight_kg} kg`} {v.temperature_c && `· ${v.temperature_c} °C`}</p>}
                      {v.doctor_notes && <p className="whitespace-pre-wrap"><b>Notes:</b> {v.doctor_notes}</p>}
                      {(vV.get(v.id) ?? []).map((x) => <p key={x.id} className="text-teal-800">💉 <b>Vaccinated:</b> {x.vaccine_name}{x.manufacturer && ` (${x.manufacturer})`}{x.batch_no && ` · batch ${x.batch_no}`}{x.expiry_date && ` · exp ${fmtDate(x.expiry_date)}`} · by {x.administered_by_name ?? "—"}{x.next_due_date && ` · next due ${fmtDate(x.next_due_date)}`}</p>)}
                      {(vD.get(v.id) ?? []).map((x) => <p key={x.id} className="text-teal-800">🪱 <b>Deworming ({x.mode}):</b> {x.medicine_name}{x.dosage && ` · ${x.dosage}`}{x.next_due_date && ` · next due ${fmtDate(x.next_due_date)}`}</p>)}
                      {(vT.get(v.id) ?? []).map((x) => <p key={x.id} className="text-teal-800">🛡 <b>Tick & flea ({x.mode}):</b> {x.product_name}{x.dosage && ` · ${x.dosage}`}{x.next_due_date && ` · next due ${fmtDate(x.next_due_date)}`}</p>)}
                      {(vG.get(v.id) ?? []).map((x) => <p key={x.id} className="text-teal-800">✂ <b>Grooming:</b> {x.service} · {x.groomer_name ?? "—"}{x.next_due_date && ` · next ${fmtDate(x.next_due_date)}`}</p>)}
                      {(vDoc.get(v.id) ?? []).map((d) => <p key={d.id}>📎 <a className="link" href={`/api/documents/${d.id}`} target="_blank">{d.title || d.filename}</a></p>)}
                      {v.follow_up_date && <p className="text-amber-700"><b>Follow-up:</b> {fmtDate(v.follow_up_date)} {v.follow_up_reason && `— ${v.follow_up_reason}`}</p>}
                      {!v.complaint && !v.diagnosis && !v.treatment && !(vV.get(v.id) ?? []).length && !(vG.get(v.id) ?? []).length && !(vD.get(v.id) ?? []).length && !(vT.get(v.id) ?? []).length && (
                        <p className="text-xs italic text-slate-400">No clinical notes recorded for this visit yet.</p>
                      )}
                    </div>
                  </li>
                ))}
                {loose.map((l, i) => (
                  <li key={i} className="mb-4 ml-5 mr-5">
                    <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full bg-slate-300" />
                    <span className="font-semibold text-slate-700">{fmtDate(l.date)}</span> <span className="badge-gray ml-1">{l.kind}</span>
                    <div className="text-sm text-slate-600">{l.text}{l.by && ` · ${l.by}`}</div>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          {med && (
            <Card title="Vaccination record" pad={false}>
              {vacc.length === 0 ? <Empty>No vaccinations recorded.</Empty> : (
                <table className="tbl">
                  <thead><tr><th>Date</th><th>Vaccine</th><th>Manufacturer</th><th>Batch</th><th>Expiry</th><th>Given by</th><th>Branch</th><th>Next due</th></tr></thead>
                  <tbody>{vacc.map((x) => (
                    <tr key={x.id}><td>{fmtDate(x.administered_on)}</td><td>{x.vaccine_name}{x.expired_override && <span className="badge-red ml-1">expired batch override</span>}</td><td>{x.manufacturer ?? "—"}</td>
                      <td>{x.batch_no ?? "—"}</td><td>{fmtDate(x.expiry_date)}</td><td>{x.administered_by_name ?? "—"}</td><td>{x.branch ?? "—"}</td><td>{fmtDate(x.next_due_date)}</td></tr>
                  ))}</tbody>
                </table>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card title="Profile">
            <KV k="Colour" v={pet.colour} />
            <KV k="Date of birth" v={pet.dob ? `${fmtDate(pet.dob)}${pet.dob_estimated ? " (est.)" : ""}` : "—"} />
            <KV k="Sterilized" v={pet.sterilized} />
            <KV k="Microchip" v={pet.microchip} />
            <KV k="Owner phone" v={<span className="flex justify-end gap-2">{pet.mobile}{telHref(pet.mobile) && <a className="link" href={telHref(pet.mobile)!}>Call</a>}{wa && <a className="link" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}</span>} />
            {!pet.consent_reminders && <p className="mt-2 text-xs text-red-600">Owner has NOT consented to reminders.</p>}
            {pet.medical_notes && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-amber-50 p-2 text-sm">{pet.medical_notes}</p>}
          </Card>
          <Card title="Upcoming / due" pad={false}>
            {reminders.length === 0 && appts.length === 0 ? <Empty>Nothing scheduled.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {appts.map((a) => <li key={a.id} className="px-5 py-2"><b>Appointment</b> · {label(a.appt_type)}<div className="text-xs text-slate-500">{fmtDateTime(a.scheduled_at)}</div></li>)}
                {reminders.map((r) => (
                  <li key={r.id} className="flex justify-between gap-2 px-5 py-2">
                    <span>{REMINDER_TYPE_LABELS[r.reminder_type as ReminderType]}<div className="text-xs text-slate-500">{r.title}</div></span>
                    <span className="text-right">{fmtDate(r.due_date)}<div><StatusBadge status={r.contact_status} /></div></span>
                  </li>
                ))}
              </ul>
            )}
            {hasPerm(user, "reminders") && <div className="border-t border-slate-100 p-4"><ReminderForm action={addReminderAction.bind(null, id)} /></div>}
          </Card>
          {med && (
            <Card title={`Documents (${activeDocs.length})`}>
              <ul className="mb-3 space-y-1 text-sm">
                {activeDocs.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2">
                    <a className="link truncate" href={`/api/documents/${d.id}`} target="_blank">{d.title || d.filename}</a>
                    <span className="flex items-center gap-1 text-xs text-slate-400">{label(d.kind)} · {fmtDate(d.created_at)}
                      {hasPerm(user, "medical.edit") && <ArchiveDocumentButton action={deleteDocumentAction.bind(null, d.id, id)} />}</span>
                  </li>
                ))}
              </ul>
              {user.role === "admin" && archivedDocs.length > 0 && (
                <details className="mb-3 rounded-md border border-slate-200 p-2 text-sm">
                  <summary className="cursor-pointer text-slate-600">Removed documents ({archivedDocs.length}) — kept, restorable</summary>
                  <ul className="mt-2 space-y-1">
                    {archivedDocs.map((d) => (
                      <li key={d.id} className="flex items-center justify-between gap-2">
                        <span className="truncate"><a className="link" href={`/api/documents/${d.id}`} target="_blank">{d.title || d.filename}</a>
                          <span className="block text-xs text-slate-400">Removed {fmtDate(d.deleted_at)}{d.deleted_by_name ? ` by ${d.deleted_by_name}` : ""} · {d.delete_reason}</span></span>
                        <ConfirmButton action={restoreDocumentAction.bind(null, d.id)} label="Restore" className="btn-secondary btn-sm" />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {hasPerm(user, "pets.edit") && <UploadForm action={uploadDocumentAction.bind(null, id)} visits={visits.slice(0, 20).map((v) => ({ id: v.id, label: `${fmtDate(v.visit_at)} · ${label(v.visit_type)}` }))} />}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
