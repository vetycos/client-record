import { getUser, hasPerm } from "@/server/auth";
import { loadInvoice } from "@/server/invoice-data";
import { invoicePdf } from "@/server/invoice-pdf";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user || !hasPerm(user, "billing.view")) return new Response("Unauthorized", { status: 401 });
  const data = await loadInvoice((await params).id, user.branchIds);
  if (!data) return new Response("Not found", { status: 404 });
  const bytes = await invoicePdf(data);
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="Invoice-${data.inv.invoice_no.replace(/\//g, "-")}.pdf"` },
  });
}
