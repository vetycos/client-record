import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { recordContext } from "@/server/record-context";
import { PageHeader, Card } from "@/components/ui";
import { GroomingForm } from "@/components/RecordForms";
import { recordGroomingAction } from "@/app/actions/clinical";
import { todayIST } from "@/lib/format";
import type { SP } from "@/server/filters";

export const metadata = { title: "Record grooming" };

export default async function Page({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("grooming.record");
  const ctx = await recordContext(user, await searchParams, null);
  const presets = await q<any>("select label, days from vc.interval_presets where kind = 'grooming' and active order by sort");
  return (
    <div className="max-w-5xl">
      <PageHeader title="Record grooming" subtitle="Adds the grooming to the pet's history and schedules the next grooming reminder." />
      <Card><GroomingForm action={recordGroomingAction} pet={ctx.pet} item={ctx.item} staff={ctx.staff} me={user.id} today={todayIST()} presets={presets} /></Card>
    </div>
  );
}
