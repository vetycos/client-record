import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { Card, Empty } from "@/components/ui";
import ActionForm, { SubmitButton } from "@/components/ActionForm";
import { saveVaccineAction, saveProtocolAction, savePresetAction } from "@/app/actions/settings";
import { label } from "@/lib/format";

export const metadata = { title: "Vaccines & intervals" };

const SPECIES = ["Dog", "Cat", "Rabbit", "Bird", "Other"];
const KINDS: [string, string][] = [["deworming", "Deworming"], ["tick_flea", "Tick & flea"], ["grooming", "Grooming"], ["follow_up", "Medical follow-up"]];

export default async function ClinicalSettingsPage() {
  await requireUser("clinical.config");
  const [vaccines, protocols, presets, products] = await Promise.all([
    q<any>("select v.*, p.name product from vc.vaccines v left join vc.products p on p.id = v.product_id order by v.active desc, v.name"),
    q<any>("select * from vc.vaccine_protocols order by vaccine_id, species, sort, id"),
    q<any>("select * from vc.interval_presets order by kind, sort, days"),
    q<any>("select p.id, p.name from vc.products p join vc.product_categories c on c.id = p.category_id where p.active and (p.clinical_use = 'vaccination' or c.name = 'Vaccines') order by p.name"),
  ]);
  const VaccineFields = ({ v }: { v?: any }) => (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <div className="field"><label>Vaccine name</label><input name="name" defaultValue={v?.name} required /></div>
      <div className="field"><label>Protects against</label><input name="diseases" defaultValue={v?.diseases ?? ""} /></div>
      <div className="field"><label>Usual manufacturer</label><input name="manufacturer" defaultValue={v?.default_manufacturer ?? ""} /></div>
      <div className="field"><label>Stock item (vial)</label><select name="product_id" defaultValue={v?.product_id ?? ""}><option value="">—</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <div className="field sm:col-span-2"><label>Species</label><div className="flex flex-wrap gap-3 pt-1">{SPECIES.map((s) => <label key={s} className="flex items-center gap-1 text-sm"><input type="checkbox" name="species" value={s} defaultChecked={(v?.species ?? ["Dog"]).includes(s)} /> {s}</label>)}</div></div>
      <div className="field"><label>Notes</label><input name="notes" defaultValue={v?.notes ?? ""} /></div>
      {v && <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="active" defaultChecked={v.active} /> Active</label>}
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
        Nothing here is pre-set by the software. The veterinarians decide the protocols and intervals. They only <b>suggest</b> a next-due date when recording a treatment; the doctor can always change it.
      </div>
      <Card title="Vaccines & protocols">
        <div className="space-y-3">
          {vaccines.map((v) => {
            const steps = protocols.filter((p) => p.vaccine_id === v.id);
            return (
              <details key={v.id} className="rounded-lg border border-slate-200 p-3">
                <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                  <span className={`font-semibold ${v.active ? "text-navy-800" : "text-slate-400 line-through"}`}>{v.name}</span>
                  <span className="text-xs text-slate-500">{v.species.join(", ")}</span>
                  <span className={steps.length ? "badge-teal" : "badge-amber"}>{steps.length ? `${steps.length} protocol step(s)` : "no protocol configured"}</span>
                </summary>
                <div className="mt-3 space-y-3">
                  <ActionForm action={saveVaccineAction.bind(null, v.id)} className="space-y-2"><VaccineFields v={v} /><SubmitButton className="btn-secondary">Save vaccine</SubmitButton></ActionForm>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <div className="mb-2 text-xs font-bold uppercase text-slate-500">Protocol steps</div>
                    {steps.map((p) => (
                      <ActionForm key={p.id} action={saveProtocolAction.bind(null, p.id)} className="mb-2 grid items-end gap-2 sm:grid-cols-8">
                        <input type="hidden" name="vaccine_id" value={v.id} />
                        <div className="field"><label>Species</label><select name="species" defaultValue={p.species}>{SPECIES.map((s) => <option key={s}>{s}</option>)}</select></div>
                        <div className="field sm:col-span-2"><label>Step</label><input name="step_label" defaultValue={p.step_label} required /></div>
                        <div className="field"><label>Min age (wks)</label><input type="number" name="min_age_weeks" defaultValue={p.min_age_weeks ?? ""} /></div>
                        <div className="field"><label>Next due after (days)</label><input type="number" name="next_due_after_days" defaultValue={p.next_due_after_days ?? ""} /></div>
                        <div className="field"><label>Order</label><input type="number" name="sort" defaultValue={p.sort} /></div>
                        <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" name="active" defaultChecked={p.active} /> Active</label>
                        <SubmitButton className="btn-secondary btn-sm">Save</SubmitButton>
                        <div className="field sm:col-span-8"><input name="notes" defaultValue={p.notes ?? ""} placeholder="Notes for the doctor" aria-label="Notes" /></div>
                      </ActionForm>
                    ))}
                    <ActionForm action={saveProtocolAction.bind(null, null)} resetOnSuccess className="grid items-end gap-2 border-t border-slate-200 pt-2 sm:grid-cols-8">
                      <input type="hidden" name="vaccine_id" value={v.id} />
                      <div className="field"><label>Species</label><select name="species" defaultValue={v.species[0]}>{SPECIES.map((s) => <option key={s}>{s}</option>)}</select></div>
                      <div className="field sm:col-span-2"><label>New step</label><input name="step_label" required placeholder="e.g. Primary dose 1, Annual booster" /></div>
                      <div className="field"><label>Min age (wks)</label><input type="number" name="min_age_weeks" /></div>
                      <div className="field"><label>Next due after (days)</label><input type="number" name="next_due_after_days" /></div>
                      <div className="field"><label>Order</label><input type="number" name="sort" defaultValue={steps.length + 1} /></div>
                      <div />
                      <SubmitButton className="btn-primary btn-sm">Add step</SubmitButton>
                    </ActionForm>
                  </div>
                </div>
              </details>
            );
          })}
          {vaccines.length === 0 && <Empty>No vaccines yet.</Empty>}
          <details className="rounded-lg border border-dashed border-slate-300 p-3">
            <summary className="cursor-pointer font-semibold text-navy-700">+ Add vaccine</summary>
            <ActionForm action={saveVaccineAction.bind(null, null)} resetOnSuccess className="mt-3 space-y-2"><VaccineFields /><SubmitButton>Add vaccine</SubmitButton></ActionForm>
          </details>
        </div>
      </Card>
      <Card title="Interval presets (deworming, tick & flea, grooming, follow-ups)">
        <p className="mb-3 text-sm text-slate-500">These appear as one-click suggestions for the next-due date on record forms.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {KINDS.map(([k, l]) => (
            <div key={k} className="rounded-lg border border-slate-200 p-3">
              <div className="mb-2 font-semibold text-navy-800">{l}</div>
              {presets.filter((p) => p.kind === k).map((p) => (
                <ActionForm key={p.id} action={savePresetAction.bind(null, p.id)} className="mb-2 grid items-end gap-2 grid-cols-6">
                  <input type="hidden" name="kind" value={k} />
                  <div className="field col-span-2"><label>Label</label><input name="label" defaultValue={p.label} required /></div>
                  <div className="field"><label>Days</label><input type="number" name="days" min="1" defaultValue={p.days} required /></div>
                  <div className="field"><label>Order</label><input type="number" name="sort" defaultValue={p.sort} /></div>
                  <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" name="active" defaultChecked={p.active} /> On</label>
                  <SubmitButton className="btn-secondary btn-sm">Save</SubmitButton>
                </ActionForm>
              ))}
              <ActionForm action={savePresetAction.bind(null, null)} resetOnSuccess className="grid items-end gap-2 border-t border-slate-100 pt-2 grid-cols-6">
                <input type="hidden" name="kind" value={k} />
                <div className="field col-span-2"><label>New label</label><input name="label" required placeholder={`e.g. ${label(k)} – 3 months`} /></div>
                <div className="field"><label>Days</label><input type="number" name="days" min="1" required /></div>
                <div className="field"><label>Order</label><input type="number" name="sort" /></div>
                <div />
                <SubmitButton className="btn-primary btn-sm">Add</SubmitButton>
              </ActionForm>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
