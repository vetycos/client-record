import type { Client, Pet } from "@/lib/types";

export default function PetForm({
  pet,
  clients,
  defaultClientId,
  action,
  submitLabel,
}: {
  pet?: Pet;
  clients: Client[];
  defaultClientId?: string;
  action: (formData: FormData) => void;
  submitLabel: string;
}) {
  return (
    <form action={action} className="card space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="name">Pet name *</label>
          <input id="name" name="name" required defaultValue={pet?.name} />
        </div>
        <div>
          <label htmlFor="species">Species</label>
          <select id="species" name="species" defaultValue={pet?.species ?? "dog"}>
            <option value="dog">Dog</option>
            <option value="cat">Cat</option>
            <option value="other">Other</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="breed">Breed</label>
          <input id="breed" name="breed" defaultValue={pet?.breed ?? ""} />
        </div>
        <div>
          <label htmlFor="color">Color / markings</label>
          <input id="color" name="color" defaultValue={pet?.color ?? ""} />
        </div>
      </div>

      <div>
        <label htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={3} defaultValue={pet?.notes ?? ""} />
      </div>

      {!pet && (
        <>
          <hr className="border-gray-100" />

          <div>
            <label htmlFor="client_id">Existing client</label>
            <select id="client_id" name="client_id" defaultValue={defaultClientId ?? ""}>
              <option value="">— Select a client —</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                  {c.phone ? ` (${c.phone})` : ""}
                </option>
              ))}
            </select>
          </div>

          <p className="text-center text-xs uppercase tracking-wide text-gray-400">
            or add a new client
          </p>

          <div>
            <label htmlFor="new_client_name">New client name</label>
            <input id="new_client_name" name="new_client_name" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="new_client_phone">New client phone</label>
              <input id="new_client_phone" name="new_client_phone" />
            </div>
            <div>
              <label htmlFor="new_client_email">New client email</label>
              <input id="new_client_email" name="new_client_email" type="email" />
            </div>
          </div>
        </>
      )}

      <button type="submit" className="btn-primary">
        {submitLabel}
      </button>
    </form>
  );
}
