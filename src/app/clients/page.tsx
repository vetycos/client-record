import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { Client } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  const supabase = await createClient();
  const { data: clients, error } = await supabase
    .from("clients")
    .select("*")
    .order("name", { ascending: true });

  if (error) {
    return <p className="text-red-600">Failed to load clients: {error.message}</p>;
  }

  const list = (clients ?? []) as Client[];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-brand-700">Clients</h1>
        <Link href="/clients/new" className="btn-primary">
          + Add Client
        </Link>
      </div>

      {list.length === 0 && (
        <p className="card text-center text-gray-500">No clients yet. Add your first one.</p>
      )}

      <ul className="space-y-2">
        {list.map((client) => (
          <li key={client.id}>
            <Link href={`/clients/${client.id}`} className="card block hover:border-brand-400">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold text-gray-800">
                    {client.name}{" "}
                    <span className="font-normal text-gray-400">{client.code}</span>
                  </p>
                  {client.phone && <p className="text-sm text-gray-500">{client.phone}</p>}
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
