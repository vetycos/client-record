import Link from "next/link";
import { requireUser } from "@/server/auth";
import TrackerView from "@/components/TrackerView";
import type { SP } from "@/server/filters";

export const metadata = { title: "Grooming" };

export default async function Page({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("reminders");
  return (
    <TrackerView type="grooming" title="Grooming" basePath="/grooming" sp={await searchParams} user={user} recordLabel="+ Record grooming" recordPerm="grooming.record"
      subtitle="Pets due for grooming. Book or reschedule grooming appointments from each reminder.">
      <div className="mb-3 flex gap-2"><Link className="btn-secondary btn-sm" href="/appointments?type=grooming">Grooming appointments</Link><Link className="btn-secondary btn-sm" href="/appointments?new=1&type=grooming">+ Book grooming</Link></div>
    </TrackerView>
  );
}
