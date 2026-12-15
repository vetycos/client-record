import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/server/auth";
import { q, one } from "@/server/db";
import Sidebar, { type NavItem } from "@/components/Sidebar";
import { can, ROLE_LABELS, type Permission } from "@/lib/permissions";
import { logoutAction, setBranchAction } from "@/app/actions/auth";
import BranchSwitcher from "@/components/BranchSwitcher";

const NAV: (NavItem & { perm: Permission })[] = [
  { href: "/", label: "Dashboard", icon: "dashboard", perm: "dashboard" },
  { href: "/billing", label: "Billing / POS", icon: "billing", perm: "billing.view" },
  { href: "/clients", label: "Clients", icon: "clients", perm: "clients.view" },
  { href: "/pets", label: "Pets", icon: "pets", perm: "pets.view" },
  { href: "/appointments", label: "Appointments", icon: "appointments", perm: "appointments" },
  { href: "/vaccinations", label: "Vaccinations", icon: "vaccinations", perm: "medical.view" },
  { href: "/deworming", label: "Deworming", icon: "deworming", perm: "medical.view" },
  { href: "/tick-flea", label: "Tick & Flea", icon: "tickflea", perm: "medical.view" },
  { href: "/grooming", label: "Grooming", icon: "grooming", perm: "reminders" },
  { href: "/follow-ups", label: "Follow-ups", icon: "followups", perm: "reminders" },
  { href: "/inventory", label: "Inventory", icon: "inventory", perm: "inventory.view" },
  { href: "/suppliers", label: "Suppliers", icon: "suppliers", perm: "suppliers" },
  { href: "/reports", label: "Reports", icon: "reports", perm: "dashboard" },
  { href: "/settings", label: "Settings", icon: "settings", perm: "dashboard" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect("/login");
  const [branches, due] = await Promise.all([
    q<{ id: number; name: string }>("select id, name from vc.branches where id = any($1) order by id", [user.branchIds]),
    can(user.role, "reminders")
      ? one<{ n: number }>("select count(*)::int n from vc.reminders where status = 'open' and due_date <= vc.today() + 1")
      : Promise.resolve({ n: 0 }),
  ]);
  const items = NAV.filter((n) => can(user.role, n.perm)).map(({ perm, ...n }) => (n.href === "/follow-ups" ? { ...n, badge: due?.n } : n));
  return (
    <div className="min-h-screen">
      <Sidebar items={items}>
        <div className="border-t border-white/10 p-3 text-xs">
          <div className="truncate font-semibold text-white">{user.name}</div>
          <div className="truncate text-navy-300">{ROLE_LABELS[user.role]}</div>
          <div className="mt-2 flex gap-2">
            <Link href="/settings/account" className="rounded bg-white/10 px-2 py-1 text-navy-100 hover:bg-white/20">Account</Link>
            <form action={logoutAction}><button className="rounded bg-white/10 px-2 py-1 text-navy-100 hover:bg-white/20">Sign out</button></form>
          </div>
        </div>
      </Sidebar>
      <div className="lg:pl-60">
        <header className="no-print sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-2.5 pl-14 backdrop-blur lg:pl-6">
          <form action="/search" className="flex-1">
            <input name="q" placeholder="Search client, phone, pet, client ID, invoice no…" className="input max-w-xl" />
          </form>
          <BranchSwitcher branches={branches} current={user.branchId} action={setBranchAction} />
          {can(user.role, "billing.create") && <Link href="/billing" className="btn-teal hidden sm:inline-flex">+ New Bill</Link>}
        </header>
        {user.must_change_password && (
          <div className="no-print border-b border-amber-200 bg-amber-50 px-6 py-2 text-sm text-amber-800">
            Please <Link className="link" href="/settings/account">change your temporary password</Link>.
          </div>
        )}
        <main className="mx-auto max-w-[1400px] p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
