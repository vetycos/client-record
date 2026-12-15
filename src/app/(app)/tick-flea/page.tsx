import { requireUser } from "@/server/auth";
import TrackerView from "@/components/TrackerView";
import type { SP } from "@/server/filters";

export const metadata = { title: "Tick & Flea" };

export default async function Page({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("medical.view");
  return <TrackerView type="tick_flea" title="Tick & flea tracker" basePath="/tick-flea" sp={await searchParams} user={user} recordLabel="+ Record tick & flea"
    subtitle="Treatments administered in clinic and products dispensed for home use (tracked separately, never marked as administered)." />;
}
