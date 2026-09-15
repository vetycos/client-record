import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { PetWithClient } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PetsPage() {
  const supabase = await createClient();
  const { data: pets, error } = await supabase
    .from("pets")
    .select("*, clients(*)")
    .order("name", { ascending: true });

  if (error) {
    return <p className="text-red-600">Failed to load pets: {error.message}</p>;
  }

  const list = (pets ?? []) as unknown as PetWithClient[];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-brand-700">Pets</h1>
        <Link href="/pets/new" className="btn-primary">
          + Add Pet
        </Link>
      </div>

      {list.length === 0 && (
        <p className="card text-center text-gray-500">No pets yet. Add your first one.</p>
      )}

      <ul className="space-y-2">
        {list.map((pet) => (
          <li key={pet.id}>
            <Link href={`/pets/${pet.id}`} className="card block hover:border-brand-400">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold text-gray-800">
                    {pet.name} <span className="font-normal text-gray-400">{pet.code}</span>
                  </p>
                  <p className="text-sm text-gray-500">
                    {pet.species}
                    {pet.breed ? ` · ${pet.breed}` : ""} · Client: {pet.clients?.name}{" "}
                    <span className="text-gray-400">{pet.clients?.code}</span>
                  </p>
                </div>
                {pet.clients?.phone && (
                  <span className="text-sm text-gray-400">{pet.clients.phone}</span>
                )}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
