import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { completeReminder, markReminderContacted } from "@/app/actions";
import { formatDate, daysFromNow, today, getDueStatus } from "@/lib/dates";
import { REMINDER_LABELS, type ReminderWithPet } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createClient();
  const t = today();
  const soon = daysFromNow(7);

  const [
    { data: reminders, error },
    { count: ownerCount },
    { count: activePetCount },
    { count: visitsTodayCount },
  ] = await Promise.all([
    supabase
      .from("reminders")
      .select("*, pets(id, code, name, owners(name, mobile))")
      .eq("status", "pending")
      .lte("due_date", soon)
      .order("due_date", { ascending: true })
      .limit(30),
    supabase.from("owners").select("*", { count: "exact", head: true }),
    supabase.from("pets").select("*", { count: "exact", head: true }).eq("active", true),
    supabase.from("visits").select("*", { count: "exact", head: true }).eq("visit_date", t),
  ]);

  if (error) {
    return <p className="text-red-600">Failed to load reminders: {error.message}</p>;
  }

  const list = (reminders ?? []) as unknown as ReminderWithPet[];
  const overdueCount = list.filter((r) => r.due_date < t).length;
  const dueTodayCount = list.filter((r) => r.due_date === t).length;
  const next7Count = list.filter((r) => r.due_date > t).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-brand-700">Vetycos Command Centre</h1>
          <p className="text-sm text-gray-500">Today: {formatDate(t)}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/owners/new" className="btn-primary">
            + Register Owner
          </Link>
          <Link href="/pets/new" className="btn-primary">
            + Register Pet
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile label="Owners" value={ownerCount ?? 0} href="/owners" />
        <StatTile label="Active Pets" value={activePetCount ?? 0} href="/pets" />
        <StatTile label="Visits Today" value={visitsTodayCount ?? 0} />
        <StatTile label="Due Today" value={dueTodayCount} />
        <StatTile label="Overdue" value={overdueCount} tone="overdue" />
        <StatTile label="Next 7 Days" value={next7Count} />
      </div>

      <div className="card">
        <h2 className="mb-3 text-lg font-bold text-gray-800">Attention Required</h2>
        <RemindersTable reminders={list} />
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  href,
  tone,
}: {
  label: string;
  value: number;
  href?: string;
  tone?: "overdue";
}) {
  const valueClass = tone === "overdue" ? "text-red-600" : "text-brand-700";
  const content = (
    <div className="stat-tile">
      <p className={`text-2xl font-extrabold ${valueClass}`}>{value}</p>
      <p className="text-xs uppercase tracking-wide text-gray-500">{label}</p>
    </div>
  );
  return href ? <Link href={href}>{content}</Link> : content;
}

export function RemindersTable({ reminders }: { reminders: ReminderWithPet[] }) {
  if (reminders.length === 0) {
    return <p className="py-6 text-center text-sm text-gray-500">No pending reminders in the next 7 days.</p>;
  }

  const t = today();

  return (
    <div className="overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            <th>Due</th>
            <th>Pet</th>
            <th>Owner</th>
            <th>Reminder</th>
            <th>Type</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {reminders.map((r) => {
            const status = getDueStatus(r.due_date);
            const dueClass =
              r.status === "done"
                ? "status-done"
                : r.due_date < t
                  ? "status-overdue"
                  : status === "soon"
                    ? "status-soon"
                    : "";
            return (
              <tr key={r.id}>
                <td className={dueClass}>{formatDate(r.due_date)}</td>
                <td>
                  <Link href={`/pets/${r.pets?.id}`} className="font-bold text-brand-700 hover:underline">
                    {r.pets?.name}
                  </Link>
                  <br />
                  <span className="text-xs text-gray-400">{r.pets?.code}</span>
                </td>
                <td>
                  {r.pets?.owners?.name}
                  <br />
                  <span className="text-xs text-gray-400">{r.pets?.owners?.mobile}</span>
                </td>
                <td>{r.title}</td>
                <td>
                  <span className="pill">{REMINDER_LABELS[r.reminder_type]}</span>
                </td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    <form
                      action={async () => {
                        "use server";
                        await markReminderContacted(r.id, r.pet_id);
                      }}
                    >
                      <button type="submit" className="btn-secondary whitespace-nowrap">
                        Contacted
                      </button>
                    </form>
                    <form
                      action={async () => {
                        "use server";
                        await completeReminder(r.id, r.pet_id);
                      }}
                    >
                      <button type="submit" className="btn-primary whitespace-nowrap">
                        Complete
                      </button>
                    </form>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
