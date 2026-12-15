import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { Card } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Backup & export" };

export default async function BackupPage() {
  await requireUser("backup");
  const [counts, last] = await Promise.all([
    q<any>(`select 'Clients' k, count(*)::int n from vc.clients union all select 'Pets', count(*) from vc.pets union all select 'Invoices', count(*) from vc.invoices
            union all select 'Visits', count(*) from vc.visits union all select 'Vaccinations', count(*) from vc.vaccinations union all select 'Products', count(*) from vc.products
            union all select 'Stock movements', count(*) from vc.stock_movements union all select 'Reminders', count(*) from vc.reminders union all select 'Documents', count(*) from vc.documents`),
    q<any>("select at, user_name, details from vc.audit_log where entity = 'full_backup' order by at desc limit 10"),
  ]);
  return (
    <div className="grid max-w-6xl gap-4 lg:grid-cols-2">
      <Card title="Download a complete copy of your data">
        <p className="text-sm text-slate-600">Every table (clients, pets, medical records, billing, payments, stock, reminders, audit log) in one file. Password hashes are never included. Uploaded document files are listed but not embedded; they stay in the database backup.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a className="btn-primary" href="/api/export?report=full_backup&format=xlsx">Download Excel workbook</a>
          <a className="btn-secondary" href="/api/export?report=full_backup&format=json">Download JSON (machine-readable)</a>
        </div>
        <p className="mt-3 text-xs text-slate-500">Store downloads somewhere safe and private: they contain confidential client and medical information. Each download is recorded in the audit log.</p>
        <div className="mt-4 grid grid-cols-3 gap-2 text-sm">{counts.map((c) => <div key={c.k} className="rounded-lg bg-slate-50 px-3 py-2"><div className="text-xs text-slate-500">{c.k}</div><div className="font-bold text-navy-800">{c.n}</div></div>)}</div>
      </Card>
      <Card title="Automatic database backups">
        <ul className="list-disc space-y-2 pl-5 text-sm text-slate-600">
          <li><b>Database provider:</b> use a managed Postgres with daily backups and point-in-time recovery enabled (for example, Supabase Pro or Neon). This is the primary safety net.</li>
          <li><b>Independent copy:</b> the repository includes a scheduled GitHub Actions workflow (<code>.github/workflows/backup.yml</code>) that runs <code>pg_dump</code> every night and keeps the dump as a private, encrypted artifact once the <code>DATABASE_URL</code> and <code>BACKUP_PASSPHRASE</code> secrets are set.</li>
          <li><b>Manual dump:</b> <code>npm run db:backup</code> writes a full SQL dump and a JSON export to the <code>backups/</code> folder.</li>
          <li><b>Restore:</b> follow “Backups &amp; recovery” in the README (restore the dump into a new database, point <code>DATABASE_URL</code> at it, run migrations).</li>
        </ul>
        <div className="mt-4 text-xs font-bold uppercase text-slate-500">Recent downloads</div>
        {last.length === 0 ? <p className="text-sm text-slate-400">None yet.</p> : (
          <ul className="mt-1 text-sm">{last.map((l, i) => <li key={i}>{fmtDateTime(l.at)} · {l.user_name} · {l.details?.format} · {l.details?.rows} rows</li>)}</ul>
        )}
      </Card>
    </div>
  );
}
