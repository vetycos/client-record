"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function SettingsNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="no-print mb-4 flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className={`tab ${path === i.href || path.startsWith(i.href + "/") ? "tab-active" : ""}`}>{i.label}</Link>
      ))}
    </nav>
  );
}
