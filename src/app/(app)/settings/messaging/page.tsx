import { requireUser } from "@/server/auth";
import { one } from "@/server/db";
import { Card } from "@/components/ui";
import ActionForm, { SubmitButton } from "@/components/ActionForm";
import { saveMessagingAction } from "@/app/actions/settings";

export const metadata = { title: "Reminders & WhatsApp" };

export default async function MessagingPage() {
  await requireUser("settings");
  const m = (await one<{ value: any }>("select value from vc.settings where key = 'messaging'"))?.value ?? {};
  return (
    <div className="grid max-w-5xl gap-4 lg:grid-cols-2">
      <Card title="WhatsApp integration status">
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
          <b>Automated WhatsApp sending is NOT configured.</b>
          <p className="mt-1">Reminders are sent manually: the WhatsApp button opens WhatsApp (web or app) with the message pre-filled, and staff press Send. The Call button dials the client. Each attempt is logged with its outcome.</p>
        </div>
        <p className="mt-3 text-sm text-slate-600">Fully automatic reminders need a WhatsApp Business API provider account (Meta Cloud API or an approved BSP such as Gupshup, Interakt or AiSensy), approved message templates, and the client&apos;s opt-in. Once you have an account, it can be connected. Until then, this system never claims that a message was sent automatically.</p>
      </Card>
      <Card title="Reminder message template">
        <ActionForm action={saveMessagingAction} className="space-y-2">
          <div className="field"><label>WhatsApp message</label><textarea name="whatsapp_template" rows={5} defaultValue={m.whatsapp_template ?? ""} required /></div>
          <p className="text-xs text-slate-500">Placeholders: <code>{"{client}"}</code> <code>{"{pet}"}</code> <code>{"{type}"}</code> <code>{"{due}"}</code> <code>{"{title}"}</code> <code>{"{clinic}"}</code></p>
          <SubmitButton>Save template</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
