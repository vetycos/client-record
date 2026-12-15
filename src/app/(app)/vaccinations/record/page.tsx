import { requireUser, hasPerm } from "@/server/auth";
import { q } from "@/server/db";
import { recordContext } from "@/server/record-context";
import { PageHeader, Card } from "@/components/ui";
import { VaccinationForm } from "@/components/RecordForms";
import { recordVaccinationAction } from "@/app/actions/clinical";
import { todayIST } from "@/lib/format";
import type { SP } from "@/server/filters";

export const metadata = { title: "Record vaccination" };

export default async function Page({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("vaccination.record");
  const ctx = await recordContext(user, await searchParams, "vaccination");
  const [vaccines, protocols] = await Promise.all([
    q<any>("select * from vc.vaccines where active order by name"),
    q<any>("select * from vc.vaccine_protocols where active order by vaccine_id, sort"),
  ]);
  return (
    <div className="max-w-5xl">
      <PageHeader title="Record vaccination" subtitle="Records the vaccine, batch and expiry, deducts the batch from stock and schedules the next reminder." />
      <Card><VaccinationForm action={recordVaccinationAction} {...ctx} vaccines={vaccines} protocols={protocols} me={user.id} today={todayIST()} canOverride={hasPerm(user, "inventory.override_expiry")} /></Card>
    </div>
  );
}
