export type ReminderType =
  | "vaccination"
  | "deworming"
  | "tick_flea"
  | "follow_up"
  | "next_grooming"
  | "other";

export const REMINDER_LABELS: Record<ReminderType, string> = {
  vaccination: "Vaccination",
  deworming: "Deworming",
  tick_flea: "Tick/Flea",
  follow_up: "Follow-up",
  next_grooming: "Grooming",
  other: "Other",
};

export type VisitType =
  | "consultation"
  | "grooming"
  | "vaccination"
  | "deworming"
  | "tick_flea"
  | "surgery"
  | "follow_up"
  | "home_visit"
  | "pickup_dropoff"
  | "other";

export const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  consultation: "Consultation",
  grooming: "Grooming",
  vaccination: "Vaccination",
  deworming: "Deworming",
  tick_flea: "Tick/Flea",
  surgery: "Surgery",
  follow_up: "Follow-up",
  home_visit: "Home Visit",
  pickup_dropoff: "Pick & Drop",
  other: "Other",
};

export interface Owner {
  id: string;
  code: string;
  name: string;
  mobile: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
}

export interface Pet {
  id: string;
  code: string;
  owner_id: string;
  name: string;
  species: string;
  breed: string | null;
  sex: string | null;
  dob: string | null;
  colour: string | null;
  weight: number | null;
  microchip: string | null;
  allergies: string | null;
  alerts: string | null;
  notes: string | null;
  active: boolean;
  created_at: string;
}

export interface PetWithOwner extends Pet {
  owners: Owner | null;
}

export interface Visit {
  id: string;
  code: string;
  pet_id: string;
  visit_type: VisitType;
  visit_date: string;
  staff: string | null;
  amount: number | null;
  purpose: string | null;
  findings: string | null;
  treatment: string | null;
  next_action: string | null;
  notes: string | null;
  created_at: string;
}

export interface Reminder {
  id: string;
  code: string;
  pet_id: string;
  reminder_type: ReminderType;
  title: string;
  due_date: string;
  status: "pending" | "done";
  assigned_to: string | null;
  notes: string | null;
  contacted_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface ReminderWithPet extends Reminder {
  pets: { id: string; code: string; name: string; owners: { name: string; mobile: string | null } | null } | null;
}

export const STAFF_ROLES = [
  "Owner",
  "Doctor",
  "Groomer",
  "Groomer Assistant",
  "Medical Assistant",
  "Receptionist / Executionist",
  "Strategist",
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export interface Staff {
  id: string;
  full_name: string;
  role: StaffRole;
  phone: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}
