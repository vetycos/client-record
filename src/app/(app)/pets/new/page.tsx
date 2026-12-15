import { requireUser } from "@/server/auth";
import { one } from "@/server/db";
import { PageHeader, Card } from "@/components/ui";
import PetForm from "@/components/PetForm";
import { createPetAction } from "@/app/actions/clients";
import type { SP } from "@/server/filters";

export const metadata = { title: "Register pet" };

export default async function NewPet({ searchParams }: { searchParams: SP }) {
  await requireUser("pets.edit");
  const { client: clientId, return: ret } = await searchParams;
  const client = clientId ? await one("select id, code, name, mobile from vc.clients where id = $1", [clientId]) : null;
  return (
    <div className="max-w-4xl">
      <PageHeader title="Register pet" subtitle="Check the owner's existing pets first — a returning patient never needs a new profile." />
      <Card><PetForm action={createPetAction} client={client} returnTo={ret} submitLabel="Register pet" /></Card>
    </div>
  );
}
