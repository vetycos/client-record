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

export interface Pet {
  id: string;
  name: string;
  species: string;
  breed: string | null;
  color: string | null;
  owner_name: string;
  owner_phone: string | null;
  owner_email: string | null;
  notes: string | null;
  created_at: string;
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
  pets: { id: string; name: string; owner_name: string; owner_phone: string | null } | null;
}
