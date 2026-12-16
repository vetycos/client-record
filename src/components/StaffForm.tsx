import { STAFF_ROLES, type Staff } from "@/lib/types";

export default function StaffForm({
  staff,
  action,
  submitLabel,
}: {
  staff?: Staff;
  action: (formData: FormData) => void;
  submitLabel: string;
}) {
  return (
    <form action={action} className="card space-y-4">
      <div>
        <label htmlFor="full_name">Full Name *</label>
        <input id="full_name" name="full_name" required defaultValue={staff?.full_name} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="role">Role *</label>
          <select id="role" name="role" required defaultValue={staff?.role ?? ""}>
            <option value="" disabled>
              Choose a role
            </option>
            {STAFF_ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="phone">Phone</label>
          <input id="phone" name="phone" type="tel" defaultValue={staff?.phone ?? ""} />
        </div>
      </div>

      {staff && (
        <label className="flex items-center gap-2">
          <input type="checkbox" name="active" defaultChecked={staff.active} className="w-auto" />
          Active (currently working at Vetycos)
        </label>
      )}

      <button type="submit" className="btn-primary">
        {submitLabel}
      </button>
    </form>
  );
}
