import "server-only";
import { q, one } from "./db";
import type { SessionUser } from "./auth";

/** Everything a clinical record form needs: pet, billed item, staff, batches, presets. */
export async function recordContext(user: SessionUser, sp: Record<string, string | undefined>, productUse: string | null) {
  const pet = sp.pet
    ? await one<any>("select p.id, p.name, p.code, p.species, p.weight_kg, p.allergies, c.name client, c.mobile from vc.pets p join vc.clients c on c.id = p.client_id where p.id = $1", [sp.pet])
    : null;
  const item = sp.item
    ? await one<any>(`select ii.*, i.invoice_no, i.branch_id, s.vaccine_id, coalesce(ii.product_id, s.product_id) as linked_product_id
                        from vc.invoice_items ii join vc.invoices i on i.id = ii.invoice_id left join vc.services s on s.id = ii.service_id where ii.id = $1`, [sp.item])
    : null;
  const soldBatch = item?.item_type === "product"
    ? await one<any>(`select b.id, b.batch_no, b.expiry_date from vc.stock_movements m join vc.product_batches b on b.id = m.batch_id
                       where m.ref_table = 'invoice_items' and m.ref_id = $1 and m.qty_change < 0 order by m.id limit 1`, [item.id])
    : null;
  const [staff, products, batches] = await Promise.all([
    q<any>("select id, name, role from vc.users where active order by case role when 'doctor' then 0 when 'admin' then 1 else 2 end, name"),
    productUse ? q<any>("select id, name, manufacturer from vc.products where active and clinical_use = $1 order by name", [productUse]) : Promise.resolve([]),
    q<any>(`select b.id, b.product_id, b.batch_no, b.expiry_date, b.qty, (b.expiry_date is not null and b.expiry_date < vc.today()) expired
              from vc.product_batches b join vc.products p on p.id = b.product_id
             where b.branch_id = $1 and b.qty > 0 and ($2::text is null or p.clinical_use = $2) order by b.expiry_date nulls last`, [item?.branch_id ?? user.branchId, productUse]),
  ]);
  return { pet, item, soldBatch, staff, products, batches };
}
