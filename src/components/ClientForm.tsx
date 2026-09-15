import type { Client } from "@/lib/types";

export default function ClientForm({
  client,
  action,
  submitLabel,
}: {
  client?: Client;
  action: (formData: FormData) => void;
  submitLabel: string;
}) {
  return (
    <form action={action} className="card space-y-4">
      <div>
        <label htmlFor="name">Client name *</label>
        <input id="name" name="name" required defaultValue={client?.name} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="phone">Phone</label>
          <input id="phone" name="phone" defaultValue={client?.phone ?? ""} />
        </div>
        <div>
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" defaultValue={client?.email ?? ""} />
        </div>
      </div>

      <div>
        <label htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={3} defaultValue={client?.notes ?? ""} />
      </div>

      <button type="submit" className="btn-primary">
        {submitLabel}
      </button>
    </form>
  );
}
