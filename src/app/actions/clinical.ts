"use server";

import { tx } from "@/server/db";
import { requireUser } from "@/server/auth";
import { run, actorOf, fv, type ActionState } from "@/server/actions-util";
import { recordVaccination, recordDeworming, recordTickFlea, recordGrooming } from "@/server/domain/clinical";
import { logContact, rescheduleReminder, addReminderNote, bookAppointmentForReminder, createAppointment, cancelReminder } from "@/server/domain/reminders";
import { AppError } from "@/server/domain/common";
import { q, one } from "@/server/db";
import { audit } from "@/server/audit";

const override = (fd: FormData) =>
  fv.b(fd, "expired_override") ? { reason: fv.s(fd, "override_reason"), email: fv.s(fd, "auth_email"), password: String(fd.get("auth_password") ?? "") } : null;

export async function recordVaccinationAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("vaccination.record");
    const petId = fv.req(fd, "pet_id", "Pet");
    const vaccineId = fv.i(fd, "vaccine_id");
    const vname = fv.s(fd, "vaccine_name") ?? (vaccineId ? (await one<{ name: string }>("select name from vc.vaccines where id = $1", [vaccineId]))?.name : null) ?? "";
    await tx((db) => recordVaccination(db, actorOf(u), {
      petId, invoiceItemId: fv.s(fd, "item_id"), vaccineId, vaccineName: vname, manufacturer: fv.s(fd, "manufacturer"),
      batchId: fv.i(fd, "batch_id"), batchNo: fv.s(fd, "batch_no"), expiryDate: fv.s(fd, "expiry_date"),
      administeredOn: fv.req(fd, "administered_on", "Administration date"), administeredById: fv.s(fd, "administered_by"),
      nextDueDate: fv.s(fd, "next_due_date"), branchId: u.branchId, notes: fv.s(fd, "notes"), historical: fv.b(fd, "historical"), override: override(fd),
    }));
    return `/pets/${petId}`;
  });
}

function treatment(fd: FormData, u: { branchId: number }) {
  return {
    petId: fv.req(fd, "pet_id", "Pet"), invoiceItemId: fv.s(fd, "item_id"), mode: (fv.s(fd, "mode") ?? "administered") as any,
    givenOn: fv.req(fd, "given_on", "Date"), productId: fv.i(fd, "product_id"), batchId: fv.i(fd, "batch_id"), name: fv.s(fd, "name") ?? "",
    productCategory: fv.s(fd, "product_category"), dosage: fv.s(fd, "dosage"), weightKg: fv.n(fd, "weight_kg"), givenById: fv.s(fd, "given_by"),
    nextDueDate: fv.s(fd, "next_due_date"), branchId: u.branchId, notes: fv.s(fd, "notes"), historical: fv.b(fd, "historical"), override: override(fd),
  };
}

export async function recordDewormingAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("vaccination.record");
    const t = treatment(fd, u);
    await tx((db) => recordDeworming(db, actorOf(u), t));
    return `/pets/${t.petId}`;
  });
}

export async function recordTickFleaAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("vaccination.record");
    const t = treatment(fd, u);
    await tx((db) => recordTickFlea(db, actorOf(u), t));
    return `/pets/${t.petId}`;
  });
}

export async function recordGroomingAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("grooming.record");
    const petId = fv.req(fd, "pet_id", "Pet");
    await tx((db) => recordGrooming(db, actorOf(u), {
      petId, invoiceItemId: fv.s(fd, "item_id"), groomedOn: fv.req(fd, "groomed_on", "Date"), service: fv.s(fd, "service") ?? "",
      groomerId: fv.s(fd, "groomer_id"), amount: fv.n(fd, "amount"), nextDueDate: fv.s(fd, "next_due_date"), branchId: u.branchId, notes: fv.s(fd, "notes"),
    }));
    return `/pets/${petId}`;
  });
}

// ---- Reminder quick actions -------------------------------------------------

export async function contactAction(reminderId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("reminders");
    const outcome = fv.req(fd, "outcome", "Outcome") as any;
    await tx(async (db) => {
      if (outcome === "rescheduled") {
        await rescheduleReminder(db, actorOf(u), reminderId, fv.req(fd, "new_date", "New due date"), fv.s(fd, "notes"));
      } else if (outcome === "appointment_booked") {
        const at = fv.req(fd, "appt_at", "Appointment date & time");
        await bookAppointmentForReminder(db, actorOf(u), reminderId, at, fv.i(fd, "branch_id") ?? u.branchId, fv.s(fd, "notes"));
      } else {
        await logContact(db, actorOf(u), { reminderId, outcome, channel: fv.s(fd, "channel") ?? "call", notes: fv.s(fd, "notes"), contactedAt: fv.s(fd, "contacted_at") ? fv.s(fd, "contacted_at") + ":00+05:30" : null });
      }
    });
    return { message: "Saved." };
  });
}

export async function quickContactAction(reminderId: string, outcome: string, channel: string) {
  const u = await requireUser("reminders");
  await tx((db) => logContact(db, actorOf(u), { reminderId, outcome: outcome as any, channel, notes: null }));
}

export async function reminderNoteAction(reminderId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("reminders");
    await tx((db) => addReminderNote(db, actorOf(u), reminderId, fv.req(fd, "note", "Note")));
    return { message: "Note added." };
  });
}

export async function cancelReminderAction(reminderId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("reminders");
    await tx((db) => cancelReminder(db, actorOf(u), reminderId, fv.req(fd, "reason", "Reason")));
    return { message: "Reminder cancelled." };
  });
}

// ---- Appointments -------------------------------------------------------------

export async function createAppointmentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("appointments");
    await tx((db) => createAppointment(db, actorOf(u), {
      clientId: fv.req(fd, "client_id", "Client"), petId: fv.s(fd, "pet_id"), branchId: fv.i(fd, "branch_id") ?? u.branchId,
      type: fv.req(fd, "appt_type", "Type"), scheduledAt: fv.req(fd, "scheduled_at", "Date & time"), durationMin: fv.i(fd, "duration_min") ?? 30,
      staffId: fv.s(fd, "staff_id"), notes: fv.s(fd, "notes"),
    }));
    return "/appointments?date=" + fv.req(fd, "scheduled_at", "Date").slice(0, 10);
  });
}

export async function appointmentStatusAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("appointments");
    const status = fv.req(fd, "status", "Status");
    if (!["scheduled", "checked_in", "completed", "cancelled", "no_show"].includes(status)) throw new AppError("Invalid status.");
    const newAt = fv.s(fd, "scheduled_at");
    await tx(async (db) => {
      const before = await one("select status, scheduled_at, branch_id from vc.appointments where id = $1", [id], db);
      if (!before) throw new AppError("Appointment not found.");
      if (!u.branchIds.includes(before.branch_id)) throw new AppError("No access to this branch.");
      await q(`update vc.appointments set status = $2, scheduled_at = coalesce($3::timestamptz, scheduled_at), updated_at = now() where id = $1`,
        [id, newAt ? "scheduled" : status, newAt ? newAt + ":00+05:30" : null], db);
      await audit(db, u, newAt ? "reschedule" : "status", "appointment", id, { from: before, to: newAt ?? status }, before.branch_id);
    });
    return { message: newAt ? "Rescheduled." : "Updated." };
  });
}
