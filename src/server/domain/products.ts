import { one, q, type Db } from "../db";
import { audit } from "../audit";
import { AppError, assertPerm, str, type Actor } from "./common";

export interface ProductInput {
  name: string;
  categoryId: number;
  manufacturer?: string | null;
  supplierId?: number | null;
  unit?: string | null;
  purchasePrice?: number | null;
  sellingPrice?: number | null;
  minStock?: number | null;
  barcode?: string | null;
  clinicalUse?: string | null;
  active?: boolean;
}

const CLINICAL = ["none", "vaccination", "deworming", "tick_flea"];

function check(input: ProductInput) {
  if (!input.name?.trim()) throw new AppError("Product name is required.");
  if (!input.categoryId) throw new AppError("Choose a category.");
  for (const [k, v] of [["Purchase price", input.purchasePrice], ["Selling price", input.sellingPrice], ["Minimum stock", input.minStock]] as const)
    if (v != null && v < 0) throw new AppError(`${k} cannot be negative.`);
  if (input.clinicalUse && !CLINICAL.includes(input.clinicalUse)) throw new AppError("Invalid clinical use.");
}

/** Create or update a product. Duplicate names (case-insensitive) within a category are refused. */
export async function saveProduct(db: Db, actor: Actor, id: number | null, input: ProductInput) {
  assertPerm(actor, "inventory.edit");
  check(input);
  const dup = await one<{ id: number; code: string }>(
    "select id, code from vc.products where lower(name) = lower($1) and category_id = $2 and ($3::int is null or id <> $3)",
    [input.name.trim(), input.categoryId, id],
    db
  );
  if (dup) throw new AppError(`A product with this name already exists in this category (${dup.code}).`, "duplicate");
  const vals = [
    input.name.trim(), input.categoryId, str(input.manufacturer), input.supplierId ?? null, str(input.unit) ?? "pcs",
    input.purchasePrice ?? 0, input.sellingPrice ?? 0, input.minStock ?? 0, str(input.barcode), input.clinicalUse ?? "none", input.active ?? true,
  ];
  if (id) {
    const before = await one("select * from vc.products where id = $1", [id], db);
    if (!before) throw new AppError("Product not found.");
    await q(
      `update vc.products set name=$1, category_id=$2, manufacturer=$3, supplier_id=$4, unit=$5, purchase_price=$6, selling_price=$7,
              min_stock=$8, barcode=$9, clinical_use=$10, active=$11, updated_at=now() where id=$12`,
      [...vals, id],
      db
    );
    await audit(db, actor, "update", "product", id, { before, after: input });
    return { id };
  }
  const r = (await one<{ id: number; code: string }>(
    `insert into vc.products (name, category_id, manufacturer, supplier_id, unit, purchase_price, selling_price, min_stock, barcode, clinical_use, active)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id, code`,
    vals,
    db
  ))!;
  await audit(db, actor, "create", "product", r.id, { code: r.code, name: input.name });
  return r;
}

export interface SupplierInput {
  name: string; contactPerson?: string | null; phone?: string | null; email?: string | null;
  address?: string | null; gstin?: string | null; notes?: string | null; active?: boolean;
}

export async function saveSupplier(db: Db, actor: Actor, id: number | null, input: SupplierInput) {
  assertPerm(actor, "suppliers");
  if (!input.name?.trim()) throw new AppError("Supplier name is required.");
  const dup = await one<{ id: number }>("select id from vc.suppliers where lower(name) = lower($1) and ($2::int is null or id <> $2)", [input.name.trim(), id], db);
  if (dup) throw new AppError("A supplier with this name already exists.", "duplicate");
  const vals = [input.name.trim(), str(input.contactPerson), str(input.phone), str(input.email), str(input.address), str(input.gstin), str(input.notes), input.active ?? true];
  if (id) {
    await q("update vc.suppliers set name=$1, contact_person=$2, phone=$3, email=$4, address=$5, gstin=$6, notes=$7, active=$8 where id=$9", [...vals, id], db);
    await audit(db, actor, "update", "supplier", id, input as any);
    return { id };
  }
  const r = (await one<{ id: number }>(
    "insert into vc.suppliers (name, contact_person, phone, email, address, gstin, notes, active) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id",
    vals,
    db
  ))!;
  await audit(db, actor, "create", "supplier", r.id, { name: input.name });
  return r;
}
