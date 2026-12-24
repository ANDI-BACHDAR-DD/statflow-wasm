"use client";

import { useState } from "react";
import { Input } from "@/components/ui/field";

type Item = { name: string; label: string };

/** Several variables at once, in the order they were ticked. */
export function VariableChecklist({ legend, items, chosen, onChange, empty, describedBy }: { legend: string; items: Item[]; chosen: string[]; onChange: (names: string[]) => void; empty: string; describedBy?: string }) {
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const visible = items.filter((c) => !wanted || c.name.toLowerCase().includes(wanted) || c.label.toLowerCase().includes(wanted));
  return (
    <fieldset aria-describedby={describedBy}>
      <legend className="block text-sm font-medium">{legend}{chosen.length > 0 && `, ${chosen.length} chosen`}</legend>
      {items.length > 8 && <Input aria-label={`Search in ${legend}`} placeholder="Search" className="mt-1.5 h-9 text-sm" value={search} onChange={(e) => setSearch(e.target.value)} />}
      <div className="mt-1.5 max-h-56 overflow-y-auto rounded border border-[#8b8094]">
        {visible.map((c) => (
          <label key={c.name} title={c.label} className="flex items-center gap-2.5 px-3 py-1.5 hover:bg-ground">
            <input type="checkbox" className="size-4 accent-brand" checked={chosen.includes(c.name)} onChange={(e) => onChange(e.target.checked ? [...chosen, c.name] : chosen.filter((n) => n !== c.name))} />
            <span className="truncate">{c.name}</span>
          </label>
        ))}
        {!visible.length && <p className="px-3 py-2 text-sm text-muted">{items.length ? "No variable matches." : empty}</p>}
      </div>
    </fieldset>
  );
}
