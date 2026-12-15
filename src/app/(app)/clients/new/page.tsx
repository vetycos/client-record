import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { PageHeader, Card } from "@/components/ui";
import ClientForm from "@/components/ClientForm";
import { createClientAction } from "@/app/actions/clients";
import type { SP } from "@/server/filters";

export const metadata = { title: "Register client" };

export default async function NewClient({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("clients.edit");
  const { return: ret } = await searchParams;
  const branches = await q("select id, name from vc.branches where active order by id");
  return (
    <div className="max-w-4xl">
      <PageHeader title="Register client" subtitle="A unique client ID is assigned automatically. Mobile numbers are checked for duplicates." />
      <Card><ClientForm action={createClientAction} branches={branches} returnTo={ret} submitLabel="Register client" /></Card>
    </div>
  );
}
