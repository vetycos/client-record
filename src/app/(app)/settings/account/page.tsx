import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { Card, KV } from "@/components/ui";
import ActionForm, { SubmitButton } from "@/components/ActionForm";
import { changePasswordAction } from "@/app/actions/auth";
import { ROLE_LABELS } from "@/lib/permissions";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser();
  const branches = await q<{ name: string }>("select name from vc.branches where id = any($1) order by id", [user.branchIds]);
  return (
    <div className="grid max-w-4xl gap-4 md:grid-cols-2">
      <Card title="My account">
        <KV k="Name" v={user.name} /><KV k="Email" v={user.email} /><KV k="Role" v={ROLE_LABELS[user.role]} /><KV k="Branches" v={branches.map((b) => b.name).join(", ")} />
      </Card>
      <Card title="Change password">
        {user.must_change_password && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">You are using a temporary password. Please choose a new one.</p>}
        <ActionForm action={changePasswordAction} resetOnSuccess className="space-y-2">
          <div className="field"><label>Current password</label><input type="password" name="current" required autoComplete="current-password" /></div>
          <div className="field"><label>New password</label><input type="password" name="password" required minLength={8} autoComplete="new-password" /></div>
          <div className="field"><label>Repeat new password</label><input type="password" name="password2" required minLength={8} autoComplete="new-password" /></div>
          <p className="text-xs text-slate-500">At least 8 characters with letters and numbers.</p>
          <SubmitButton>Change password</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
