import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { completeReminder } from "@/app/actions";
import ReminderBadge from "@/components/ReminderBadge";
import { formatDate, getDueStatus } from "@/lib/dates";
import { REMINDER_LABELS, type ReminderWithPet } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createClient();

  const { data: reminders, error } = await supabase
    .from("reminders")
    .select("*, pets(id, name, owner_name, owner_phone)")
    .eq("status", "pending")
    .order("due_date", { ascending: true });

  if (error) {
    return <p className="text-red-600">Failed to load reminders: {error.message}</p>;
  }

  const list = (reminders ?? []) as unknown as ReminderWithPet[];
  const overdue = list.filter((r) => getDueStatus(r.due_date) === "overdue");
  const soon = list.filter((r) => getDueStatus(r.due_date) === "soon");
  const upcoming = list.filter((r) => getDueStatus(r.due_date) === "upcoming");

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-brand-700">Reminders</h1>
        <Link href="/pets/new" className="btn-primary">
          + Add Pet
        </Link>
      </div>

      {list.length === 0 && (
        <p className="card text-center text-gray-500">
          No pending reminders. Add a pet and set reminders from their profile page.
        </p>
      )}

      <Section title="Overdue" items={overdue} emptyText="Nothing overdue." />
      <Section title="Due in the next 7 days" items={soon} emptyText="Nothing due soon." />
      <Section title="Upcoming" items={upcoming} emptyText="Nothing further out." />
    </div>
  );
}

function Section({
  title,
  items,
  emptyText,
}: {
  title: string;
  items: ReminderWithPet[];
  emptyText: string;
}) {
  if (items.length === 0) return null;

  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
        {title} ({items.length})
      </h2>
      <ul className="space-y-2">
        {items.map((r) => (
          <li key={r.id} className="card flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/pets/${r.pets?.id}`}
                  className="font-semibold text-brand-700 hover:underline"
                >
                  {r.pets?.name ?? "Unknown pet"}
                </Link>
                <span className="text-sm text-gray-500">
                  {REMINDER_LABELS[r.reminder_type]}
                </span>
                <ReminderBadge dueDate={r.due_date} />
              </div>
              <p className="mt-1 text-sm text-gray-500">
                Owner: {r.pets?.owner_name}
                {r.pets?.owner_phone ? ` · ${r.pets.owner_phone}` : ""} · Due{" "}
                {formatDate(r.due_date)}
              </p>
              {r.notes && <p className="mt-1 text-sm text-gray-600">{r.notes}</p>}
            </div>
            <form
              action={async () => {
                "use server";
                await completeReminder(r.id, r.pet_id);
              }}
            >
              <button type="submit" className="btn-secondary whitespace-nowrap">
                Mark done
              </button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
