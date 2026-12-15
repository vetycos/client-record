import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { one } from "@/server/db";
import { PageHeader, Card } from "@/components/ui";
import PetForm from "@/components/PetForm";
import { updatePetAction } from "@/app/actions/clients";

export default async function EditPet({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("pets.edit");
  const { id } = await params;
  const pet = await one("select p.*, c.name client_name from vc.pets p join vc.clients c on c.id = p.client_id where p.id = $1", [id]);
  if (!pet) notFound();
  return (
    <div className="max-w-4xl">
      <PageHeader title={`Edit ${pet.name}`} subtitle={pet.code} />
      <Card><PetForm action={updatePetAction.bind(null, id)} pet={pet} /></Card>
    </div>
  );
}
