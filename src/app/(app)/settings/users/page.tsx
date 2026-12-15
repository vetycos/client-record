import { requireUser } from "@/server/auth";
import { q } from "@/server/db";
import { Card } from "@/components/ui";
import ActionForm, { SubmitButton } from "@/components/ActionForm";
import { createUserAction, updateUserAction, resetPasswordAction, unlockUserAction } from "@/app/actions/settings";
import { ROLE_LABELS, ROLE_PERMISSIONS, type Role } from "@/lib/permissions";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Users & roles" };

const ROLES = Object.keys(ROLE_LABELS) as Role[];

export default async function UsersPage() {
  const me = await requireUser("users");
  const [users, branches] = await Promise.all([
    q<any>(`select u.*, coalesce(array_agg(ub.branch_id) filter (where ub.branch_id is not null), '{}') branch_ids
              from vc.users u left join vc.user_branches ub on ub.user_id = u.id group by u.id order by u.active desc, u.role, u.name`),
    q<any>("select id, name, active from vc.branches order by id"),
  ]);
  const BranchBoxes = ({ sel }: { sel: number[] }) => (
    <div className="flex flex-wrap gap-3">{branches.map((b) => <label key={b.id} className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="branch_ids" value={b.id} defaultChecked={sel.includes(b.id)} /> {b.name}{!b.active && " (inactive)"}</label>)}</div>
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Add user">
          <ActionForm action={createUserAction} resetOnSuccess className="space-y-2">
            <div className="field"><label>Full name</label><input name="name" required /></div>
            <div className="field"><label>Email (login)</label><input type="email" name="email" required /></div>
            <div className="grid grid-cols-2 gap-2">
              <div className="field"><label>Role</label><select name="role" defaultValue="reception">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></div>
              <div className="field"><label>Phone</label><input name="phone" /></div>
            </div>
            <div className="field"><label>Branch access</label><BranchBoxes sel={[me.branchId]} /></div>
            <div className="field"><label>Temporary password</label><input name="password" required minLength={8} autoComplete="new-password" /></div>
            <p className="text-xs text-slate-500">Admins can access every branch. Others only the branches ticked.</p>
            <SubmitButton>Create user</SubmitButton>
          </ActionForm>
        </Card>
        <Card title="What each role can do" className="lg:col-span-2">
          <div className="grid gap-3 sm:grid-cols-2">
            {ROLES.map((r) => (
              <div key={r} className="rounded-lg border border-slate-200 p-3">
                <div className="font-semibold text-navy-800">{ROLE_LABELS[r]}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{ROLE_PERMISSIONS[r].join(", ")}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">Cancelling invoices, refunds and expired-stock overrides always need a reason and an administrator&apos;s credentials (doctors may override expired vaccine stock themselves).</p>
        </Card>
      </div>
      <Card title={`Users (${users.length})`} pad={false}>
        <div className="divide-y divide-slate-100">
          {users.map((u) => {
            const locked = u.locked_until && new Date(u.locked_until) > new Date();
            return (
              <details key={u.id} className="group px-4 py-3">
                <summary className="flex cursor-pointer flex-wrap items-center gap-3">
                  <span className="font-semibold text-navy-800">{u.name}</span>
                  <span className="text-sm text-slate-500">{u.email}</span>
                  <span className="badge-blue">{ROLE_LABELS[u.role as Role]}</span>
                  {!u.active && <span className="badge-gray">inactive</span>}
                  {u.must_change_password && <span className="badge-amber">temporary password</span>}
                  {locked && <span className="badge-red">locked</span>}
                  <span className="ml-auto text-xs text-slate-400">Last sign-in {u.last_login_at ? fmtDateTime(u.last_login_at) : "never"}</span>
                </summary>
                <div className="mt-3 grid gap-4 lg:grid-cols-3">
                  <ActionForm action={updateUserAction.bind(null, u.id)} className="space-y-2 lg:col-span-2">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div className="field"><label>Name</label><input name="name" defaultValue={u.name} required /></div>
                      <div className="field"><label>Role</label><select name="role" defaultValue={u.role}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></div>
                      <div className="field"><label>Phone</label><input name="phone" defaultValue={u.phone ?? ""} /></div>
                    </div>
                    <div className="field"><label>Branch access</label><BranchBoxes sel={u.branch_ids} /></div>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={u.active} /> Active (unticking signs the user out and blocks login; their records are kept)</label>
                    <SubmitButton className="btn-secondary">Save user</SubmitButton>
                  </ActionForm>
                  <div className="space-y-3">
                    <ActionForm action={resetPasswordAction.bind(null, u.id)} resetOnSuccess className="space-y-2" confirm={`Reset the password for ${u.name}?`}>
                      <div className="field"><label>New temporary password</label><input name="password" required minLength={8} autoComplete="new-password" /></div>
                      <SubmitButton className="btn-secondary">Reset password</SubmitButton>
                    </ActionForm>
                    {locked && <ActionForm action={unlockUserAction.bind(null, u.id)}><SubmitButton className="btn-secondary">Unlock account</SubmitButton></ActionForm>}
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
