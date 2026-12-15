import { q, type Db } from "./db";

export async function audit(
  db: Db | undefined,
  user: { id: string; name: string } | null,
  action: string,
  entity: string,
  entityId: string | number | null,
  details?: Record<string, unknown> | null,
  branchId?: number | null
) {
  await q(
    "insert into vc.audit_log (user_id, user_name, action, entity, entity_id, branch_id, details) values ($1,$2,$3,$4,$5,$6,$7)",
    [user?.id ?? null, user?.name ?? null, action, entity, entityId == null ? null : String(entityId), branchId ?? null, details ? JSON.stringify(details) : null],
    db
  );
}
