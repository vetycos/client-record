import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { Card, Empty } from "@/components/ui";
import ActionForm, { SubmitButton } from "@/components/ActionForm";
import { saveServiceCategoryAction, saveServiceAction } from "@/app/actions/settings";
import { inr, label } from "@/lib/format";

export const metadata = { title: "Billing categories & services" };

const KINDS = ["consultation", "grooming", "pet_shop", "medicine", "vaccination", "ultrasound", "surgery", "home_visit", "deworming", "tick_flea", "other"];
const ACTIONS: [string, string][] = [["none", "None"], ["consultation", "Consultation / visit note"], ["vaccination", "Vaccination record"], ["deworming", "Deworming record"], ["tick_flea", "Tick & flea record"], ["grooming", "Grooming record"], ["surgery", "Surgery visit note"]];

export default async function ServicesSettingsPage() {
  await requireUser("settings");
  const [cats, services, doctors, vaccines, products] = await Promise.all([
    q<any>("select c.*, u.name doctor from vc.service_categories c left join vc.users u on u.id = c.doctor_id order by c.sort, c.name"),
    q<any>("select s.*, v.name vaccine, p.name product from vc.services s left join vc.vaccines v on v.id = s.vaccine_id left join vc.products p on p.id = s.product_id order by s.name"),
    q<any>("select id, name from vc.users where role in ('doctor','admin') and active order by name"),
    q<any>("select id, name from vc.vaccines where active order by name"),
    q<any>("select p.id, p.name from vc.products p where p.active order by p.name"),
  ]);
  const ServiceFields = ({ s }: { s?: any }) => (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
      <div className="field lg:col-span-2"><label>Service name</label><input name="name" defaultValue={s?.name} required /></div>
      <div className="field"><label>Category</label><select name="category_id" defaultValue={s?.category_id ?? ""} required><option value="">Choose…</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <div className="field"><label>Price ₹</label><input type="number" name="price" step="0.01" min="0" defaultValue={s?.price ?? ""} required /></div>
      <div className="field"><label>After billing, offer</label><select name="clinical_action" defaultValue={s?.clinical_action ?? "none"}>{ACTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <div className="field"><label>Vaccine (if vaccination)</label><select name="vaccine_id" defaultValue={s?.vaccine_id ?? ""}><option value="">—</option>{vaccines.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
      <div className="field lg:col-span-2"><label>Stock item used (deducted when administered)</label><select name="product_id" defaultValue={s?.product_id ?? ""}><option value="">— none —</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      {s && <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="active" defaultChecked={s.active} /> Active</label>}
    </div>
  );
  return (
    <div className="space-y-4">
      <Card title="Billing categories">
        <p className="mb-3 text-sm text-slate-500">Categories group services on bills and in reports (e.g. “Dr Bhavya – Consultation”). Link a doctor to attribute consultation revenue.</p>
        <div className="space-y-2">
          {cats.map((c) => (
            <ActionForm key={c.id} action={saveServiceCategoryAction.bind(null, c.id)} className="grid items-end gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-6">
              <div className="field sm:col-span-2"><label>Name</label><input name="name" defaultValue={c.name} required /></div>
              <div className="field"><label>Type</label><select name="kind" defaultValue={c.kind}>{KINDS.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select></div>
              <div className="field"><label>Doctor</label><select name="doctor_id" defaultValue={c.doctor_id ?? ""}><option value="">—</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
              <div className="flex items-center gap-3"><div className="field w-16"><label>Order</label><input name="sort" type="number" defaultValue={c.sort} /></div><label className="flex items-center gap-1 pt-4 text-sm"><input type="checkbox" name="active" defaultChecked={c.active} /> Active</label></div>
              <SubmitButton className="btn-secondary">Save</SubmitButton>
            </ActionForm>
          ))}
          <ActionForm action={saveServiceCategoryAction.bind(null, null)} resetOnSuccess className="grid items-end gap-2 rounded-lg border border-dashed border-slate-300 p-2 sm:grid-cols-6">
            <div className="field sm:col-span-2"><label>New category name</label><input name="name" required /></div>
            <div className="field"><label>Type</label><select name="kind" defaultValue="other">{KINDS.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select></div>
            <div className="field"><label>Doctor</label><select name="doctor_id"><option value="">—</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
            <div />
            <SubmitButton>Add category</SubmitButton>
          </ActionForm>
        </div>
      </Card>
      <Card title="Add service">
        <ActionForm action={saveServiceAction.bind(null, null)} resetOnSuccess className="space-y-2"><ServiceFields /><SubmitButton>Add service</SubmitButton></ActionForm>
        <p className="mt-2 text-xs text-slate-500">“After billing, offer” only prompts staff to complete the clinical record. Nothing is marked as administered until a staff member confirms it.</p>
      </Card>
      <Card title={`Services (${services.length})`} pad={false}>
        {services.length === 0 ? <Empty>No services yet. Add your consultation, vaccination, grooming and other services with prices above.</Empty> : (
          <div className="divide-y divide-slate-100">
            {cats.map((c) => {
              const list = services.filter((s) => s.category_id === c.id);
              if (!list.length) return null;
              return (
                <div key={c.id} className="px-4 py-2">
                  <div className="mb-1 text-xs font-bold uppercase text-slate-500">{c.name}</div>
                  {list.map((s) => (
                    <details key={s.id} className="py-1">
                      <summary className="flex cursor-pointer gap-3 text-sm"><span className={s.active ? "font-medium" : "text-slate-400 line-through"}>{s.name}</span><span className="text-slate-500">{inr(s.price)}</span>
                        {s.clinical_action !== "none" && <span className="badge-teal">{label(s.clinical_action)}</span>}{s.vaccine && <span className="text-xs text-slate-400">{s.vaccine}</span>}{s.product && <span className="text-xs text-slate-400">uses {s.product}</span>}</summary>
                      <ActionForm action={saveServiceAction.bind(null, s.id)} className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3"><ServiceFields s={s} /><SubmitButton className="btn-secondary">Save service</SubmitButton></ActionForm>
                    </details>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
