import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { CheckMark } from "@/components/check-mark";
import { FigureFrame } from "@/components/figures/figure-frame";
import { Markup, Stat } from "@/components/markup";
import type { AssumptionCheck, Figure, ResultTable, Run } from "@/lib/stats/types";
import { cn } from "@/lib/utils";
import { Publication, type Ai } from "./publication";

/** A table as APA sets it: rules above and below, none between the columns. */
const ApaTable = ({ table }: { table: ResultTable }) => (
  <div>
    <p className="mb-2 font-semibold"><Markup>{table.title}</Markup></p>
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={table.title.replaceAll("*", "")}>
      <table className="stat w-full border-y-2 border-ink">
        <thead><tr className="border-b border-ink">{table.columns.map((c, i) => <th key={i} scope="col" className={cn("px-3 py-1.5 font-medium whitespace-nowrap", i ? "text-right" : "pl-0 text-left")}><Markup>{c}</Markup></th>)}</tr></thead>
        <tbody>{table.rows.map((row, k) => <tr key={k}>{row.map((cell, i) => (i ? <td key={i} className="px-3 py-1 text-right whitespace-nowrap"><Markup>{cell}</Markup></td> : <th key={i} scope="row" className="min-w-36 py-1 pr-3 text-left font-normal"><Markup>{cell}</Markup></th>))}</tr>)}</tbody>
      </table>
    </div>
    {table.note && <p className="stat mt-2 text-muted"><i>Note.</i> <Markup>{table.note}</Markup></p>}
  </div>
);

export const ResultTables = ({ tables }: { tables: ResultTable[] }) => <div className="mt-10 space-y-9">{tables.map((t) => <ApaTable key={t.title} table={t} />)}</div>;

/** The figure, and beside it whether the test may be used at all. Figures that check an assumption come after them. */
export const Evidence = ({ figure, note, more = [], checks, name }: { figure?: Figure | undefined; note?: string | undefined; more?: Figure[] | undefined; checks: AssumptionCheck[]; name: string }) => (
  <>
    <div className={cn("mt-6 grid gap-x-12 gap-y-8", figure && "lg:grid-cols-[1.35fr_1fr]")}>
      {figure && <FigureFrame figure={figure} note={note} name={name} />}
      <section aria-label="Assumptions" className={cn(!figure && "max-w-3xl")}>
        <h3 className="text-lg font-bold">Assumptions</h3>
        <ul className="mt-3 divide-y border-y">
          {checks.map((c) => (
            <li key={c.label} className="break-inside-avoid py-3">
              <div className="flex items-start justify-between gap-3"><span className="font-medium wrap-anywhere">{c.label}</span><CheckMark status={c.status} /></div>
              <p className="wrap-anywhere"><Stat>{c.result}</Stat></p>
              <p className="mt-0.5 text-sm text-muted"><Markup>{c.meaning}</Markup></p>
            </li>
          ))}
        </ul>
      </section>
    </div>
    {more.length > 0 && (
      <section aria-label="Diagnostic plots" className="mt-9">
        <h3 className="mb-4 text-lg font-bold">Diagnostic {more.length === 1 ? "plot" : "plots"}</h3>
        <div className="max-w-2xl space-y-8">{more.map((f, i) => <FigureFrame key={i} figure={f} name={`${name} ${f.kind}`} />)}</div>
      </section>
    )}
  </>
);

type Confirmed = { by: string; numbers: number };
const confirmedBy = (run: Run): Confirmed | undefined => { const c = run.parameters.confirmed as Confirmed | undefined; return typeof c?.by === "string" ? c : undefined; };

/** A saved result, in the order a reviewer reads it: may this test be used, what did it find, and how to write it up. */
export function RunView({ run, ai, actions, showText = false }: { run: Run & { id: string }; ai: Ai; actions?: ReactNode; /** On a report the paragraph is part of the text, and not a tab. */ showText?: boolean }) {
  const { figure, more, tables, notes } = run.statisticalResults;
  const confirmed = confirmedBy(run);
  return (
    <article aria-labelledby={`run-${run.id}`} className="py-10 first:pt-2">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <h2 id={`run-${run.id}`} className="max-w-3xl min-w-0 flex-1 basis-60 text-2xl font-bold tracking-tight wrap-anywhere">{run.title}</h2>
        {actions}
      </div>
      {confirmed && <p className="mt-2 flex items-start gap-2 text-sm font-medium text-ok"><Check className="mt-0.5 size-4 shrink-0" aria-hidden />Calculated twice: {confirmed.by} in Python found the same {confirmed.numbers} numbers.</p>}
      {showText && <p className="mt-5 max-w-3xl text-[1.08rem] leading-relaxed wrap-anywhere"><Stat>{run.apaNarrativeEn}</Stat></p>}
      {notes && notes.length > 0 && <ul className="mt-3 max-w-3xl space-y-1 text-muted">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <Evidence figure={figure} more={more} checks={run.assumptionChecks} name={run.title} />
      <ResultTables tables={tables} />
      <Publication run={run} ai={ai} />
    </article>
  );
}
