import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { parseRange, type SP } from "@/server/filters";
import { Card, Empty, FilterBar } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: { searchParams: SP }) {
  await requireUser("audit");
  const sp = await searchParams;
  const range = parseRange(sp, "last30");
  const [rows, entities, users] = await Promise.all([
    q<any>(`select a.*, b.name branch from vc.audit_log a left join vc.branches b on b.id = a.branch_id
             where (a.at at time zone 'Asia/Kolkata')::date between $1 and $2
               and ($3::text is null or a.entity = $3) and ($4::text is null or a.user_name = $4) and ($5::text is null or a.action = $5)
               and ($6::text is null or a.entity_id = $6 or a.details::text ilike '%' || $6 || '%')
             order by a.at desc limit 500`, [range.from, range.to, sp.entity || null, sp.user || null, sp.action || null, sp.q || null]),
    q<any>("select distinct entity from vc.audit_log order by 1"),
    q<any>("select distinct user_name from vc.audit_log where user_name is not null order by 1"),
  ]);
  return (
    <div>
      <FilterBar>
        <div className="field w-40"><label>Period</label><select name="range" defaultValue={range.key}>{[["today", "Today"], ["week", "This week"], ["last30", "Last 30 days"], ["fy", "This FY"], ["custom", "Custom"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="field w-36"><label>From</label><input type="date" name="from" defaultValue={range.from} /></div>
        <div className="field w-36"><label>To</label><input type="date" name="to" defaultValue={range.to} /></div>
        <div className="field w-44"><label>Record type</label><select name="entity" defaultValue={sp.entity ?? ""}><option value="">All</option>{entities.map((e) => <option key={e.entity}>{e.entity}</option>)}</select></div>
        <div className="field w-44"><label>User</label><select name="user" defaultValue={sp.user ?? ""}><option value="">All</option>{users.map((u) => <option key={u.user_name}>{u.user_name}</option>)}</select></div>
        <div className="field w-36"><label>Action</label><input name="action" defaultValue={sp.action ?? ""} placeholder="e.g. cancel" /></div>
        <div className="field w-44"><label>Contains</label><input name="q" defaultValue={sp.q ?? ""} placeholder="ID, invoice no…" /></div>
      </FilterBar>
      <Card title={`Audit trail (${rows.length}${rows.length === 500 ? "+, latest shown" : ""})`} pad={false}>
        {rows.length === 0 ? <Empty>No activity for these filters.</Empty> : (
          <table className="tbl"><thead><tr><th>When</th><th>User</th><th>Action</th><th>Record</th><th>Branch</th><th>Details</th></tr></thead>
            <tbody>{rows.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap">{fmtDateTime(a.at)}</td><td>{a.user_name ?? "system"}</td>
                <td><span className={/cancel|refund|override|delete|merge|expired|damaged/.test(a.action) ? "badge-red" : "badge-blue"}>{a.action}</span></td>
                <td className="text-xs">{a.entity}<div className="text-slate-400">{a.entity_id}</div></td><td>{a.branch}</td>
                <td className="max-w-xl"><code className="block max-h-24 overflow-auto whitespace-pre-wrap break-all text-[11px] text-slate-600">{a.details ? JSON.stringify(a.details) : ""}</code></td>
              </tr>
            ))}</tbody></table>
        )}
      </Card>
      <p className="mt-2 text-xs text-slate-500">The audit log is append-only: the application never edits or deletes entries.</p>
    </div>
  );
}
