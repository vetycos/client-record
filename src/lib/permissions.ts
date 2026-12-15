export type Role = "admin" | "reception" | "doctor" | "inventory" | "staff";

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin / Management",
  reception: "Reception / Billing",
  doctor: "Doctor",
  inventory: "Inventory Manager",
  staff: "Staff",
};

export type Permission =
  | "dashboard"
  | "dashboard.financial"
  | "billing.create"
  | "billing.view"
  | "billing.collect"
  | "billing.cancel"        // cancelling/refunding still needs an admin's authorization
  | "clients.view"
  | "clients.edit"
  | "clients.merge"
  | "pets.view"
  | "pets.edit"
  | "medical.view"
  | "medical.edit"
  | "vaccination.record"
  | "grooming.record"
  | "appointments"
  | "reminders"
  | "inventory.view"
  | "inventory.edit"
  | "inventory.override_expiry"
  | "suppliers"
  | "expenses"
  | "reports.financial"
  | "reports.clinical"
  | "reports.inventory"
  | "settings"
  | "clinical.config"     // vaccine protocols, intervals (vets)
  | "users"
  | "audit"
  | "import"
  | "backup";

const ALL: Permission[] = [
  "dashboard", "dashboard.financial", "billing.create", "billing.view", "billing.collect", "billing.cancel",
  "clients.view", "clients.edit", "clients.merge", "pets.view", "pets.edit", "medical.view", "medical.edit",
  "vaccination.record", "grooming.record", "appointments", "reminders", "inventory.view", "inventory.edit",
  "inventory.override_expiry", "suppliers", "expenses", "reports.financial", "reports.clinical", "reports.inventory",
  "settings", "clinical.config", "users", "audit", "import", "backup",
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: ALL,
  reception: [
    "dashboard", "dashboard.financial", "billing.create", "billing.view", "billing.collect", "billing.cancel",
    "clients.view", "clients.edit", "pets.view", "pets.edit", "medical.view", "grooming.record",
    "appointments", "reminders", "inventory.view", "expenses",
  ],
  doctor: [
    "dashboard", "billing.view", "clients.view", "pets.view", "pets.edit", "medical.view", "medical.edit",
    "vaccination.record", "grooming.record", "appointments", "reminders", "inventory.view",
    "inventory.override_expiry", "reports.clinical", "clinical.config",
  ],
  inventory: [
    "dashboard", "inventory.view", "inventory.edit", "suppliers", "reports.inventory",
  ],
  staff: [
    "dashboard", "clients.view", "pets.view", "appointments", "reminders", "grooming.record", "inventory.view",
  ],
};

export function can(role: Role, perm: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
}
