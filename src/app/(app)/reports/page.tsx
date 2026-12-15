import Link from "next/link";
import { requireUser } from "@/server/auth";
import { REPORTS } from "@/server/reports";
import { canSeeReport } from "@/server/report-runner";
import { PageHeader, Card, Empty } from "@/components/ui";

export const metadata = { title: "Reports" };

export default async function ReportsPage() {
  const user = await requireUser();
  const visible = REPORTS.filter((r) => canSeeReport(user, r));
  const groups = [...new Set(visible.map((r) => r.group))];
  return (
    <div>
      <PageHeader title="Reports" subtitle="Every report can be filtered by date and branch and exported to Excel, PDF or CSV." />
      {visible.length === 0 ? <Card><Empty>Your role has no reports. Ask an administrator for access.</Empty></Card> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((g) => (
            <Card key={g} title={g} pad={false}>
              <ul className="divide-y divide-slate-100">
                {visible.filter((r) => r.group === g).map((r) => (
                  <li key={r.key} className="px-4 py-3">
                    <Link className="link" href={`/reports/${r.key}`}>{r.title}</Link>
                    <p className="text-xs text-slate-500">{r.description}</p>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
