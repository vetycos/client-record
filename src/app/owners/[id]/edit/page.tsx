import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updateOwner, deleteOwner } from "@/app/actions";
import OwnerForm from "@/components/OwnerForm";
import type { Owner } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function EditOwnerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: owner, error } = await supabase.from("owners").select("*").eq("id", id).single();

  if (error || !owner) notFound();

  const typedOwner = owner as Owner;
  const boundUpdate = updateOwner.bind(null, typedOwner.id);
  const boundDelete = deleteOwner.bind(null, typedOwner.id);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-brand-700">Edit {typedOwner.name}</h1>
      <OwnerForm owner={typedOwner} action={boundUpdate} submitLabel="Save Changes" />
      <form action={boundDelete}>
        <button type="submit" className="text-sm text-red-500 hover:underline">
          Delete this owner and all their pets' records
        </button>
      </form>
    </div>
  );
}
