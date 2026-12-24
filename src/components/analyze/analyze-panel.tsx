"use client";

import { useEffect, useId } from "react";
import { FormMessage } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import type { Ai } from "@/components/workspace/publication";
import { ANALYSES, findAnalysis, missing, stillValid, type Answers } from "@/lib/analysis/define";
import { answersOf, choose, enter, run, setAnswers, useAnalysis } from "@/lib/analysis/store";
import type { Cleaned } from "@/lib/engine/run";
import type { Kind } from "@/lib/stats/tests/types";
import { AnalysisForm } from "./analysis-form";
import { ResultView } from "./result";

const same = (a: Answers, b: Answers) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]));

/** Choose a question, choose the variables, and read the answer. All of it is calculated in this browser. */
export function AnalyzePanel({ workspaceId, cleaned, version, ai }: { workspaceId: string; cleaned: Cleaned; version: number; ai: Ai }) {
  const id = useId();
  const state = useAnalysis();
  useEffect(() => enter(workspaceId), [workspaceId]);

  const { kind } = state;
  const analysis = findAnalysis(kind);
  const { variables } = cleaned;
  const answers = stillValid(analysis, answersOf(state, kind, variables), variables);
  const result = state.workspace === workspaceId ? state.results[kind] : undefined;
  const start = () => void run(kind, variables, answers);

  // The planner needs no data, so it answers while you type.
  const plan = kind === "power" && state.workspace === workspaceId && !missing(analysis, answers) ? JSON.stringify(answers) : undefined;
  useEffect(() => {
    if (!plan) return;
    const timer = setTimeout(() => void run("power", [], JSON.parse(plan) as Answers), 250);
    return () => clearTimeout(timer);
  }, [plan]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-10 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <section aria-label="Question" className="space-y-5">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-kind`} className="block font-semibold">Analysis</label>
          <Select id={`${id}-kind`} value={kind} onChange={(e) => choose(e.target.value as Kind)}>
            {ANALYSES.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((a) => <option key={a.kind} value={a.kind}>{a.name}</option>)}</optgroup>)}
          </Select>
          <p className="text-muted">{analysis.question}</p>
        </div>
        <AnalysisForm key={kind} analysis={analysis} answers={answers} variables={variables} busy={state.busy} onChange={(next) => setAnswers(kind, next)} onRun={start} />
        <FormMessage>{state.problem}</FormMessage>
      </section>
      {result ? <ResultView ai={ai} kind={kind} result={result} stale={kind !== "power" && (result.version !== version || !same(result.answers, answers))} onRun={start} /> : (
        <div className="max-w-xl text-muted">
          <h2 className="text-2xl font-bold tracking-tight text-ink">No result yet</h2>
          <p className="mt-2">Choose the variables and run the analysis. Before you see a result, StatFlow checks whether the test suits your data, and offers another one if it does not.</p>
          <p className="mt-2">Only variables whose measurement scale allows the test can be chosen. You can change a scale in the Variable view.</p>
        </div>
      )}
    </div>
  );
}
