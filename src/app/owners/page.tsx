import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { Owner } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OwnersPage() {
  const supabase = await createClient();
  const [{ data: owners, error }, { data: petCounts }] = await Promise.all([
    supabase.from("owners").select("*").order("name", { ascending: true }),
    supabase.from("pets").select("owner_id"),
  ]);

  if (error) {
    return <p className="text-red-600">Failed to load owners: {error.message}</p>;
  }

  const list = (owners ?? []) as Owner[];
  const counts = new Map<string, number>();
  for (const p of petCounts ?? []) {
    counts.set(p.owner_id, (counts.get(p.owner_id) ?? 0) + 1);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-brand-700">Owners</h1>
          <p className="text-sm text-gray-500">Owner master database</p>
        </div>
        <Link href="/owners/new" className="btn-primary">
          + New Owner
        </Link>
      </div>

      <div className="card overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Owner ID</th>
              <th>Name</th>
              <th>Mobile</th>
              <th>WhatsApp</th>
              <th>Pets</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((owner) => (
              <tr key={owner.id}>
                <td>{owner.code}</td>
                <td className="font-bold">{owner.name}</td>
                <td>{owner.mobile}</td>
                <td>{owner.whatsapp}</td>
                <td>{counts.get(owner.id) ?? 0}</td>
                <td>
                  <Link href={`/owners/${owner.id}`} className="btn-secondary">
                    Open
                  </Link>
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-gray-500">
                  No owners found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
