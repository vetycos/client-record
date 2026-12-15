export const REMINDER_TYPES = ["vaccination", "deworming", "tick_flea", "grooming", "medical_followup", "post_surgery", "other"] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];
export const REMINDER_TYPE_LABELS: Record<ReminderType, string> = {
  vaccination: "Vaccination",
  deworming: "Deworming",
  tick_flea: "Tick & Flea",
  grooming: "Grooming",
  medical_followup: "Medical follow-up",
  post_surgery: "Post-surgery follow-up",
  other: "Other",
};

export const CONTACT_STATUSES = [
  "not_contacted", "called_no_answer", "spoke_to_client", "whatsapp_sent",
  "appointment_booked", "client_declined", "rescheduled", "completed",
] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];
export const CONTACT_STATUS_LABELS: Record<ContactStatus, string> = {
  not_contacted: "Not Contacted",
  called_no_answer: "Called – No Answer",
  spoke_to_client: "Spoke to Client",
  whatsapp_sent: "WhatsApp Sent",
  appointment_booked: "Appointment Booked",
  client_declined: "Client Declined",
  rescheduled: "Rescheduled",
  completed: "Completed",
};

export const DUE_BUCKETS = ["overdue", "today", "tomorrow", "week", "month", "later", "completed", "no_due"] as const;
export type DueBucket = (typeof DUE_BUCKETS)[number];
export const DUE_BUCKET_LABELS: Record<DueBucket, string> = {
  overdue: "Overdue",
  today: "Due Today",
  tomorrow: "Due Tomorrow",
  week: "Due Within 7 Days",
  month: "Due Within 30 Days",
  later: "Later",
  completed: "Completed",
  no_due: "No Next Due Date Recorded",
};

export const VISIT_TYPES = ["consultation", "vaccination", "deworming", "tick_flea", "grooming", "surgery", "ultrasound", "follow_up", "home_visit", "pet_shop", "other"] as const;
export const APPT_TYPES = ["consultation", "vaccination", "deworming", "tick_flea", "grooming", "surgery", "ultrasound", "home_visit", "follow_up", "other"] as const;
export const APPT_STATUSES = ["scheduled", "checked_in", "completed", "cancelled", "no_show"] as const;
export const PAYMENT_MODES = ["cash", "upi", "card", "other"] as const;
export const SPECIES = ["Dog", "Cat", "Rabbit", "Bird", "Guinea Pig", "Hamster", "Turtle", "Other"];
export const TICK_FLEA_FORMS = ["Oral tablet", "Spot-on", "Collar", "Spray", "Shampoo", "Injection", "Other"];
export const STOCK_ADJUST_TYPES = ["adjustment", "damaged", "expired", "return_to_supplier"] as const;
