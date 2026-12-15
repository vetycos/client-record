import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { q, one } from "@/server/db";
import { PageHeader, Card } from "@/components/ui";
import VisitForm from "@/components/VisitForm";
import { saveVisitAction } from "@/app/actions/clients";
import { todayIST } from "@/lib/format";
import type { SP } from "@/server/filters";

export default async function VisitPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const user = await requireUser("medical.edit");
  const { id } = await params;
  const { id: visitId } = await searchParams;
  const pet = await one("select p.id, p.name, p.code, c.name client from vc.pets p join vc.clients c on c.id = p.client_id where p.id = $1", [id]);
  if (!pet) notFound();
  const visit = visitId
    ? await one(`select v.*, to_char(v.visit_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI') visit_at_local from vc.visits v where id = $1 and pet_id = $2`, [visitId, id])
    : null;
  if (visitId && !visit) notFound();
  const [doctors, branches, openFollowups, presets] = await Promise.all([
    q("select id, name from vc.users where active and role in ('doctor','admin') order by role desc, name"),
    q("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]),
    q<any>("select id, title, due_date from vc.reminders where pet_id = $1 and status = 'open' and reminder_type in ('medical_followup','post_surgery','other') and coalesce(source_id::text,'') <> coalesce($2,'') order by due_date", [id, visitId ?? null]),
    q<any>("select label, days from vc.interval_presets where kind = 'follow_up' and active order by sort"),
  ]);
  return (
    <div className="max-w-5xl">
      <PageHeader title={`${visit ? "Edit visit" : "New visit"} — ${pet.name}`} subtitle={`${pet.code} · Owner ${pet.client}${visit ? ` · ${visit.code}` : ""}`} />
      <Card>
        <VisitForm action={saveVisitAction.bind(null, id, visitId ?? null)} visit={visit ?? { doctor_id: user.role === "doctor" ? user.id : null }} doctors={doctors}
          branches={branches} branchId={user.branchId} openFollowups={openFollowups} presets={presets} today={todayIST()} />
      </Card>
    </div>
  );
}
