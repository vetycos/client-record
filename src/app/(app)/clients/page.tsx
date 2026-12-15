import Link from "next/link";
import { requireUser, hasPerm } from "@/server/auth";
import { searchClients } from "@/server/search";
import { PageHeader, Empty, FilterBar } from "@/components/ui";
import { fmtDate, inr } from "@/lib/format";
import type { SP } from "@/server/filters";

export const metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("clients.view");
  const { q: term = "" } = await searchParams;
  const rows = await searchClients(term, 200);
  return (
    <div>
      <PageHeader title="Clients" subtitle="Search by name, mobile, pet name or client ID" actions={hasPerm(user, "clients.edit") && <Link className="btn-primary" href="/clients/new">+ Register client</Link>} />
      <FilterBar>
        <div className="field min-w-[280px] flex-1"><label>Search</label><input name="q" defaultValue={term} placeholder="e.g. Sharma, 94191…, Bruno, C-00012" autoFocus /></div>
      </FilterBar>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? <Empty>No clients found.</Empty> : (
          <table className="tbl">
            <thead><tr><th>ID</th><th>Name</th><th>Mobile</th><th>Pets</th><th>Last visit</th><th className="num">Outstanding</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="whitespace-nowrap text-slate-500">{c.code}{c.legacy_code && <div className="text-[11px]">({c.legacy_code})</div>}</td>
                  <td><Link className="link" href={`/clients/${c.id}`}>{c.name}</Link><div className="text-xs text-slate-400">{c.address}</div></td>
                  <td className="whitespace-nowrap">{c.mobile}</td>
                  <td>{c.pets ?? "—"}</td>
                  <td className="whitespace-nowrap">{fmtDate(c.last_visit)}</td>
                  <td className={`num ${c.due > 0 ? "font-semibold text-red-600" : "text-slate-400"}`}>{inr(c.due)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {rows.length === 200 && <p className="mt-2 text-xs text-slate-400">Showing first 200 — refine your search.</p>}
    </div>
  );
}
