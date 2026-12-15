import Link from "next/link";

export function PageHeader({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-navy-800">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, tone = "navy", href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "navy" | "teal" | "red" | "amber" | "green" | "slate"; href?: string }) {
  const tones: Record<string, string> = {
    navy: "text-navy-700", teal: "text-teal-700", red: "text-red-600", amber: "text-amber-600", green: "text-emerald-600", slate: "text-slate-700",
  };
  const body = (
    <div className="card h-full p-4 transition hover:border-teal-300">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${tones[tone]}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Card({ title, actions, children, className = "", pad = true }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
          {title && <h2 className="card-title">{title}</h2>}
          {actions && <div className="no-print flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={pad ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-4 py-8 text-center text-sm text-slate-400">{children}</div>;
}

export function Field({ label, children, className = "", hint }: { label: string; children: React.ReactNode; className?: string; hint?: string }) {
  return (
    <div className={`field ${className}`}>
      <label>{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

export function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm last:border-0">
      <span className="text-slate-500">{k}</span>
      <span className="text-right font-medium text-slate-800">{v ?? "—"}</span>
    </div>
  );
}

export function Tabs({ items, active }: { items: { key: string; label: React.ReactNode; href: string; count?: number }[]; active: string }) {
  return (
    <div className="no-print mb-4 flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
      {items.map((t) => (
        <Link key={t.key} href={t.href} className={`tab ${t.key === active ? "tab-active" : ""}`}>
          {t.label}
          {t.count != null && <span className={`ml-1.5 rounded-full px-1.5 text-[11px] ${t.count ? "bg-navy-700 text-white" : "bg-slate-200 text-slate-500"}`}>{t.count}</span>}
        </Link>
      ))}
    </div>
  );
}

const STATUS_TONE: Record<string, string> = {
  paid: "badge-green", partial: "badge-amber", unpaid: "badge-red", cancelled: "badge-gray", active: "badge-blue",
  pending: "badge-amber", administered: "badge-green", dispensed: "badge-teal", declined: "badge-gray", recorded: "badge-green", not_applicable: "badge-gray",
  open: "badge-blue", completed: "badge-green", scheduled: "badge-blue", checked_in: "badge-teal", no_show: "badge-red",
  overdue: "badge-red", today: "badge-amber", tomorrow: "badge-amber", week: "badge-blue", month: "badge-gray", later: "badge-gray",
  not_contacted: "badge-gray", called_no_answer: "badge-amber", spoke_to_client: "badge-blue", whatsapp_sent: "badge-teal",
  appointment_booked: "badge-green", client_declined: "badge-red", rescheduled: "badge-amber",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <span className={STATUS_TONE[status] ?? "badge-gray"}>{label ?? status.replace(/_/g, " ")}</span>;
}

export function FilterBar({ children }: { children: React.ReactNode }) {
  return (
    <form method="get" className="no-print card mb-4 flex flex-wrap items-end gap-3 p-3">
      {children}
      <button className="btn-secondary" type="submit">Apply</button>
    </form>
  );
}
