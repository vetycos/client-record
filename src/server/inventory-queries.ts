import "server-only";
import { q } from "./db";

export const EXPIRY_WINDOW_DAYS = 60;

export async function stockList(branchIds: number[], opts: { categoryId?: number | null; term?: string | null; includeInactive?: boolean }) {
  return q<any>(
    `select p.id, p.code, p.name, p.unit, p.min_stock, p.selling_price, p.purchase_price, p.active, c.name category, c.batch_tracked,
            coalesce((select jsonb_object_agg(x.branch_id, x.qty) from (
               select branch_id, sum(qty) qty from vc.product_batches where product_id = p.id and branch_id = any($1) group by branch_id) x), '{}') by_branch,
            coalesce((select sum(qty) from vc.product_batches where product_id = p.id and branch_id = any($1)), 0)::float total,
            coalesce((select sum(qty) from vc.product_batches where product_id = p.id and branch_id = any($1) and expiry_date < vc.today()), 0)::float expired_qty,
            (select min(expiry_date) from vc.product_batches where product_id = p.id and branch_id = any($1) and qty > 0 and expiry_date >= vc.today()) next_expiry
       from vc.products p join vc.product_categories c on c.id = p.category_id
      where ($2::int is null or p.category_id = $2)
        and ($3::text is null or p.name ilike '%' || $3 || '%' or p.code ilike $3 || '%' or p.barcode = $3 or p.manufacturer ilike '%' || $3 || '%')
        and ($4 or p.active)
      order by c.sort, p.name`,
    [branchIds, opts.categoryId ?? null, opts.term || null, !!opts.includeInactive]
  );
}

export async function stockAlerts(branchIds: number[]) {
  const [low, expiring, expired] = await Promise.all([
    q<any>(
      `select p.id, p.code, p.name, p.unit, p.min_stock, br.id branch_id, br.name branch, coalesce(s.qty, 0)::float qty
         from vc.products p cross join vc.branches br
         left join (select product_id, branch_id, sum(qty) qty from vc.product_batches where expiry_date is null or expiry_date >= vc.today() group by 1,2) s
                on s.product_id = p.id and s.branch_id = br.id
        where p.active and br.id = any($1) and p.min_stock > 0 and coalesce(s.qty, 0) <= p.min_stock
        order by coalesce(s.qty,0) - p.min_stock, p.name`,
      [branchIds]
    ),
    q<any>(
      `select b.*, p.name, p.code, p.unit, br.name branch, (b.expiry_date - vc.today()) days_left
         from vc.product_batches b join vc.products p on p.id = b.product_id join vc.branches br on br.id = b.branch_id
        where b.branch_id = any($1) and b.qty > 0 and b.expiry_date between vc.today() and vc.today() + ${EXPIRY_WINDOW_DAYS}
        order by b.expiry_date, p.name`,
      [branchIds]
    ),
    q<any>(
      `select b.*, p.name, p.code, p.unit, br.name branch, (vc.today() - b.expiry_date) days_ago
         from vc.product_batches b join vc.products p on p.id = b.product_id join vc.branches br on br.id = b.branch_id
        where b.branch_id = any($1) and b.qty > 0 and b.expiry_date < vc.today()
        order by b.expiry_date, p.name`,
      [branchIds]
    ),
  ]);
  return { low, expiring, expired };
}

export async function movements(branchIds: number[], from: string, to: string, opts: { productId?: number | null; type?: string | null; limit?: number }) {
  return q<any>(
    `select m.*, p.name product, p.code product_code, p.unit, br.name branch, b.batch_no, b.expiry_date, u.name by_name,
            case m.ref_table when 'invoice_items' then (select i.invoice_no from vc.invoice_items ii join vc.invoices i on i.id = ii.invoice_id where ii.id::text = m.ref_id)
                             when 'purchases' then (select code from vc.purchases where id::text = m.ref_id)
                             when 'stock_transfers' then (select code from vc.stock_transfers where id::text = m.ref_id)
                             when 'vaccinations' then (select pe.name || ' (' || pe.code || ')' from vc.vaccinations r join vc.pets pe on pe.id = r.pet_id where r.id::text = m.ref_id)
                             when 'dewormings' then (select pe.name || ' (' || pe.code || ')' from vc.dewormings r join vc.pets pe on pe.id = r.pet_id where r.id::text = m.ref_id)
                             when 'tick_flea_treatments' then (select pe.name || ' (' || pe.code || ')' from vc.tick_flea_treatments r join vc.pets pe on pe.id = r.pet_id where r.id::text = m.ref_id) end ref_label,
            case m.ref_table when 'vaccinations' then (select r.pet_id::text from vc.vaccinations r where r.id::text = m.ref_id)
                             when 'dewormings' then (select r.pet_id::text from vc.dewormings r where r.id::text = m.ref_id)
                             when 'tick_flea_treatments' then (select r.pet_id::text from vc.tick_flea_treatments r where r.id::text = m.ref_id) end pet_id,
            case m.ref_table when 'invoice_items' then (select ii.invoice_id::text from vc.invoice_items ii where ii.id::text = m.ref_id) end invoice_id
       from vc.stock_movements m join vc.products p on p.id = m.product_id join vc.branches br on br.id = m.branch_id
       left join vc.product_batches b on b.id = m.batch_id left join vc.users u on u.id = m.user_id
      where m.branch_id = any($1) and (m.at at time zone 'Asia/Kolkata')::date between $2 and $3
        and ($4::int is null or m.product_id = $4) and ($5::text is null or m.movement_type = $5)
      order by m.at desc, m.id desc limit ${opts.limit ?? 500}`,
    [branchIds, from, to, opts.productId ?? null, opts.type || null]
  );
}

export async function valuation(branchIds: number[]) {
  return q<any>(
    `select c.name category, br.name branch,
            sum(b.qty)::float qty,
            sum(b.qty * coalesce(b.purchase_price, p.purchase_price))::float cost_value,
            sum(b.qty * p.selling_price)::float retail_value,
            sum(case when b.expiry_date < vc.today() then b.qty * coalesce(b.purchase_price, p.purchase_price) else 0 end)::float expired_value
       from vc.product_batches b join vc.products p on p.id = b.product_id join vc.product_categories c on c.id = p.category_id
       join vc.branches br on br.id = b.branch_id
      where b.branch_id = any($1) and b.qty <> 0
      group by c.sort, c.name, br.id, br.name order by c.sort, br.id`,
    [branchIds]
  );
}

export const MOVEMENT_LABELS: Record<string, string> = {
  opening: "Opening stock", import: "Imported", purchase: "Purchase", sale: "Sale", sale_reversal: "Sale cancelled",
  administered: "Administered", administered_reversal: "Administration reversed", transfer_out: "Transfer out", transfer_in: "Transfer in",
  adjustment: "Adjustment", damaged: "Damaged", expired: "Expired write-off", return_to_supplier: "Returned to supplier",
};
