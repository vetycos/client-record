"use client";

import { useState } from "react";
import ActionForm, { SubmitButton } from "./ActionForm";
import ClientPicker, { type PickedClient } from "./ClientPicker";
import { clientPetsAction } from "@/app/actions/lookup";
import { createAppointmentAction, appointmentStatusAction } from "@/app/actions/clinical";
import { APPT_TYPES } from "@/lib/constants";

export function NewAppointment({ branches, branchId, staff, initialClient, initialPets, initialPetId, initialType, defaultDate }: {
  branches: { id: number; name: string }[]; branchId: number; staff: { id: string; name: string }[];
  initialClient: PickedClient | null; initialPets: any[]; initialPetId?: string; initialType?: string; defaultDate: string;
}) {
  const [client, setClient] = useState<PickedClient | null>(initialClient);
  const [pets, setPets] = useState<any[]>(initialPets);
  return (
    <ActionForm action={createAppointmentAction} className="space-y-3">
      <div className="field"><label>Client *</label>
        <ClientPicker value={client} onChange={async (c) => { setClient(c); setPets(c ? await clientPetsAction(c.id) : []); }} /></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="field"><label>Pet</label><select name="pet_id" defaultValue={initialPetId ?? ""}><option value="">—</option>{pets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div className="field"><label>Type *</label><select name="appt_type" defaultValue={initialType ?? "consultation"}>{APPT_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}</select></div>
        <div className="field"><label>Date & time *</label><input type="datetime-local" name="scheduled_at" defaultValue={`${defaultDate}T10:00`} required /></div>
        <div className="field"><label>Duration (min)</label><input type="number" name="duration_min" defaultValue={30} min={5} step={5} /></div>
        <div className="field"><label>Doctor / staff</label><select name="staff_id"><option value="">—</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="field"><label>Branch</label><select name="branch_id" defaultValue={branchId}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
      </div>
      <div className="field"><label>Notes</label><input name="notes" /></div>
      <SubmitButton>Book appointment</SubmitButton>
    </ActionForm>
  );
}

export function ApptStatus({ id, status }: { id: string; status: string }) {
  const [resched, setResched] = useState(false);
  const act = appointmentStatusAction.bind(null, id);
  const Btn = ({ s, label }: { s: string; label: string }) => (
    <ActionForm action={act} successMessage={false}><input type="hidden" name="status" value={s} /><SubmitButton className="btn-ghost btn-sm" pendingText="…">{label}</SubmitButton></ActionForm>
  );
  if (status === "cancelled" || status === "completed" || status === "no_show") return null;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {status === "scheduled" && <Btn s="checked_in" label="Check in" />}
      <Btn s="completed" label="Complete" />
      {status === "scheduled" && <Btn s="no_show" label="No-show" />}
      <Btn s="cancelled" label="Cancel" />
      <button type="button" className="btn-ghost btn-sm" onClick={() => setResched(!resched)}>Reschedule</button>
      {resched && (
        <ActionForm action={act} className="flex gap-1"><input type="hidden" name="status" value="scheduled" />
          <input type="datetime-local" name="scheduled_at" className="input py-1" required /><SubmitButton className="btn-secondary btn-sm">Save</SubmitButton></ActionForm>
      )}
    </div>
  );
}
