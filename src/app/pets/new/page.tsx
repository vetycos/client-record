import PetForm from "@/components/PetForm";
import { createPet } from "@/app/actions";

export default function NewPetPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand-700">Add Pet</h1>
      <PetForm action={createPet} submitLabel="Save Pet" />
    </div>
  );
}
