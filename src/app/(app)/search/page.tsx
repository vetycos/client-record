import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, hasPerm } from "@/server/auth";
import { q } from "@/server/db";
import { searchClients, searchPets } from "@/server/search";
import { Card, Empty, PageHeader, StatusBadge } from "@/components/ui";
import { fmtDate, inr } from "@/lib/format";
import type { SP } from "@/server/filters";

export const metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("clients.view");
  const { q: term = "" } = await searchParams;
  if (!term.trim()) redirect("/clients");
  const [clients, pets, invoices] = await Promise.all([
    searchClients(term, 25),
    searchPets(term, null, 25),
    hasPerm(user, "billing.view")
      ? q<any>(`select i.id, i.invoice_no, i.invoice_date, i.total, i.status, i.payment_status, c.name client
                 from vc.invoices i left join vc.clients c on c.id = i.client_id where i.invoice_no ilike '%' || $1 || '%' and i.branch_id = any($2::int[]) order by i.invoice_at desc limit 10`, [term.trim(), user.branchIds])
      : Promise.resolve([]),
  ]);
  if (clients.length === 1 && pets.length <= 1 && invoices.length === 0) redirect(`/clients/${clients[0].id}`);
  if (invoices.length === 1 && clients.length === 0 && pets.length === 0) redirect(`/billing/invoices/${invoices[0].id}`);
  return (
    <div>
      <PageHeader title={`Search: “${term}”`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`Clients (${clients.length})`} pad={false}>
          {clients.length === 0 ? <Empty>No clients.</Empty> : (
            <table className="tbl"><tbody>{clients.map((c) => (
              <tr key={c.id}><td><Link className="link" href={`/clients/${c.id}`}>{c.name}</Link> <span className="text-xs text-slate-400">{c.code}</span></td><td>{c.mobile}</td><td className="text-slate-500">{c.pets}</td></tr>
            ))}</tbody></table>
          )}
        </Card>
        <Card title={`Pets (${pets.length})`} pad={false}>
          {pets.length === 0 ? <Empty>No pets.</Empty> : (
            <table className="tbl"><tbody>{pets.map((p) => (
              <tr key={p.id}><td><Link className="link" href={`/pets/${p.id}`}>{p.name}</Link> <span className="text-xs text-slate-400">{p.code}</span></td><td>{p.species} · {p.breed}</td><td>{p.client}</td><td>{fmtDate(p.last_visit)}</td></tr>
            ))}</tbody></table>
          )}
        </Card>
        {invoices.length > 0 && (
          <Card title="Invoices" pad={false}>
            <table className="tbl"><tbody>{invoices.map((i) => (
              <tr key={i.id}><td><Link className="link" href={`/billing/invoices/${i.id}`}>{i.invoice_no}</Link></td><td>{fmtDate(i.invoice_date)}</td><td>{i.client}</td><td className="num">{inr(i.total)}</td><td><StatusBadge status={i.status === "cancelled" ? "cancelled" : i.payment_status} /></td></tr>
            ))}</tbody></table>
          </Card>
        )}
      </div>
    </div>
  );
}
