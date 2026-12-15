"use server";

import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { searchClients } from "@/server/search";

export async function findClientsAction(term: string) {
  await requireUser("clients.view");
  if (term.trim().length < 2) return [];
  const rows = await searchClients(term, 12);
  return rows.map((r) => ({ id: r.id, code: r.code, name: r.name, mobile: r.mobile, pets: r.pets, due: r.due }));
}

export async function clientPetsAction(clientId: string) {
  await requireUser("pets.view");
  return q<{ id: string; code: string; name: string; species: string; breed: string | null; weight_kg: number | null; allergies: string | null; active: boolean }>(
    "select id, code, name, species, breed, weight_kg, allergies, active from vc.pets where client_id = $1 and not deceased order by active desc, name",
    [clientId]
  );
}
