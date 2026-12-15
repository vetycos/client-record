import { requireUser } from "@/server/auth";
import TrackerView from "@/components/TrackerView";
import type { SP } from "@/server/filters";

export const metadata = { title: "Vaccinations" };

export default async function Page({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("medical.view");
  return <TrackerView type="vaccination" title="Vaccination tracker" basePath="/vaccinations" sp={await searchParams} user={user} recordLabel="+ Record vaccination"
    subtitle="Reminders come from the next due date entered/approved by the veterinarian. A pet due tomorrow appears in Due Tomorrow automatically." />;
}
