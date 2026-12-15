import { one, q, type Db } from "../db";
import { audit } from "../audit";
import { checkUpload, sniffDocument } from "@/lib/limits";
import { AppError, assertPerm, type Actor } from "./common";

const KINDS = ["pet_photo", "prescription", "lab_report", "photo", "xray_scan", "consent_form", "other"];

export async function uploadDocument(
  db: Db,
  actor: Actor,
  input: { petId: string; visitId: string | null; kind: string; title: string | null; filename: string; declaredType: string; data: Buffer }
) {
  assertPerm(actor, "pets.edit");
  const err = checkUpload("document", { name: input.filename, size: input.data.length, type: input.declaredType }, input.data.subarray(0, 32));
  if (err) throw new AppError(err);
  if (!KINDS.includes(input.kind)) throw new AppError("Choose a document type.");
  const mime = sniffDocument(input.data.subarray(0, 32))!; // store the detected type, not the browser's claim
  const pet = await one<{ client_id: string }>("select client_id from vc.pets where id = $1", [input.petId], db);
  if (!pet) throw new AppError("Pet not found.");
  if (input.visitId && !(await one("select 1 from vc.visits where id = $1 and pet_id = $2", [input.visitId, input.petId], db)))
    throw new AppError("That visit does not belong to this pet.");
  const d = (await one<{ id: string }>(
    `insert into vc.documents (client_id, pet_id, visit_id, kind, title, filename, mime, size_bytes, data, uploaded_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
    [pet.client_id, input.petId, input.visitId, input.kind, input.title, input.filename.slice(0, 200), mime, input.data.length, input.data, actor.id],
    db
  ))!;
  if (input.kind === "pet_photo") await q("update vc.pets set photo_doc_id = $2 where id = $1", [input.petId, d.id], db);
  await audit(db, actor, "upload", "document", d.id, { pet_id: input.petId, kind: input.kind, filename: input.filename, size: input.data.length });
  return d.id;
}

/**
 * Medical documents are never deleted: "removing" one archives it with the
 * reason, who and when. Archived documents disappear from the pet's file but
 * the content is kept and an administrator can restore it.
 */
export async function archiveDocument(db: Db, actor: Actor, docId: string, petId: string, reason: string) {
  assertPerm(actor, "medical.edit");
  if (!reason?.trim()) throw new AppError("Please give a reason for removing this document.");
  const d = await one<{ id: string; filename: string; deleted_at: string | null }>(
    "select id, filename, deleted_at from vc.documents where id = $1 and pet_id = $2 for update", [docId, petId], db);
  if (!d) throw new AppError("Document not found.");
  if (d.deleted_at) throw new AppError("This document was already removed.");
  await q("update vc.documents set deleted_at = now(), deleted_by = $2, delete_reason = $3 where id = $1", [docId, actor.id, reason.trim().slice(0, 500)], db);
  await q("update vc.pets set photo_doc_id = null where photo_doc_id = $1", [docId], db);
  await audit(db, actor, "archive", "document", docId, { pet_id: petId, filename: d.filename, reason: reason.trim() });
}

export async function restoreDocument(db: Db, actor: Actor, docId: string) {
  if (actor.role !== "admin") throw new AppError("Only an administrator can restore a removed document.", "forbidden");
  const d = await one<{ pet_id: string; filename: string; deleted_at: string | null }>(
    "select pet_id, filename, deleted_at from vc.documents where id = $1 for update", [docId], db);
  if (!d) throw new AppError("Document not found.");
  if (!d.deleted_at) throw new AppError("This document is not removed.");
  await q("update vc.documents set deleted_at = null, deleted_by = null, delete_reason = null where id = $1", [docId], db);
  await audit(db, actor, "restore", "document", docId, { pet_id: d.pet_id, filename: d.filename });
  return d.pet_id;
}
