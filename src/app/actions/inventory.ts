"use server";

import { tx, one } from "@/server/db";
import { requireUser } from "@/server/auth";
import { run, actorOf, fv, type ActionState } from "@/server/actions-util";
import { saveProduct, saveSupplier } from "@/server/domain/products";
import { recordPurchase, transferStock, adjustStock, addStock } from "@/server/domain/stock";
import { AppError } from "@/server/domain/common";
import { audit } from "@/server/audit";

const INV = ["/inventory", "/"];

export async function saveProductAction(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("inventory.edit");
    const r = await tx((db) => saveProduct(db, actorOf(u), id, {
      name: fv.req(fd, "name", "Name"),
      categoryId: fv.i(fd, "category_id") ?? 0,
      manufacturer: fv.s(fd, "manufacturer"),
      supplierId: fv.i(fd, "supplier_id"),
      unit: fv.s(fd, "unit"),
      purchasePrice: fv.n(fd, "purchase_price"),
      sellingPrice: fv.n(fd, "selling_price"),
      minStock: fv.n(fd, "min_stock"),
      barcode: fv.s(fd, "barcode"),
      clinicalUse: fv.s(fd, "clinical_use") ?? "none",
      active: id ? fv.b(fd, "active") : true,
    }));
    return id ? { message: "Product updated." } : `/inventory/products/${r.id}?new=1`;
  }, INV);
}

export interface PurchasePayload {
  branchId: number; supplierId: number | null; supplierInvoiceNo: string | null; purchaseDate: string; notes: string | null;
  items: { productId: number; batchNo: string | null; expiryDate: string | null; qty: number; unitCost: number }[];
}

export async function purchaseAction(p: PurchasePayload): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("inventory.edit");
    const r = await tx((db) => recordPurchase(db, actorOf(u), p));
    return `/inventory/purchases/${r.id}?new=1`;
  }, INV);
}

export async function transferAction(p: { fromBranchId: number; toBranchId: number; notes: string | null; items: { batchId: number; qty: number }[] }): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("inventory.edit");
    const r = await tx((db) => transferStock(db, actorOf(u), p));
    return { message: `Transfer ${r.code} saved.`, data: r };
  }, INV);
}

export async function adjustAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("inventory.edit");
    const type = fv.req(fd, "type", "Type") as "adjustment" | "damaged" | "expired" | "return_to_supplier";
    let qty = fv.n(fd, "qty") ?? 0;
    if (type !== "adjustment") qty = -Math.abs(qty);
    else if (fd.get("direction") === "out") qty = -Math.abs(qty);
    else qty = Math.abs(qty);
    await tx((db) => adjustStock(db, actorOf(u), { batchId: fv.i(fd, "batch_id") ?? 0, type, qtyChange: qty, reason: fv.s(fd, "reason") ?? "" }));
    return { message: "Stock adjusted and logged." };
  }, INV);
}

/** Opening stock for a product that existed before the system (no purchase document). */
export async function openingStockAction(productId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("inventory.edit");
    const qty = fv.n(fd, "qty");
    if (!qty || qty <= 0) throw new AppError("Enter a quantity greater than zero.");
    const branchId = fv.i(fd, "branch_id") ?? u.branchId;
    if (!u.branchIds.includes(branchId)) throw new AppError("No access to this branch.");
    await tx(async (db) => {
      const p = await one<{ batch_tracked: boolean; name: string }>("select c.batch_tracked, p.name from vc.products p join vc.product_categories c on c.id = p.category_id where p.id = $1", [productId], db);
      if (!p) throw new AppError("Product not found.");
      const batchNo = fv.s(fd, "batch_no"), expiry = fv.s(fd, "expiry_date");
      if (p.batch_tracked && (!batchNo || !expiry)) throw new AppError(`${p.name} is batch-tracked: batch number and expiry date are required.`);
      const id = await addStock(db, { productId, branchId, qty, batchNo, expiryDate: expiry, unitCost: fv.n(fd, "unit_cost"), movementType: "opening", refTable: "opening", refId: String(productId), actor: actorOf(u), notes: fv.s(fd, "notes") ?? "Opening stock" });
      await audit(db, u, "opening_stock", "product", productId, { qty, batchNo, expiry, batchId: id }, branchId);
    });
    return { message: "Opening stock added." };
  }, INV);
}

export async function saveSupplierAction(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("suppliers");
    const r = await tx((db) => saveSupplier(db, actorOf(u), id, {
      name: fv.req(fd, "name", "Name"), contactPerson: fv.s(fd, "contact_person"), phone: fv.s(fd, "phone"), email: fv.s(fd, "email"),
      address: fv.s(fd, "address"), gstin: fv.s(fd, "gstin"), notes: fv.s(fd, "notes"), active: id ? fv.b(fd, "active") : true,
    }));
    return id ? { message: "Supplier updated." } : `/suppliers/${r.id}`;
  }, ["/suppliers", "/inventory"]);
}
