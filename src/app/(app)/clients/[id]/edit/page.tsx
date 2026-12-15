import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { q, one } from "@/server/db";
import { PageHeader, Card } from "@/components/ui";
import ClientForm from "@/components/ClientForm";
import { updateClientAction } from "@/app/actions/clients";

export default async function EditClient({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("clients.edit");
  const { id } = await params;
  const client = await one("select * from vc.clients where id = $1", [id]);
  if (!client) notFound();
  const branches = await q("select id, name from vc.branches where active order by id");
  return (
    <div className="max-w-4xl">
      <PageHeader title={`Edit ${client.name}`} subtitle={client.code} />
      <Card><ClientForm action={updateClientAction.bind(null, id)} client={client} branches={branches} /></Card>
    </div>
  );
}
