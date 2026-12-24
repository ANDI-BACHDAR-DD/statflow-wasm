"use client";

import { ArrowDown, ArrowUp, Pencil, Plus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { CopyButton } from "@/components/workspace/copy-button";
import { compile, type Column } from "@/lib/engine/compile";
import type { Cleaned } from "@/lib/engine/run";
import { addStep, setRecipe } from "@/lib/engine/store";
import { describeStep, type RecipeStep, type StepDraft } from "@/lib/recipe";
import { cn } from "@/lib/utils";
import { StepForm } from "./step-form";

export const newStep = (draft: StepDraft): RecipeStep => ({ ...draft, id: crypto.randomUUID().slice(0, 12), enabled: true }) as RecipeStep;

/** The steps in the order they run. Every change runs all of them again, on the file as it was read. */
export function RecipePanel({ variables, recipe, cleaned, busy }: { variables: Column[]; recipe: RecipeStep[]; cleaned: Cleaned; busy: boolean }) {
  const [editing, setEditing] = useState<string>();
  const [showSql, setShowSql] = useState(false);
  const move = (i: number, by: number) => {
    const next = [...recipe];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    setRecipe(next);
  };
  return (
    <section aria-labelledby="steps" aria-busy={busy}>
      <h2 id="steps" className="text-xl font-bold">Cleaning steps</h2>
      <p className="mt-1 text-sm text-muted">They run from top to bottom. Your file stays as it is.</p>
      {recipe.length > 0 && (
        <ol className="mt-4 border-t">
          {recipe.map((step, i) => {
            if (editing === step.id) {
              return <li key={step.id} className="border-b py-3"><StepForm step={step} columns={compile(variables, recipe.slice(0, i)).columns} onCancel={() => setEditing(undefined)} onSave={(draft) => { setRecipe(recipe.map((s) => (s.id === step.id ? ({ ...draft, id: s.id, enabled: s.enabled } as RecipeStep) : s))); setEditing(undefined); }} /></li>;
            }
            const report = cleaned.steps.find((s) => s.step.id === step.id);
            const text = describeStep(step);
            return (
              <li key={step.id} className="flex gap-3 border-b py-3">
                <Switch className="mt-0.5" checked={step.enabled} aria-label={`Run step ${i + 1}: ${text}`} onCheckedChange={(enabled) => setRecipe(recipe.map((s) => (s.id === step.id ? { ...s, enabled } : s)))} />
                <div className="min-w-0 flex-1">
                  <p className={cn("wrap-anywhere", !step.enabled && "text-muted")}>{text}</p>
                  {report?.problem && step.enabled ? <p className="mt-1 text-sm font-medium text-danger">Skipped. {report.problem}</p> : <p className="mt-0.5 text-sm text-muted">{!step.enabled ? "Switched off" : (report?.effect ?? "Running")}</p>}
                  <div className="mt-1.5 -ml-2 flex gap-0.5 text-muted">
                    <Button variant="ghost" size="icon" className="size-8" disabled={i === 0} aria-label={`Move step ${i + 1} up`} title="Move up" onClick={() => move(i, -1)}><ArrowUp /></Button>
                    <Button variant="ghost" size="icon" className="size-8" disabled={i === recipe.length - 1} aria-label={`Move step ${i + 1} down`} title="Move down" onClick={() => move(i, 1)}><ArrowDown /></Button>
                    <Button variant="ghost" size="icon" className="size-8" aria-label={`Change step ${i + 1}`} title="Change" onClick={() => setEditing(step.id)}><Pencil /></Button>
                    <Button variant="ghost" size="icon" className="size-8" aria-label={`Remove step ${i + 1}`} title="Remove" onClick={() => setRecipe(recipe.filter((s) => s.id !== step.id))}><X /></Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div className="mt-4">
        {editing === "new"
          ? <StepForm columns={compile(variables, recipe).columns} onCancel={() => setEditing(undefined)} onSave={(draft) => { addStep(newStep(draft)); setEditing(undefined); }} />
          : <Button variant="outline" size="sm" disabled={recipe.length >= 60} onClick={() => setEditing("new")}><Plus />Add a step</Button>}
      </div>
      <div className="mt-6 border-t pt-4">
        <button type="button" aria-expanded={showSql} className="text-sm text-muted underline underline-offset-4 hover:text-ink" onClick={() => setShowSql(!showSql)}>{showSql ? "Hide the SQL" : "Show the SQL behind these steps"}</button>
        {showSql && <div className="relative mt-3"><pre tabIndex={0} aria-label="SQL of the cleaning steps" className="max-h-96 overflow-auto rounded bg-ground p-4 text-xs leading-5">{cleaned.sql}</pre><div className="mt-2"><CopyButton text={cleaned.sql} label="Copy the SQL" /></div></div>}
      </div>
    </section>
  );
}
