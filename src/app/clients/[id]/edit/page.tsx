import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updateClientRecord, deleteClientRecord } from "@/app/actions";
import ClientForm from "@/components/ClientForm";
import type { Client } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: client, error } = await supabase.from("clients").select("*").eq("id", id).single();

  if (error || !client) notFound();

  const typedClient = client as Client;
  const boundUpdate = updateClientRecord.bind(null, typedClient.id);
  const boundDelete = deleteClientRecord.bind(null, typedClient.id);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand-700">Edit {typedClient.name}</h1>
      <ClientForm client={typedClient} action={boundUpdate} submitLabel="Save Changes" />
      <form action={boundDelete}>
        <button type="submit" className="text-sm text-red-500 hover:underline">
          Delete this client and all their pets' records
        </button>
      </form>
    </div>
  );
}
