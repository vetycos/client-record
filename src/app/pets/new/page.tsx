import PetForm from "@/components/PetForm";
import { createPet } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import type { Owner } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function NewPetPage({
  searchParams,
}: {
  searchParams: Promise<{ owner_id?: string }>;
}) {
  const { owner_id } = await searchParams;
  const supabase = await createClient();
  const { data: owners } = await supabase.from("owners").select("*").order("name", { ascending: true });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-brand-700">Register Pet</h1>
      <PetForm
        action={createPet}
        submitLabel="Create Pet"
        owners={(owners ?? []) as Owner[]}
        defaultOwnerId={owner_id}
      />
    </div>
  );
}
