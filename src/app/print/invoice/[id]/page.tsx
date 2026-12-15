import { notFound, redirect } from "next/navigation";
import { getUser, hasPerm } from "@/server/auth";
import { loadInvoice } from "@/server/invoice-data";
import { fmtDateTime, inr } from "@/lib/format";
import PrintButton from "@/components/PrintButton";

export default async function PrintInvoice({ params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) redirect("/login");
  if (!hasPerm(user, "billing.view")) notFound();
  const data = await loadInvoice((await params).id, user.branchIds);
  if (!data) notFound();
  const { inv, items, payments, clinic } = data;
  return (
    <div className="mx-auto max-w-[800px] bg-white p-8 text-[13px] text-slate-800 print:p-0">
      <div className="no-print mb-4 flex justify-end gap-2"><PrintButton /><a className="btn-secondary" href={`/api/invoices/${inv.id}/pdf`}>Download PDF</a></div>
      <div className="flex items-start justify-between border-b-4 border-teal-500 pb-4">
        <div>
          <div className="text-2xl font-extrabold tracking-[0.15em] text-navy-800">{clinic.name || "VETYCOS"}</div>
          <div className="text-slate-500">{clinic.tagline}</div>
          <div className="mt-1 text-xs text-slate-500">{inv.branch} branch · {inv.branch_address ?? clinic.city}<br />{[inv.branch_phone || clinic.phone, inv.branch_email || clinic.email].filter(Boolean).join(" · ")}{clinic.gstin && ` · GSTIN ${clinic.gstin}`}</div>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold text-navy-800">{inv.status === "cancelled" ? "INVOICE — CANCELLED" : "INVOICE"}</div>
          <div className="mt-1 text-xs">No. <b>{inv.invoice_no}</b><br />{fmtDateTime(inv.invoice_at)}<br />Status: <b>{inv.status === "cancelled" ? "CANCELLED" : inv.payment_status.toUpperCase()}</b></div>
        </div>
      </div>
      <div className="my-4 grid grid-cols-2 gap-4 text-xs">
        <div><div className="font-bold uppercase text-teal-700">Billed to</div>{inv.client_id ? <>{inv.client} ({inv.client_code})<br />{inv.mobile}<br />{inv.client_address}</> : inv.walk_in_name}</div>
        <div><div className="font-bold uppercase text-teal-700">Patient</div>{inv.pet ? <>{inv.pet} ({inv.pet_code})<br />{inv.species} {inv.breed && `· ${inv.breed}`}</> : "—"}</div>
      </div>
      <table className="w-full border-collapse text-xs">
        <thead><tr className="bg-slate-100 text-left text-navy-800"><th className="p-2">#</th><th className="p-2">Description</th><th className="p-2">Pet / Doctor</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">Rate</th><th className="p-2 text-right">Disc.</th><th className="p-2 text-right">Amount</th></tr></thead>
        <tbody>{items.map((it: any) => (
          <tr key={it.id} className="border-b border-slate-200"><td className="p-2">{it.line_no}</td><td className="p-2">{it.description}{it.batches && <div className="text-[10px] text-slate-400">Batch {it.batches}</div>}</td>
            <td className="p-2">{[it.pet_name, it.doctor].filter(Boolean).join(" / ")}</td><td className="p-2 text-right">{it.qty}</td><td className="p-2 text-right">{inr(it.unit_price)}</td>
            <td className="p-2 text-right">{it.discount ? inr(it.discount) : "—"}</td><td className="p-2 text-right font-semibold">{inr(it.line_total)}</td></tr>
        ))}</tbody>
      </table>
      <div className="ml-auto mt-3 w-72 space-y-1 text-xs">
        <div className="flex justify-between"><span>Subtotal</span><span>{inr(inv.subtotal)}</span></div>
        {inv.item_discount > 0 && <div className="flex justify-between"><span>Item discounts</span><span>− {inr(inv.item_discount)}</span></div>}
        {inv.bill_discount > 0 && <div className="flex justify-between"><span>Bill discount</span><span>− {inr(inv.bill_discount)}</span></div>}
        <div className="flex justify-between border-t pt-1 text-base font-bold text-navy-800"><span>Total</span><span>{inr(inv.total)}</span></div>
        {payments.map((p: any) => <div key={p.id} className="flex justify-between"><span>{p.kind === "refund" ? "Refund" : "Paid"} ({p.mode.toUpperCase()})</span><span>{p.kind === "refund" ? "− " : ""}{inr(p.amount)}</span></div>)}
        <div className="flex justify-between border-t pt-1 font-bold"><span>Balance due</span><span>{inr(inv.balance)}</span></div>
      </div>
      {inv.notes && <p className="mt-4 text-xs">Notes: {inv.notes}</p>}
      <p className="mt-10 text-center text-xs text-slate-500">{clinic.invoice_footer}<br />This is a computer-generated invoice.</p>
    </div>
  );
}
