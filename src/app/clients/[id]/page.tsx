import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Client, Pet } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: client, error: clientError }, { data: pets }] = await Promise.all([
    supabase.from("clients").select("*").eq("id", id).single(),
    supabase.from("pets").select("*").eq("client_id", id).order("name", { ascending: true }),
  ]);

  if (clientError || !client) notFound();

  const typedClient = client as Client;
  const typedPets = (pets ?? []) as Pet[];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-brand-700">
            {typedClient.name} <span className="text-lg font-normal text-gray-400">{typedClient.code}</span>
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            {typedClient.phone}
            {typedClient.phone && typedClient.email ? " · " : ""}
            {typedClient.email}
          </p>
          {typedClient.notes && <p className="mt-1 text-sm text-gray-500">Notes: {typedClient.notes}</p>}
        </div>
        <Link href={`/clients/${typedClient.id}/edit`} className="btn-secondary">
          Edit
        </Link>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-800">Pets</h2>
          <Link href={`/pets/new?client_id=${typedClient.id}`} className="btn-secondary">
            + Add Pet
          </Link>
        </div>

        <ul className="space-y-2">
          {typedPets.map((pet) => (
            <li key={pet.id}>
              <Link href={`/pets/${pet.id}`} className="card block hover:border-brand-400">
                <p className="font-semibold text-gray-800">
                  {pet.name} <span className="font-normal text-gray-400">{pet.code}</span>
                </p>
                <p className="text-sm text-gray-500">
                  {pet.species}
                  {pet.breed ? ` · ${pet.breed}` : ""}
                </p>
              </Link>
            </li>
          ))}
          {typedPets.length === 0 && (
            <p className="text-sm text-gray-500">No pets on file for this client yet.</p>
          )}
        </ul>
      </section>
    </div>
  );
}
