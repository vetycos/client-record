import "server-only";
import { q, one } from "./db";
import { getClinicSettings } from "./queries";

/** Loads an invoice only if it belongs to one of the given branches (also enforced by RLS). */
export async function loadInvoice(id: string, branchIds: number[]) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const inv = await one<any>(
    `select i.*, b.name branch, b.code branch_code, b.address branch_address, b.phone branch_phone, b.email branch_email,
            c.name client, c.code client_code, c.mobile, c.address client_address, p.name pet, p.code pet_code, p.species, p.breed,
            u.name created_by_name, cu.name cancelled_by_name, au.name authorized_by_name
       from vc.invoices i join vc.branches b on b.id = i.branch_id left join vc.clients c on c.id = i.client_id left join vc.pets p on p.id = i.pet_id
       left join vc.users u on u.id = i.created_by left join vc.users cu on cu.id = i.cancelled_by left join vc.users au on au.id = i.cancel_authorized_by
      where i.id = $1 and i.branch_id = any($2::int[])`, [id, branchIds]);
  if (!inv) return null;
  const [items, payments, clinic] = await Promise.all([
    q<any>(`select ii.*, d.name doctor, p.name pet_name,
              (select string_agg(distinct coalesce(nullif(b.batch_no,''),'—') || coalesce(' exp ' || to_char(b.expiry_date,'MM/YY'),''), ', ')
                 from vc.stock_movements m join vc.product_batches b on b.id = m.batch_id where m.ref_table = 'invoice_items' and m.ref_id = ii.id::text and m.qty_change < 0 and (b.batch_no <> '' or b.expiry_date is not null)) batches
              from vc.invoice_items ii left join vc.users d on d.id = ii.doctor_id left join vc.pets p on p.id = ii.pet_id
             where ii.invoice_id = $1 order by ii.line_no`, [id]),
    q<any>(`select pm.*, u.name received_by_name, a.name authorized_by_name from vc.payments pm left join vc.users u on u.id = pm.received_by
              left join vc.users a on a.id = pm.authorized_by where pm.invoice_id = $1 order by pm.paid_at`, [id]),
    getClinicSettings(),
  ]);
  return { inv, items, payments, clinic };
}
