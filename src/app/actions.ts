"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { ReminderType, VisitType } from "@/lib/types";

export async function addClient(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from("clients")
    .insert({
      name: String(formData.get("name") ?? "").trim(),
      phone: emptyToNull(formData.get("phone")),
      email: emptyToNull(formData.get("email")),
      notes: emptyToNull(formData.get("notes")),
      created_by: user?.id,
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);

  revalidatePath("/clients");
  redirect(`/clients/${data.id}`);
}

export async function updateClientRecord(clientId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("clients")
    .update({
      name: String(formData.get("name") ?? "").trim(),
      phone: emptyToNull(formData.get("phone")),
      email: emptyToNull(formData.get("email")),
      notes: emptyToNull(formData.get("notes")),
    })
    .eq("id", clientId);

  if (error) throw new Error(error.message);

  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/clients");
  redirect(`/clients/${clientId}`);
}

export async function deleteClientRecord(clientId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("clients").delete().eq("id", clientId);
  if (error) throw new Error(error.message);
  revalidatePath("/clients");
  redirect("/clients");
}

async function resolveClientId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: FormData,
  userId: string | undefined
): Promise<string> {
  const existingClientId = emptyToNull(formData.get("client_id"));
  if (existingClientId) return existingClientId;

  const newClientName = emptyToNull(formData.get("new_client_name"));
  if (!newClientName) {
    throw new Error("Select an existing client or enter a new client's name.");
  }

  const { data, error } = await supabase
    .from("clients")
    .insert({
      name: newClientName,
      phone: emptyToNull(formData.get("new_client_phone")),
      email: emptyToNull(formData.get("new_client_email")),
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

  const clientId = await resolveClientId(supabase, formData, user?.id);

  const { data, error } = await supabase
    .from("pets")
    .insert({
      client_id: clientId,
      name: String(formData.get("name") ?? "").trim(),
      species: String(formData.get("species") ?? "dog"),
      breed: emptyToNull(formData.get("breed")),
      color: emptyToNull(formData.get("color")),
      notes: emptyToNull(formData.get("notes")),
      created_by: user?.id,
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);

  revalidatePath("/pets");
  revalidatePath("/clients");
  redirect(`/pets/${data.id}`);
}

export async function updatePet(petId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("pets")
    .update({
      name: String(formData.get("name") ?? "").trim(),
      species: String(formData.get("species") ?? "dog"),
      breed: emptyToNull(formData.get("breed")),
      color: emptyToNull(formData.get("color")),
      notes: emptyToNull(formData.get("notes")),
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

  const { error } = await supabase.from("visits").insert({
    pet_id: petId,
    visit_type: String(formData.get("visit_type") ?? "grooming") as VisitType,
    visit_date: String(formData.get("visit_date") ?? new Date().toISOString().slice(0, 10)),
    notes: emptyToNull(formData.get("notes")),
    created_by: user?.id,
  });

  if (error) throw new Error(error.message);

  revalidatePath(`/pets/${petId}`);
}

export async function addReminder(petId: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error } = await supabase.from("reminders").insert({
    pet_id: petId,
    reminder_type: String(formData.get("reminder_type")) as ReminderType,
    due_date: String(formData.get("due_date")),
    notes: emptyToNull(formData.get("notes")),
    created_by: user?.id,
  });

  if (error) throw new Error(error.message);

  revalidatePath(`/pets/${petId}`);
  revalidatePath("/");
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
}

export async function deleteReminder(reminderId: string, petId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("reminders").delete().eq("id", reminderId);
  if (error) throw new Error(error.message);
  revalidatePath(`/pets/${petId}`);
  revalidatePath("/");
}

function emptyToNull(value: FormDataEntryValue | null): string | null {
  const str = String(value ?? "").trim();
  return str.length ? str : null;
}
