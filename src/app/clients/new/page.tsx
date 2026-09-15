import ClientForm from "@/components/ClientForm";
import { addClient } from "@/app/actions";

export default function NewClientPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand-700">Add Client</h1>
      <ClientForm action={addClient} submitLabel="Save Client" />
    </div>
  );
}
