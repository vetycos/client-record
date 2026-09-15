import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { RemindersTable } from "@/app/page";
import type { ReminderWithPet } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function RemindersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const filter = status === "done" || status === "all" ? status : "pending";

  const supabase = await createClient();
  let query = supabase
    .from("reminders")
    .select("*, pets(id, code, name, owners(name, mobile))")
    .order("due_date", { ascending: true });

  if (filter !== "all") {
    query = query.eq("status", filter);
  }

  const { data: reminders, error } = await query;

  if (error) {
    return <p className="text-red-600">Failed to load reminders: {error.message}</p>;
  }

  const list = (reminders ?? []) as unknown as ReminderWithPet[];

  const tabClass = (value: string) =>
    `btn-secondary ${filter === value ? "bg-brand-500 text-white hover:bg-brand-600" : ""}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-brand-700">Reminder Centre</h1>
          <p className="text-sm text-gray-500">Vaccination · Deworming · Tick/Flea · Follow-up · Grooming</p>
        </div>
        <div className="flex gap-2">
          <Link href="/reminders?status=pending" className={tabClass("pending")}>
            Pending
          </Link>
          <Link href="/reminders?status=done" className={tabClass("done")}>
            Completed
          </Link>
          <Link href="/reminders?status=all" className={tabClass("all")}>
            All
          </Link>
        </div>
      </div>

      <div className="card">
        <RemindersTable reminders={list} />
      </div>
    </div>
  );
}
