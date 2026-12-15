"use server";

import { tx } from "@/server/db";
import { requireUser } from "@/server/auth";
import { run, actorOf, fv, type ActionState } from "@/server/actions-util";
import { createUser } from "@/server/domain/users";
import {
  saveSetting, saveBranch, updateUser, resetPassword, unlockUser, saveServiceCategory, saveService, saveVaccine, saveProtocol, savePreset,
} from "@/server/domain/settings";
import { AppError } from "@/server/domain/common";
import type { Role } from "@/lib/permissions";

const S = ["/settings", "/"];

export async function saveClinicAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("settings");
    const keys = ["name", "tagline", "city", "phone", "email", "gstin", "invoice_footer"];
    await tx((db) => saveSetting(db, actorOf(u), "clinic", Object.fromEntries(keys.map((k) => [k, fv.s(fd, k) ?? ""]))));
    return { message: "Clinic details saved. They appear on invoices and reports." };
  }, S);
}

export async function saveBillingSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("settings");
    await tx((db) => saveSetting(db, actorOf(u), "billing", { allow_negative_stock: fv.b(fd, "allow_negative_stock") }));
    return { message: "Billing settings saved." };
  }, S);
}

export async function saveMessagingAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("settings");
    const tpl = fv.req(fd, "whatsapp_template", "Template");
    await tx((db) => saveSetting(db, actorOf(u), "messaging", { whatsapp_template: tpl }));
    return { message: "Message template saved." };
  }, S);
}

export async function saveBranchAction(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("settings");
    await tx((db) => saveBranch(db, actorOf(u), id, { code: fv.s(fd, "code"), name: fv.req(fd, "name", "Name"), address: fv.s(fd, "address"), phone: fv.s(fd, "phone"), email: fv.s(fd, "email"), active: id ? fv.b(fd, "active") : true }));
    return { message: id ? "Branch saved." : "Branch added. Give users access to it under Users." };
  }, S);
}

const branchesOf = (fd: FormData) => fd.getAll("branch_ids").map((x) => Number(x)).filter(Boolean);

export async function createUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("users");
    await tx((db) => createUser(db, actorOf(u), {
      email: fv.req(fd, "email", "Email"), name: fv.req(fd, "name", "Name"), role: fv.req(fd, "role", "Role") as Role, phone: fv.s(fd, "phone"),
      password: String(fd.get("password") ?? ""), branchIds: branchesOf(fd), mustChange: true,
    }));
    return { message: "User created. They must change the temporary password at first sign-in." };
  }, S);
}

export async function updateUserAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("users");
    await tx((db) => updateUser(db, actorOf(u), id, { name: fv.req(fd, "name", "Name"), role: fv.req(fd, "role", "Role") as Role, phone: fv.s(fd, "phone"), active: fv.b(fd, "active"), branchIds: branchesOf(fd) }));
    return { message: "User updated." };
  }, S);
}

export async function resetPasswordAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("users");
    await tx((db) => resetPassword(db, actorOf(u), id, String(fd.get("password") ?? "")));
    return { message: "Temporary password set. The user is signed out and must change it at next sign-in." };
  }, S);
}

export async function unlockUserAction(id: string): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("users");
    await tx((db) => unlockUser(db, actorOf(u), id));
    return { message: "Account unlocked." };
  }, S);
}

export async function saveServiceCategoryAction(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("settings");
    await tx((db) => saveServiceCategory(db, actorOf(u), id, { name: fv.req(fd, "name", "Name"), kind: fv.req(fd, "kind", "Type"), doctorId: fv.s(fd, "doctor_id"), sort: fv.i(fd, "sort"), active: id ? fv.b(fd, "active") : true }));
    return { message: "Billing category saved." };
  }, S);
}

export async function saveServiceAction(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("settings");
    const price = fv.n(fd, "price");
    if (price == null) throw new AppError("Enter a price (0 if it varies and is entered at billing).");
    await tx((db) => saveService(db, actorOf(u), id, {
      categoryId: fv.i(fd, "category_id") ?? 0, name: fv.req(fd, "name", "Name"), price, clinicalAction: fv.s(fd, "clinical_action") ?? "none",
      vaccineId: fv.i(fd, "vaccine_id"), productId: fv.i(fd, "product_id"), active: id ? fv.b(fd, "active") : true,
    }));
    return { message: "Service saved." };
  }, S);
}

export async function saveVaccineAction(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("clinical.config");
    await tx((db) => saveVaccine(db, actorOf(u), id, {
      name: fv.req(fd, "name", "Name"), species: fd.getAll("species").map(String), diseases: fv.s(fd, "diseases"), manufacturer: fv.s(fd, "manufacturer"),
      productId: fv.i(fd, "product_id"), notes: fv.s(fd, "notes"), active: id ? fv.b(fd, "active") : true,
    }));
    return { message: "Vaccine saved." };
  }, S);
}

export async function saveProtocolAction(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("clinical.config");
    await tx((db) => saveProtocol(db, actorOf(u), id, {
      vaccineId: fv.i(fd, "vaccine_id") ?? 0, species: fv.req(fd, "species", "Species"), stepLabel: fv.req(fd, "step_label", "Step"),
      minAgeWeeks: fv.i(fd, "min_age_weeks"), nextDueAfterDays: fv.i(fd, "next_due_after_days"), notes: fv.s(fd, "notes"), sort: fv.i(fd, "sort"), active: id ? fv.b(fd, "active") : true,
    }));
    return { message: "Protocol step saved." };
  }, S);
}

export async function savePresetAction(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const u = await requireUser("clinical.config");
    await tx((db) => savePreset(db, actorOf(u), id, { kind: fv.req(fd, "kind", "Type"), label: fv.req(fd, "label", "Label"), days: fv.n(fd, "days") ?? 0, sort: fv.i(fd, "sort"), active: id ? fv.b(fd, "active") : true }));
    return { message: "Interval saved." };
  }, S);
}
