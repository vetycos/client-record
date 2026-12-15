import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { getReport } from "@/server/reports";
import { runReport, canSeeReport } from "@/server/report-runner";
import { display, totalsOf } from "@/server/export";
import { PageHeader, Card, Empty, FilterBar } from "@/components/ui";
import { DateBranchFilter } from "@/components/Filters";
import PrintButton from "@/components/PrintButton";

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }) {
  return { title: getReport((await params).key)?.title ?? "Report" };
}

const NUMERIC = ["int", "num", "money", "pct"];

export default async function ReportPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const { key } = await params;
  const sp = await searchParams;
  const def = getReport(key);
  if (!def) notFound();
  if (!canSeeReport(user, def)) return <Card><Empty>Your role does not have access to this report.</Empty></Card>;
  const res = (await runReport(user, key, sp))!;
  const branches = await q<{ id: number; name: string }>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]);
  const qs = new URLSearchParams(Object.entries({ ...sp, report: key, range: res.range.key, from: res.range.from, to: res.range.to, branch: res.br.value }).filter(([, v]) => v != null) as [string, string][]);
  const exp = (f: string) => { const x = new URLSearchParams(qs); x.set("format", f); return `/api/export?${x}`; };
  const tot = totalsOf(res.table);
  return (
    <div>
      <PageHeader title={def.title} subtitle={res.table.subtitle}
        actions={<>
          <Link className="btn-secondary" href="/reports">← Reports</Link>
          <a className="btn-secondary" href={exp("xlsx")}>Excel</a>
          <a className="btn-secondary" href={exp("pdf")}>PDF</a>
          <a className="btn-secondary" href={exp("csv")}>CSV</a>
          <PrintButton label="Print" />
        </>} />
      <p className="no-print -mt-2 mb-3 text-sm text-slate-500">{def.description}</p>
      {def.usesRange ? (
        <DateBranchFilter range={res.range} branch={res.br.value} branches={branches} />
      ) : (
        <FilterBar>
          <div className="field w-44"><label>Branch</label><select name="branch" defaultValue={res.br.value}>{branches.length > 1 && <option value="all">All Branches</option>}{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
          {key === "calling_list" && <>
            <div className="field w-44"><label>Due</label><select name="bucket" defaultValue={sp.bucket ?? "due"}>
              {[["due", "Overdue, today & tomorrow"], ["overdue", "Overdue"], ["today", "Due today"], ["tomorrow", "Due tomorrow"], ["week", "Next 7 days"], ["month", "Next 30 days"], ["all", "All open"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div className="field w-44"><label>Type</label><select name="type" defaultValue={sp.type ?? ""}><option value="">All types</option>
              {["vaccination", "deworming", "tick_flea", "grooming", "medical_followup", "post_surgery", "other"].map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}</select></div>
          </>}
        </FilterBar>
      )}
      <div className="card overflow-x-auto">
        {res.table.rows.length === 0 ? <Empty>No data for these filters.</Empty> : (
          <table className="tbl">
            <thead><tr>{def.columns.map((c) => <th key={c.key} className={NUMERIC.includes(c.type ?? "") ? "num" : ""}>{c.header}</th>)}</tr></thead>
            <tbody>
              {res.table.rows.map((r, i) => (
                <tr key={i}>{def.columns.map((c) => <td key={c.key} className={NUMERIC.includes(c.type ?? "") ? "num" : ""}>{c.type === "money" && r[c.key] != null ? "₹" + display(c, r[c.key]) : display(c, r[c.key])}</td>)}</tr>
              ))}
            </tbody>
            {tot && (
              <tfoot><tr className="bg-slate-50 font-bold">{def.columns.map((c, i) => <td key={c.key} className={NUMERIC.includes(c.type ?? "") ? "num" : ""}>{c.key in tot ? (c.type === "money" ? "₹" : "") + display(c, tot[c.key]) : i === 0 ? "Total" : ""}</td>)}</tr></tfoot>
            )}
          </table>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">{res.table.rows.length} row(s)</p>
    </div>
  );
}
