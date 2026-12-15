"use client";

import { useState } from "react";
import Link from "next/link";
import ActionForm, { SubmitButton } from "./ActionForm";
import { checkDuplicateAction } from "@/app/actions/clients";

type Dup = { id: string; code: string; name: string; mobile: string; pets: string };

export default function ClientForm({
  action, client, branches, returnTo, compact = false, onDone, submitLabel = "Save client",
}: {
  action: any;
  client?: any;
  branches: { id: number; name: string }[];
  returnTo?: string;
  compact?: boolean;
  onDone?: (s: any) => void;
  submitLabel?: string;
}) {
  const [dups, setDups] = useState<Dup[]>([]);
  async function check(v: string) {
    if (v.replace(/\D/g, "").length >= 10) setDups(await checkDuplicateAction(v, client?.id));
    else setDups([]);
  }
  return (
    <ActionForm action={action} onDone={onDone} className="space-y-4">
      {(state: any) => (
        <>
          {returnTo && <input type="hidden" name="return" value={returnTo} />}
          <div className={`grid gap-3 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
            <div className="field sm:col-span-1"><label>Full name *</label><input name="name" required defaultValue={client?.name} /></div>
            <div className="field"><label>Mobile *</label><input name="mobile" required inputMode="tel" defaultValue={client?.mobile} onBlur={(e) => check(e.target.value)} placeholder="10-digit mobile" /></div>
            <div className="field"><label>WhatsApp</label><input name="whatsapp" inputMode="tel" defaultValue={client?.whatsapp} placeholder="Same as mobile if empty" /></div>
            {!compact && <div className="field"><label>Alternate contact</label><input name="alt_phone" inputMode="tel" defaultValue={client?.alt_phone} /></div>}
            <div className="field"><label>Email</label><input name="email" type="email" defaultValue={client?.email} /></div>
            <div className="field">
              <label>Preferred branch</label>
              <select name="preferred_branch_id" defaultValue={client?.preferred_branch_id ?? ""}>
                <option value="">—</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className={`field ${compact ? "sm:col-span-2" : "sm:col-span-3"}`}><label>Address</label><input name="address" defaultValue={client?.address} /></div>
            {!compact && <div className="field sm:col-span-3"><label>Notes</label><textarea name="notes" rows={2} defaultValue={client?.notes} /></div>}
          </div>
          <div className="flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="consent_reminders" defaultChecked={client ? client.consent_reminders : true} /> Client consents to care reminders (calls / WhatsApp)</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="consent_marketing" defaultChecked={client?.consent_marketing} /> Consents to offers / promotional messages</label>
          </div>
          {dups.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <b>Possible duplicate:</b> this mobile number is already registered to:
              <ul className="ml-4 mt-1 list-disc">
                {dups.map((d) => (
                  <li key={d.id}><Link className="link" href={`/clients/${d.id}`}>{d.name} ({d.code})</Link>{d.pets && ` — pets: ${d.pets}`}</li>
                ))}
              </ul>
              <p className="mt-1">Please use the existing record. Only continue if this is a different person (e.g. a family member sharing the phone).</p>
            </div>
          )}
          {(dups.length > 0 || state?.code === "duplicate") && !client && (
            <label className="flex items-center gap-2 text-sm font-semibold text-amber-800"><input type="checkbox" name="confirm_duplicate" /> I have verified this is a different client</label>
          )}
          <SubmitButton>{submitLabel}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
