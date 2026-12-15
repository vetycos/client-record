import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { q, one } from "@/server/db";
import { Card, Empty, PageHeader } from "@/components/ui";
import { fmtDateTime, label } from "@/lib/format";

export const dynamic = "force-dynamic";

const FIELDS: [string, string][] = [
  ["visit_at", "Date & time"], ["visit_type", "Visit type"], ["doctor_name", "Doctor"], ["purpose", "Purpose"],
  ["complaint", "Complaint"], ["diagnosis", "Diagnosis"], ["treatment", "Treatment"], ["prescription", "Prescription"],
  ["weight_kg", "Weight (kg)"], ["temperature_c", "Temperature (°C)"], ["doctor_notes", "Doctor's notes"],
  ["follow_up_date", "Follow-up date"], ["follow_up_reason", "Follow-up reason"],
];

const norm = (k: string, v: unknown) =>
  v === null || v === undefined || v === "" ? "" : k === "visit_at" ? String(Math.floor(new Date(v as string).getTime() / 60000)) /* minutes, as displayed */ : String(v);
const show = (k: string, v: unknown) =>
  v === null || v === undefined || v === "" ? "—" : k === "visit_at" ? fmtDateTime(String(v)) : k === "visit_type" ? label(String(v)) : String(v);

/** Every earlier version of a visit's notes, kept by the database on each change. */
export default async function VisitHistoryPage({ params }: { params: Promise<{ id: string; visitId: string }> }) {
  await requireUser("medical.view");
  const { id, visitId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(visitId)) notFound();
  const visit = await one<any>("select v.*, p.name pet from vc.visits v join vc.pets p on p.id = v.pet_id where v.id = $1 and v.pet_id = $2", [visitId, id]);
  if (!visit) notFound();
  const revs = await q<any>(
    `select r.id, r.changed_at, r.operation, r.old_data, u.name changed_by_name
       from vc.record_revisions r left join vc.users u on u.id = r.changed_by
      where r.table_name = 'visits' and r.record_id = $1 order by r.changed_at desc, r.id desc`, [visitId]);
  // versions[0] = current, then each earlier version; a revision's old_data was replaced by the version above it.
  const versions = [{ data: visit, label: "Current version", by: null as string | null, at: visit.updated_at }, ...revs.map((r) => ({ data: r.old_data, label: "Earlier version", by: r.changed_by_name, at: r.changed_at }))];
  return (
    <div className="space-y-4">
      <PageHeader title={`Visit notes history — ${visit.pet}`} subtitle={`Visit ${visit.code} · ${fmtDateTime(visit.visit_at)}`}
        actions={<Link className="btn-secondary" href={`/pets/${id}#visit-${visitId}`}>Back to pet</Link>} />
      <p className="text-sm text-slate-600">Previous notes are never overwritten: the database keeps a copy of every earlier version of this visit, with who changed it and when. Fields that changed are highlighted.</p>
      {revs.length === 0 && <Empty>This visit has not been edited.</Empty>}
      {versions.map((v, i) => {
        const older = versions[i + 1]?.data;
        const replacedBy = i > 0 ? revs[i - 1] : null;
        return (
          <Card key={i} title={i === 0 ? "Current version" : `Version ${versions.length - i}`}>
            <p className="mb-2 text-xs text-slate-500">
              {i === 0 ? `Last saved ${fmtDateTime(v.at)}` : `In effect until ${fmtDateTime(replacedBy.changed_at)}, when it was changed by ${replacedBy.changed_by_name ?? "unknown user"}`}
            </p>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[12rem_1fr]">
              {FIELDS.map(([k, name]) => {
                const changed = older && norm(k, older[k]) !== norm(k, v.data[k]);
                return [
                  <dt key={k + "t"} className="font-semibold text-slate-600">{name}</dt>,
                  <dd key={k + "d"} className={`whitespace-pre-wrap ${changed ? "rounded bg-amber-50 px-1 text-amber-900" : ""}`}>{show(k, v.data[k])}</dd>,
                ];
              })}
            </dl>
          </Card>
        );
      })}
    </div>
  );
}
