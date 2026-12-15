"use client";

import { useEffect, useRef, useState } from "react";
import { findClientsAction } from "@/app/actions/lookup";

export type PickedClient = { id: string; code: string; name: string; mobile: string; pets?: string | null; due?: number };

export default function ClientPicker({ value, onChange, name = "client_id", autoFocus }: { value: PickedClient | null; onChange: (c: PickedClient | null) => void; name?: string; autoFocus?: boolean }) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<PickedClient[]>([]);
  const [open, setOpen] = useState(false);
  const timer = useRef<any>(null);
  useEffect(() => {
    clearTimeout(timer.current);
    if (term.trim().length < 2) { setResults([]); return; }
    timer.current = setTimeout(async () => { setResults(await findClientsAction(term)); setOpen(true); }, 250);
  }, [term]);
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-sm">
        <input type="hidden" name={name} value={value.id} />
        <span><b>{value.name}</b> <span className="text-slate-500">· {value.code} · {value.mobile}</span></span>
        <button type="button" className="btn-ghost btn-sm" onClick={() => onChange(null)}>Change</button>
      </div>
    );
  }
  return (
    <div className="relative">
      <input className="input" value={term} autoFocus={autoFocus} onChange={(e) => setTerm(e.target.value)} onFocus={() => setOpen(true)}
        placeholder="Search client by name, mobile, pet name or ID…" />
      {open && results.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {results.map((r) => (
            <li key={r.id}>
              <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-teal-50" onClick={() => { onChange(r); setOpen(false); setTerm(""); }}>
                <b>{r.name}</b> <span className="text-slate-500">· {r.code} · {r.mobile}</span>
                {r.pets && <div className="text-xs text-slate-400">Pets: {r.pets}</div>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && term.trim().length >= 2 && results.length === 0 && <div className="absolute z-20 mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-400 shadow">No match.</div>}
    </div>
  );
}
