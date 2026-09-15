import type { Owner, Pet } from "@/lib/types";

export default function PetForm({
  pet,
  owners,
  defaultOwnerId,
  action,
  submitLabel,
}: {
  pet?: Pet;
  owners: Owner[];
  defaultOwnerId?: string;
  action: (formData: FormData) => void;
  submitLabel: string;
}) {
  return (
    <form action={action} className="card space-y-4">
      {!pet && (
        <>
          <div>
            <label htmlFor="owner_id">Owner *</label>
            <select id="owner_id" name="owner_id" defaultValue={defaultOwnerId ?? ""}>
              <option value="">Select owner</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} — {o.code}
                </option>
              ))}
            </select>
          </div>

          <p className="text-center text-xs uppercase tracking-wide text-gray-400">
            or register a new owner
          </p>

          <div>
            <label htmlFor="new_owner_name">New owner name</label>
            <input id="new_owner_name" name="new_owner_name" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="new_owner_mobile">New owner mobile</label>
              <input id="new_owner_mobile" name="new_owner_mobile" />
            </div>
            <div>
              <label htmlFor="new_owner_email">New owner email</label>
              <input id="new_owner_email" name="new_owner_email" type="email" />
            </div>
          </div>

          <hr className="border-gray-100" />
        </>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="name">Pet Name *</label>
          <input id="name" name="name" required defaultValue={pet?.name} />
        </div>
        <div>
          <label htmlFor="species">Species</label>
          <select id="species" name="species" defaultValue={pet?.species ?? "Dog"}>
            <option>Dog</option>
            <option>Cat</option>
            <option>Bird</option>
            <option>Rabbit</option>
            <option>Guinea Pig</option>
            <option>Other Exotic</option>
            <option>Other</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="breed">Breed</label>
          <input id="breed" name="breed" defaultValue={pet?.breed ?? ""} />
        </div>
        <div>
          <label htmlFor="sex">Sex</label>
          <select id="sex" name="sex" defaultValue={pet?.sex ?? "Unknown"}>
            <option>Male</option>
            <option>Female</option>
            <option>Unknown</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="dob">DOB / Approx. DOB</label>
          <input id="dob" name="dob" type="date" defaultValue={pet?.dob ?? ""} />
        </div>
        <div>
          <label htmlFor="colour">Colour</label>
          <input id="colour" name="colour" defaultValue={pet?.colour ?? ""} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="weight">Current Weight (kg)</label>
          <input id="weight" name="weight" type="number" step="0.01" defaultValue={pet?.weight ?? ""} />
        </div>
        <div>
          <label htmlFor="microchip">Microchip</label>
          <input id="microchip" name="microchip" defaultValue={pet?.microchip ?? ""} />
        </div>
      </div>

      <div>
        <label htmlFor="allergies">Allergies</label>
        <input id="allergies" name="allergies" defaultValue={pet?.allergies ?? ""} />
      </div>

      <div>
        <label htmlFor="alerts">Medical Alerts</label>
        <textarea id="alerts" name="alerts" rows={2} defaultValue={pet?.alerts ?? ""} />
      </div>

      <div>
        <label htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={3} defaultValue={pet?.notes ?? ""} />
      </div>

      {pet && (
        <label className="flex items-center gap-2 text-sm font-bold text-gray-700">
          <input
            type="checkbox"
            name="active"
            defaultChecked={pet.active}
            className="w-auto"
          />
          Active
        </label>
      )}

      <button type="submit" className="btn-primary">
        {submitLabel}
      </button>
    </form>
  );
}
