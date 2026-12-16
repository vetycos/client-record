"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { STAFF_ROLES, type ReminderType, type StaffRole, type VisitType } from "@/lib/types";

export async function addOwner(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from("owners")
    .insert({
      name: String(formData.get("name") ?? "").trim(),
      mobile: emptyToNull(formData.get("mobile")),
      whatsapp: emptyToNull(formData.get("whatsapp")),
      email: emptyToNull(formData.get("email")),
      address: emptyToNull(formData.get("address")),
      notes: emptyToNull(formData.get("notes")),
      created_by: user?.id,
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);

  revalidatePath("/owners");
  redirect(`/owners/${data.id}`);
}

export async function updateOwner(ownerId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("owners")
    .update({
      name: String(formData.get("name") ?? "").trim(),
      mobile: emptyToNull(formData.get("mobile")),
      whatsapp: emptyToNull(formData.get("whatsapp")),
      email: emptyToNull(formData.get("email")),
      address: emptyToNull(formData.get("address")),
      notes: emptyToNull(formData.get("notes")),
    })
    .eq("id", ownerId);

  if (error) throw new Error(error.message);

  revalidatePath(`/owners/${ownerId}`);
  revalidatePath("/owners");
  redirect(`/owners/${ownerId}`);
}

export async function deleteOwner(ownerId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("owners").delete().eq("id", ownerId);
  if (error) throw new Error(error.message);
  revalidatePath("/owners");
  redirect("/owners");
}

async function resolveOwnerId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: FormData,
  userId: string | undefined
): Promise<string> {
  const existingOwnerId = emptyToNull(formData.get("owner_id"));
  if (existingOwnerId) return existingOwnerId;

  const newOwnerName = emptyToNull(formData.get("new_owner_name"));
  if (!newOwnerName) {
    throw new Error("Select an existing owner or enter a new owner's name.");
  }

  const { data, error } = await supabase
    .from("owners")
    .insert({
      name: newOwnerName,
      mobile: emptyToNull(formData.get("new_owner_mobile")),
      email: emptyToNull(formData.get("new_owner_email")),
      created_by: userId,
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);
  return data.id;
}

export async function createPet(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const ownerId = await resolveOwnerId(supabase, formData, user?.id);

  const { data, error } = await supabase
    .from("pets")
    .insert({
      owner_id: ownerId,
      name: String(formData.get("name") ?? "").trim(),
      species: String(formData.get("species") ?? "Dog"),
      breed: emptyToNull(formData.get("breed")),
      sex: emptyToNull(formData.get("sex")),
      dob: emptyToNull(formData.get("dob")),
      colour: emptyToNull(formData.get("colour")),
      weight: numberOrNull(formData.get("weight")),
      microchip: emptyToNull(formData.get("microchip")),
      allergies: emptyToNull(formData.get("allergies")),
      alerts: emptyToNull(formData.get("alerts")),
      notes: emptyToNull(formData.get("notes")),
      created_by: user?.id,
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);

  revalidatePath("/pets");
  revalidatePath("/owners");
  redirect(`/pets/${data.id}`);
}

export async function updatePet(petId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("pets")
    .update({
      name: String(formData.get("name") ?? "").trim(),
      species: String(formData.get("species") ?? "Dog"),
      breed: emptyToNull(formData.get("breed")),
      sex: emptyToNull(formData.get("sex")),
      dob: emptyToNull(formData.get("dob")),
      colour: emptyToNull(formData.get("colour")),
      weight: numberOrNull(formData.get("weight")),
      microchip: emptyToNull(formData.get("microchip")),
      allergies: emptyToNull(formData.get("allergies")),
      alerts: emptyToNull(formData.get("alerts")),
      notes: emptyToNull(formData.get("notes")),
      active: formData.get("active") === "on",
    })
    .eq("id", petId);

  if (error) throw new Error(error.message);

  revalidatePath(`/pets/${petId}`);
  revalidatePath("/pets");
  redirect(`/pets/${petId}`);
}

export async function deletePet(petId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("pets").delete().eq("id", petId);
  if (error) throw new Error(error.message);
  revalidatePath("/pets");
  redirect("/pets");
}

export async function addVisit(petId: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error: visitError } = await supabase.from("visits").insert({
    pet_id: petId,
    visit_type: String(formData.get("visit_type") ?? "consultation") as VisitType,
    visit_date: String(formData.get("visit_date") ?? new Date().toISOString().slice(0, 10)),
    staff: emptyToNull(formData.get("staff")),
    amount: numberOrNull(formData.get("amount")),
    purpose: emptyToNull(formData.get("purpose")),
    findings: emptyToNull(formData.get("findings")),
    treatment: emptyToNull(formData.get("treatment")),
    next_action: emptyToNull(formData.get("next_action")),
    notes: emptyToNull(formData.get("notes")),
    created_by: user?.id,
  });

  if (visitError) throw new Error(visitError.message);

  const reminderType = emptyToNull(formData.get("reminder_type"));
  const reminderDue = emptyToNull(formData.get("reminder_due"));
  if (reminderType && reminderDue) {
    const { error: reminderError } = await supabase.from("reminders").insert({
      pet_id: petId,
      reminder_type: reminderType as ReminderType,
      title: emptyToNull(formData.get("reminder_title")) ?? reminderType,
      due_date: reminderDue,
      assigned_to: emptyToNull(formData.get("reminder_assigned")),
      notes: emptyToNull(formData.get("reminder_notes")),
      created_by: user?.id,
    });
    if (reminderError) throw new Error(reminderError.message);
  }

  revalidatePath(`/pets/${petId}`);
  revalidatePath("/");
}

export async function addReminder(petId: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const reminderType = String(formData.get("reminder_type")) as ReminderType;

  const { error } = await supabase.from("reminders").insert({
    pet_id: petId,
    reminder_type: reminderType,
    title: emptyToNull(formData.get("title")) ?? reminderType,
    due_date: String(formData.get("due_date")),
    assigned_to: emptyToNull(formData.get("assigned_to")),
    notes: emptyToNull(formData.get("notes")),
    created_by: user?.id,
  });

  if (error) throw new Error(error.message);

  revalidatePath(`/pets/${petId}`);
  revalidatePath("/");
}

export async function markReminderContacted(reminderId: string, petId: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("reminders")
    .update({ contacted_at: new Date().toISOString() })
    .eq("id", reminderId);

  if (error) throw new Error(error.message);

  revalidatePath(`/pets/${petId}`);
  revalidatePath("/");
  revalidatePath("/reminders");
}

export async function completeReminder(reminderId: string, petId: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("reminders")
    .update({ status: "done", completed_at: new Date().toISOString() })
    .eq("id", reminderId);

  if (error) throw new Error(error.message);

  revalidatePath(`/pets/${petId}`);
  revalidatePath("/");
  revalidatePath("/reminders");
}

export async function deleteReminder(reminderId: string, petId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("reminders").delete().eq("id", reminderId);
  if (error) throw new Error(error.message);
  revalidatePath(`/pets/${petId}`);
  revalidatePath("/");
  revalidatePath("/reminders");
}

function staffFields(formData: FormData) {
  const fullName = String(formData.get("full_name") ?? "").trim();
  if (!fullName) throw new Error("Enter the staff member's name.");
  const role = String(formData.get("role") ?? "");
  if (!STAFF_ROLES.includes(role as StaffRole)) throw new Error("Choose a valid role.");
  return { full_name: fullName, role, phone: emptyToNull(formData.get("phone")) };
}

export async function addStaff(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.from("staff").insert(staffFields(formData));
  if (error) throw new Error(error.message);
  revalidatePath("/staff");
  redirect("/staff");
}

export async function updateStaff(staffId: string, formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("staff")
    .update({
      ...staffFields(formData),
      active: formData.get("active") === "on",
      updated_at: new Date().toISOString(),
    })
    .eq("id", staffId);
  if (error) throw new Error(error.message);
  revalidatePath("/staff");
  redirect("/staff");
}

export async function deleteStaff(staffId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("staff").delete().eq("id", staffId);
  if (error) throw new Error(error.message);
  revalidatePath("/staff");
  redirect("/staff");
}

function emptyToNull(value: FormDataEntryValue | null): string | null {
  const str = String(value ?? "").trim();
  return str.length ? str : null;
}

function numberOrNull(value: FormDataEntryValue | null): number | null {
  const str = String(value ?? "").trim();
  if (!str.length) return null;
  const n = Number(str);
  return Number.isFinite(n) ? n : null;
}
