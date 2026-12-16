import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { STAFF_ROLES, type Staff } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("staff").select("*").order("full_name");

  if (error) {
    return <p className="text-red-600">Failed to load staff: {error.message}</p>;
  }

  // Active staff first, then by role order, then by name.
  const list = ((data ?? []) as Staff[]).sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      STAFF_ROLES.indexOf(a.role) - STAFF_ROLES.indexOf(b.role) ||
      a.full_name.localeCompare(b.full_name)
  );
  const activeCount = list.filter((s) => s.active).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-brand-700">Staff</h1>
          <p className="text-sm text-gray-500">
            {activeCount} active {activeCount === 1 ? "member" : "members"}
          </p>
        </div>
        <Link href="/staff/new" className="btn-primary">
          + New Staff
        </Link>
      </div>

      <div className="card overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Phone</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((member) => (
              <tr key={member.id} className={member.active ? "" : "text-gray-400"}>
                <td className="font-bold">{member.full_name}</td>
                <td>{member.role}</td>
                <td>
                  {member.phone ? (
                    <a href={`tel:${member.phone}`} className="hover:underline">
                      {member.phone}
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  {member.active ? (
                    <span className="status-done">Active</span>
                  ) : (
                    <span className="pill">Inactive</span>
                  )}
                </td>
                <td>
                  <Link href={`/staff/${member.id}/edit`} className="btn-secondary">
                    Edit
                  </Link>
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-gray-500">
                  No staff added yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
