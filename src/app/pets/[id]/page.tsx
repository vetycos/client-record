import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { addVisit, addReminder, completeReminder, deleteReminder } from "@/app/actions";
import ReminderBadge from "@/components/ReminderBadge";
import { formatDate, daysFromNow, today } from "@/lib/dates";
import {
  REMINDER_LABELS,
  type PetWithClient,
  type Visit,
  type Reminder,
  type ReminderType,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const REMINDER_TYPES: ReminderType[] = [
  "vaccination",
  "deworming",
  "tick_flea",
  "follow_up",
  "next_grooming",
];

export default async function PetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: pet, error: petError }, { data: visits }, { data: reminders }] = await Promise.all([
    supabase.from("pets").select("*, clients(*)").eq("id", id).single(),
    supabase
      .from("visits")
      .select("*")
      .eq("pet_id", id)
      .order("visit_date", { ascending: false }),
    supabase
      .from("reminders")
      .select("*")
      .eq("pet_id", id)
      .order("status", { ascending: true })
      .order("due_date", { ascending: true }),
  ]);

  if (petError || !pet) notFound();

  const typedPet = pet as unknown as PetWithClient;
  const typedVisits = (visits ?? []) as Visit[];
  const typedReminders = (reminders ?? []) as Reminder[];
  const pending = typedReminders.filter((r) => r.status === "pending");
  const done = typedReminders.filter((r) => r.status === "done");

  const boundAddVisit = addVisit.bind(null, typedPet.id);
  const boundAddReminder = addReminder.bind(null, typedPet.id);

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-brand-700">
            {typedPet.name} <span className="text-lg font-normal text-gray-400">{typedPet.code}</span>
          </h1>
          <p className="text-sm text-gray-500">
            {typedPet.species}
            {typedPet.breed ? ` · ${typedPet.breed}` : ""}
            {typedPet.color ? ` · ${typedPet.color}` : ""}
          </p>
          <p className="mt-1 text-sm text-gray-600">
            Client:{" "}
            {typedPet.clients ? (
              <Link href={`/clients/${typedPet.clients.id}`} className="text-brand-600 hover:underline">
                {typedPet.clients.name} ({typedPet.clients.code})
              </Link>
            ) : (
              "—"
            )}
            {typedPet.clients?.phone ? ` · ${typedPet.clients.phone}` : ""}
            {typedPet.clients?.email ? ` · ${typedPet.clients.email}` : ""}
          </p>
          {typedPet.notes && <p className="mt-1 text-sm text-gray-500">Notes: {typedPet.notes}</p>}
        </div>
        <Link href={`/pets/${typedPet.id}/edit`} className="btn-secondary">
          Edit
        </Link>
      </div>

      {/* Reminders */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-gray-800">Reminders</h2>

        <ul className="space-y-2">
          {pending.map((r) => (
            <li key={r.id} className="card flex items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{REMINDER_LABELS[r.reminder_type]}</span>
                  <ReminderBadge dueDate={r.due_date} />
                </div>
                <p className="text-sm text-gray-500">Due {formatDate(r.due_date)}</p>
                {r.notes && <p className="text-sm text-gray-600">{r.notes}</p>}
              </div>
              <div className="flex shrink-0 gap-2">
                <form
                  action={async () => {
                    "use server";
                    await completeReminder(r.id, typedPet.id);
                  }}
                >
                  <button type="submit" className="btn-secondary">
                    Mark done
                  </button>
                </form>
                <form
                  action={async () => {
                    "use server";
                    await deleteReminder(r.id, typedPet.id);
                  }}
                >
                  <button type="submit" className="text-sm text-gray-400 hover:text-red-600">
                    Remove
                  </button>
                </form>
              </div>
            </li>
          ))}
          {pending.length === 0 && (
            <p className="text-sm text-gray-500">No pending reminders for {typedPet.name}.</p>
          )}
        </ul>

        <details className="card">
          <summary className="cursor-pointer text-sm font-semibold text-brand-600">
            + Add reminder
          </summary>
          <form action={boundAddReminder} className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="reminder_type">Type</label>
                <select id="reminder_type" name="reminder_type" defaultValue="vaccination">
                  {REMINDER_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {REMINDER_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="due_date">Due date</label>
                <input
                  id="due_date"
                  name="due_date"
                  type="date"
                  defaultValue={daysFromNow(30)}
                  required
                />
              </div>
            </div>
            <div>
              <label htmlFor="reminder_notes">Notes</label>
              <input id="reminder_notes" name="notes" placeholder="Optional" />
            </div>
            <button type="submit" className="btn-primary">
              Add reminder
            </button>
          </form>
        </details>

        {done.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm text-gray-500">
              Completed reminders ({done.length})
            </summary>
            <ul className="mt-2 space-y-1">
              {done.map((r) => (
                <li key={r.id} className="text-sm text-gray-400">
                  {REMINDER_LABELS[r.reminder_type]} — was due {formatDate(r.due_date)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {/* Visits */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-gray-800">Visit History</h2>

        <ul className="space-y-2">
          {typedVisits.map((v) => (
            <li key={v.id} className="card">
              <div className="flex items-center justify-between">
                <span className="font-semibold capitalize">{v.visit_type}</span>
                <span className="text-sm text-gray-500">{formatDate(v.visit_date)}</span>
              </div>
              {v.notes && <p className="mt-1 text-sm text-gray-600">{v.notes}</p>}
            </li>
          ))}
          {typedVisits.length === 0 && (
            <p className="text-sm text-gray-500">No visits logged yet.</p>
          )}
        </ul>

        <details className="card">
          <summary className="cursor-pointer text-sm font-semibold text-brand-600">
            + Log a visit
          </summary>
          <form action={boundAddVisit} className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="visit_type">Type</label>
                <select id="visit_type" name="visit_type" defaultValue="grooming">
                  <option value="grooming">Grooming</option>
                  <option value="consultation">Consultation</option>
                </select>
              </div>
              <div>
                <label htmlFor="visit_date">Date</label>
                <input id="visit_date" name="visit_date" type="date" defaultValue={today()} required />
              </div>
            </div>
            <div>
              <label htmlFor="visit_notes">Notes</label>
              <textarea id="visit_notes" name="notes" rows={2} placeholder="Optional" />
            </div>
            <button type="submit" className="btn-primary">
              Log visit
            </button>
          </form>
        </details>
      </section>
    </div>
  );
}
