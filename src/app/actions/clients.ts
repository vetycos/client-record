"use server";

import { tx, one, q } from "@/server/db";
import { requireUser } from "@/server/auth";
import { run, actorOf, fv, type ActionState } from "@/server/actions-util";
import { createClient, updateClient, mergeClients, createPet, updatePet, findDuplicateClients, type ClientInput, type PetInput } from "@/server/domain/clients";
import { saveVisit } from "@/server/domain/clinical";
import { createManualReminder } from "@/server/domain/reminders";
import { audit } from "@/server/audit";
import { AppError } from "@/server/domain/common";

function clientFrom(fd: FormData): ClientInput {
  return {
    name: fv.s(fd, "name") ?? "", mobile: fv.s(fd, "mobile"), whatsapp: fv.s(fd, "whatsapp"), altPhone: fv.s(fd, "alt_phone"),
    email: fv.s(fd, "email"), address: fv.s(fd, "address"), preferredBranchId: fv.i(fd, "preferred_branch_id"), notes: fv.s(fd, "notes"),
    consentReminders: fv.b(fd, "consent_reminders"), consentMarketing: fv.b(fd, "consent_marketing"),
  };
}

export async function createClientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("clients.edit");
    const c = await tx((db) => createClient(db, actorOf(u), clientFrom(fd), fv.b(fd, "confirm_duplicate")));
    const back = fv.s(fd, "return");
    return back ? `${back}${back.includes("?") ? "&" : "?"}client=${c.id}` : `/clients/${c.id}`;
  });
}

/** Used by the POS quick-register panel: returns the new client instead of redirecting. */
export async function quickClientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("clients.edit");
    const c = await tx((db) => createClient(db, actorOf(u), clientFrom(fd), fv.b(fd, "confirm_duplicate")));
    const row = await one("select id, code, name, mobile from vc.clients where id = $1", [c.id]);
    return { message: `Client ${c.code} registered.`, data: row };
  }, ["/clients"]);
}

export async function updateClientAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("clients.edit");
    await tx((db) => updateClient(db, actorOf(u), id, clientFrom(fd)));
    return `/clients/${id}`;
  });
}

export async function mergeClientAction(keepId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("clients.merge");
    const code = fv.req(fd, "dup_code", "Duplicate client ID").toUpperCase();
    const dup = await one<{ id: string }>("select id from vc.clients where upper(code) = $1", [code]);
    if (!dup) throw new AppError(`No client with ID ${code}.`);
    if (!fv.b(fd, "verified")) throw new AppError("Tick the box confirming you verified both records belong to the same person.");
    const moved = await tx((db) => mergeClients(db, actorOf(u), keepId, dup.id));
    return { message: `Linked ${code} into this client. Moved: ${Object.entries(moved).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(", ") || "nothing"}.` };
  });
}

export async function checkDuplicateAction(mobile: string, excludeId?: string) {
  await requireUser("clients.view");
  return findDuplicateClients(undefined, mobile, excludeId);
}

function petFrom(fd: FormData): PetInput {
  return {
    clientId: fv.req(fd, "client_id", "Owner"), name: fv.s(fd, "name") ?? "", species: fv.s(fd, "species") ?? "Dog", breed: fv.s(fd, "breed"),
    gender: fv.s(fd, "gender"), dob: fv.s(fd, "dob"), dobEstimated: fv.b(fd, "dob_estimated"), ageYears: fv.n(fd, "age_years"), ageMonths: fv.n(fd, "age_months"),
    colour: fv.s(fd, "colour"), weightKg: fv.n(fd, "weight_kg"), microchip: fv.s(fd, "microchip"), sterilized: fv.s(fd, "sterilized") ?? "Unknown",
    allergies: fv.s(fd, "allergies"), conditions: fv.s(fd, "conditions"), medicalNotes: fv.s(fd, "medical_notes"),
    active: fd.has("active_present") ? fv.b(fd, "active") : true, deceased: fv.b(fd, "deceased"),
  };
}

export async function createPetAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("pets.edit");
    const p = await tx((db) => createPet(db, actorOf(u), petFrom(fd), fv.b(fd, "confirm_duplicate")));
    const back = fv.s(fd, "return");
    return back ? `${back}${back.includes("?") ? "&" : "?"}pet=${p.id}` : `/pets/${p.id}`;
  });
}

export async function quickPetAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("pets.edit");
    const p = await tx((db) => createPet(db, actorOf(u), petFrom(fd), fv.b(fd, "confirm_duplicate")));
    const row = await one("select id, code, name, species, breed, weight_kg, allergies, active from vc.pets where id = $1", [p.id]);
    return { message: `Pet ${p.code} registered.`, data: row };
  }, ["/pets"]);
}

export async function updatePetAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("pets.edit");
    await tx((db) => updatePet(db, actorOf(u), id, petFrom(fd)));
    return `/pets/${id}`;
  });
}

export async function saveVisitAction(petId: string, visitId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("medical.edit");
    const id = await tx((db) => saveVisit(db, actorOf(u), {
      id: visitId, petId, branchId: fv.i(fd, "branch_id") ?? u.branchId, visitAt: fv.s(fd, "visit_at"), visitType: fv.s(fd, "visit_type") ?? "consultation",
      doctorId: fv.s(fd, "doctor_id"), purpose: fv.s(fd, "purpose"), complaint: fv.s(fd, "complaint"), diagnosis: fv.s(fd, "diagnosis"),
      treatment: fv.s(fd, "treatment"), prescription: fv.s(fd, "prescription"), weightKg: fv.n(fd, "weight_kg"), temperatureC: fv.n(fd, "temperature_c"),
      doctorNotes: fv.s(fd, "doctor_notes"), followUpDate: fv.s(fd, "follow_up_date"), followUpReason: fv.s(fd, "follow_up_reason"),
      completeReminderIds: fd.getAll("complete_reminder").map(String),
    }));
    return `/pets/${petId}#visit-${id}`;
  });
}

export async function addReminderAction(petId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("reminders");
    await tx((db) => createManualReminder(db, actorOf(u), {
      petId, type: (fv.s(fd, "reminder_type") ?? "other") as any, title: fv.req(fd, "title", "Title"), dueDate: fv.req(fd, "due_date", "Due date"),
      branchId: u.branchId, notes: fv.s(fd, "notes"),
    }));
    return { message: "Reminder added." };
  });
}

const MAX_UPLOAD = 5 * 1024 * 1024;
const ALLOWED = /^(image\/(jpeg|png|webp|gif|heic)|application\/pdf)$/;

export async function uploadDocumentAction(petId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("pets.edit");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new AppError("Choose a file to upload.");
    if (file.size > MAX_UPLOAD) throw new AppError("File is larger than 5 MB.");
    if (!ALLOWED.test(file.type)) throw new AppError("Only images (JPG/PNG/WEBP/HEIC) and PDF files are allowed.");
    const kind = fv.s(fd, "kind") ?? "other";
    const pet = await one<{ client_id: string }>("select client_id from vc.pets where id = $1", [petId]);
    if (!pet) throw new AppError("Pet not found.");
    const buf = Buffer.from(await file.arrayBuffer());
    await tx(async (db) => {
      const d = await one<{ id: string }>(
        `insert into vc.documents (client_id, pet_id, visit_id, kind, title, filename, mime, size_bytes, data, uploaded_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
        [pet.client_id, petId, fv.s(fd, "visit_id"), kind, fv.s(fd, "title"), file.name.slice(0, 200), file.type, file.size, buf, u.id],
        db
      );
      if (kind === "pet_photo") await q("update vc.pets set photo_doc_id = $2 where id = $1", [petId, d!.id], db);
      await audit(db, u, "upload", "document", d!.id, { pet_id: petId, kind, filename: file.name, size: file.size });
    });
    return { message: "Uploaded." };
  });
}

export async function deleteDocumentAction(docId: string, petId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("medical.edit");
    await tx(async (db) => {
      await q("update vc.pets set photo_doc_id = null where photo_doc_id = $1", [docId], db);
      await q("delete from vc.documents where id = $1 and pet_id = $2", [docId, petId], db);
      await audit(db, u, "delete", "document", docId, { pet_id: petId });
    });
    return { message: "Document removed." };
  });
}
