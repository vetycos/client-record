"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export interface NavItem { href: string; label: string; icon: string; badge?: number }

const ICONS: Record<string, string> = {
  dashboard: "M3 12l9-9 9 9M5 10v10h5v-6h4v6h5V10",
  billing: "M6 2h12v20l-3-2-3 2-3-2-3 2V2zm3 6h6M9 12h6M9 16h4",
  clients: "M16 11a4 4 0 10-8 0 4 4 0 008 0zM4 21a8 8 0 0116 0",
  pets: "M7 10a2 2 0 100-4 2 2 0 000 4zm10 0a2 2 0 100-4 2 2 0 000 4zM4.5 15a2 2 0 100-4 2 2 0 000 4zm15 0a2 2 0 100-4 2 2 0 000 4zM12 13c-3 0-5 4-5 6 0 1.5 1.5 2 2.5 2 1 0 1.5-.5 2.5-.5s1.5.5 2.5.5 2.5-.5 2.5-2c0-2-2-6-5-6z",
  appointments: "M7 3v3m10-3v3M4 8h16M5 5h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1zm3 8h3v3H8z",
  vaccinations: "M18 2l4 4m-2-2l-9 9m-2-2l4 4M7 13l-4 4 4 4 4-4M14 6l4 4",
  deworming: "M10.5 3.5a5 5 0 017 7l-7 7a5 5 0 01-7-7zM7 10l7 7",
  tickflea: "M12 3c4 4 6 7 6 10a6 6 0 01-12 0c0-3 2-6 6-10z",
  grooming: "M6 6a3 3 0 100 0zm0 12a3 3 0 100 0zM20 4L8.5 15.5M14.5 14.5L20 20M8.5 8.5L12 12",
  followups: "M3 5a2 2 0 012-2h3l2 5-2.5 1.5a11 11 0 005 5L14 12l5 2v3a2 2 0 01-2 2A16 16 0 013 5z",
  inventory: "M3 7l9-4 9 4-9 4-9-4zm0 0v10l9 4 9-4V7M12 11v10",
  suppliers: "M3 7h11v9H3zm11 3h4l3 3v3h-7zM7 19a2 2 0 100-4 2 2 0 000 4zm10 0a2 2 0 100-4 2 2 0 000 4z",
  reports: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  settings: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-2.9 1.2V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-2.9-1.2l-.1.1a2 2 0 11-2.8-2.8l.1-.1A1.7 1.7 0 003 15H3a2 2 0 110-4h.1a1.7 1.7 0 001.2-2.9l-.1-.1a2 2 0 112.8-2.8l.1.1A1.7 1.7 0 009 4.6V3a2 2 0 114 0v.1a1.7 1.7 0 002.9 1.2l.1-.1a2 2 0 112.8 2.8l-.1.1A1.7 1.7 0 0021 9h.1a2 2 0 110 4H21a1.7 1.7 0 00-1.6 2z",
};

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONS[name] ?? ICONS.dashboard} />
    </svg>
  );
}

export default function Sidebar({ items, children }: { items: NavItem[]; children?: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));
  return (
    <>
      <button className="no-print fixed left-3 top-3 z-40 rounded-lg bg-navy-800 p-2 text-white shadow lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      {open && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`no-print fixed inset-y-0 left-0 z-30 flex w-60 flex-col bg-navy-900 text-navy-100 transition-transform lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <Link href="/" className="flex items-center gap-2.5 px-5 py-5" onClick={() => setOpen(false)}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500 text-lg font-black text-navy-900">V</span>
          <span>
            <span className="block text-[15px] font-extrabold tracking-[0.18em] text-white">VETYCOS</span>
            <span className="block text-[10px] font-semibold tracking-[0.3em] text-teal-300">CLOUD</span>
          </span>
        </Link>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
          {items.map((it) => (
            <Link
              key={it.href}
              href={it.href}
              onClick={() => setOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition ${
                isActive(it.href) ? "bg-white/10 text-white shadow-inner" : "text-navy-200 hover:bg-white/5 hover:text-white"
              }`}
            >
              <span className={isActive(it.href) ? "text-teal-300" : ""}><Icon name={it.icon} /></span>
              <span className="flex-1">{it.label}</span>
              {!!it.badge && <span className="rounded-full bg-teal-500 px-1.5 text-[11px] font-bold text-navy-900">{it.badge}</span>}
            </Link>
          ))}
        </nav>
        {children}
      </aside>
    </>
  );
}
