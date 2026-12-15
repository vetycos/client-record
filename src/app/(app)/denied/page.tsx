import Link from "next/link";
import { requireUser } from "@/server/auth";
import { ROLE_LABELS } from "@/lib/permissions";
import type { SP } from "@/server/filters";

export default async function Denied({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const { p } = await searchParams;
  return (
    <div className="card mx-auto mt-10 max-w-lg p-8 text-center">
      <div className="text-4xl">🔒</div>
      <h1 className="mt-2 text-xl font-bold text-navy-800">You don&apos;t have access to this</h1>
      <p className="mt-2 text-sm text-slate-500">Your role is <b>{ROLE_LABELS[user.role]}</b>{p && <> and this needs the <code className="rounded bg-slate-100 px-1">{p}</code> permission</>}. Ask an Admin if you need it.</p>
      <Link href="/" className="btn-primary mt-4">Back to dashboard</Link>
    </div>
  );
}
