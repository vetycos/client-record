"use client";
import ActionForm, { SubmitButton } from "./ActionForm";
import { addExpenseAction } from "@/app/actions/billing";

export default function ExpenseForm({ branches, branchId, today }: { branches: { id: number; name: string }[]; branchId: number; today: string }) {
  return (
    <ActionForm action={addExpenseAction} resetOnSuccess className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div className="field"><label>Date</label><input type="date" name="spent_on" defaultValue={today} required /></div>
        <div className="field"><label>Branch</label><select name="branch_id" defaultValue={branchId}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div className="field"><label>Category</label><input name="category" list="exp-cats" required /><datalist id="exp-cats">{["Rent","Salaries","Utilities","Supplies","Maintenance","Transport","Staff welfare","Marketing","Other"].map((c) => <option key={c} value={c} />)}</datalist></div>
        <div className="field"><label>Amount ₹</label><input type="number" name="amount" step="0.01" min="0.01" required /></div>
        <div className="field"><label>Mode</label><select name="mode"><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank">Bank</option><option value="other">Other</option></select></div>
      </div>
      <div className="field"><label>Description</label><input name="description" /></div>
      <SubmitButton>Save expense</SubmitButton>
    </ActionForm>
  );
}
