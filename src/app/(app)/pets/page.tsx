import Link from "next/link";
import { requireUser, hasPerm } from "@/server/auth";
import { searchPets } from "@/server/search";
import { PageHeader, Empty, FilterBar } from "@/components/ui";
import { ageFromDob, fmtDate } from "@/lib/format";
import { SPECIES } from "@/lib/constants";
import type { SP } from "@/server/filters";

export const metadata = { title: "Pets" };

export default async function PetsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("pets.view");
  const { q: term = "", species } = await searchParams;
  const rows = await searchPets(term, species || null, 300);
  return (
    <div>
      <PageHeader title="Pets" subtitle="Every pet has its own profile and complete medical history" actions={hasPerm(user, "pets.edit") && <Link className="btn-primary" href="/pets/new">+ Register pet</Link>} />
      <FilterBar>
        <div className="field min-w-[260px] flex-1"><label>Search</label><input name="q" defaultValue={term} placeholder="Pet name, ID, microchip, breed, owner, phone" /></div>
        <div className="field w-40"><label>Species</label><select name="species" defaultValue={species ?? ""}><option value="">All</option>{SPECIES.map((s) => <option key={s}>{s}</option>)}</select></div>
      </FilterBar>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? <Empty>No pets found.</Empty> : (
          <table className="tbl">
            <thead><tr><th>ID</th><th>Pet</th><th>Species / breed</th><th>Age</th><th>Owner</th><th className="num">Visits</th><th>Last visit</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="text-slate-500">{p.code}</td>
                  <td><Link className="link" href={`/pets/${p.id}`}>{p.name}</Link>{!p.active && <span className="badge-gray ml-1">inactive</span>}{p.deceased && <span className="badge-gray ml-1">deceased</span>}</td>
                  <td>{p.species} · {p.breed ?? "—"} {p.gender && <span className="text-slate-400">· {p.gender}</span>}</td>
                  <td>{ageFromDob(p.dob, p.dob_estimated)}</td>
                  <td><Link className="link" href={`/clients/${p.client_id}`}>{p.client}</Link><div className="text-xs text-slate-400">{p.mobile}</div></td>
                  <td className="num">{p.visits}</td>
                  <td>{fmtDate(p.last_visit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
