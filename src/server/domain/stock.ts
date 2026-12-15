import { q, one, type Db } from "../db";
import { audit } from "../audit";
import { AppError, getSetting, round2, type Actor } from "./common";

export interface Allocation {
  batchId: number;
  qty: number;
  unitCost: number;
  expired: boolean;
}

type OutType = "sale" | "administered" | "transfer_out" | "adjustment" | "damaged" | "expired" | "return_to_supplier";

interface BatchRow {
  id: number;
  product_id: number;
  branch_id: number;
  batch_no: string;
  expiry_date: string | null;
  qty: number;
  purchase_price: number | null;
  is_expired: boolean;
}

/**
 * Deduct stock using FEFO (first-expiry-first-out). Expired batches are never
 * chosen automatically; an explicitly chosen expired batch needs allowExpired
 * (which callers only set after an authorized override).
 */
export async function deductStock(
  db: Db,
  o: {
    productId: number;
    branchId: number;
    qty: number;
    batchId?: number | null;
    allowExpired?: boolean;
    movementType: OutType;
    refTable: string;
    refId: string;
    actor: Actor;
    notes?: string | null;
  }
): Promise<Allocation[]> {
  if (!(o.qty > 0)) throw new AppError("Quantity must be greater than zero.");
  const product = await one<{ name: string; purchase_price: number }>(
    "select name, purchase_price from vc.products where id = $1",
    [o.productId],
    db
  );
  if (!product) throw new AppError("Product not found.");
  const { allow_negative_stock } = await getSetting<{ allow_negative_stock?: boolean }>(db, "billing");

  const allocations: Allocation[] = [];
  let remaining = o.qty;

  if (o.batchId) {
    const b = await one<BatchRow>(
      `select *, (expiry_date is not null and expiry_date < vc.today()) as is_expired
         from vc.product_batches where id = $1 for update`,
      [o.batchId],
      db
    );
    if (!b || b.product_id !== o.productId || b.branch_id !== o.branchId)
      throw new AppError(`Batch does not belong to ${product.name} at this branch.`);
    if (b.is_expired && !o.allowExpired)
      throw new AppError(`${product.name} batch ${b.batch_no || "(no batch)"} expired on ${b.expiry_date}. An authorized override is required.`, "expired");
    if (b.qty < remaining && !allow_negative_stock)
      throw new AppError(`Insufficient stock of ${product.name} in batch ${b.batch_no || "(no batch)"}: ${b.qty} available, ${remaining} needed.`, "stock");
    allocations.push({ batchId: b.id, qty: remaining, unitCost: b.purchase_price ?? product.purchase_price, expired: b.is_expired });
    remaining = 0;
  } else {
    const batches = await q<BatchRow>(
      `select *, (expiry_date is not null and expiry_date < vc.today()) as is_expired
         from vc.product_batches
        where product_id = $1 and branch_id = $2
        order by (expiry_date is not null and expiry_date < vc.today()), expiry_date nulls last, id
        for update`,
      [o.productId, o.branchId],
      db
    );
    for (const b of batches) {
      if (remaining <= 0) break;
      if (b.is_expired || b.qty <= 0) continue;
      const take = Math.min(b.qty, remaining);
      allocations.push({ batchId: b.id, qty: take, unitCost: b.purchase_price ?? product.purchase_price, expired: false });
      remaining = round2(remaining - take);
    }
    if (remaining > 0) {
      const expiredQty = batches.filter((b) => b.is_expired).reduce((s, b) => s + Number(b.qty), 0);
      if (!allow_negative_stock) {
        const available = round2(o.qty - remaining);
        throw new AppError(
          `Insufficient stock of ${product.name}: ${available} usable available, ${o.qty} needed.` +
            (expiredQty > 0 ? ` (${expiredQty} more are in EXPIRED batches — select the batch explicitly with an authorized override.)` : ""),
          "stock"
        );
      }
      // Negative stock permitted by settings: book the shortfall against the
      // newest non-expired batch (or a placeholder batch).
      let target = [...batches].reverse().find((b) => !b.is_expired);
      if (!target) {
        target = (await one<BatchRow>(
          `insert into vc.product_batches (product_id, branch_id, batch_no, qty)
           values ($1,$2,'',0)
           on conflict (product_id, branch_id, batch_no, coalesce(expiry_date, '9999-12-31'::date)) do update set qty = vc.product_batches.qty
           returning *, false as is_expired`,
          [o.productId, o.branchId],
          db
        ))!;
      }
      allocations.push({ batchId: target.id, qty: remaining, unitCost: target.purchase_price ?? product.purchase_price, expired: false });
    }
  }

  for (const a of allocations) {
    await q("update vc.product_batches set qty = qty - $1 where id = $2", [a.qty, a.batchId], db);
    await q(
      `insert into vc.stock_movements (product_id, batch_id, branch_id, qty_change, movement_type, ref_table, ref_id, unit_cost, expired_override, notes, user_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [o.productId, a.batchId, o.branchId, -a.qty, o.movementType, o.refTable, o.refId, a.unitCost, a.expired, o.notes ?? null, o.actor.id],
      db
    );
  }
  return allocations;
}

/** Add stock to a batch (creating it if new). */
export async function addStock(
  db: Db,
  o: {
    productId: number;
    branchId: number;
    qty: number;
    batchNo?: string | null;
    expiryDate?: string | null;
    unitCost?: number | null;
    purchaseDate?: string | null;
    supplierId?: number | null;
    movementType: "opening" | "import" | "purchase" | "transfer_in" | "adjustment";
    refTable?: string | null;
    refId?: string | null;
    actor: Actor | null;
    notes?: string | null;
  }
): Promise<number> {
  const b = await one<{ id: number }>(
    `insert into vc.product_batches (product_id, branch_id, batch_no, expiry_date, qty, purchase_price, purchase_date, supplier_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (product_id, branch_id, batch_no, coalesce(expiry_date, '9999-12-31'::date))
     do update set qty = vc.product_batches.qty + excluded.qty,
                   purchase_price = coalesce(excluded.purchase_price, vc.product_batches.purchase_price),
                   purchase_date = coalesce(excluded.purchase_date, vc.product_batches.purchase_date),
                   supplier_id = coalesce(excluded.supplier_id, vc.product_batches.supplier_id)
     returning id`,
    [o.productId, o.branchId, (o.batchNo ?? "").trim(), o.expiryDate || null, o.qty, o.unitCost ?? null, o.purchaseDate || null, o.supplierId ?? null],
    db
  );
  await q(
    `insert into vc.stock_movements (product_id, batch_id, branch_id, qty_change, movement_type, ref_table, ref_id, unit_cost, notes, user_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [o.productId, b!.id, o.branchId, o.qty, o.movementType, o.refTable ?? null, o.refId ?? null, o.unitCost ?? null, o.notes ?? null, o.actor?.id ?? null],
    db
  );
  return b!.id;
}

/** Put back stock deducted for a reference (invoice item, vaccination…). Idempotent. */
export async function reverseStock(db: Db, refTable: string, refId: string, reversalType: "sale_reversal" | "administered_reversal", actor: Actor, notes?: string) {
  const already = await one("select 1 from vc.stock_movements where ref_table = $1 and ref_id = $2 and movement_type = $3", [refTable, refId, reversalType], db);
  if (already) return;
  const moves = await q<{ product_id: number; batch_id: number; branch_id: number; qty_change: number; unit_cost: number }>(
    "select product_id, batch_id, branch_id, qty_change, unit_cost from vc.stock_movements where ref_table = $1 and ref_id = $2 and qty_change < 0",
    [refTable, refId],
    db
  );
  for (const m of moves) {
    await q("update vc.product_batches set qty = qty + $1 where id = $2", [-m.qty_change, m.batch_id], db);
    await q(
      `insert into vc.stock_movements (product_id, batch_id, branch_id, qty_change, movement_type, ref_table, ref_id, unit_cost, notes, user_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [m.product_id, m.batch_id, m.branch_id, -m.qty_change, reversalType, refTable, refId, m.unit_cost, notes ?? null, actor.id],
      db
    );
  }
}

export async function recordPurchase(
  db: Db,
  actor: Actor,
  input: {
    branchId: number;
    supplierId: number | null;
    supplierInvoiceNo: string | null;
    purchaseDate: string;
    notes: string | null;
    items: { productId: number; batchNo: string | null; expiryDate: string | null; qty: number; unitCost: number }[];
  }
) {
  if (!actor.branchIds.includes(input.branchId)) throw new AppError("No access to this branch.");
  if (!input.items.length) throw new AppError("Add at least one item.");
  for (const it of input.items) {
    if (!(it.qty > 0)) throw new AppError("Every item needs a quantity greater than zero.");
    const p = await one<{ name: string; batch_tracked: boolean }>(
      "select p.name, c.batch_tracked from vc.products p join vc.product_categories c on c.id = p.category_id where p.id = $1",
      [it.productId],
      db
    );
    if (!p) throw new AppError("Unknown product.");
    if (p.batch_tracked && (!it.batchNo || !it.expiryDate))
      throw new AppError(`${p.name} is batch-tracked: batch number and expiry date are required.`);
  }
  const total = round2(input.items.reduce((s, i) => s + i.qty * i.unitCost, 0));
  const pur = (await one<{ id: number; code: string }>(
    `insert into vc.purchases (supplier_id, branch_id, supplier_invoice_no, purchase_date, total, notes, created_by)
     values ($1,$2,$3,$4,$5,$6,$7) returning id, code`,
    [input.supplierId, input.branchId, input.supplierInvoiceNo, input.purchaseDate, total, input.notes, actor.id],
    db
  ))!;
  for (const it of input.items) {
    const batchId = await addStock(db, {
      productId: it.productId, branchId: input.branchId, qty: it.qty, batchNo: it.batchNo, expiryDate: it.expiryDate,
      unitCost: it.unitCost, purchaseDate: input.purchaseDate, supplierId: input.supplierId,
      movementType: "purchase", refTable: "purchases", refId: String(pur.id), actor,
    });
    await q(
      `insert into vc.purchase_items (purchase_id, product_id, batch_id, batch_no, expiry_date, qty, unit_cost, line_total)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [pur.id, it.productId, batchId, it.batchNo, it.expiryDate, it.qty, it.unitCost, round2(it.qty * it.unitCost)],
      db
    );
    if (it.unitCost > 0) await q("update vc.products set purchase_price = $1, updated_at = now() where id = $2", [it.unitCost, it.productId], db);
  }
  await audit(db, actor, "create", "purchase", pur.id, { code: pur.code, total, items: input.items.length }, input.branchId);
  return pur;
}

export async function transferStock(
  db: Db,
  actor: Actor,
  input: { fromBranchId: number; toBranchId: number; notes: string | null; items: { batchId: number; qty: number }[] }
) {
  if (input.fromBranchId === input.toBranchId) throw new AppError("Choose two different branches.");
  if (!actor.branchIds.includes(input.fromBranchId) || !actor.branchIds.includes(input.toBranchId))
    throw new AppError("You need access to both branches to transfer stock.");
  if (!input.items.length) throw new AppError("Add at least one batch to transfer.");
  const tr = (await one<{ id: number; code: string }>(
    "insert into vc.stock_transfers (from_branch_id, to_branch_id, notes, created_by) values ($1,$2,$3,$4) returning id, code",
    [input.fromBranchId, input.toBranchId, input.notes, actor.id],
    db
  ))!;
  for (const it of input.items) {
    const b = await one<{ product_id: number; branch_id: number; batch_no: string; expiry_date: string | null; purchase_price: number | null; supplier_id: number | null; purchase_date: string | null; qty: number }>(
      "select * from vc.product_batches where id = $1",
      [it.batchId],
      db
    );
    if (!b || b.branch_id !== input.fromBranchId) throw new AppError("Batch is not at the source branch.");
    if (b.qty < it.qty) throw new AppError(`Only ${b.qty} available in batch ${b.batch_no || "(no batch)"}.`);
    await deductStock(db, { productId: b.product_id, branchId: input.fromBranchId, qty: it.qty, batchId: it.batchId, allowExpired: true, movementType: "transfer_out", refTable: "stock_transfers", refId: String(tr.id), actor });
    await addStock(db, {
      productId: b.product_id, branchId: input.toBranchId, qty: it.qty, batchNo: b.batch_no, expiryDate: b.expiry_date,
      unitCost: b.purchase_price, purchaseDate: b.purchase_date, supplierId: b.supplier_id,
      movementType: "transfer_in", refTable: "stock_transfers", refId: String(tr.id), actor,
    });
  }
  await audit(db, actor, "create", "stock_transfer", tr.id, { code: tr.code, ...input });
  return tr;
}

export async function adjustStock(
  db: Db,
  actor: Actor,
  input: { batchId: number; type: "adjustment" | "damaged" | "expired" | "return_to_supplier"; qtyChange: number; reason: string }
) {
  if (!input.reason?.trim()) throw new AppError("A reason is required for stock adjustments.");
  if (!input.qtyChange) throw new AppError("Quantity change cannot be zero.");
  const b = await one<{ product_id: number; branch_id: number; qty: number; purchase_price: number | null }>("select * from vc.product_batches where id = $1", [input.batchId], db);
  if (!b) throw new AppError("Batch not found.");
  if (!actor.branchIds.includes(b.branch_id)) throw new AppError("No access to this branch.");
  if (input.type !== "adjustment" && input.qtyChange > 0) throw new AppError("Damaged/expired/returned stock must be a reduction.");
  const ref = `adj-${Date.now()}`;
  if (input.qtyChange < 0) {
    await deductStock(db, { productId: b.product_id, branchId: b.branch_id, qty: -input.qtyChange, batchId: input.batchId, allowExpired: true, movementType: input.type, refTable: "adjustment", refId: ref, actor, notes: input.reason });
  } else {
    await q("update vc.product_batches set qty = qty + $1 where id = $2", [input.qtyChange, input.batchId], db);
    await q(
      `insert into vc.stock_movements (product_id, batch_id, branch_id, qty_change, movement_type, ref_table, ref_id, unit_cost, notes, user_id)
       values ($1,$2,$3,$4,'adjustment','adjustment',$5,$6,$7,$8)`,
      [b.product_id, input.batchId, b.branch_id, input.qtyChange, ref, b.purchase_price, input.reason, actor.id],
      db
    );
  }
  await audit(db, actor, input.type, "stock_batch", input.batchId, { qtyChange: input.qtyChange, reason: input.reason }, b.branch_id);
}
