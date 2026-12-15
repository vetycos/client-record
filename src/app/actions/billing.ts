"use server";

import { tx } from "@/server/db";
import { requireUser } from "@/server/auth";
import { run, actorOf, fv, type ActionState } from "@/server/actions-util";
import { createInvoice, addPayment, cancelInvoice, refundPayment, type InvoiceInput } from "@/server/domain/billing";
import { declineClinicalItem } from "@/server/domain/clinical";
import { AppError } from "@/server/domain/common";
import { q } from "@/server/db";
import { audit } from "@/server/audit";

export async function createInvoiceAction(payload: InvoiceInput): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("billing.create");
    const r = await tx((db) => createInvoice(db, actorOf(u), payload));
    return `/billing/invoices/${r.id}?new=1`;
  });
}

export async function addPaymentAction(invoiceId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("billing.collect");
    await tx((db) => addPayment(db, actorOf(u), invoiceId, { mode: fv.req(fd, "mode", "Mode"), amount: fv.n(fd, "amount") ?? 0, reference: fv.s(fd, "reference") }));
    return { message: "Payment recorded." };
  });
}

export async function refundAction(invoiceId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("billing.cancel");
    await tx((db) => refundPayment(db, actorOf(u), invoiceId, {
      mode: fv.req(fd, "mode", "Mode"), amount: fv.n(fd, "amount") ?? 0,
      auth: { reason: fv.s(fd, "reason"), email: fv.s(fd, "auth_email"), password: String(fd.get("auth_password") ?? "") },
    }));
    return { message: "Refund recorded." };
  });
}

export async function cancelInvoiceAction(invoiceId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("billing.cancel");
    await tx((db) => cancelInvoice(db, actorOf(u), invoiceId, { reason: fv.s(fd, "reason"), email: fv.s(fd, "auth_email"), password: String(fd.get("auth_password") ?? "") }));
    return { message: "Invoice cancelled. Stock returned and refunds recorded." };
  });
}

export async function declineItemAction(itemId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("vaccination.record");
    await tx((db) => declineClinicalItem(db, actorOf(u), itemId, fv.req(fd, "reason", "Reason")));
    return { message: "Marked as not given." };
  });
}

export async function addExpenseAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("expenses");
    const amount = fv.n(fd, "amount");
    if (!amount || amount <= 0) throw new AppError("Enter an amount.");
    const branch = fv.i(fd, "branch_id") ?? u.branchId;
    if (!u.branchIds.includes(branch)) throw new AppError("No access to this branch.");
    await tx(async (db) => {
      const r = await q<{ id: number }>("insert into vc.expenses (branch_id, spent_on, category, description, amount, mode, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id",
        [branch, fv.req(fd, "spent_on", "Date"), fv.req(fd, "category", "Category"), fv.s(fd, "description"), amount, fv.s(fd, "mode") ?? "cash", u.id], db);
      await audit(db, u, "create", "expense", r[0].id, { amount, category: fv.s(fd, "category") }, branch);
    });
    return { message: "Expense recorded." };
  });
}
