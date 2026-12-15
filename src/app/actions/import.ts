"use server";

import { checkUpload } from "@/lib/limits";
import { tx, one, q } from "@/server/db";
import { requireUser } from "@/server/auth";
import { run, actorOf, fv, type ActionState } from "@/server/actions-util";
import { parseUpload, guessMapping, analyze, summarize, commitImport, IMPORT_KINDS, type ImportKind } from "@/server/domain/import";
import { AppError } from "@/server/domain/common";
import { audit } from "@/server/audit";


export async function uploadImportAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("import");
    const kind = fv.req(fd, "kind", "Import type") as ImportKind;
    if (!(kind in IMPORT_KINDS)) throw new AppError("Choose what you are importing.");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new AppError("Choose a file to upload.");
    const err = checkUpload("import", file, new Uint8Array(await file.slice(0, 16).arrayBuffer()));
    if (err) throw new AppError(err);
    const branchId = fv.i(fd, "branch_id");
    if (branchId && !u.branchIds.includes(branchId)) throw new AppError("No access to this branch.");
    const { headers, rows } = await parseUpload(file.name, Buffer.from(await file.arrayBuffer()));
    const r = await one<{ id: string }>(
      "insert into vc.import_batches (kind, filename, branch_id, headers, rows, mapping, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id",
      [kind, file.name, branchId, JSON.stringify(headers), JSON.stringify(rows), JSON.stringify(guessMapping(kind, headers)), u.id]
    );
    await audit(undefined, u, "upload", "import_batch", r!.id, { kind, file: file.name, rows: rows.length });
    return `/settings/import/${r!.id}`;
  }, ["/settings"]);
}

export async function saveMappingAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("import");
    const b = await one<any>("select kind, rows, status, branch_id from vc.import_batches where id = $1", [id]);
    if (!b) throw new AppError("Import not found.");
    if (b.status === "committed" || b.status === "discarded") throw new AppError("This import is closed.");
    const mapping: Record<string, number | null> = {};
    for (const f of IMPORT_KINDS[b.kind as ImportKind].fields) {
      const v = String(fd.get(`map_${f.key}`) ?? "");
      mapping[f.key] = v === "" ? null : Number(v);
    }
    const branchId = fv.i(fd, "branch_id") ?? b.branch_id;
    if (branchId && !u.branchIds.includes(branchId)) throw new AppError("No access to this branch.");
    const res = await tx((db) => analyze(db, b.kind, b.rows, mapping, branchId));
    const s = summarize(res);
    await q("update vc.import_batches set mapping = $2, branch_id = $3, status = 'previewed', summary = $4 where id = $1", [id, JSON.stringify(mapping), branchId, JSON.stringify(s)]);
    return { message: `Preview ready: ${s.new} new, ${s.link} to link/add, ${s.skip} already present, ${s.invalid} invalid. Nothing has been saved yet.` };
  }, ["/settings"]);
}

export async function commitImportAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("import");
    const s = await tx((db) => commitImport(db, actorOf(u), id));
    const d = s.done as Record<string, number>;
    const parts = Object.entries(d).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k.replace(/_/g, " ")}`);
    return { message: `Import complete: ${parts.join(", ") || "nothing new"}.${s.failed.length ? ` ${s.failed.length} row(s) failed and were skipped (see below).` : ""}` };
  }, ["/"]);
}

export async function discardImportAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("import");
    const r = await one("update vc.import_batches set status = 'discarded' where id = $1 and status in ('uploaded','previewed') returning id", [id]);
    if (!r) throw new AppError("Only imports that were not committed can be discarded.");
    await audit(undefined, u, "discard", "import_batch", id, null);
    return "/settings/import";
  }, ["/settings"]);
}
