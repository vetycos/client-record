"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();

  if (pathname === "/login") return null;

  const linkClass = (href: string) =>
    `rounded-lg px-3 py-2 text-sm font-medium ${
      pathname === href || (href !== "/" && pathname.startsWith(href))
        ? "bg-brand-500 text-white"
        : "text-gray-600 hover:bg-brand-50"
    }`;

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-10 border-b border-gray-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
        <Link href="/" className="text-lg font-bold text-brand-700">
          🐾 Vetycos
        </Link>
        <nav className="flex items-center gap-1">
          <Link href="/" className={linkClass("/")}>
            Dashboard
          </Link>
          <Link href="/clients" className={linkClass("/clients")}>
            Clients
          </Link>
          <Link href="/pets" className={linkClass("/pets")}>
            Pets
          </Link>
          <button
            onClick={signOut}
            className="rounded-lg px-3 py-2 text-sm font-medium text-gray-500 hover:bg-gray-100"
          >
            Sign out
          </button>
        </nav>
      </div>
    </header>
  );
}
