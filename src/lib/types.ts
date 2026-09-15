export type ReminderType =
  | "vaccination"
  | "deworming"
  | "tick_flea"
  | "follow_up"
  | "next_grooming";

export const REMINDER_LABELS: Record<ReminderType, string> = {
  vaccination: "Vaccination",
  deworming: "Deworming",
  tick_flea: "Tick & Flea Treatment",
  follow_up: "Follow-up",
  next_grooming: "Next Grooming Due",
};

export type VisitType = "grooming" | "consultation";

export interface Client {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  created_at: string;
}

export interface Pet {
  id: string;
  code: string;
  client_id: string;
  name: string;
  species: string;
  breed: string | null;
  color: string | null;
  notes: string | null;
  created_at: string;
}

export interface PetWithClient extends Pet {
  clients: Client | null;
}

export interface Visit {
  id: string;
  pet_id: string;
  visit_type: VisitType;
  visit_date: string;
  notes: string | null;
  created_at: string;
}

export interface Reminder {
  id: string;
  pet_id: string;
  reminder_type: ReminderType;
  due_date: string;
  status: "pending" | "done";
  notes: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface ReminderWithPet extends Reminder {
  pets: { id: string; code: string; name: string; clients: { name: string; phone: string | null } | null } | null;
}
