import { addDays, todayIST } from "@/lib/format";
import { allowedBranches, type SessionUser } from "./auth";

export type RangeKey = "today" | "yesterday" | "week" | "month" | "custom" | "last30" | "fy";

export interface Range { key: RangeKey; from: string; to: string; label: string }

export function parseRange(sp: Record<string, string | undefined>, def: RangeKey = "today"): Range {
  const t = todayIST();
  const key = (sp.range as RangeKey) || (sp.from || sp.to ? "custom" : def);
  const dow = (new Date(t + "T00:00:00Z").getUTCDay() + 6) % 7; // Monday = 0
  switch (key) {
    case "yesterday": return { key, from: addDays(t, -1), to: addDays(t, -1), label: "Yesterday" };
    case "week": return { key, from: addDays(t, -dow), to: t, label: "This Week" };
    case "month": return { key, from: t.slice(0, 8) + "01", to: t, label: "This Month" };
    case "last30": return { key, from: addDays(t, -29), to: t, label: "Last 30 days" };
    case "fy": {
      const y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7));
      const s = m >= 4 ? y : y - 1;
      return { key, from: `${s}-04-01`, to: t, label: `FY ${s}-${String(s + 1).slice(2)}` };
    }
    case "custom": {
      const ok = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
      const from = ok(sp.from) ? sp.from! : t, to = ok(sp.to) ? sp.to! : t;
      return { key, from: from <= to ? from : to, to: from <= to ? to : from, label: `${from} → ${to}` };
    }
    default: return { key: "today", from: t, to: t, label: "Today" };
  }
}

export function branchFilter(user: SessionUser, sp: Record<string, string | undefined>) {
  const ids = allowedBranches(user, sp.branch ?? "all");
  return { ids, value: sp.branch && ids.length === 1 ? String(ids[0]) : "all" };
}

export type SP = Promise<Record<string, string | undefined>>;
