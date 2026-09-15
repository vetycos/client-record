import type { Pet } from "@/lib/types";

export default function PetForm({
  pet,
  action,
  submitLabel,
}: {
  pet?: Pet;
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

      <hr className="border-gray-100" />

      <div>
        <label htmlFor="owner_name">Owner name *</label>
        <input id="owner_name" name="owner_name" required defaultValue={pet?.owner_name} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="owner_phone">Owner phone</label>
          <input id="owner_phone" name="owner_phone" defaultValue={pet?.owner_phone ?? ""} />
        </div>
        <div>
          <label htmlFor="owner_email">Owner email</label>
          <input
            id="owner_email"
            name="owner_email"
            type="email"
            defaultValue={pet?.owner_email ?? ""}
          />
        </div>
      </div>

      <div>
        <label htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={3} defaultValue={pet?.notes ?? ""} />
      </div>

      <button type="submit" className="btn-primary">
        {submitLabel}
      </button>
    </form>
  );
}
