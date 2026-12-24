"use client";

import { Check, Undo2 } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { Column } from "@/lib/engine/compile";
import { LIMITS, type Finding, type Fix } from "@/lib/engine/health";
import type { Cleaned } from "@/lib/engine/run";
import { restore, setRecipe, setVariable, useStudio } from "@/lib/engine/store";
import { describeStep, type RecipeStep, type StepDraft } from "@/lib/recipe";
import { cn } from "@/lib/utils";
import { newStep } from "./recipe-panel";

const KIND: Record<Finding["kind"], { name: string; tone: string }> = {
  LEAKAGE: { name: "Leaks the outcome", tone: "bg-danger-soft text-danger" }, CODE: { name: "Possible code", tone: "bg-danger-soft text-danger" }, CONSTANT: { name: "No variation", tone: "bg-warn-soft text-warn" },
  MISSING: { name: "Missing values", tone: "bg-warn-soft text-warn" }, SKEW: { name: "Skewed", tone: "bg-warn-soft text-warn" }, DUPLICATE: { name: "Repeated", tone: "bg-warn-soft text-warn" },
};

/** What was just done, and the state before it. The message goes away by itself when something else is changed. */
type Done = { text: string; step?: string; before: { recipe: RecipeStep[]; variables: Column[] } };
const content = ({ id: _id, enabled: _enabled, ...step }: RecipeStep) => JSON.stringify(Object.entries(step).sort(([a], [b]) => a.localeCompare(b)));

/** The same step may be in the recipe already, switched off. Then it is switched on again, and not added a second time. */
export function withStep(recipe: RecipeStep[], draft: StepDraft): { recipe: RecipeStep[]; id: string } {
  const step = newStep(draft);
  const same = recipe.find((s) => !s.enabled && content(s) === content(step));
  return same ? { recipe: recipe.map((s) => (s === same ? { ...s, enabled: true } : s)), id: same.id } : { recipe: [...recipe, step], id: step.id };
}

/** The problems found in the cleaned data, each with the ways to deal with it. Fixing one runs the check again. */
export function HealthPanel({ variables, cleaned, busy }: { variables: Column[]; cleaned: Cleaned; busy: boolean }) {
  const id = useId();
  const outcome = variables.find((v) => v.role === "OUTCOME");
  const recipe = useStudio((s) => s.recipe);
  const [done, setDone] = useState<Done>();
  function apply(fix: Fix) {
    const before = { recipe, variables };
    if ("step" in fix) {
      const next = withStep(recipe, fix.step);
      setRecipe(next.recipe);
      setDone({ text: describeStep(fix.step), step: next.id, before });
    } else if ("exclude" in fix) {
      setVariable(fix.exclude, { excluded: true });
      setDone({ text: `${fix.exclude} is left out of analyses`, before });
    } else {
      const { column, value } = fix.code;
      setVariable(column, { missingCodes: [...(variables.find((v) => v.name === column)?.missingCodes ?? []), value] });
      setDone({ text: `${String(value).replace("-", "−")} in ${column} now counts as missing`, before });
    }
  }
  // Only the newest change can be undone here. If the step is gone, or switched off elsewhere, there is nothing to undo.
  const report = done?.step ? cleaned.steps.find((s) => s.step.id === done.step) : undefined;
  const shown = done && (!done.step || recipe.some((s) => s.id === done.step && s.enabled)) ? done : undefined;
  function choose(name: string) {
    setDone(undefined);
    if (outcome) setVariable(outcome.name, { role: undefined });
    if (name) setVariable(name, { role: "OUTCOME" });
  }
  const { findings } = cleaned;
  return (
    <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[1fr_19rem]">
      <section aria-labelledby="findings" aria-busy={busy}>
        <div aria-live="polite">
          {shown && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded bg-ok-soft px-4 py-3 text-ok">
              <p className="flex min-w-0 items-start gap-2 wrap-anywhere"><Check className="mt-0.5 size-5 shrink-0" aria-hidden /><span>{shown.text}{shown.step && `. ${busy ? "Running the steps" : (report?.problem ?? report?.effect ?? "")}`}</span></p>
              <Button variant="outline" size="sm" className="text-ink" disabled={busy} onClick={() => { restore(shown.before); setDone(undefined); }}><Undo2 aria-hidden />Undo</Button>
            </div>
          )}
        </div>
        <h2 id="findings" className="text-2xl font-bold tracking-tight">{findings.length ? `${findings.length} ${findings.length === 1 ? "thing" : "things"} to look at` : "Nothing stands out"}</h2>
        {!findings.length && <p className="mt-2 flex items-center gap-2"><Check className="size-5 text-ok" aria-hidden />None of the checks found a problem in the cleaned data.</p>}
        {findings.length > 0 && (
          <ul className="mt-5 divide-y border-y">
            {findings.map((f) => (
              <li key={f.id} className="grid gap-x-6 gap-y-2 py-5 sm:grid-cols-[9.500rem_1fr]">
                <div><span className={cn("inline-block rounded-sm px-2 py-0.5 text-sm font-semibold", KIND[f.kind].tone)}>{KIND[f.kind].name}</span></div>
                <div>
                  <h3 className="text-lg font-semibold">{f.title}</h3>
                  <p className="mt-1 max-w-2xl text-muted">{f.detail}</p>
                  <div className="mt-3 flex flex-wrap gap-2">{f.fixes.map((fix) => <Button key={fix.label} variant="outline" size="sm" disabled={busy} onClick={() => apply(fix)}>{fix.label}</Button>)}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <aside className="space-y-6">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-outcome`} className="block font-semibold">Outcome</label>
          <Select id={`${id}-outcome`} value={outcome?.name ?? ""} onChange={(e) => choose(e.target.value)}>
            <option value="">Not chosen</option>
            {variables.filter((v) => v.role !== "ID").map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
          </Select>
          <p className="text-sm text-muted">{outcome ? "What you want to explain. Variables that give it away are listed first." : "Choose what you want to explain, and the check also looks for variables that give it away."}</p>
        </div>
        <div>
          <h3 className="font-semibold">What is checked</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Correlation with the outcome above {LIMITS.correlation.toFixed(2).slice(1)}, and between any other two variables</li>
            <li>Numbers like 999 far from all others</li>
            <li>Variables with one value, or none</li>
            <li>More than {LIMITS.missing * 100}% missing</li>
            <li>Skewness beyond ±{LIMITS.skew}</li>
          </ul>
          <p className="mt-2 text-sm text-muted">Identifiers, and variables you switched off, are not checked.</p>
        </div>
      </aside>
    </div>
  );
}
