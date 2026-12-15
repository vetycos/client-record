import { redirect } from "next/navigation";
import { one } from "@/server/db";
import SetupForm from "./SetupForm";

export const metadata = { title: "First-time setup" };
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const users = await one<{ n: number }>("select count(*)::int as n from vc.users");
  if (users!.n > 0) redirect("/login");
  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-900 p-4">
      <div className="card w-full max-w-md p-6">
        <h1 className="text-xl font-bold text-navy-800">Welcome to VETYCOS CLOUD</h1>
        <p className="mb-4 mt-1 text-sm text-slate-500">Create the first Admin account. This page is only available until the first user exists.</p>
        <SetupForm />
      </div>
    </div>
  );
}
