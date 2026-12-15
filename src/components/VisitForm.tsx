"use client";

import ActionForm, { SubmitButton } from "./ActionForm";
import DueDateField from "./DueDateField";
import { VISIT_TYPES } from "@/lib/constants";

export default function VisitForm({ action, visit, doctors, branches, branchId, openFollowups, presets, today }: {
  action: any; visit?: any; doctors: { id: string; name: string }[]; branches: { id: number; name: string }[]; branchId: number;
  openFollowups: { id: string; title: string; due_date: string }[]; presets: { label: string; days: number }[]; today: string;
}) {
  const at = visit?.visit_at_local ?? "";
  return (
    <ActionForm action={action} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="field"><label>Date & time</label><input type="datetime-local" name="visit_at" defaultValue={at} /></div>
        <div className="field"><label>Visit type</label>
          <select name="visit_type" defaultValue={visit?.visit_type ?? "consultation"}>{VISIT_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}</select></div>
        <div className="field"><label>Consulting doctor</label>
          <select name="doctor_id" defaultValue={visit?.doctor_id ?? ""}><option value="">—</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
        <div className="field"><label>Branch</label>
          <select name="branch_id" defaultValue={visit?.branch_id ?? branchId}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div className="field sm:col-span-2"><label>Purpose of visit</label><input name="purpose" defaultValue={visit?.purpose} /></div>
        <div className="field"><label>Weight (kg)</label><input type="number" step="0.01" name="weight_kg" defaultValue={visit?.weight_kg} /></div>
        <div className="field"><label>Temperature (°C)</label><input type="number" step="0.1" name="temperature_c" defaultValue={visit?.temperature_c} /></div>
        <div className="field sm:col-span-4"><label>Symptoms / complaint</label><textarea name="complaint" rows={2} defaultValue={visit?.complaint} /></div>
        <div className="field sm:col-span-2"><label>Diagnosis</label><textarea name="diagnosis" rows={2} defaultValue={visit?.diagnosis} /></div>
        <div className="field sm:col-span-2"><label>Treatment given</label><textarea name="treatment" rows={2} defaultValue={visit?.treatment} /></div>
        <div className="field sm:col-span-4"><label>Medicines prescribed</label><textarea name="prescription" rows={3} defaultValue={visit?.prescription} placeholder="One medicine per line: name, dose, frequency, duration" /></div>
        <div className="field sm:col-span-4"><label>Doctor's notes</label><textarea name="doctor_notes" rows={2} defaultValue={visit?.doctor_notes} /></div>
        <div className="sm:col-span-2"><DueDateField name="follow_up_date" label="Next follow-up date" baseDate={today} defaultValue={visit?.follow_up_date} suggestions={presets} hint="Creates a follow-up reminder (post-surgery reminder if visit type is surgery)." /></div>
        <div className="field sm:col-span-2"><label>Follow-up reason</label><input name="follow_up_reason" defaultValue={visit?.follow_up_reason} placeholder="e.g. Suture removal, review skin" /></div>
      </div>
      {openFollowups.length > 0 && (
        <div className="rounded-lg border border-slate-200 p-3 text-sm">
          <div className="lbl">This visit completes these pending follow-ups</div>
          {openFollowups.map((r) => <label key={r.id} className="flex items-center gap-2"><input type="checkbox" name="complete_reminder" value={r.id} /> {r.title} (due {r.due_date})</label>)}
        </div>
      )}
      <p className="text-xs text-slate-500">Vaccinations, deworming, tick/flea and grooming are recorded with their own forms (batch, dose, next due date) and attach to this visit automatically.</p>
      <SubmitButton>Save visit</SubmitButton>
    </ActionForm>
  );
}
