import { requireUser, hasPerm } from "@/server/auth";
import { q } from "@/server/db";
import { recordContext } from "@/server/record-context";
import { PageHeader, Card } from "@/components/ui";
import { TreatmentForm } from "@/components/RecordForms";
import { recordTickFleaAction } from "@/app/actions/clinical";
import { todayIST } from "@/lib/format";
import { TICK_FLEA_FORMS } from "@/lib/constants";
import type { SP } from "@/server/filters";

export const metadata = { title: "Record tick & flea" };

export default async function Page({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("vaccination.record");
  const ctx = await recordContext(user, await searchParams, "tick_flea");
  const presets = await q<any>("select label, days from vc.interval_presets where kind = 'tick_flea' and active order by sort");
  return (
    <div className="max-w-5xl">
      <PageHeader title="Record tick & flea treatment" subtitle="Choose 'Dispensed' when the product is sold for the owner to give at home." />
      <Card><TreatmentForm action={recordTickFleaAction} kind="tick_flea" {...ctx} presets={presets} forms={TICK_FLEA_FORMS} me={user.id} today={todayIST()} canOverride={hasPerm(user, "inventory.override_expiry")} /></Card>
    </div>
  );
}
