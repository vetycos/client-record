"use client";
import ActionForm, { SubmitButton } from "./ActionForm";

export default function MergeForm({ action }: { action: any }) {
  return (
    <ActionForm action={action} className="space-y-2" confirm="Link the duplicate into this client? Its pets, invoices and history will move here.">
      <div className="field"><label>Duplicate client ID</label><input name="dup_code" placeholder="C-000xx" required /></div>
      <label className="flex items-start gap-2 text-xs text-slate-600"><input type="checkbox" name="verified" className="mt-0.5" /> I verified with the client that both records are the same person.</label>
      <SubmitButton className="btn-secondary btn-sm">Link duplicate into this client</SubmitButton>
    </ActionForm>
  );
}
