"use client";
import { usePathname } from "next/navigation";

export default function BranchSwitcher({ branches, current, action }: { branches: { id: number; name: string }[]; current: number; action: (fd: FormData) => void }) {
  const pathname = usePathname();
  if (branches.length === 0) return <span className="badge-red">No branch assigned</span>;
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="back" value={pathname} />
      <span className="hidden text-xs font-semibold uppercase text-slate-400 md:inline">Working at</span>
      <select name="branch" defaultValue={current} onChange={(e) => e.currentTarget.form?.requestSubmit()} className="input w-auto py-1.5 font-semibold text-navy-700">
        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
    </form>
  );
}
