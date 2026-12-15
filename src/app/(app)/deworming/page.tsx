import { requireUser } from "@/server/auth";
import TrackerView from "@/components/TrackerView";
import type { SP } from "@/server/filters";

export const metadata = { title: "Deworming" };

export default async function Page({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("medical.view");
  return <TrackerView type="deworming" title="Deworming tracker" basePath="/deworming" sp={await searchParams} user={user} recordLabel="+ Record deworming"
    subtitle="Next due dates are set by the veterinarian when deworming is recorded." />;
}
