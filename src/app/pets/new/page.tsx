import PetForm from "@/components/PetForm";
import { createPet } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import type { Client } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function NewPetPage({
  searchParams,
}: {
  searchParams: Promise<{ client_id?: string }>;
}) {
  const { client_id } = await searchParams;
  const supabase = await createClient();
  const { data: clients } = await supabase.from("clients").select("*").order("name", { ascending: true });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand-700">Add Pet</h1>
      <PetForm
        action={createPet}
        submitLabel="Save Pet"
        clients={(clients ?? []) as Client[]}
        defaultClientId={client_id}
      />
    </div>
  );
}
