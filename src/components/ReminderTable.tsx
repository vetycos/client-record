"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import ActionForm, { SubmitButton } from "./ActionForm";
import { contactAction, quickContactAction, reminderNoteAction, cancelReminderAction } from "@/app/actions/clinical";
import { CONTACT_STATUSES, CONTACT_STATUS_LABELS, REMINDER_TYPE_LABELS, type ContactStatus, type ReminderType } from "@/lib/constants";
import { useRouter } from "next/navigation";

const fmt = (d: string | null) => (d ? new Date(d.length === 10 ? d + "T00:00:00+05:30" : d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");
const fmtDT = (d: string) => new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const digits = (p: string | null) => (p ?? "").replace(/\D/g, "").slice(-10);
const TONE: Record<string, string> = { overdue: "text-red-600", today: "text-amber-600", tomorrow: "text-amber-600" };
const STATUS_TONE: Record<string, string> = { not_contacted: "badge-gray", called_no_answer: "badge-amber", spoke_to_client: "badge-blue", whatsapp_sent: "badge-teal", appointment_booked: "badge-green", client_declined: "badge-red", rescheduled: "badge-amber", completed: "badge-green" };

export default function ReminderTable({ rows, showType = true, itemLabel = "Reminder", template, branches, branchId }: {
  rows: any[]; showType?: boolean; itemLabel?: string; template: string; branches: { id: number; name: string }[]; branchId: number;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ContactStatus>("spoke_to_client");
  const router = useRouter();
  if (rows.length === 0) return <div className="px-4 py-10 text-center text-sm text-slate-400">No reminders in this list.</div>;
  const message = (r: any) => template.replace(/\{client\}/g, r.client).replace("{pet}", r.pet).replace("{type}", REMINDER_TYPE_LABELS[r.reminder_type as ReminderType].toLowerCase()).replace("{due}", fmt(r.due_date)).replace("{title}", r.title).replace(/\{clinic\}/g, "VETYCOS");
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead><tr><th>Pet</th><th>Owner</th><th>Phone</th>{showType && <th>Type</th>}<th>{itemLabel}</th><th>Due date</th><th>Last done</th><th>Branch</th><th>Status</th><th className="no-print">Actions</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const wa = digits(r.whatsapp || r.mobile);
            return (
              <Fragment key={r.id}>
                <tr className={open === r.id ? "bg-teal-50/40" : ""}>
                  <td><Link className="link" href={`/pets/${r.pet_id}`}>{r.pet}</Link><div className="text-[11px] text-slate-400">{r.species}</div></td>
                  <td>{r.client}{!r.consent_reminders && <div className="text-[11px] font-semibold text-red-600">No reminder consent</div>}</td>
                  <td className="whitespace-nowrap">{r.mobile}</td>
                  {showType && <td className="whitespace-nowrap">{REMINDER_TYPE_LABELS[r.reminder_type as ReminderType]}</td>}
                  <td>{r.title}{r.notes && <div className="max-w-[220px] truncate text-[11px] text-slate-400" title={r.notes}>{r.notes}</div>}</td>
                  <td className={`whitespace-nowrap font-semibold ${TONE[r.bucket] ?? ""}`}>{fmt(r.due_date)}{r.due_date !== r.original_due_date && <div className="text-[10px] font-normal text-slate-400">orig. {fmt(r.original_due_date)}</div>}</td>
                  <td className="whitespace-nowrap">{fmt(r.last_done ?? null)}<div className="text-[10px] text-slate-400">visit {fmt(r.last_visit)}</div></td>
                  <td>{r.branch ?? "—"}</td>
                  <td><span className={STATUS_TONE[r.contact_status]}>{CONTACT_STATUS_LABELS[r.contact_status as ContactStatus]}</span>
                    {r.last_contacted_at && <div className="text-[10px] text-slate-400">{fmtDT(r.last_contacted_at)}</div>}
                    {r.appt_at && <div className="text-[10px] text-emerald-700">Appt {fmtDT(r.appt_at)}</div>}</td>
                  <td className="no-print whitespace-nowrap">
                    <div className="flex gap-1">
                      {wa.length === 10 && <a className="btn-secondary btn-sm" href={`tel:+91${wa === digits(r.mobile) ? wa : digits(r.mobile)}`} onClick={() => { setOpen(r.id); setOutcome("spoke_to_client"); }}>Call</a>}
                      {wa.length === 10 && (
                        <a className="btn-secondary btn-sm" target="_blank" rel="noreferrer" href={`https://wa.me/91${wa}?text=${encodeURIComponent(message(r))}`}
                          onClick={async () => { if (confirm("Opened WhatsApp with the message. Mark this reminder as 'WhatsApp Sent' once you have actually sent it?")) { await quickContactAction(r.id, "whatsapp_sent", "whatsapp"); router.refresh(); } }}>WhatsApp</a>
                      )}
                      <button type="button" className="btn-teal btn-sm" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? "Close" : "Update"}</button>
                    </div>
                  </td>
                </tr>
                {open === r.id && (
                  <tr>
                    <td colSpan={showType ? 10 : 9} className="bg-teal-50/40">
                      <div className="grid gap-4 py-2 lg:grid-cols-3">
                        <ActionForm action={contactAction.bind(null, r.id)} className="space-y-2 lg:col-span-2" onDone={() => setOpen(null)}>
                          <div className="flex flex-wrap gap-2">
                            <div className="field w-52"><label>Outcome</label>
                              <select name="outcome" value={outcome} onChange={(e) => setOutcome(e.target.value as ContactStatus)}>
                                {CONTACT_STATUSES.filter((s) => s !== "not_contacted").map((s) => <option key={s} value={s}>{CONTACT_STATUS_LABELS[s]}</option>)}
                              </select></div>
                            {!["rescheduled", "appointment_booked"].includes(outcome) && <>
                              <div className="field w-32"><label>Channel</label><select name="channel"><option value="call">Call</option><option value="whatsapp">WhatsApp</option><option value="in_person">In person</option><option value="sms">SMS</option><option value="other">Other</option></select></div>
                              <div className="field w-52"><label>Date & time (blank = now)</label><input type="datetime-local" name="contacted_at" /></div>
                            </>}
                            {outcome === "rescheduled" && <div className="field w-44"><label>New due date</label><input type="date" name="new_date" required /></div>}
                            {outcome === "appointment_booked" && <>
                              <div className="field w-52"><label>Appointment</label><input type="datetime-local" name="appt_at" required /></div>
                              <div className="field w-40"><label>Branch</label><select name="branch_id" defaultValue={r.branch_id ?? branchId}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
                            </>}
                          </div>
                          <div className="field"><label>Notes</label><input name="notes" placeholder="What did the client say?" /></div>
                          {outcome === "completed" && <p className="text-xs text-amber-700">Marking completed closes the reminder without a treatment record. To record the treatment itself, use the record forms (that also creates the next reminder).</p>}
                          <SubmitButton className="btn-primary btn-sm">Save contact</SubmitButton>
                        </ActionForm>
                        <div className="space-y-3">
                          <ActionForm action={reminderNoteAction.bind(null, r.id)} resetOnSuccess className="flex gap-1">
                            <input name="note" className="input py-1" placeholder="Add a note…" required /><SubmitButton className="btn-secondary btn-sm">Add</SubmitButton>
                          </ActionForm>
                          <div>
                            <div className="lbl">Contact history</div>
                            {(r.contacts ?? []).length === 0 ? <p className="text-xs text-slate-400">No attempts yet.</p> : (
                              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs">
                                {r.contacts.map((c: any, i: number) => <li key={i}><b>{fmtDT(c.at)}</b> · {CONTACT_STATUS_LABELS[c.outcome as ContactStatus] ?? c.outcome} · {c.channel} · {c.by}{c.notes && <div className="text-slate-500">{c.notes}</div>}</li>)}
                              </ul>
                            )}
                          </div>
                          <details className="text-xs"><summary className="cursor-pointer text-slate-500">Cancel reminder…</summary>
                            <ActionForm action={cancelReminderAction.bind(null, r.id)} className="mt-1 flex gap-1"><input name="reason" className="input py-1" placeholder="Reason" required /><SubmitButton className="btn-secondary btn-sm">Cancel it</SubmitButton></ActionForm>
                          </details>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
