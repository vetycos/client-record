"use client";
// A date input with optional suggestion buttons. Suggestions come from
// veterinarian-configured protocols/presets; staff must still pick/confirm.
import { useState } from "react";

function add(base: string, days: number) {
  const d = new Date((base || new Date().toISOString().slice(0, 10)) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function DueDateField({ name, label, baseDate, defaultValue, suggestions = [], hint }: {
  name: string; label: string; baseDate?: string; defaultValue?: string | null; suggestions?: { label: string; days: number }[]; hint?: string;
}) {
  const [v, setV] = useState(defaultValue ?? "");
  return (
    <div className="field">
      <label>{label}</label>
      <input type="date" name={name} value={v} onChange={(e) => setV(e.target.value)} />
      {suggestions.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {suggestions.map((s) => (
            <button key={s.label + s.days} type="button" className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
              onClick={() => setV(add(baseDate ?? "", s.days))}>{s.label} (+{s.days}d)</button>
          ))}
          {v && <button type="button" className="px-2 text-[11px] text-slate-400 hover:text-red-600" onClick={() => setV("")}>clear</button>}
        </div>
      )}
      <p className="mt-1 text-xs text-slate-400">{hint ?? "Leave empty if no next date is recommended."}</p>
    </div>
  );
}
