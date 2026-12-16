import { STAFF_ROLES, type Staff } from "@/lib/types";

// Drop-down of active staff, grouped by role. Saves the staff member's name,
// because visits.staff and reminders.assigned_to are plain text columns.
export default function StaffSelect({
  id,
  name,
  staff,
}: {
  id: string;
  name: string;
  staff: Pick<Staff, "id" | "full_name" | "role">[];
}) {
  const groups = STAFF_ROLES.map((role) => ({
    role,
    members: staff.filter((s) => s.role === role),
  })).filter((g) => g.members.length > 0);

  return (
    <select id={id} name={name} defaultValue="">
      <option value="">— Not assigned —</option>
      {groups.map((g) => (
        <optgroup key={g.role} label={g.role}>
          {g.members.map((s) => (
            <option key={s.id} value={s.full_name}>
              {s.full_name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
