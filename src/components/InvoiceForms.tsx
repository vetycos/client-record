"use client";
import { useState } from "react";
import ActionForm, { SubmitButton } from "./ActionForm";

export function PaymentForm({ action, balance }: { action: any; balance: number }) {
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-wrap items-end gap-2">
      <div className="field w-28"><label>Mode</label><select name="mode"><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="other">Other</option></select></div>
      <div className="field w-32"><label>Amount</label><input name="amount" type="number" step="0.01" min="0.01" max={balance} defaultValue={balance} required /></div>
      <div className="field w-40"><label>Reference</label><input name="reference" /></div>
      <SubmitButton className="btn-teal">Receive payment</SubmitButton>
    </ActionForm>
  );
}

function AuthFields({ isAdmin }: { isAdmin: boolean }) {
  return (
    <>
      <div className="field"><label>Reason *</label><input name="reason" required /></div>
      {!isAdmin && (
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-amber-50 p-2">
          <p className="col-span-2 text-xs text-amber-800">An Admin must authorize this with their credentials.</p>
          <div className="field"><label>Admin email</label><input name="auth_email" type="email" required autoComplete="off" /></div>
          <div className="field"><label>Admin password</label><input name="auth_password" type="password" required autoComplete="new-password" /></div>
        </div>
      )}
    </>
  );
}

export function CancelRefund({ cancelAction, refundAction, net, isAdmin }: { cancelAction: any; refundAction: any; net: number; isAdmin: boolean }) {
  const [mode, setMode] = useState<"" | "cancel" | "refund">("");
  return (
    <div>
      <div className="flex gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={() => setMode(mode === "refund" ? "" : "refund")} disabled={net <= 0}>Record refund</button>
        <button type="button" className="btn-secondary btn-sm text-red-600" onClick={() => setMode(mode === "cancel" ? "" : "cancel")}>Cancel invoice</button>
      </div>
      {mode === "cancel" && (
        <ActionForm action={cancelAction} className="mt-3 space-y-2" confirm="Cancel this invoice? Stock will be returned and money received recorded as refunded.">
          <p className="text-xs text-slate-500">Products go back to stock (same batches). All money received ({`₹${net}`}) is recorded as refunded in the original payment modes. Medical records already entered are kept.</p>
          <AuthFields isAdmin={isAdmin} />
          <SubmitButton className="btn-danger btn-sm">Confirm cancellation</SubmitButton>
        </ActionForm>
      )}
      {mode === "refund" && (
        <ActionForm action={refundAction} className="mt-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div className="field"><label>Mode</label><select name="mode"><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="other">Other</option></select></div>
            <div className="field"><label>Amount (max ₹{net})</label><input name="amount" type="number" step="0.01" min="0.01" max={net} required /></div>
          </div>
          <AuthFields isAdmin={isAdmin} />
          <SubmitButton className="btn-danger btn-sm">Record refund</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}

export function DeclineForm({ action }: { action: any }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(true)}>Not given</button>;
  return (
    <ActionForm action={action} className="mt-1 flex gap-1">
      <input name="reason" className="input px-2 py-1 text-xs" placeholder="Why not given?" required />
      <SubmitButton className="btn-secondary btn-sm">Save</SubmitButton>
    </ActionForm>
  );
}
