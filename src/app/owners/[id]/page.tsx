import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Owner, Pet } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OwnerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: owner, error: ownerError }, { data: pets }] = await Promise.all([
    supabase.from("owners").select("*").eq("id", id).single(),
    supabase.from("pets").select("*").eq("owner_id", id).order("name", { ascending: true }),
  ]);

  if (ownerError || !owner) notFound();

  const typedOwner = owner as Owner;
  const typedPets = (pets ?? []) as Pet[];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-brand-700">{typedOwner.name}</h1>
          <p className="text-sm text-gray-500">
            {typedOwner.code} · {typedOwner.mobile || "No mobile"} · {typedOwner.whatsapp || "No WhatsApp"}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`/pets/new?owner_id=${typedOwner.id}`} className="btn-primary">
            + Add Pet
          </Link>
          <Link href={`/owners/${typedOwner.id}/edit`} className="btn-secondary">
            Edit
          </Link>
        </div>
      </div>

      <div className="card">
        <h2 className="mb-2 text-lg font-bold text-gray-800">Owner Information</h2>
        <p>
          <b>Address:</b> {typedOwner.address || "—"}
        </p>
        <p>
          <b>Email:</b> {typedOwner.email || "—"}
        </p>
        <p>
          <b>Notes:</b> {typedOwner.notes || "—"}
        </p>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="mb-2 text-lg font-bold text-gray-800">Pets</h2>
        {typedPets.length === 0 ? (
          <p className="py-6 text-center text-gray-500">No pets registered.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Pet ID</th>
                <th>Name</th>
                <th>Species</th>
                <th>Breed</th>
                <th>Sex</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {typedPets.map((pet) => (
                <tr key={pet.id}>
                  <td>{pet.code}</td>
                  <td className="font-bold">{pet.name}</td>
                  <td>{pet.species}</td>
                  <td>{pet.breed}</td>
                  <td>{pet.sex}</td>
                  <td>
                    <Link href={`/pets/${pet.id}`} className="btn-secondary">
                      Open Pet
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
