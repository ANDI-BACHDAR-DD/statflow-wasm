"use client";

import { Check, CircleCheck, Info, LoaderCircle, ShieldAlert, TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import { Markup, Stat } from "@/components/markup";
import { Button } from "@/components/ui/button";
import { Publication, type Ai } from "@/components/workspace/publication";
import { Evidence, ResultTables } from "@/components/workspace/run";
import { report, TESTS, type Advice } from "@/lib/analysis/report";
import { switchTest, type Result, type Second } from "@/lib/analysis/store";
import { toRun } from "@/lib/publish/run";
import type { Kind } from "@/lib/stats/tests/types";
import { cn } from "@/lib/utils";
import { SaveResult } from "./save-result";

const TONE: Record<Advice["status"], { icon: typeof Check; className: string }> = {
  OK: { icon: CircleCheck, className: "border-ok bg-ok-soft" },
  BETTER: { icon: Info, className: "border-brand bg-brand-soft" },
  UNSAFE: { icon: ShieldAlert, className: "border-danger bg-danger-soft" },
};

/** The assumption guard: whether the test that is shown may be used, and a button to the one that may. */
function Guard({ kind, advice, test, choices }: { kind: Kind; advice: Advice; test: keyof typeof TESTS; choices: (keyof typeof TESTS)[] }) {
  const { icon: Icon, className } = TONE[advice.status];
  return (
    <section aria-label="Assumption guard" className="mt-5">
      <div aria-live="polite" className={cn("flex flex-wrap items-center gap-x-8 gap-y-3 rounded border-l-4 px-4 py-4", className)}>
        <div className="flex min-w-64 flex-1 gap-3">
          <Icon className="mt-0.5 size-6 shrink-0" aria-hidden />
          <div><p className="text-lg font-semibold"><Markup>{advice.title}</Markup></p><p className="mt-0.5"><Markup>{advice.text}</Markup></p></div>
        </div>
        {advice.use && <Button onClick={() => switchTest(kind, advice.use!)}><span>Switch to <Markup>{TESTS[advice.use]}</Markup></span></Button>}
      </div>
      <div role="group" aria-label="Test shown" className="mt-3 flex flex-wrap gap-2">
        {choices.map((name) => <Button key={name} variant="outline" size="sm" aria-pressed={name === test} className={cn("font-medium", name === test && "border-brand bg-brand-soft")} onClick={() => switchTest(kind, name)}><span><Markup>{TESTS[name]}</Markup></span></Button>)}
      </div>
    </section>
  );
}

/** Whether Python came to the same numbers. */
function Confirmation({ second }: { second: Second }) {
  const [Icon, tone, text] = ((): [typeof Check, string, string] => {
    switch (second.at) {
      case "waiting": return [LoaderCircle, "text-muted", "Calculated in TypeScript. Python is repeating it to confirm."];
      case "agrees": return [Check, "text-ok", `Confirmed: ${second.versions} in Python found the same ${second.compared} numbers.`];
      case "differs": return [TriangleAlert, "text-danger", `${second.versions} came to other values for ${second.different.length} of the numbers. The ones from Python are shown.`];
      case "unavailable": return [Info, "text-muted", "Calculated in TypeScript. Python is not available in this browser, so there is no second calculation."];
    }
  })();
  return <p role="status" className={cn("mt-2 flex items-start gap-2 text-sm font-medium", tone)}><Icon className={cn("mt-0.5 size-4 shrink-0", second.at === "waiting" && "animate-spin")} aria-hidden />{text}</p>;
}

export function ResultView({ kind, result, stale, ai, onRun }: { kind: Kind; result: Result; stale: boolean; ai: Ai; onRun: () => void }) {
  const r = useMemo(() => report(result.prepared, result.values, result.computed.extras, result.test), [result]);
  const { second } = result;
  const run = useMemo(() => toRun({ ...result, confirmed: second.at === "agrees" ? { by: second.versions, numbers: second.compared } : undefined }, result.origin, r), [result, second, r]);
  return (
    <article aria-labelledby="result" className="min-w-0">
      {stale && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded bg-warn-soft px-4 py-3">
          <p>The data or your choices changed since this result.</p>
          <Button variant="outline" size="sm" onClick={onRun}>Run it again</Button>
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <h2 id="result" className="min-w-0 flex-1 basis-80 text-2xl font-bold tracking-tight wrap-anywhere"><Markup>{r.title}</Markup></h2>
        <SaveResult kind={kind} result={result} run={run} stale={stale} />
      </div>
      <Confirmation second={result.second} />
      {r.advice && r.test && <Guard kind={kind} advice={r.advice} test={r.test} choices={r.choices} />}
      <p className="mt-6 max-w-3xl text-xl leading-relaxed wrap-anywhere"><Stat>{r.headline}</Stat></p>
      {r.notes.length > 0 && <ul className="mt-3 max-w-3xl space-y-1 text-muted">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <Evidence figure={r.figure} note={r.figureNote} more={r.more} checks={r.checks} name={r.title.replaceAll("*", "")} />
      <ResultTables tables={r.tables} />
      <Publication run={run} ai={ai} />
    </article>
  );
}
