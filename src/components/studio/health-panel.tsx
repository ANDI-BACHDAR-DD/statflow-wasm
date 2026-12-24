"use client";

import { Check } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { Column } from "@/lib/engine/compile";
import { LIMITS, type Finding, type Fix } from "@/lib/engine/health";
import type { Cleaned } from "@/lib/engine/run";
import { addStep, setVariable } from "@/lib/engine/store";
import { cn } from "@/lib/utils";
import { newStep } from "./recipe-panel";

const KIND: Record<Finding["kind"], { name: string; tone: string }> = {
  LEAKAGE: { name: "Leaks the outcome", tone: "bg-danger-soft text-danger" }, CODE: { name: "Possible code", tone: "bg-danger-soft text-danger" }, CONSTANT: { name: "No variation", tone: "bg-warn-soft text-warn" },
  MISSING: { name: "Missing values", tone: "bg-warn-soft text-warn" }, SKEW: { name: "Skewed", tone: "bg-warn-soft text-warn" }, DUPLICATE: { name: "Repeated", tone: "bg-warn-soft text-warn" },
};

/** The problems found in the cleaned data, each with the ways to deal with it. Fixing one runs the check again. */
export function HealthPanel({ variables, cleaned, busy }: { variables: Column[]; cleaned: Cleaned; busy: boolean }) {
  const id = useId();
  const outcome = variables.find((v) => v.role === "OUTCOME");
  function apply(fix: Fix) {
    if ("step" in fix) addStep(newStep(fix.step));
    else if ("exclude" in fix) setVariable(fix.exclude, { excluded: true });
    else setVariable(fix.code.column, { missingCodes: [...(variables.find((v) => v.name === fix.code.column)?.missingCodes ?? []), fix.code.value] });
  }
  function choose(name: string) {
    if (outcome) setVariable(outcome.name, { role: undefined });
    if (name) setVariable(name, { role: "OUTCOME" });
  }
  const { findings } = cleaned;
  return (
    <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[1fr_19rem]">
      <section aria-labelledby="findings" aria-busy={busy}>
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
