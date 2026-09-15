import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updatePet, deletePet } from "@/app/actions";
import PetForm from "@/components/PetForm";
import type { Pet } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function EditPetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: pet, error } = await supabase.from("pets").select("*").eq("id", id).single();

  if (error || !pet) notFound();

  const typedPet = pet as Pet;
  const boundUpdate = updatePet.bind(null, typedPet.id);
  const boundDelete = deletePet.bind(null, typedPet.id);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-brand-700">Edit {typedPet.name}</h1>
      <PetForm pet={typedPet} owners={[]} action={boundUpdate} submitLabel="Save Changes" />
      <form action={boundDelete}>
        <button type="submit" className="text-sm text-red-500 hover:underline">
          Delete this pet and all their records
        </button>
      </form>
    </div>
  );
}
