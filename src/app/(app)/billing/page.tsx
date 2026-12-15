import Link from "next/link";
import { requireUser, hasPerm } from "@/server/auth";
import { q, one } from "@/server/db";
import { PageHeader } from "@/components/ui";
import POS from "@/components/POS";
import type { SP } from "@/server/filters";

export const metadata = { title: "Billing / POS" };

export default async function BillingPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("billing.view");
  const sp = await searchParams;
  const nav = (
    <>
      <Link className="btn-secondary" href="/billing/invoices">Billing history</Link>
      {hasPerm(user, "expenses") && <Link className="btn-secondary" href="/billing/expenses">Expenses</Link>}
    </>
  );
  if (!hasPerm(user, "billing.create")) {
    return <PageHeader title="Billing" subtitle="Your role can view invoices but not create them." actions={nav} />;
  }
  const branch = await one<{ id: number; name: string }>("select id, name from vc.branches where id = $1", [user.branchId]);
  const [services, products, doctors, client, pets] = await Promise.all([
    q<any>(`select s.id, s.name, s.price, s.clinical_action, c.name category, c.kind, c.doctor_id
              from vc.services s join vc.service_categories c on c.id = s.category_id where s.active and c.active order by c.sort, s.name`),
    q<any>(`select p.id, p.name, p.selling_price price, p.unit, p.clinical_use, c.name category,
              coalesce(json_agg(json_build_object('id', b.id, 'batch_no', b.batch_no, 'expiry', b.expiry_date, 'qty', b.qty,
                       'expired', b.expiry_date is not null and b.expiry_date < vc.today()) order by b.expiry_date nulls last)
                       filter (where b.id is not null and b.qty > 0), '[]') batches
              from vc.products p join vc.product_categories c on c.id = p.category_id
              left join vc.product_batches b on b.product_id = p.id and b.branch_id = $1
             where p.active group by p.id, c.name, c.sort order by c.sort, p.name`, [user.branchId]),
    q<any>("select id, name from vc.users where active and role = 'doctor' order by name"),
    sp.client ? one<any>("select id, code, name, mobile from vc.clients where id = $1 and merged_into is null", [sp.client]) : Promise.resolve(null),
    sp.client ? q<any>("select id, code, name, species, breed, weight_kg, allergies, active from vc.pets where client_id = $1 and not deceased order by active desc, name", [sp.client]) : Promise.resolve([]),
  ]);
  const branches = await q<any>("select id, name from vc.branches where active order by id");
  return (
    <div>
      <PageHeader title="New bill" subtitle={`Billing at ${branch?.name ?? "—"} · change branch at the top right`} actions={nav} />
      <POS services={services} products={products} doctors={doctors} branchId={user.branchId} branches={branches}
        initialClient={client} initialPets={pets} initialPetId={sp.pet ?? null}
        canOverride={hasPerm(user, "inventory.override_expiry")} isAdmin={user.role === "admin"} />
    </div>
  );
}
