import Link from "next/link";
import { CheckedFileInput } from "@/components/SmallForms";
import { MAX_UPLOAD_LABEL } from "@/lib/limits";
import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { Card, Empty, StatusBadge } from "@/components/ui";
import ActionForm, { SubmitButton } from "@/components/ActionForm";
import { uploadImportAction } from "@/app/actions/import";
import { IMPORT_KINDS } from "@/server/domain/import";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Import data" };

export default async function ImportPage() {
  const user = await requireUser("import");
  const [branches, history] = await Promise.all([
    q<any>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]),
    q<any>(`select b.id, b.kind, b.filename, b.status, b.summary, b.created_at, b.committed_at, jsonb_array_length(b.rows) n, u.name by_name
              from vc.import_batches b left join vc.users u on u.id = b.created_by order by b.created_at desc limit 50`),
  ]);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Upload a spreadsheet">
        <ActionForm action={uploadImportAction} className="space-y-3">
          <div className="field"><label>What are you importing?</label>
            <select name="kind" required>{Object.entries(IMPORT_KINDS).map(([k, v]) => <option key={k} value={k}>{v.title}</option>)}</select></div>
          <div className="field"><label>Branch</label><select name="branch_id" defaultValue={user.branchId}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
          <div className="field"><label>File (.xlsx or .csv, up to {MAX_UPLOAD_LABEL})</label><CheckedFileInput kind="import" /></div>
          <SubmitButton pendingText="Reading file…">Upload &amp; map columns</SubmitButton>
        </ActionForm>
        <div className="mt-4 space-y-2 text-xs text-slate-500">
          <p><b>Safe by design:</b> uploading only reads the file. You then match its columns, see a row-by-row preview (new, already present, invalid) and only then import.</p>
          <p>Existing clients, pets and products are never overwritten. Duplicates are matched by mobile number (clients), pet name per owner, and product name + category.</p>
          {Object.values(IMPORT_KINDS).map((k) => <p key={k.title}><b>{k.title}:</b> {k.description}</p>)}
        </div>
      </Card>
      <Card title="Import history" className="lg:col-span-2" pad={false}>
        {history.length === 0 ? <Empty>No imports yet.</Empty> : (
          <table className="tbl"><thead><tr><th>Uploaded</th><th>File</th><th>Type</th><th className="num">Rows</th><th>Status</th><th>Result</th><th>By</th></tr></thead>
            <tbody>{history.map((h) => (
              <tr key={h.id}>
                <td className="whitespace-nowrap">{fmtDateTime(h.created_at)}</td>
                <td><Link className="link" href={`/settings/import/${h.id}`}>{h.filename}</Link></td>
                <td className="text-xs">{IMPORT_KINDS[h.kind as keyof typeof IMPORT_KINDS].title}</td>
                <td className="num">{h.n}</td>
                <td><StatusBadge status={h.status === "committed" ? "completed" : h.status === "discarded" ? "cancelled" : "pending"} label={h.status} /></td>
                <td className="text-xs">{h.summary?.done ? Object.entries(h.summary.done).filter(([, n]) => (n as number) > 0).map(([k, n]) => `${n} ${k.replace(/_/g, " ")}`).join(", ") : h.summary ? `${h.summary.new} new · ${h.summary.invalid} invalid` : ""}</td>
                <td className="text-xs">{h.by_name}</td>
              </tr>
            ))}</tbody></table>
        )}
      </Card>
    </div>
  );
}
