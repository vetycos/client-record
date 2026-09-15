import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { PetWithOwner } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PetsPage() {
  const supabase = await createClient();
  const { data: pets, error } = await supabase
    .from("pets")
    .select("*, owners(*)")
    .order("name", { ascending: true });

  if (error) {
    return <p className="text-red-600">Failed to load pets: {error.message}</p>;
  }

  const list = (pets ?? []) as unknown as PetWithOwner[];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-brand-700">Pets</h1>
          <p className="text-sm text-gray-500">Pet master database</p>
        </div>
        <Link href="/pets/new" className="btn-primary">
          + New Pet
        </Link>
      </div>

      <div className="card overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Pet ID</th>
              <th>Pet</th>
              <th>Owner</th>
              <th>Species/Breed</th>
              <th>Weight</th>
              <th>Alerts</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((pet) => (
              <tr key={pet.id}>
                <td>{pet.code}</td>
                <td className="font-bold">{pet.name}</td>
                <td>
                  {pet.owners?.name}
                  <br />
                  <span className="text-xs text-gray-400">{pet.owners?.mobile}</span>
                </td>
                <td>
                  {pet.species} / {pet.breed}
                </td>
                <td>{pet.weight ? `${pet.weight} kg` : "—"}</td>
                <td>{pet.allergies || pet.alerts || "—"}</td>
                <td>
                  <Link href={`/pets/${pet.id}`} className="btn-secondary">
                    Open
                  </Link>
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-gray-500">
                  No pets found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
