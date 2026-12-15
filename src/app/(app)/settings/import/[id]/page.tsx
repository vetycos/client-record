import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { q, one, tx } from "@/server/db";
import { Card, StatusBadge, Tabs } from "@/components/ui";
import ActionForm, { SubmitButton } from "@/components/ActionForm";
import { saveMappingAction, commitImportAction, discardImportAction } from "@/app/actions/import";
import { IMPORT_KINDS, analyze, summarize, type ImportKind, type RowResult } from "@/server/domain/import";
import { AppError } from "@/server/domain/common";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Import" };

const TONE: Record<string, string> = { new: "completed", link: "scheduled", skip: "cancelled", invalid: "overdue" };
const LABEL: Record<string, string> = { new: "new", link: "link / add", skip: "already present", invalid: "invalid" };

export default async function ImportBatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser("import");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const b = await one<any>("select b.*, u.name by_name from vc.import_batches b left join vc.users u on u.id = b.created_by where b.id = $1", [id]);
  if (!b) notFound();
  const kind = IMPORT_KINDS[b.kind as ImportKind];
  const branches = await q<any>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]);
  const headers: string[] = b.headers;
  const mapping: Record<string, number | null> = b.mapping ?? {};
  const open = b.status === "uploaded" || b.status === "previewed";

  let results: RowResult[] | null = null;
  let previewError: string | null = null;
  if (b.status === "previewed") {
    try { results = await tx((db) => analyze(db, b.kind, b.rows, mapping, b.branch_id)); }
    catch (e) { previewError = e instanceof AppError ? e.message : String(e); }
  }
  const s = results ? summarize(results) : null;
  const filter = sp.show ?? "all";
  const shown = results ? results.filter((r) => filter === "all" || r.status === filter).slice(0, 500) : [];
  const sample = (idx: number | null) => idx == null ? "" : b.rows.slice(0, 3).map((r: string[]) => r[idx]).filter(Boolean).join(" · ");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-navy-800">{b.filename}</h2>
          <p className="text-sm text-slate-500">{kind.title} · {b.rows.length} data rows · uploaded {fmtDateTime(b.created_at)} by {b.by_name} · <StatusBadge status={b.status === "committed" ? "completed" : "pending"} label={b.status} /></p>
        </div>
        <Link className="btn-secondary" href="/settings/import">← All imports</Link>
      </div>

      {b.status === "committed" && b.summary && (
        <Card title="Import result">
          <div className="flex flex-wrap gap-3 text-sm">{Object.entries(b.summary.done ?? {}).map(([k, n]) => <div key={k} className="rounded-lg bg-slate-50 px-3 py-2"><div className="text-xs text-slate-500">{k.replace(/_/g, " ")}</div><div className="font-bold text-navy-800">{n as number}</div></div>)}</div>
          <p className="mt-2 text-sm text-slate-600">Committed {fmtDateTime(b.committed_at)}. {b.summary.skip} row(s) were already present and {b.summary.invalid} invalid row(s) were left out.</p>
          {b.summary.failed?.length > 0 && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <b>{b.summary.failed.length} row(s) could not be saved</b> (each was rolled back on its own; the rest were imported):
              <ul className="mt-1 list-disc pl-5">{b.summary.failed.slice(0, 100).map((f: any) => <li key={f.row}>Row {f.row}: {f.error}</li>)}</ul>
            </div>
          )}
        </Card>
      )}

      {open && (
        <Card title="1. Match your columns">
          <ActionForm action={saveMappingAction.bind(null, b.id)} className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {kind.fields.map((f) => (
                <div key={f.key} className="field">
                  <label>{f.label}{f.required && " *"}</label>
                  <select name={`map_${f.key}`} defaultValue={mapping[f.key] ?? ""}>
                    <option value="">— not in file —</option>
                    {headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                  </select>
                  <span className="mt-0.5 truncate text-[11px] text-slate-400">{f.hint ?? (sample(mapping[f.key] ?? null) || " ")}</span>
                </div>
              ))}
            </div>
            <div className="field w-60"><label>Branch</label><select name="branch_id" defaultValue={b.branch_id ?? user.branchId}>{branches.map((br) => <option key={br.id} value={br.id}>{br.name}</option>)}</select></div>
            <SubmitButton pendingText="Checking rows…">Preview import</SubmitButton>
            <p className="text-xs text-slate-500">Previewing saves nothing. Dates are read as DD/MM/YYYY (Indian format), ISO (2025-01-31) or 31-Jan-2025.</p>
          </ActionForm>
        </Card>
      )}

      {previewError && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{previewError}</div>}

      {results && s && open && (
        <Card title="2. Preview">
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {([["all", "Rows", s.total], ["new", "New", s.new], ["link", "Link / add", s.link], ["skip", "Already present", s.skip], ["invalid", "Invalid", s.invalid]] as const).map(([k, l, n]) => (
              <div key={k} className={`rounded-lg px-3 py-2 ${k === "invalid" && n ? "bg-red-50" : "bg-slate-50"}`}><div className="text-xs text-slate-500">{l}</div><div className="text-xl font-bold text-navy-800">{n}</div></div>
            ))}
          </div>
          <Tabs active={filter} items={["all", "new", "link", "skip", "invalid"].map((k) => ({ key: k, label: k === "all" ? "All" : LABEL[k], href: `/settings/import/${b.id}?show=${k}` }))} />
          <div className="max-h-[520px] overflow-auto rounded-lg border border-slate-200">
            <table className="tbl"><thead><tr><th>Row</th><th>Status</th><th>What will happen</th>{kind.fields.filter((f) => mapping[f.key] != null).slice(0, 5).map((f) => <th key={f.key}>{f.label}</th>)}</tr></thead>
              <tbody>{shown.map((r) => (
                <tr key={r.row}><td>{r.row}</td><td><StatusBadge status={TONE[r.status]} label={LABEL[r.status]} /></td>
                  <td className={`text-xs ${r.status === "invalid" ? "text-red-700" : ""}`}>{r.message}</td>
                  {kind.fields.filter((f) => mapping[f.key] != null).slice(0, 5).map((f) => <td key={f.key} className="text-xs">{String(b.rows[r.row - 2][mapping[f.key]!] ?? "")}</td>)}</tr>
              ))}</tbody></table>
          </div>
          {shown.length === 500 && <p className="mt-1 text-xs text-slate-400">Showing the first 500 rows of this view.</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <ActionForm action={commitImportAction.bind(null, b.id)} confirm={`Import ${s.new + s.link} row(s) now? Invalid and already-present rows are left out.`}>
              <SubmitButton disabled={s.new + s.link === 0} pendingText="Importing…">Import {s.new + s.link} row(s)</SubmitButton>
            </ActionForm>
            <ActionForm action={discardImportAction.bind(null, b.id)} confirm="Discard this upload? Nothing has been imported from it.">
              <SubmitButton className="btn-ghost">Discard</SubmitButton>
            </ActionForm>
            {s.invalid > 0 && <span className="text-sm text-slate-500">Tip: fix the invalid rows in your spreadsheet and upload them again later; re-importing never creates duplicates.</span>}
          </div>
        </Card>
      )}
    </div>
  );
}
