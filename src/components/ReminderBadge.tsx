import { getDueStatus } from "@/lib/dates";

export default function ReminderBadge({ dueDate }: { dueDate: string }) {
  const status = getDueStatus(dueDate);
  const styles = {
    overdue: "bg-red-100 text-red-700",
    soon: "bg-amber-100 text-amber-700",
    upcoming: "bg-gray-100 text-gray-600",
  }[status];
  const label = {
    overdue: "Overdue",
    soon: "Due soon",
    upcoming: "Upcoming",
  }[status];

  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${styles}`}>{label}</span>
  );
}
