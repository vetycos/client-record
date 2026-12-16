import StaffForm from "@/components/StaffForm";
import { addStaff } from "@/app/actions";

export default function NewStaffPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-brand-700">Add Staff Member</h1>
      <StaffForm action={addStaff} submitLabel="Add Staff Member" />
    </div>
  );
}
