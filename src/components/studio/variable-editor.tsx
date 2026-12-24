"use client";

import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Spark } from "@/components/workspace/spark";
import { Described, missingText, ROLE_TEXT, SCALE_TEXT } from "@/components/workspace/variable-table";
import { SCALES, type Scale, type Variable } from "@/lib/datasets/types";
import type { Column } from "@/lib/engine/compile";
import type { Cleaned } from "@/lib/engine/run";
import { setVariable } from "@/lib/engine/store";
import { cn } from "@/lib/utils";

// Looks like text until it is pointed at or focused, as a cell of a spreadsheet does.
const cell = "h-9 w-full rounded border border-transparent bg-transparent px-2 hover:border-[#8b8094] focus:border-[#8b8094] focus:bg-paper";

/** What is typed into "Missing codes": numbers or words, separated by commas. Null when one does not fit the variable. */
export function parseCodes(input: string, type: Variable["type"]): (string | number)[] | null {
  const parts = [...new Set(input.split(",").map((p) => p.trim()).filter(Boolean))];
  if (parts.length > 10 || parts.some((p) => p.length > 60)) return null;
  if (type === "VARCHAR") return parts;
  const numbers = parts.map((p) => Number(p.replace("−", "-")));
  return numbers.every(Number.isFinite) ? numbers : null;
}

function LabelCell({ variable }: { variable: Column }) {
  const [draft, setDraft] = useState<string>();
  const commit = () => {
    const label = draft?.trim();
    if (label && label !== variable.label) setVariable(variable.name, { label });
    setDraft(undefined);
  };
  return <input aria-label={`Label of ${variable.name}`} className={cell} maxLength={300} value={draft ?? variable.label} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setDraft(undefined); }} />;
}

function CodesCell({ variable }: { variable: Column }) {
  const saved = variable.missingCodes?.join(", ") ?? "";
  const [draft, setDraft] = useState<string>();
  const [wrong, setWrong] = useState(false);
  const commit = () => {
    if (draft === undefined || draft === saved) return setDraft(undefined);
    const codes = parseCodes(draft, variable.type);
    setWrong(!codes);
    if (!codes) return;
    setVariable(variable.name, { missingCodes: codes.length ? codes : undefined });
    setDraft(undefined);
  };
  return (
    <>
      <input aria-label={`Missing codes of ${variable.name}`} aria-invalid={wrong || undefined} placeholder="none" className={cn(cell, "placeholder:text-muted", wrong && "border-danger")} value={draft ?? saved} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setDraft(undefined); setWrong(false); } }} />
      {wrong && <span role="alert" className="block px-2 text-sm text-danger">Use numbers, like 999, −1</span>}
    </>
  );
}

/** Changing what a variable measures changes which statistics describe it, so everything is computed again. */
export function VariableEditor({ variables, cleaned }: { variables: Column[]; cleaned: Cleaned }) {
  const made = cleaned.variables.filter((v) => v.madeBy);
  const row = (v: Cleaned["variables"][number], edit?: Column) => (
    <tr key={v.name} className={cn("border-b align-middle", edit?.excluded && "bg-ground text-muted")}>
      <th scope="row" className="py-1.5 pr-4 font-semibold">{v.name}{v.reverse && <span className="block text-sm font-medium text-warn">Worded in reverse</span>}</th>
      <td className="py-1.5 pr-3">{edit ? <LabelCell variable={edit} /> : <span className="px-2">{v.label}</span>}</td>
      <td className="py-1.5 pr-3">
        {edit ? (
          <select aria-label={`Scale of ${v.name}`} className={cell} value={edit.scale} onChange={(e) => setVariable(v.name, { scale: e.target.value as Scale })}>
            {SCALES.filter((s) => s !== "CONTINUOUS" || edit.type !== "VARCHAR").map((s) => <option key={s} value={s}>{SCALE_TEXT[s]}</option>)}
          </select>
        ) : <span className="px-2">{SCALE_TEXT[v.scale]}</span>}
      </td>
      <td className="py-1.5 pr-3">
        {edit ? (
          <select aria-label={`Role of ${v.name}`} className={cn(cell, !edit.role && "text-muted")} value={edit.role ?? ""} onChange={(e) => setVariable(v.name, { role: (e.target.value || undefined) as Column["role"] })}>
            <option value="">none</option>
            {Object.entries(ROLE_TEXT).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        ) : <span className="px-2 text-muted">Made by a step</span>}
      </td>
      <td className="py-1.5 pr-3">{edit && <CodesCell variable={edit} />}</td>
      <td className="num py-1.5 pr-4 whitespace-nowrap">{missingText(v.summary.missing, cleaned.rowCount)}</td>
      <td className="py-1.5 pr-4">{v.role !== "ID" && <Spark summary={v.summary} />}</td>
      <td className="stat py-1.5 pr-4"><Described variable={v} /></td>
      <td className="py-1.5">{edit && <Switch aria-label={`Use ${v.name} in analyses`} checked={!edit.excluded} onCheckedChange={(on) => setVariable(v.name, { excluded: on ? undefined : true })} />}</td>
    </tr>
  );
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Variables">
      <table className="w-full min-w-[82rem] text-left">
        <colgroup>{["12%", "18%", "11%", "10%", "9.500%", "8%", "10%", "17%", "4.500%"].map((width, i) => <col key={i} style={{ width }} />)}</colgroup>
        <thead className="border-b-2 border-ink text-sm text-muted">
          <tr>{["Variable", "Label", "Scale", "Role", "Missing codes", "Missing", "Distribution", "Summary", "Use"].map((h) => <th key={h} scope="col" className={cn("py-2 pr-3 font-medium", ["Label", "Scale", "Role", "Missing codes"].includes(h) && "pl-2")}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {variables.map((v) => row(cleaned.variables.find((c) => c.name === v.name)!, v))}
          {made.map((v) => row(v))}
        </tbody>
      </table>
    </div>
  );
}
