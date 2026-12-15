"use client";
import ActionForm, { SubmitButton } from "@/components/ActionForm";
import { setupAction } from "@/app/actions/auth";

export default function SetupForm() {
  return (
    <ActionForm action={setupAction} className="space-y-3">
      <div className="field"><label>Full name</label><input name="name" required /></div>
      <div className="field"><label>Email</label><input name="email" type="email" required /></div>
      <div className="field"><label>Password (8+ chars, letters and numbers)</label><input name="password" type="password" required minLength={8} /></div>
      <div className="field"><label>Confirm password</label><input name="password2" type="password" required /></div>
      <SubmitButton className="btn-primary w-full">Create admin & sign in</SubmitButton>
    </ActionForm>
  );
}
