import "server-only";
import { q } from "./db";
import type { Table } from "./export";
import type { Col } from "./reports";

/** Every business table in the vc schema, in dependency order. Secrets (password hashes, session tokens) are never exported. */
export const BACKUP_TABLES = [
  "branches", "settings", "users", "user_branches", "clients", "pets", "product_categories", "suppliers", "products", "product_batches",
  "purchases", "purchase_items", "stock_transfers", "stock_movements", "vaccines", "vaccine_protocols", "interval_presets",
  "service_categories", "services", "invoices", "invoice_items", "payments", "expenses", "visits", "vaccinations", "dewormings",
  "tick_flea_treatments", "groomings", "appointments", "reminders", "reminder_contacts", "documents", "import_batches", "audit_log",
];

const OMIT: Record<string, string[]> = { users: ["password_hash"], documents: ["data"] };

export async function backupTables(): Promise<Table[]> {
  const out: Table[] = [];
  for (const t of BACKUP_TABLES) {
    const cols = await q<{ column_name: string; data_type: string }>(
      "select column_name, data_type from information_schema.columns where table_schema = 'vc' and table_name = $1 order by ordinal_position", [t]);
    const keep = cols.filter((c) => !(OMIT[t] ?? []).includes(c.column_name));
    const rows = await q<any>(`select ${keep.map((c) => `"${c.column_name}"`).join(", ")} from vc.${t} order by 1`);
    const columns: Col[] = keep.map((c) => ({
      key: c.column_name, header: c.column_name,
      type: c.data_type === "numeric" || c.data_type.includes("int") ? "num" : "text",
    }));
    out.push({ title: t, columns, rows });
  }
  return out;
}
