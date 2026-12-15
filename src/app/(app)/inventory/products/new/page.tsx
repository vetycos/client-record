import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { PageHeader, Card } from "@/components/ui";
import { ProductForm } from "@/components/InventoryForms";

export const metadata = { title: "New product" };

export default async function NewProductPage() {
  await requireUser("inventory.edit");
  const [categories, suppliers] = await Promise.all([
    q<any>("select id, name, batch_tracked from vc.product_categories where active order by sort"),
    q<any>("select id, name from vc.suppliers where active order by name"),
  ]);
  return (
    <div className="max-w-4xl">
      <PageHeader title="New product" subtitle="After creating the product, add stock through Stock inward (purchase) or Opening stock." />
      <Card><ProductForm categories={categories} suppliers={suppliers} /></Card>
    </div>
  );
}
