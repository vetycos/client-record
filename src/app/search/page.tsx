import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { Owner, PetWithOwner } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const query = (q ?? "").trim();

  if (!query) {
    return (
      <div className="card text-center text-gray-500">Enter a search term in the box above.</div>
    );
  }

  const supabase = await createClient();
  const like = `%${query}%`;

  const [{ data: owners }, { data: pets }] = await Promise.all([
    supabase
      .from("owners")
      .select("*")
      .or(`name.ilike.${like},mobile.ilike.${like},whatsapp.ilike.${like},code.ilike.${like}`),
    supabase
      .from("pets")
      .select("*, owners(*)")
      .or(`name.ilike.${like},code.ilike.${like},breed.ilike.${like},microchip.ilike.${like}`),
  ]);

  const ownerList = (owners ?? []) as Owner[];
  const petList = (pets ?? []) as unknown as PetWithOwner[];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold text-brand-700">Search results for &ldquo;{query}&rdquo;</h1>

      <div className="card overflow-x-auto">
        <h2 className="mb-2 text-lg font-bold text-gray-800">Owners ({ownerList.length})</h2>
        {ownerList.length === 0 ? (
          <p className="text-sm text-gray-500">No matching owners.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Owner ID</th>
                <th>Name</th>
                <th>Mobile</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {ownerList.map((o) => (
                <tr key={o.id}>
                  <td>{o.code}</td>
                  <td className="font-bold">{o.name}</td>
                  <td>{o.mobile}</td>
                  <td>
                    <Link href={`/owners/${o.id}`} className="btn-secondary">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card overflow-x-auto">
        <h2 className="mb-2 text-lg font-bold text-gray-800">Pets ({petList.length})</h2>
        {petList.length === 0 ? (
          <p className="text-sm text-gray-500">No matching pets.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Pet ID</th>
                <th>Name</th>
                <th>Owner</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {petList.map((p) => (
                <tr key={p.id}>
                  <td>{p.code}</td>
                  <td className="font-bold">{p.name}</td>
                  <td>{p.owners?.name}</td>
                  <td>
                    <Link href={`/pets/${p.id}`} className="btn-secondary">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
