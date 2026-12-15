import { q, one, type Db } from "../db";
import { audit } from "../audit";
import { AppError, isDate, type Actor } from "./common";
import { CONTACT_STATUSES, type ContactStatus, type ReminderType } from "@/lib/constants";

/**
 * The reminder engine. Called inside the same transaction that saves a
 * clinical record. Any open reminder for the same pet + type + item is
 * completed (the pet came back), and a new reminder is created from the
 * record's next due date, if one was entered/approved by staff.
 */
export async function syncReminderFromRecord(
  db: Db,
  actor: Actor,
  r: {
    petId: string;
    clientId: string;
    branchId: number | null;
    type: ReminderType;
    itemKey: string;
    title: string;
    dueDate: string | null;
    sourceTable: string;
    sourceId: string;
    legacyMatch?: string | null; // word used to close matching legacy reminders
  }
) {
  const closedBy = `${r.sourceTable}:${r.sourceId}`;
  await q(
    `update vc.reminders set status = 'completed', contact_status = 'completed', completed_at = now(),
            completed_by_source = $4, updated_at = now()
      where pet_id = $1 and reminder_type = $2 and status = 'open'
        and (item_key = $3 or (item_key like 'legacy:%' and ($5::text is null or item_key ilike '%' || $5 || '%')))`,
    [r.petId, r.type, r.itemKey, closedBy, r.legacyMatch ?? null],
    db
  );
  // Linked appointments that were booked for these reminders are now fulfilled.
  await q(
    `update vc.appointments a set status = 'completed', updated_at = now()
       from vc.reminders rm
      where rm.appointment_id = a.id and rm.completed_by_source = $1 and a.status in ('scheduled','checked_in')`,
    [closedBy],
    db
  );
  if (r.dueDate) {
    if (!isDate(r.dueDate)) throw new AppError("Next due date is not a valid date.");
    await q(
      `insert into vc.reminders (pet_id, client_id, branch_id, reminder_type, title, item_key, due_date, original_due_date, source_table, source_id, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10)`,
      [r.petId, r.clientId, r.branchId, r.type, r.title, r.itemKey, r.dueDate, r.sourceTable, r.sourceId, actor.id],
      db
    );
  }
}

/** Update the reminder created by a record when that record's due date is edited. */
export async function updateReminderForSource(db: Db, actor: Actor, sourceTable: string, sourceId: string, dueDate: string | null, base: Parameters<typeof syncReminderFromRecord>[2]) {
  const existing = await one<{ id: string; status: string }>(
    "select id, status from vc.reminders where source_table = $1 and source_id = $2 order by created_at desc limit 1",
    [sourceTable, sourceId],
    db
  );
  if (existing) {
    if (!dueDate) {
      if (existing.status === "open") await q("update vc.reminders set status = 'cancelled', updated_at = now() where id = $1", [existing.id], db);
    } else {
      await q("update vc.reminders set due_date = $2, original_due_date = $2, status = case when status = 'cancelled' then 'open' else status end, updated_at = now() where id = $1", [existing.id, dueDate], db);
    }
  } else if (dueDate) {
    await q(
      `insert into vc.reminders (pet_id, client_id, branch_id, reminder_type, title, item_key, due_date, original_due_date, source_table, source_id, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10)`,
      [base.petId, base.clientId, base.branchId, base.type, base.title, base.itemKey, dueDate, sourceTable, sourceId, actor.id],
      db
    );
  }
}

export async function createManualReminder(
  db: Db,
  actor: Actor,
  input: { petId: string; type: ReminderType; title: string; dueDate: string; branchId: number | null; notes: string | null }
) {
  if (!isDate(input.dueDate)) throw new AppError("Enter a valid due date.");
  const pet = await one<{ client_id: string }>("select client_id from vc.pets where id = $1", [input.petId], db);
  if (!pet) throw new AppError("Pet not found.");
  const r = await one<{ id: string }>(
    `insert into vc.reminders (pet_id, client_id, branch_id, reminder_type, title, item_key, due_date, original_due_date, notes, source_table, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$7,$8,'manual',$9) returning id`,
    [input.petId, pet.client_id, input.branchId, input.type, input.title, `manual:${Date.now()}`, input.dueDate, input.notes, actor.id],
    db
  );
  await audit(db, actor, "create", "reminder", r!.id, input);
  return r!.id;
}

export async function logContact(
  db: Db,
  actor: Actor,
  input: { reminderId: string; outcome: ContactStatus; channel: string; notes: string | null; contactedAt?: string | null }
) {
  if (!CONTACT_STATUSES.includes(input.outcome)) throw new AppError("Unknown contact outcome.");
  const rem = await one<{ id: string; status: string }>("select id, status from vc.reminders where id = $1 for update", [input.reminderId], db);
  if (!rem) throw new AppError("Reminder not found.");
  const at = input.contactedAt ? new Date(input.contactedAt) : new Date();
  if (Number.isNaN(at.getTime())) throw new AppError("Invalid contact date/time.");
  await q(
    "insert into vc.reminder_contacts (reminder_id, contacted_at, channel, outcome, notes, user_id, user_name) values ($1,$2,$3,$4,$5,$6,$7)",
    [input.reminderId, at.toISOString(), input.channel || "call", input.outcome, input.notes, actor.id, actor.name],
    db
  );
  const completing = input.outcome === "completed";
  await q(
    `update vc.reminders set contact_status = $2, last_contacted_at = greatest(coalesce(last_contacted_at, $3::timestamptz), $3::timestamptz),
            status = case when $4 then 'completed' else status end,
            completed_at = case when $4 then now() else completed_at end,
            completed_by_source = case when $4 then 'manual' else completed_by_source end,
            updated_at = now()
      where id = $1`,
    [input.reminderId, input.outcome, at.toISOString(), completing],
    db
  );
}

export async function rescheduleReminder(db: Db, actor: Actor, reminderId: string, newDate: string, notes: string | null) {
  if (!isDate(newDate)) throw new AppError("Enter a valid new due date.");
  const rem = await one<{ due_date: string }>("select due_date from vc.reminders where id = $1", [reminderId], db);
  if (!rem) throw new AppError("Reminder not found.");
  await q("update vc.reminders set due_date = $2, status = 'open', contact_status = 'rescheduled', updated_at = now() where id = $1", [reminderId, newDate], db);
  await q(
    "insert into vc.reminder_contacts (reminder_id, channel, outcome, notes, user_id, user_name) values ($1,'other','rescheduled',$2,$3,$4)",
    [reminderId, `Rescheduled from ${rem.due_date} to ${newDate}${notes ? ` — ${notes}` : ""}`, actor.id, actor.name],
    db
  );
  await audit(db, actor, "reschedule", "reminder", reminderId, { from: rem.due_date, to: newDate });
}

export async function addReminderNote(db: Db, actor: Actor, reminderId: string, note: string) {
  if (!note.trim()) throw new AppError("Note is empty.");
  await q(
    "update vc.reminders set notes = concat_ws(E'\\n', notes, $2::text), updated_at = now() where id = $1",
    [reminderId, `[${new Date().toISOString().slice(0, 10)} ${actor.name}] ${note.trim()}`],
    db
  );
}

export async function cancelReminder(db: Db, actor: Actor, reminderId: string, reason: string) {
  await q("update vc.reminders set status = 'cancelled', notes = concat_ws(E'\\n', notes, $2::text), updated_at = now() where id = $1", [reminderId, `Cancelled: ${reason}`], db);
  await audit(db, actor, "cancel", "reminder", reminderId, { reason });
}

const APPT_FOR_REMINDER: Record<ReminderType, string> = {
  vaccination: "vaccination", deworming: "deworming", tick_flea: "tick_flea", grooming: "grooming",
  medical_followup: "follow_up", post_surgery: "follow_up", other: "other",
};

export async function bookAppointmentForReminder(db: Db, actor: Actor, reminderId: string, scheduledAt: string, branchId: number, notes: string | null) {
  const rem = await one<{ pet_id: string; client_id: string; reminder_type: ReminderType; title: string }>(
    "select pet_id, client_id, reminder_type, title from vc.reminders where id = $1",
    [reminderId],
    db
  );
  if (!rem) throw new AppError("Reminder not found.");
  const appt = await createAppointment(db, actor, {
    clientId: rem.client_id, petId: rem.pet_id, branchId, type: APPT_FOR_REMINDER[rem.reminder_type],
    scheduledAt, durationMin: 30, staffId: null, notes: notes ?? rem.title, reminderId,
  });
  await q("update vc.reminders set appointment_id = $2, contact_status = 'appointment_booked', last_contacted_at = now(), updated_at = now() where id = $1", [reminderId, appt.id], db);
  await q(
    "insert into vc.reminder_contacts (reminder_id, channel, outcome, notes, user_id, user_name) values ($1,'other','appointment_booked',$2,$3,$4)",
    [reminderId, `Appointment ${appt.code} booked for ${scheduledAt}`, actor.id, actor.name],
    db
  );
  return appt;
}

export async function createAppointment(
  db: Db,
  actor: Actor,
  input: { clientId: string; petId: string | null; branchId: number; type: string; scheduledAt: string; durationMin: number; staffId: string | null; notes: string | null; reminderId?: string | null }
) {
  if (!actor.branchIds.includes(input.branchId)) throw new AppError("No access to this branch.");
  const at = new Date(input.scheduledAt.length === 16 ? input.scheduledAt + ":00+05:30" : input.scheduledAt);
  if (Number.isNaN(at.getTime())) throw new AppError("Enter a valid appointment date and time.");
  if (input.petId) {
    const ok = await one("select 1 from vc.pets where id = $1 and client_id = $2", [input.petId, input.clientId], db);
    if (!ok) throw new AppError("That pet does not belong to the selected client.");
  }
  const appt = (await one<{ id: string; code: string }>(
    `insert into vc.appointments (client_id, pet_id, branch_id, appt_type, scheduled_at, duration_min, staff_id, notes, reminder_id, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id, code`,
    [input.clientId, input.petId, input.branchId, input.type, at.toISOString(), input.durationMin || 30, input.staffId, input.notes, input.reminderId ?? null, actor.id],
    db
  ))!;
  await audit(db, actor, "create", "appointment", appt.id, { code: appt.code, at: at.toISOString(), type: input.type }, input.branchId);
  return appt;
}
