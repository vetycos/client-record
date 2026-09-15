import OwnerForm from "@/components/OwnerForm";
import { addOwner } from "@/app/actions";

export default function NewOwnerPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-brand-700">Register Owner</h1>
      <OwnerForm action={addOwner} submitLabel="Create Owner" />
    </div>
  );
}
