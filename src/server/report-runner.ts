import "server-only";
import { getReport, type ReportDef } from "./reports";
import { parseRange, branchFilter } from "./filters";
import { hasPerm, type SessionUser } from "./auth";
import { q } from "./db";
import type { Table } from "./export";
import { fmtDate } from "@/lib/format";

export function canSeeReport(user: SessionUser, def: ReportDef) {
  return def.perms.some((p) => hasPerm(user, p));
}

export async function runReport(user: SessionUser, key: string, sp: Record<string, string | undefined>) {
  const def = getReport(key);
  if (!def || !canSeeReport(user, def)) return null;
  const range = parseRange(sp, def.defaultRange ?? "month");
  const br = branchFilter(user, sp);
  const rows = await def.run({ from: range.from, to: range.to, branchIds: br.ids, params: sp });
  const branchNames = (await q<{ name: string }>("select name from vc.branches where id = any($1) order by id", [br.ids])).map((b) => b.name).join(", ");
  const subtitle = [def.usesRange ? `${fmtDate(range.from)} to ${fmtDate(range.to)}` : `As of ${fmtDate(range.to)}`, `Branch: ${br.value === "all" ? "All (" + branchNames + ")" : branchNames}`].join(" · ");
  const table: Table = { title: def.title, subtitle, columns: def.columns, rows };
  return { def, range, br, table };
}
