import { requireUser, hasPerm } from "@/server/auth";
import type { Permission } from "@/lib/permissions";
import SettingsNav from "./SettingsNav";

const SECTIONS: { href: string; label: string; perm?: Permission }[] = [
  { href: "/settings/account", label: "My account" },
  { href: "/settings/clinic", label: "Clinic & branches", perm: "settings" },
  { href: "/settings/users", label: "Users & roles", perm: "users" },
  { href: "/settings/services", label: "Billing categories & services", perm: "settings" },
  { href: "/settings/clinical", label: "Vaccines & intervals", perm: "clinical.config" },
  { href: "/settings/messaging", label: "Reminders & WhatsApp", perm: "settings" },
  { href: "/settings/import", label: "Import data", perm: "import" },
  { href: "/settings/backup", label: "Backup & export", perm: "backup" },
  { href: "/settings/audit", label: "Audit log", perm: "audit" },
];

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const items = SECTIONS.filter((s) => !s.perm || hasPerm(user, s.perm));
  return (
    <div>
      <h1 className="mb-3 text-2xl font-bold text-navy-800">Settings</h1>
      <SettingsNav items={items} />
      {children}
    </div>
  );
}
