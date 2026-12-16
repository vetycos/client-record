import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import StaffSelect from "@/components/StaffSelect";
import {
  addVisit,
  addReminder,
  completeReminder,
  markReminderContacted,
  deleteReminder,
} from "@/app/actions";
import { formatDate, daysFromNow, today, getDueStatus } from "@/lib/dates";
import {
  REMINDER_LABELS,
  VISIT_TYPE_LABELS,
  type PetWithOwner,
  type Visit,
  type Reminder,
  type Staff,
  type ReminderType,
  type VisitType,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const REMINDER_TYPES: ReminderType[] = [
  "vaccination",
  "deworming",
  "tick_flea",
  "follow_up",
  "next_grooming",
  "other",
];

const VISIT_TYPES: VisitType[] = [
  "consultation",
  "grooming",
  "vaccination",
  "deworming",
  "tick_flea",
  "surgery",
  "follow_up",
  "home_visit",
  "pickup_dropoff",
  "other",
];

export default async function PetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const [
    { data: pet, error: petError },
    { data: visits },
    { data: reminders },
    { data: staffRows },
  ] = await Promise.all([
    supabase.from("pets").select("*, owners(*)").eq("id", id).single(),
    supabase.from("visits").select("*").eq("pet_id", id).order("visit_date", { ascending: false }),
    supabase
      .from("reminders")
      .select("*")
      .eq("pet_id", id)
      .order("status", { ascending: true })
      .order("due_date", { ascending: true }),
    supabase.from("staff").select("id, full_name, role").eq("active", true).order("full_name"),
  ]);
  const activeStaff = (staffRows ?? []) as Pick<Staff, "id" | "full_name" | "role">[];

  if (petError || !pet) notFound();

  const typedPet = pet as unknown as PetWithOwner;
  const typedVisits = (visits ?? []) as Visit[];
  const typedReminders = (reminders ?? []) as Reminder[];

  const boundAddVisit = addVisit.bind(null, typedPet.id);
  const boundAddReminder = addReminder.bind(null, typedPet.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-brand-700">
            {typedPet.name} <span className="pill">{typedPet.code}</span>
          </h1>
          <p className="text-sm text-gray-500">
            {typedPet.species} · {typedPet.breed || "—"} · {typedPet.sex || "—"} · Owner:{" "}
            {typedPet.owners ? (
              <Link href={`/owners/${typedPet.owners.id}`} className="text-brand-600 hover:underline">
                {typedPet.owners.name} ({typedPet.owners.mobile || "—"})
              </Link>
            ) : (
              "—"
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`/pets/${typedPet.id}/edit`} className="btn-secondary">
            Edit
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="stat-tile">
          <p className="text-lg font-extrabold text-brand-700">{typedPet.weight ? `${typedPet.weight} kg` : "—"}</p>
          <p className="text-xs uppercase tracking-wide text-gray-500">Weight</p>
        </div>
        <div className="stat-tile">
          <p className="text-lg font-extrabold text-brand-700">{typedPet.microchip || "—"}</p>
          <p className="text-xs uppercase tracking-wide text-gray-500">Microchip</p>
        </div>
        <div className="stat-tile">
          <p className="text-lg font-extrabold text-brand-700">{typedPet.allergies || "None recorded"}</p>
          <p className="text-xs uppercase tracking-wide text-gray-500">Allergies</p>
        </div>
        <div className="stat-tile">
          <p className="text-lg font-extrabold text-brand-700">{typedPet.active ? "Active" : "Archived"}</p>
          <p className="text-xs uppercase tracking-wide text-gray-500">Status</p>
        </div>
      </div>

      <div className="card">
        <h2 className="mb-2 text-lg font-bold text-gray-800">Medical / Care Alerts</h2>
        <p className="text-sm text-gray-700">{typedPet.alerts || "No medical alerts recorded."}</p>
        <p className="mt-1 text-sm text-gray-500">
          <b>Notes:</b> {typedPet.notes || "—"}
        </p>
      </div>

      {/* Reminders */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">Reminders</h2>
        </div>

        <div className="card overflow-x-auto">
          {typedReminders.length === 0 ? (
            <p className="py-6 text-center text-gray-500">No reminders for {typedPet.name}.</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Due</th>
                  <th>Reminder</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {typedReminders.map((r) => {
                  const status = getDueStatus(r.due_date);
                  const dueClass =
                    r.status === "done"
                      ? "status-done"
                      : r.due_date < today()
                        ? "status-overdue"
                        : status === "soon"
                          ? "status-soon"
                          : "";
                  return (
                    <tr key={r.id}>
                      <td className={dueClass}>{formatDate(r.due_date)}</td>
                      <td>
                        {r.title}
                        {r.assigned_to && <div className="text-xs text-gray-400">Assigned: {r.assigned_to}</div>}
                      </td>
                      <td>
                        <span className="pill">{REMINDER_LABELS[r.reminder_type]}</span>
                      </td>
                      <td>
                        {r.status === "done" ? (
                          <span className="status-done">Completed</span>
                        ) : r.contacted_at ? (
                          <span className="status-soon">Contacted</span>
                        ) : (
                          "Pending"
                        )}
                      </td>
                      <td>
                        {r.status === "pending" && (
                          <div className="flex flex-wrap gap-1">
                            <form
                              action={async () => {
                                "use server";
                                await markReminderContacted(r.id, typedPet.id);
                              }}
                            >
                              <button type="submit" className="btn-secondary whitespace-nowrap">
                                Contacted
                              </button>
                            </form>
                            <form
                              action={async () => {
                                "use server";
                                await completeReminder(r.id, typedPet.id);
                              }}
                            >
                              <button type="submit" className="btn-primary whitespace-nowrap">
                                Complete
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
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <details className="card">
          <summary className="cursor-pointer text-sm font-bold text-brand-600">+ Reminder</summary>
          <form action={boundAddReminder} className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="reminder_type">Reminder Type *</label>
              <select id="reminder_type" name="reminder_type" defaultValue="vaccination">
                {REMINDER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {REMINDER_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="due_date">Due Date *</label>
              <input id="due_date" name="due_date" type="date" defaultValue={daysFromNow(30)} required />
            </div>
            <div className="col-span-2">
              <label htmlFor="title">Reminder Title *</label>
              <input id="title" name="title" required placeholder="e.g. Annual vaccination due" />
            </div>
            <div>
              <label htmlFor="assigned_to">Assigned To</label>
              <StaffSelect id="assigned_to" name="assigned_to" staff={activeStaff} />
            </div>
            <div className="col-span-2">
              <label htmlFor="notes">Notes</label>
              <textarea id="notes" name="notes" rows={2} />
            </div>
            <div className="col-span-2">
              <button type="submit" className="btn-primary">
                Save Reminder
              </button>
            </div>
          </form>
        </details>
      </section>

      {/* Visits */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-800">Visit & Service History</h2>

        <div className="card overflow-x-auto">
          {typedVisits.length === 0 ? (
            <p className="py-6 text-center text-gray-500">No visits/services recorded.</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Staff</th>
                  <th>Purpose</th>
                  <th>Treatment / Service</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {typedVisits.map((v) => (
                  <tr key={v.id}>
                    <td>{formatDate(v.visit_date)}</td>
                    <td>{VISIT_TYPE_LABELS[v.visit_type]}</td>
                    <td>{v.staff || "—"}</td>
                    <td>
                      {v.purpose || "—"}
                      {v.next_action && <div className="text-xs text-gray-400">{v.next_action}</div>}
                    </td>
                    <td>{v.treatment || "—"}</td>
                    <td>{v.amount != null ? `₹${Number(v.amount).toFixed(2)}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <details className="card">
          <summary className="cursor-pointer text-sm font-bold text-brand-600">+ Visit / Service</summary>
          <form action={boundAddVisit} className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="visit_date">Visit Date *</label>
              <input id="visit_date" name="visit_date" type="date" defaultValue={today()} required />
            </div>
            <div>
              <label htmlFor="visit_type">Visit / Service Type *</label>
              <select id="visit_type" name="visit_type" defaultValue="consultation">
                {VISIT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {VISIT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="staff">Veterinarian / Staff</label>
              <StaffSelect id="staff" name="staff" staff={activeStaff} />
            </div>
            <div>
              <label htmlFor="amount">Amount (₹)</label>
              <input id="amount" name="amount" type="number" step="0.01" />
            </div>
            <div className="col-span-2">
              <label htmlFor="purpose">Purpose</label>
              <textarea id="purpose" name="purpose" rows={2} />
            </div>
            <div className="col-span-2">
              <label htmlFor="findings">Findings / Service Notes</label>
              <textarea id="findings" name="findings" rows={2} />
            </div>
            <div className="col-span-2">
              <label htmlFor="treatment">Treatment / Service Delivered</label>
              <textarea id="treatment" name="treatment" rows={2} />
            </div>
            <div className="col-span-2">
              <label htmlFor="visit_notes">Notes</label>
              <textarea id="visit_notes" name="notes" rows={2} />
            </div>
            <div className="col-span-2">
              <label htmlFor="next_action">Next Action</label>
              <input id="next_action" name="next_action" />
            </div>

            <hr className="col-span-2 border-gray-100" />
            <p className="col-span-2 text-xs uppercase tracking-wide text-gray-400">
              Optionally create a reminder from this visit
            </p>

            <div>
              <label htmlFor="reminder_type_v">Create Reminder?</label>
              <select id="reminder_type_v" name="reminder_type">
                <option value="">No reminder</option>
                {REMINDER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {REMINDER_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="reminder_due">Reminder Due Date</label>
              <input id="reminder_due" name="reminder_due" type="date" />
            </div>
            <div className="col-span-2">
              <label htmlFor="reminder_title">Reminder Title</label>
              <input id="reminder_title" name="reminder_title" placeholder="e.g. Annual vaccination due" />
            </div>
            <div>
              <label htmlFor="reminder_assigned">Assigned To</label>
              <StaffSelect id="reminder_assigned" name="reminder_assigned" staff={activeStaff} />
            </div>
            <div className="col-span-2">
              <label htmlFor="reminder_notes">Reminder Notes</label>
              <textarea id="reminder_notes" name="reminder_notes" rows={2} />
            </div>

            <div className="col-span-2">
              <button type="submit" className="btn-primary">
                Save Visit
              </button>
            </div>
          </form>
        </details>
      </section>
    </div>
  );
}
