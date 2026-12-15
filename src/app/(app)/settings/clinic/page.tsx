import { requireUser } from "@/server/auth";
import { q, one } from "@/server/db";
import { Card } from "@/components/ui";
import ActionForm, { SubmitButton } from "@/components/ActionForm";
import { saveClinicAction, saveBillingSettingsAction, saveBranchAction } from "@/app/actions/settings";

export const metadata = { title: "Clinic settings" };

export default async function ClinicSettingsPage() {
  await requireUser("settings");
  const [clinic, billing, branches] = await Promise.all([
    one<{ value: any }>("select value from vc.settings where key = 'clinic'").then((r) => r?.value ?? {}),
    one<{ value: any }>("select value from vc.settings where key = 'billing'").then((r) => r?.value ?? {}),
    q<any>("select * from vc.branches order by id"),
  ]);
  const F = (k: string, l: string, extra: any = {}) => <div className="field"><label>{l}</label><input name={k} defaultValue={clinic[k] ?? ""} {...extra} /></div>;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Clinic details (printed on invoices)" className="lg:col-span-2">
          <ActionForm action={saveClinicAction} className="space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              {F("name", "Clinic name", { required: true })}{F("tagline", "Tagline")}{F("city", "City / state")}{F("phone", "Phone")}{F("email", "Email", { type: "email" })}{F("gstin", "GSTIN (optional)")}
            </div>
            <div className="field"><label>Invoice footer</label><textarea name="invoice_footer" rows={2} defaultValue={clinic.invoice_footer ?? ""} /></div>
            <SubmitButton>Save clinic details</SubmitButton>
          </ActionForm>
        </Card>
        <Card title="Billing & stock rules">
          <ActionForm action={saveBillingSettingsAction} className="space-y-3">
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="allow_negative_stock" defaultChecked={!!billing.allow_negative_stock} className="mt-1" />
              <span>Allow billing products when the system shows insufficient stock (stock goes negative until corrected). <b>Recommended: off.</b></span></label>
            <p className="text-xs text-slate-500">Expired batches can never be sold or administered without an authorized override, whatever this setting.</p>
            <SubmitButton>Save</SubmitButton>
          </ActionForm>
        </Card>
      </div>
      <Card title="Branches">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {branches.map((b) => (
            <div key={b.id} className="rounded-lg border border-slate-200 p-3">
              <div className="mb-2 text-xs font-semibold uppercase text-slate-500">Code {b.code} · used in invoice numbers</div>
              <ActionForm action={saveBranchAction.bind(null, b.id)} className="space-y-2">
                <div className="field"><label>Name</label><input name="name" defaultValue={b.name} required /></div>
                <div className="field"><label>Address</label><input name="address" defaultValue={b.address ?? ""} /></div>
                <div className="grid grid-cols-2 gap-2"><div className="field"><label>Phone</label><input name="phone" defaultValue={b.phone ?? ""} /></div><div className="field"><label>Email</label><input name="email" defaultValue={b.email ?? ""} /></div></div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={b.active} /> Active</label>
                <SubmitButton className="btn-secondary">Save branch</SubmitButton>
              </ActionForm>
            </div>
          ))}
          <div className="rounded-lg border border-dashed border-slate-300 p-3">
            <div className="mb-2 text-xs font-semibold uppercase text-slate-500">Add branch</div>
            <ActionForm action={saveBranchAction.bind(null, null)} resetOnSuccess className="space-y-2">
              <div className="grid grid-cols-3 gap-2"><div className="field"><label>Code</label><input name="code" maxLength={4} required placeholder="e.g. GN" /></div><div className="field col-span-2"><label>Name</label><input name="name" required /></div></div>
              <div className="field"><label>Address</label><input name="address" /></div>
              <div className="grid grid-cols-2 gap-2"><div className="field"><label>Phone</label><input name="phone" /></div><div className="field"><label>Email</label><input name="email" /></div></div>
              <SubmitButton className="btn-secondary">Add branch</SubmitButton>
            </ActionForm>
          </div>
        </div>
      </Card>
    </div>
  );
}
