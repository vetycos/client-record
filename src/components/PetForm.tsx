"use client";

import { useState } from "react";
import ActionForm, { SubmitButton } from "./ActionForm";
import ClientPicker, { type PickedClient } from "./ClientPicker";

const SPECIES = ["Dog", "Cat", "Rabbit", "Bird", "Guinea Pig", "Hamster", "Turtle", "Other"];

export default function PetForm({ action, pet, client, returnTo, compact = false, onDone, submitLabel = "Save pet" }: {
  action: any; pet?: any; client?: PickedClient | null; returnTo?: string; compact?: boolean; onDone?: (s: any) => void; submitLabel?: string;
}) {
  const [owner, setOwner] = useState<PickedClient | null>(client ?? null);
  const [useAge, setUseAge] = useState(!pet?.dob);
  return (
    <ActionForm action={action} onDone={onDone} className="space-y-4">
      {(state: any) => (
        <>
          {returnTo && <input type="hidden" name="return" value={returnTo} />}
          {!compact && (
            <div className="field"><label>Owner *</label>
              {pet ? <input type="hidden" name="client_id" value={pet.client_id} /> : <ClientPicker value={owner} onChange={setOwner} />}
              {pet && <div className="text-sm text-slate-600">{pet.client_name}</div>}
            </div>
          )}
          {compact && <input type="hidden" name="client_id" value={client?.id ?? ""} />}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="field"><label>Pet name *</label><input name="name" required defaultValue={pet?.name} /></div>
            <div className="field"><label>Species *</label>
              <select name="species" defaultValue={pet?.species ?? "Dog"}>{SPECIES.map((s) => <option key={s}>{s}</option>)}</select></div>
            <div className="field"><label>Breed</label><input name="breed" defaultValue={pet?.breed} /></div>
            <div className="field"><label>Gender</label>
              <select name="gender" defaultValue={pet?.gender ?? ""}><option value="">—</option><option>Male</option><option>Female</option><option>Unknown</option></select></div>
            <div className="field"><label>Sterilized</label>
              <select name="sterilized" defaultValue={pet?.sterilized ?? "Unknown"}><option>Unknown</option><option>Yes</option><option>No</option></select></div>
            <div className="field"><label>Weight (kg)</label><input name="weight_kg" type="number" step="0.01" min="0" defaultValue={pet?.weight_kg} /></div>
            <div className="field sm:col-span-3">
              <label>Age</label>
              <div className="mb-2 flex gap-4 text-sm">
                <label className="flex items-center gap-1 normal-case"><input type="radio" checked={!useAge} onChange={() => setUseAge(false)} /> Date of birth</label>
                <label className="flex items-center gap-1 normal-case"><input type="radio" checked={useAge} onChange={() => setUseAge(true)} /> Approximate age</label>
              </div>
              {useAge ? (
                <div className="flex gap-2">
                  <input name="age_years" type="number" min="0" max="30" placeholder="Years" className="max-w-[120px]" />
                  <input name="age_months" type="number" min="0" max="11" placeholder="Months" className="max-w-[120px]" />
                  {pet?.dob && <span className="self-center text-xs text-slate-400">Current DOB {pet.dob}{pet.dob_estimated ? " (estimated)" : ""} is kept if left blank.</span>}
                  {pet?.dob && <input type="hidden" name="dob" value={pet.dob} />}
                  {pet?.dob && <input type="hidden" name="dob_estimated" value={pet.dob_estimated ? "on" : ""} />}
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <input name="dob" type="date" defaultValue={pet?.dob} className="max-w-[200px]" />
                  <label className="flex items-center gap-1 text-sm normal-case"><input type="checkbox" name="dob_estimated" defaultChecked={pet?.dob_estimated} /> Estimated</label>
                </div>
              )}
            </div>
            <div className="field"><label>Colour</label><input name="colour" defaultValue={pet?.colour} /></div>
            <div className="field"><label>Microchip no.</label><input name="microchip" defaultValue={pet?.microchip} /></div>
            <div className="field"><label>Allergies</label><input name="allergies" defaultValue={pet?.allergies} placeholder="e.g. Chicken, penicillin" /></div>
            {!compact && <div className="field sm:col-span-3"><label>Existing medical conditions</label><textarea name="conditions" rows={2} defaultValue={pet?.conditions} /></div>}
            {!compact && <div className="field sm:col-span-3"><label>Special medical notes</label><textarea name="medical_notes" rows={2} defaultValue={pet?.medical_notes} /></div>}
          </div>
          {pet && (
            <div className="flex gap-5 text-sm">
              <input type="hidden" name="active_present" value="1" />
              <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={pet.active} /> Active patient</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="deceased" defaultChecked={pet.deceased} /> Deceased (stops reminders)</label>
            </div>
          )}
          {state?.code === "duplicate" && <label className="flex items-center gap-2 text-sm font-semibold text-amber-800"><input type="checkbox" name="confirm_duplicate" /> This is genuinely a different pet with the same name</label>}
          <SubmitButton>{submitLabel}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
