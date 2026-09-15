import type { Owner } from "@/lib/types";

export default function OwnerForm({
  owner,
  action,
  submitLabel,
}: {
  owner?: Owner;
  action: (formData: FormData) => void;
  submitLabel: string;
}) {
  return (
    <form action={action} className="card space-y-4">
      <div>
        <label htmlFor="name">Owner Name *</label>
        <input id="name" name="name" required defaultValue={owner?.name} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="mobile">Mobile</label>
          <input id="mobile" name="mobile" defaultValue={owner?.mobile ?? ""} />
        </div>
        <div>
          <label htmlFor="whatsapp">WhatsApp</label>
          <input id="whatsapp" name="whatsapp" defaultValue={owner?.whatsapp ?? ""} />
        </div>
      </div>

      <div>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" defaultValue={owner?.email ?? ""} />
      </div>

      <div>
        <label htmlFor="address">Address</label>
        <textarea id="address" name="address" rows={2} defaultValue={owner?.address ?? ""} />
      </div>

      <div>
        <label htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={3} defaultValue={owner?.notes ?? ""} />
      </div>

      <button type="submit" className="btn-primary">
        {submitLabel}
      </button>
    </form>
  );
}
