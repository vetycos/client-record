export const TZ = "Asia/Kolkata";

/** Today's date (YYYY-MM-DD) in India. */
export function todayIST(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);
}

export function inr(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
}

/** ASCII money (for PDFs with standard fonts). */
export function rs(n: number | null | undefined): string {
  return "Rs. " + Number(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtDate(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? (d.length === 10 ? new Date(d + "T00:00:00+05:30") : new Date(d)) : d;
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: TZ });
}

export function fmtDateTime(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

export function fmtTime(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

/** Last 10 digits of an Indian phone number, or null. */
export function normPhone(p: string | null | undefined): string | null {
  const digits = String(p ?? "").replace(/\D/g, "");
  if (digits.length < 10) return digits.length ? digits : null;
  return digits.slice(-10);
}

export function telHref(p: string | null | undefined): string | null {
  const n = normPhone(p);
  return n ? `tel:+91${n}` : null;
}

export function waHref(p: string | null | undefined, text?: string): string | null {
  const n = normPhone(p);
  if (!n || n.length !== 10) return null;
  return `https://wa.me/91${n}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function ageFromDob(dob: string | null, estimated = false): string {
  if (!dob) return "—";
  const months = Math.floor(daysBetween(dob, todayIST()) / 30.44);
  const s = months < 12 ? `${months} mo` : `${Math.floor(months / 12)} y ${months % 12} mo`;
  return estimated ? `~${s}` : s;
}

export function label(s: string | null | undefined): string {
  if (!s) return "—";
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
