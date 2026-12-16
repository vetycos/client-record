import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updateStaff, deleteStaff } from "@/app/actions";
import StaffForm from "@/components/StaffForm";
import type { Staff } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function EditStaffPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data, error } = await supabase.from("staff").select("*").eq("id", id).single();

  if (error || !data) notFound();

  const member = data as Staff;
  const boundUpdate = updateStaff.bind(null, member.id);
  const boundDelete = deleteStaff.bind(null, member.id);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-brand-700">Edit {member.full_name}</h1>
      <StaffForm staff={member} action={boundUpdate} submitLabel="Save Changes" />
      <form action={boundDelete}>
        <button type="submit" className="text-sm text-red-500 hover:underline">
          Delete this staff member permanently (to keep their record, untick Active instead)
        </button>
      </form>
    </div>
  );
}
