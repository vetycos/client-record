import { getUser, hasPerm } from "@/server/auth";
import { runReport } from "@/server/report-runner";
import { toXlsx, toCsv, toPdf } from "@/server/export";
import { backupTables } from "@/server/backup";
import { getClinicSettings } from "@/server/queries";
import { audit } from "@/server/audit";
import { asSystem } from "@/server/db";
import { todayIST } from "@/lib/format";

export const dynamic = "force-dynamic";

const TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
  pdf: "application/pdf",
  json: "application/json",
} as const;

export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return new Response("Please sign in.", { status: 401 });
  const url = new URL(req.url);
  const sp = Object.fromEntries(url.searchParams.entries());
  const format = (sp.format ?? "xlsx") as keyof typeof TYPES;
  if (!(format in TYPES)) return new Response("Unknown format", { status: 400 });
  const stamp = todayIST();

  if (sp.report === "full_backup") {
    if (!hasPerm(user, "backup")) return new Response("Only administrators can download a full backup.", { status: 403 });
    // Administrators only (checked above): a complete copy of every branch, including inactive ones.
    const tables = await asSystem(() => backupTables());
    await audit(undefined, user, "export", "full_backup", null, { format, tables: tables.length, rows: tables.reduce((s, t) => s + t.rows.length, 0) });
    if (format === "json") {
      const body = JSON.stringify({ app: "vetycos-cloud", exported_at: new Date().toISOString(), tables: Object.fromEntries(tables.map((t) => [t.title, t.rows])) });
      return new Response(body, { headers: { "Content-Type": TYPES.json, "Content-Disposition": `attachment; filename="vetycos-backup-${stamp}.json"`, "Cache-Control": "no-store" } });
    }
    const buf = await toXlsx(tables);
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": TYPES.xlsx, "Content-Disposition": `attachment; filename="vetycos-backup-${stamp}.xlsx"`, "Cache-Control": "no-store" } });
  }

  const res = await runReport(user, sp.report ?? "", sp);
  if (!res) return new Response("Report not found or not permitted for your role.", { status: 403 });
  const file = `${res.def.key}-${stamp}`;
  await audit(undefined, user, "export", "report", res.def.key, { format, rows: res.table.rows.length, from: res.range.from, to: res.range.to });
  const headers = (ext: string) => ({ "Content-Type": TYPES[format], "Content-Disposition": `attachment; filename="${file}.${ext}"`, "Cache-Control": "no-store" });
  if (format === "csv") return new Response(toCsv(res.table), { headers: headers("csv") });
  if (format === "pdf") {
    const clinic = await getClinicSettings();
    return new Response(new Uint8Array(await toPdf(res.table, clinic.name ?? "VETYCOS")), { headers: headers("pdf") });
  }
  if (format === "json") return new Response(JSON.stringify(res.table.rows), { headers: headers("json") });
  return new Response(new Uint8Array(await toXlsx([res.table])), { headers: headers("xlsx") });
}
