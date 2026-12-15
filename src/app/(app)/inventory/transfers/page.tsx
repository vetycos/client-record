import Link from "next/link";
import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { PageHeader, Card, Empty } from "@/components/ui";
import { TransferForm } from "@/components/StockDocForms";
import { fmtDate } from "@/lib/format";

export const metadata = { title: "Branch transfers" };

export default async function TransfersPage() {
  const user = await requireUser("inventory.edit");
  const [branches, batches, history] = await Promise.all([
    q<any>("select id, name from vc.branches where id = any($1) and active order by id", [user.branchIds]),
    q<any>(`select b.id, b.product_id, p.name product, p.unit, b.branch_id, b.batch_no, b.expiry_date, b.qty, (b.expiry_date < vc.today()) expired
              from vc.product_batches b join vc.products p on p.id = b.product_id where b.branch_id = any($1) and b.qty > 0 order by p.name, b.expiry_date nulls last`, [user.branchIds]),
    q<any>(`select t.*, f.name from_name, tb.name to_name, u.name by_name,
                   (select string_agg(p.name || ' × ' || m.qty_change, ', ') from vc.stock_movements m join vc.products p on p.id = m.product_id
                     where m.ref_table = 'stock_transfers' and m.ref_id = t.id::text and m.movement_type = 'transfer_in') items
              from vc.stock_transfers t join vc.branches f on f.id = t.from_branch_id join vc.branches tb on tb.id = t.to_branch_id left join vc.users u on u.id = t.created_by
             where t.from_branch_id = any($1) or t.to_branch_id = any($1) order by t.id desc limit 100`, [user.branchIds]),
  ]);
  return (
    <div>
      <PageHeader title="Branch stock transfers" subtitle="Moves stock between Shastri Nagar and Marble Market, keeping batch and expiry." actions={<Link className="btn-secondary" href="/inventory">← Inventory</Link>} />
      {branches.length < 2 ? <Card><Empty>You need access to at least two branches to transfer stock.</Empty></Card> : (
        <Card title="New transfer"><TransferForm batches={batches} branches={branches} branchId={user.branchId} /></Card>
      )}
      <Card title="Transfer history" className="mt-4" pad={false}>
        {history.length === 0 ? <Empty>No transfers yet.</Empty> : (
          <table className="tbl"><thead><tr><th>Ref</th><th>Date</th><th>From</th><th>To</th><th>Items</th><th>Notes</th><th>By</th></tr></thead>
            <tbody>{history.map((t) => <tr key={t.id}><td>{t.code}</td><td>{fmtDate(t.transferred_on)}</td><td>{t.from_name}</td><td>{t.to_name}</td><td className="text-xs">{t.items}</td><td className="text-xs">{t.notes}</td><td className="text-xs">{t.by_name}</td></tr>)}</tbody></table>
        )}
      </Card>
    </div>
  );
}
