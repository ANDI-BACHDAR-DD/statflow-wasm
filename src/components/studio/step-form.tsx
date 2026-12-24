"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import type { Column } from "@/lib/engine/compile";
import { OPERATORS, recipeStep, type RecipeStep, type StepDraft, type StepType } from "@/lib/recipe";

export const STEP_TEXT: Record<StepType, { name: string; about: string }> = {
  DROP_MISSING: { name: "Leave out missing rows", about: "Keeps only rows with a value in every variable you choose." },
  IMPUTE: { name: "Fill in missing values", about: "Keeps the rows. The variable will look less spread out than it is." },
  WINSORIZE: { name: "Limit extreme values", about: "Moves values outside two percentiles to the nearest limit." },
  LOG1P: { name: "Take the log", about: "Adds log(1 + x) as a new variable. Useful when a few values are very high." },
  REVERSE_SCORE: { name: "Reverse scores", about: "For survey items worded the other way round." },
  COMPUTE_SCALE: { name: "Make a scale", about: "Adds the mean or the sum of several items as a new variable." },
  FILTER_ROWS: { name: "Keep certain rows", about: "Keeps rows that meet a condition. Rows without a value are left out." },
};
const OPERATOR_TEXT: Record<(typeof OPERATORS)[number], string> = { "=": "is", "<>": "is not", "<": "is below", "<=": "is at most", ">": "is above", ">=": "is at least" };
const label = "block text-sm font-medium";

/** The fields of one step. `columns` are the variables that exist at its place in the recipe. */
export function StepForm({ columns, step, onSave, onCancel }: { columns: Column[]; step?: RecipeStep; onSave: (draft: StepDraft) => void; onCancel: () => void }) {
  const id = useId();
  const [type, setType] = useState<StepType>(step?.type ?? "DROP_MISSING");
  const [chosen, setChosen] = useState<string[]>(step && "columns" in step ? step.columns : []);
  const [search, setSearch] = useState("");
  const [text, setText] = useState<Record<string, string>>(() => ({
    method: step && "method" in step ? step.method : "MEDIAN",
    lower: step?.type === "WINSORIZE" ? String(step.lower * 100) : "1", upper: step?.type === "WINSORIZE" ? String(step.upper * 100) : "99",
    min: step?.type === "REVERSE_SCORE" ? String(step.min) : "1", max: step?.type === "REVERSE_SCORE" ? String(step.max) : "5",
    into: step?.type === "COMPUTE_SCALE" ? step.into : "", atLeast: step?.type === "COMPUTE_SCALE" && step.atLeast ? String(step.atLeast) : "",
    column: step?.type === "FILTER_ROWS" ? step.column : (columns[0]?.name ?? ""), operator: step?.type === "FILTER_ROWS" ? step.operator : "=", value: step?.type === "FILTER_ROWS" ? String(step.value) : "",
  }));
  const [error, setError] = useState<string>();
  const field = (key: string) => ({ id: `${id}-${key}`, value: text[key] ?? "", onChange: (e: { target: { value: string } }) => setText((t) => ({ ...t, [key]: e.target.value })) });

  const numbersOnly = type !== "DROP_MISSING";
  const possible = columns.filter((c) => !numbersOnly || c.type !== "VARCHAR");
  const visible = possible.filter((c) => `${c.name} ${c.label}`.toLowerCase().includes(search.toLowerCase()));
  const filtered = columns.find((c) => c.name === text.column);

  function submit() {
    const picked = columns.map((c) => c.name).filter((n) => chosen.includes(n) && possible.some((p) => p.name === n));
    if (type !== "FILTER_ROWS" && !picked.length) return setError("Choose at least one variable.");
    const number = (key: string) => (text[key]?.trim() ? Number(text[key].replace("−", "-")) : NaN);
    const numeric = filtered && filtered.type !== "VARCHAR";
    const draft = {
      DROP_MISSING: () => ({ type, columns: picked }), LOG1P: () => ({ type, columns: picked }),
      IMPUTE: () => ({ type, columns: picked, method: text.method === "MEAN" ? "MEAN" : "MEDIAN" }),
      WINSORIZE: () => ({ type, columns: picked, lower: number("lower") / 100, upper: number("upper") / 100 }),
      REVERSE_SCORE: () => ({ type, columns: picked, min: number("min"), max: number("max") }),
      COMPUTE_SCALE: () => ({ type, columns: picked, method: text.method === "SUM" ? "SUM" : "MEAN", into: text.into!.trim(), ...(text.method !== "SUM" && text.atLeast?.trim() && { atLeast: Math.min(number("atLeast"), picked.length) }) }),
      FILTER_ROWS: () => ({ type, column: text.column, operator: text.operator, value: numeric ? number("value") : text.value!.trim() }),
    }[type]();
    if (type === "COMPUTE_SCALE" && picked.length < 2) return setError("A scale needs at least two items.");
    if (type === "COMPUTE_SCALE" && !text.into!.trim()) return setError("Give the new variable a name.");
    if (type === "FILTER_ROWS" && numeric && !Number.isFinite(number("value"))) return setError(`${text.column} holds numbers. Enter a number to compare it with.`);
    const parsed = recipeStep.safeParse({ ...draft, id: "new", enabled: true });
    if (!parsed.success) return setError(type === "WINSORIZE" ? "Enter a lower limit below 50 and an upper one above it, up to 100." : "Check the numbers in this step.");
    onSave(draft as StepDraft);
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4 rounded border border-ink p-4">
      <div className="space-y-1.5">
        <label htmlFor={`${id}-type`} className={label}>What should happen?</label>
        <Select id={`${id}-type`} value={type} onChange={(e) => { setType(e.target.value as StepType); setError(undefined); }}>
          {Object.entries(STEP_TEXT).map(([key, { name }]) => <option key={key} value={key}>{name}</option>)}
        </Select>
        <p className="text-sm text-muted">{STEP_TEXT[type].about}</p>
      </div>

      {type === "FILTER_ROWS" ? (
        <div className="space-y-3">
          <div className="space-y-1.5"><label htmlFor={`${id}-column`} className={label}>Variable</label><Select {...field("column")}>{columns.map((c) => <option key={c.name}>{c.name}</option>)}</Select></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><label htmlFor={`${id}-operator`} className={label}>Condition</label><Select {...field("operator")}>{OPERATORS.map((o) => <option key={o} value={o}>{OPERATOR_TEXT[o]}</option>)}</Select></div>
            <div className="space-y-1.5"><label htmlFor={`${id}-value`} className={label}>Value</label><Input {...field("value")} maxLength={200} autoComplete="off" /></div>
          </div>
        </div>
      ) : (
        <fieldset>
          <legend className={label}>Variables{chosen.length > 0 && `, ${chosen.length} chosen`}</legend>
          {possible.length > 8 && <Input aria-label="Search variables" placeholder="Search" className="mt-1.5 h-9 text-sm" value={search} onChange={(e) => setSearch(e.target.value)} />}
          <div className="mt-1.5 max-h-56 overflow-y-auto rounded border border-[#8b8094]">
            {visible.map((c) => (
              <label key={c.name} title={c.label} className="flex items-center gap-2.5 px-3 py-1.5 hover:bg-ground">
                <input type="checkbox" className="size-4 accent-brand" checked={chosen.includes(c.name)} onChange={(e) => setChosen((now) => (e.target.checked ? [...now, c.name] : now.filter((n) => n !== c.name)))} />
                <span className="truncate">{c.name}</span>
              </label>
            ))}
            {!visible.length && <p className="px-3 py-2 text-sm text-muted">{possible.length ? "No variable matches." : "No variable holds numbers."}</p>}
          </div>
        </fieldset>
      )}

      {(type === "IMPUTE" || type === "COMPUTE_SCALE") && (
        <div className="space-y-1.5">
          <label htmlFor={`${id}-method`} className={label}>{type === "IMPUTE" ? "Fill in" : "Combine as"}</label>
          <Select {...field("method")} value={type === "IMPUTE" ? (text.method === "MEAN" ? "MEAN" : "MEDIAN") : text.method === "SUM" ? "SUM" : "MEAN"}>
            {type === "IMPUTE" ? <><option value="MEDIAN">The median</option><option value="MEAN">The mean</option></> : <><option value="MEAN">Mean</option><option value="SUM">Sum</option></>}
          </Select>
        </div>
      )}
      {type === "WINSORIZE" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><label htmlFor={`${id}-lower`} className={label}>Lower percentile</label><Input {...field("lower")} inputMode="decimal" /></div>
          <div className="space-y-1.5"><label htmlFor={`${id}-upper`} className={label}>Upper percentile</label><Input {...field("upper")} inputMode="decimal" /></div>
        </div>
      )}
      {type === "REVERSE_SCORE" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><label htmlFor={`${id}-min`} className={label}>Lowest score</label><Input {...field("min")} inputMode="decimal" /></div>
          <div className="space-y-1.5"><label htmlFor={`${id}-max`} className={label}>Highest score</label><Input {...field("max")} inputMode="decimal" /></div>
        </div>
      )}
      {type === "COMPUTE_SCALE" && (
        <>
          <div className="space-y-1.5"><label htmlFor={`${id}-into`} className={label}>Name of the new variable</label><Input {...field("into")} maxLength={100} placeholder="trust_mean" autoComplete="off" /></div>
          {text.method !== "SUM" && <div className="space-y-1.5"><label htmlFor={`${id}-atLeast`} className={label}>Items a row must have (all, if empty)</label><Input {...field("atLeast")} inputMode="numeric" /></div>}
        </>
      )}

      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <div className="flex gap-2"><Button type="submit" size="sm">{step ? "Change step" : "Add step"}</Button><Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel</Button></div>
    </form>
  );
}

