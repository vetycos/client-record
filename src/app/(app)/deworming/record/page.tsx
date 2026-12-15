import { requireUser, hasPerm } from "@/server/auth";
import { q } from "@/server/db";
import { recordContext } from "@/server/record-context";
import { PageHeader, Card } from "@/components/ui";
import { TreatmentForm } from "@/components/RecordForms";
import { recordDewormingAction } from "@/app/actions/clinical";
import { todayIST } from "@/lib/format";
import type { SP } from "@/server/filters";

export const metadata = { title: "Record deworming" };

export default async function Page({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("vaccination.record");
  const ctx = await recordContext(user, await searchParams, "deworming");
  const presets = await q<any>("select label, days from vc.interval_presets where kind = 'deworming' and active order by sort");
  return (
    <div className="max-w-5xl">
      <PageHeader title="Record deworming" />
      <Card><TreatmentForm action={recordDewormingAction} kind="deworming" {...ctx} presets={presets} me={user.id} today={todayIST()} canOverride={hasPerm(user, "inventory.override_expiry")} /></Card>
    </div>
  );
}
