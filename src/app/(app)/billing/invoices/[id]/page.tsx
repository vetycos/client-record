import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, hasPerm } from "@/server/auth";
import { loadInvoice } from "@/server/invoice-data";
import { Card, KV, PageHeader, StatusBadge } from "@/components/ui";
import { PaymentForm, CancelRefund, DeclineForm } from "@/components/InvoiceForms";
import { addPaymentAction, cancelInvoiceAction, refundAction, declineItemAction } from "@/app/actions/billing";
import { fmtDateTime, inr, label } from "@/lib/format";
import type { SP } from "@/server/filters";

const RECORD_PATH: Record<string, string> = { vaccination: "/vaccinations/record", deworming: "/deworming/record", tick_flea: "/tick-flea/record", grooming: "/grooming/record" };

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const user = await requireUser("billing.view");
  const { id } = await params;
  const { new: isNew } = await searchParams;
  const data = await loadInvoice(id, user.branchIds);
  if (!data) notFound();
  const { inv, items, payments } = data;
  const active = inv.status === "active";
  const pending = items.filter((i: any) => i.clinical_status === "pending");
  const net = Math.round((inv.paid - inv.refunded) * 100) / 100;
  return (
    <div className="max-w-6xl">
      <PageHeader
        title={<>Invoice {inv.invoice_no} {active ? <StatusBadge status={inv.payment_status} /> : <StatusBadge status="cancelled" label="CANCELLED" />}</>}
        subtitle={`${inv.branch} · ${fmtDateTime(inv.invoice_at)} · by ${inv.created_by_name ?? "—"}`}
        actions={<>
          <a className="btn-secondary" href={`/print/invoice/${id}`} target="_blank">Print (A4)</a>
          <a className="btn-secondary" href={`/api/invoices/${id}/pdf`}>Download PDF</a>
          <Link className="btn-teal" href={inv.client_id ? `/billing?client=${inv.client_id}${inv.pet_id ? `&pet=${inv.pet_id}` : ""}` : "/billing"}>New bill</Link>
        </>}
      />
      {isNew && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">Invoice saved. Stock has been updated{pending.length ? "; please confirm the treatments below" : ""}.</div>}
      {!active && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">Cancelled {fmtDateTime(inv.cancelled_at)} by {inv.cancelled_by_name}, authorized by {inv.authorized_by_name}. Reason: {inv.cancel_reason}</div>}

      {pending.length > 0 && active && (
        <Card title="Confirm treatments (billing does not mark anything as given)" className="mb-4 border-amber-300">
          <ul className="space-y-2">
            {pending.map((it: any) => (
              <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm">
                <span><b>{it.description}</b> for <b>{it.pet_name ?? inv.pet}</b> — {label(it.clinical_action)} awaiting confirmation</span>
                <span className="flex flex-wrap items-center gap-2">
                  {hasPerm(user, it.clinical_action === "grooming" ? "grooming.record" : "vaccination.record") ? (
                    <>
                      <Link className="btn-teal btn-sm" href={`${RECORD_PATH[it.clinical_action]}?pet=${it.pet_id ?? inv.pet_id}&item=${it.id}`}>
                        {it.clinical_action === "grooming" ? "Record grooming" : it.clinical_action === "vaccination" ? "Record administration" : "Record administered / dispensed"}
                      </Link>
                      <DeclineForm action={declineItemAction.bind(null, it.id)} />
                    </>
                  ) : <span className="text-xs text-slate-500">A doctor must confirm.</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Items" className="lg:col-span-2" pad={false}>
          <table className="tbl">
            <thead><tr><th>#</th><th>Item</th><th>Pet / doctor</th><th className="num">Qty</th><th className="num">Rate</th><th className="num">Disc</th><th className="num">Amount</th><th>Clinical</th></tr></thead>
            <tbody>
              {items.map((it: any) => (
                <tr key={it.id}>
                  <td>{it.line_no}</td>
                  <td>{it.description}<div className="text-[11px] text-slate-400">{it.category_name}{it.batches && ` · batch ${it.batches}`}{it.expired_override && <span className="ml-1 text-red-600">expired override</span>}</div></td>
                  <td className="text-xs">{it.pet_name ?? "—"}<div className="text-slate-400">{it.doctor ?? ""}</div></td>
                  <td className="num">{it.qty}</td><td className="num">{inr(it.unit_price)}</td><td className="num">{it.discount ? inr(it.discount) : "—"}</td>
                  <td className="num font-semibold">{inr(it.line_total)}</td>
                  <td>{it.clinical_status !== "not_applicable" && <StatusBadge status={it.clinical_status} />}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="text-sm">
              <tr><td colSpan={6} className="px-3 py-1 text-right">Subtotal</td><td className="num px-3">{inr(inv.subtotal)}</td><td /></tr>
              {inv.item_discount > 0 && <tr><td colSpan={6} className="px-3 py-1 text-right">Item discounts</td><td className="num px-3">− {inr(inv.item_discount)}</td><td /></tr>}
              {inv.bill_discount > 0 && <tr><td colSpan={6} className="px-3 py-1 text-right">Bill discount</td><td className="num px-3">− {inr(inv.bill_discount)}</td><td /></tr>}
              <tr className="text-base font-bold text-navy-800"><td colSpan={6} className="px-3 py-2 text-right">Total</td><td className="num px-3">{inr(inv.total)}</td><td /></tr>
            </tfoot>
          </table>
        </Card>
        <div className="space-y-4">
          <Card title="Client">
            {inv.client_id ? (<>
              <KV k="Client" v={<Link className="link" href={`/clients/${inv.client_id}`}>{inv.client} ({inv.client_code})</Link>} />
              <KV k="Mobile" v={inv.mobile} />
              {inv.pet_id && <KV k="Pet" v={<Link className="link" href={`/pets/${inv.pet_id}`}>{inv.pet} ({inv.species})</Link>} />}
            </>) : <KV k="Walk-in" v={inv.walk_in_name} />}
          </Card>
          <Card title="Payments">
            <KV k="Total" v={inr(inv.total)} />
            <KV k="Received" v={inr(inv.paid)} />
            {inv.refunded > 0 && <KV k="Refunded" v={<span className="text-red-600">− {inr(inv.refunded)}</span>} />}
            <KV k="Balance due" v={<span className={inv.balance > 0 ? "text-red-600" : "text-emerald-600"}>{inr(inv.balance)}</span>} />
            <ul className="mt-3 space-y-1 text-xs">
              {payments.map((p: any) => (
                <li key={p.id} className={`flex justify-between gap-2 rounded px-2 py-1 ${p.kind === "refund" ? "bg-red-50 text-red-700" : "bg-slate-50"}`}>
                  <span>{p.kind === "refund" ? "Refund" : "Paid"} · {p.mode.toUpperCase()}{p.reference && ` · ${p.reference}`}<br /><span className="text-slate-400">{fmtDateTime(p.paid_at)} · {p.received_by_name}{p.reason && ` · ${p.reason}`}{p.authorized_by_name && ` · auth ${p.authorized_by_name}`}</span></span>
                  <b>{inr(p.amount)}</b>
                </li>
              ))}
            </ul>
            {active && inv.balance > 0 && hasPerm(user, "billing.collect") && <div className="mt-3 border-t border-slate-100 pt-3"><PaymentForm action={addPaymentAction.bind(null, id)} balance={inv.balance} /></div>}
          </Card>
          {active && hasPerm(user, "billing.cancel") && (
            <Card title="Cancel / refund">
              <CancelRefund cancelAction={cancelInvoiceAction.bind(null, id)} refundAction={refundAction.bind(null, id)} net={net} isAdmin={user.role === "admin"} />
            </Card>
          )}
          {inv.notes && <Card title="Notes"><p className="text-sm">{inv.notes}</p></Card>}
        </div>
      </div>
    </div>
  );
}
