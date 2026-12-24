"use client";

import { LoaderCircle } from "lucide-react";
import { useId } from "react";
import { VariableChecklist } from "@/components/studio/variable-checklist";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { accepted, eligible, missing, type Active, type Analysis, type Answers, type Field } from "@/lib/analysis/define";

const EFFECT_HINTS = ["Cohen’s d: .20 is small, .50 medium and .80 large.", "Cohen’s d of the differences: .20 is small, .50 medium and .80 large.", "Cohen’s f: .10 is small, .25 medium and .40 large."];

/** The planner asks for other things depending on the design. */
function adapt(analysis: Analysis, field: Field, answers: Answers): Field | undefined {
  if (analysis.kind !== "power") return field;
  if (field.key === "k" && answers.design !== "2") return undefined;
  if (field.key === "n") return { ...field, label: answers.design === "1" ? "Cases you can get" : "Cases you can get in each group" };
  if (field.key === "effect") return { ...field, hint: `The smallest effect worth finding. ${EFFECT_HINTS[Number(answers.design)]}` };
  return field;
}

/** The questions of one analysis. A picker offers only variables whose scale allows the test. */
export function AnalysisForm({ analysis, answers, variables, busy, onChange, onRun }: { analysis: Analysis; answers: Answers; variables: Active[]; busy: boolean; onChange: (answers: Answers) => void; onRun: () => void }) {
  const id = useId();
  const problem = missing(analysis, answers);
  const set = (key: string, value: Answers[string]) => onChange({ ...answers, [key]: value });
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (!problem) onRun(); }}>
      {analysis.fields.map((original) => {
        const f = adapt(analysis, original, answers);
        if (!f) return null;
        const own = `${id}-${f.key}`;
        const value = answers[f.key];
        const hint = f.hint && <p id={`${own}-hint`} className="text-sm text-muted">{f.hint}</p>;
        const described = f.hint ? { "aria-describedby": `${own}-hint` } : {};
        if (f.type === "many") {
          const items = eligible(variables, f.need);
          const chosen = (value as string[] | undefined) ?? [];
          const constructs = analysis.kind === "reliability" ? [...new Set(items.flatMap((v) => (v.construct ? [v.construct] : [])))] : [];
          return (
            <div key={f.key} className="space-y-1.5">
              {constructs.length > 1 && (
                <div role="group" aria-label="Scales in the codebook" className="mb-2 flex flex-wrap gap-2">
                  {constructs.map((c) => { const names = items.filter((v) => v.construct === c).map((v) => v.name); const on = names.length === chosen.length && names.every((n) => chosen.includes(n)); return <Button key={c} type="button" variant="outline" size="sm" aria-pressed={on} className={on ? "border-brand bg-brand-soft" : ""} onClick={() => set(f.key, names)}>{c}</Button>; })}
                </div>
              )}
              <VariableChecklist legend={f.label} items={items} chosen={chosen} onChange={(names) => set(f.key, names)} empty={`Nothing to choose. This takes ${accepted(f.need)}.`} {...(f.hint && { describedBy: `${own}-hint` })} />
              {hint}
            </div>
          );
        }
        return (
          <div key={f.key} className="space-y-1.5">
            <label htmlFor={own} className="block text-sm font-medium">{f.label}{"optional" in f && f.optional && <span className="font-normal text-muted"> (optional)</span>}</label>
            {f.type === "one" && (
              <Select id={own} {...described} value={(value as string | undefined) ?? ""} onChange={(e) => set(f.key, e.target.value || undefined)}>
                <option value="">{f.optional ? "None" : "Choose a variable"}</option>
                {eligible(variables, f.need).map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
              </Select>
            )}
            {f.type === "one" && !eligible(variables, f.need).length && <p className="text-sm text-muted">Nothing to choose. This takes {accepted(f.need)}.</p>}
            {f.type === "choice" && <Select id={own} {...described} value={value as string} onChange={(e) => set(f.key, e.target.value)}>{f.options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</Select>}
            {f.type === "number" && <Input id={own} {...described} type="number" inputMode={f.whole ? "numeric" : "decimal"} min={f.min} max={f.max} step="any" value={(value as number | undefined) ?? ""} onChange={(e) => set(f.key, e.target.value === "" ? undefined : e.target.valueAsNumber)} />}
            {hint}
          </div>
        );
      })}
      {problem && <p role="status" className="text-sm font-medium text-warn">{problem}</p>}
      {analysis.kind !== "power" && <Button type="submit" className="w-full" disabled={Boolean(problem) || busy}>{busy && <LoaderCircle className="animate-spin" aria-hidden />}{busy ? "Calculating" : "Run analysis"}</Button>}
    </form>
  );
}
