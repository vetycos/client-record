import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { PageHeader } from "@/components/ui";
import { PurchaseForm } from "@/components/StockDocForms";
import { todayIST } from "@/lib/format";

export const metadata = { title: "Stock inward" };

export default async function NewPurchasePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser("inventory.edit");
  const sp = await searchParams;
  const [products, suppliers, branches] = await Promise.all([
    q<any>(`select p.id, p.code, p.name, p.unit, p.purchase_price, c.batch_tracked, c.name category
              from vc.products p join vc.product_categories c on c.id = p.category_id where p.active order by p.name`),
    q<any>("select id, name from vc.suppliers where active order by name"),
    q<any>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]),
  ]);
  const branchId = sp.branch && user.branchIds.includes(Number(sp.branch)) ? Number(sp.branch) : user.branchId;
  return (
    <div>
      <PageHeader title="Stock inward (purchase entry)" subtitle="Stock is added to the receiving branch on save. Medicines, vaccines and injections need batch number and expiry." />
      <PurchaseForm products={products} suppliers={suppliers} branches={branches} branchId={branchId} today={todayIST()} initialProduct={sp.product ? Number(sp.product) : null} />
    </div>
  );
}
