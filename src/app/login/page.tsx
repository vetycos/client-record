import { redirect } from "next/navigation";
import { one } from "@/server/db";
import { getUser } from "@/server/auth";
import LoginForm from "./LoginForm";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getUser()) redirect("/");
  const users = await one<{ n: number }>("select count(*)::int as n from vc.users");
  if (users!.n === 0) redirect("/setup");
  const { next } = await searchParams;
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-teal-900 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center text-white">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-500 text-2xl font-black text-navy-900">V</div>
          <div className="text-2xl font-extrabold tracking-[0.2em]">VETYCOS</div>
          <div className="text-xs font-semibold tracking-[0.35em] text-teal-300">CLOUD</div>
        </div>
        <div className="card p-6">
          <h1 className="mb-4 text-lg font-bold text-navy-800">Sign in</h1>
          <LoginForm next={next ?? "/"} />
        </div>
        <p className="mt-4 text-center text-xs text-navy-200">Shastri Nagar · Marble Market · Jammu</p>
      </div>
    </div>
  );
}
