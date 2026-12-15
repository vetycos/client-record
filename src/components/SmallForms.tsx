"use client";
// Small reusable forms bound to server actions.
import ActionForm, { SubmitButton } from "./ActionForm";
import { REMINDER_TYPES, REMINDER_TYPE_LABELS } from "@/lib/constants";

export function UploadForm({ action, visits }: { action: any; visits: { id: string; label: string }[] }) {
  return (
    <ActionForm action={action} resetOnSuccess className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div className="field"><label>Type</label>
          <select name="kind" defaultValue="lab_report">
            <option value="prescription">Prescription</option><option value="lab_report">Lab report</option><option value="xray_scan">X-ray / scan</option>
            <option value="photo">Photograph</option><option value="consent_form">Consent form</option><option value="pet_photo">Profile photo</option><option value="other">Other</option>
          </select></div>
        <div className="field"><label>Visit</label>
          <select name="visit_id"><option value="">— none —</option>{visits.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select></div>
      </div>
      <div className="field"><label>Title</label><input name="title" placeholder="e.g. CBC report" /></div>
      <div className="field"><label>File (image or PDF, max 5 MB)</label><input type="file" name="file" accept="image/*,application/pdf" required /></div>
      <SubmitButton className="btn-secondary btn-sm" pendingText="Uploading…">Upload</SubmitButton>
    </ActionForm>
  );
}

export function ReminderForm({ action }: { action: any }) {
  return (
    <ActionForm action={action} resetOnSuccess className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div className="field"><label>Type</label><select name="reminder_type">{REMINDER_TYPES.map((t) => <option key={t} value={t}>{REMINDER_TYPE_LABELS[t]}</option>)}</select></div>
        <div className="field"><label>Due date</label><input type="date" name="due_date" required /></div>
      </div>
      <div className="field"><label>Title</label><input name="title" required placeholder="e.g. Suture removal" /></div>
      <SubmitButton className="btn-secondary btn-sm">Add reminder</SubmitButton>
    </ActionForm>
  );
}

export function ConfirmButton({ action, label, confirm, className = "btn-ghost btn-sm text-red-600" }: { action: any; label: string; confirm?: string; className?: string }) {
  return (
    <ActionForm action={action} confirm={confirm} successMessage={false}>
      <SubmitButton className={className} pendingText="…">{label}</SubmitButton>
    </ActionForm>
  );
}
