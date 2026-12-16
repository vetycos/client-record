"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter, usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();

  if (pathname === "/login") return null;

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  function handleSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const q = (form.elements.namedItem("q") as HTMLInputElement).value.trim();
    if (q) router.push(`/search?q=${encodeURIComponent(q)}`);
  }

  return (
    <header className="sticky top-0 z-10 bg-brand-700 text-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 text-lg font-extrabold tracking-wide">
          <Image
            src="/vetycos-logo.png"
            alt="Vetycos Pets & Exotics logo"
            width={40}
            height={40}
            className="h-10 w-10 rounded-full bg-white"
          />
          VETYCOS
        </Link>
        <nav className="flex flex-wrap items-center gap-1">
          <Link href="/" className="rounded px-2 py-1 text-sm font-bold hover:bg-white/10">
            Dashboard
          </Link>
          <Link href="/owners" className="rounded px-2 py-1 text-sm font-bold hover:bg-white/10">
            Owners
          </Link>
          <Link href="/pets" className="rounded px-2 py-1 text-sm font-bold hover:bg-white/10">
            Pets
          </Link>
          <Link href="/reminders" className="rounded px-2 py-1 text-sm font-bold hover:bg-white/10">
            Reminders
          </Link>
          <Link href="/staff" className="rounded px-2 py-1 text-sm font-bold hover:bg-white/10">
            Staff
          </Link>
          <Link href="/owners/new" className="rounded px-2 py-1 text-sm font-bold hover:bg-white/10">
            + Owner
          </Link>
          <Link href="/pets/new" className="rounded px-2 py-1 text-sm font-bold hover:bg-white/10">
            + Pet
          </Link>
        </nav>
        <form onSubmit={handleSearch} className="ml-auto flex-1 sm:flex-none">
          <input
            name="q"
            placeholder="Search pet, owner, mobile, ID"
            className="w-full rounded-md border-0 px-3 py-1.5 text-sm text-gray-900 sm:w-64"
          />
        </form>
        <button
          onClick={signOut}
          className="rounded px-2 py-1 text-sm font-bold text-white/80 hover:bg-white/10"
        >
          Sign out
        </button>
      </div>
    </header>
  );
}
