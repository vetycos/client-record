import "server-only";
import { buildPdf } from "./pdf";
import type { loadInvoice } from "./invoice-data";
import { fmtDateTime, rs } from "@/lib/format";

export async function invoicePdf(data: NonNullable<Awaited<ReturnType<typeof loadInvoice>>>) {
  const { inv, items, payments, clinic } = data;
  const totals: [string, string][] = [["Subtotal", rs(inv.subtotal)]];
  if (inv.item_discount) totals.push(["Item discounts", "- " + rs(inv.item_discount)]);
  if (inv.bill_discount) totals.push(["Bill discount", "- " + rs(inv.bill_discount)]);
  totals.push(["TOTAL", rs(inv.total)]);
  for (const p of payments) totals.push([`${p.kind === "refund" ? "Refund" : "Paid"} (${p.mode.toUpperCase()})`, (p.kind === "refund" ? "- " : "") + rs(p.amount)]);
  totals.push(["BALANCE DUE", rs(inv.balance)]);
  return buildPdf({
    brand: clinic.name || "VETYCOS",
    title: inv.status === "cancelled" ? "INVOICE (CANCELLED)" : "INVOICE",
    headerLeft: [clinic.tagline, `${inv.branch} branch - ${inv.branch_address ?? clinic.city ?? ""}`, [inv.branch_phone || clinic.phone, inv.branch_email || clinic.email].filter(Boolean).join(" | "), clinic.gstin ? `GSTIN ${clinic.gstin}` : ""].filter(Boolean),
    headerRight: [`Invoice no: ${inv.invoice_no}`, `Date: ${fmtDateTime(inv.invoice_at)}`, `Status: ${inv.status === "cancelled" ? "CANCELLED" : inv.payment_status.toUpperCase()}`],
    blocks: [
      { title: "Billed to", lines: inv.client_id ? [`${inv.client} (${inv.client_code})`, inv.mobile ?? "", inv.client_address ?? ""] : [inv.walk_in_name ?? "Walk-in customer"] },
      { title: "Patient", lines: inv.pet ? [`${inv.pet} (${inv.pet_code})`, [inv.species, inv.breed].filter(Boolean).join(" - ")] : ["-"] },
    ],
    columns: [{ header: "#", width: 22 }, { header: "Description", width: 220 }, { header: "Pet / Doctor", width: 100 }, { header: "Qty", width: 40, align: "right" },
      { header: "Rate", width: 70, align: "right" }, { header: "Disc.", width: 55, align: "right" }, { header: "Amount", width: 75, align: "right" }],
    rows: items.map((it: any) => [it.line_no, it.description + (it.batches ? `\nBatch ${it.batches}` : ""), [it.pet_name, it.doctor].filter(Boolean).join(" / "), it.qty, rs(it.unit_price), it.discount ? rs(it.discount) : "-", rs(it.line_total)]),
    totals,
    footer: [
      ...(inv.status === "cancelled" ? [`This invoice was cancelled on ${fmtDateTime(inv.cancelled_at)}. Reason: ${inv.cancel_reason}`] : []),
      ...(inv.notes ? [`Notes: ${inv.notes}`] : []),
      clinic.invoice_footer ?? "",
      "This is a computer-generated invoice.",
    ],
  });
}
