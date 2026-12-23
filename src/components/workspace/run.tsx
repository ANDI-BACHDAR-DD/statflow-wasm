import { CheckMark } from "@/components/check-mark";
import { FIGURE_NOTES, ResultFigure } from "@/components/figures/result-figure";
import { Markup, Stat } from "@/components/markup";
import type { ResultTable, Run } from "@/lib/stats/types";
import { cn } from "@/lib/utils";
import { Publication } from "./publication";

/** A table as APA sets it: rules above and below, none between the columns. */
const ApaTable = ({ table }: { table: ResultTable }) => (
  <div>
    <p className="mb-2 font-semibold"><Markup>{table.title}</Markup></p>
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={table.title}>
      <table className="stat w-full border-y-2 border-ink">
        <thead><tr className="border-b border-ink">{table.columns.map((c, i) => <th key={i} scope="col" className={cn("px-3 py-1.5 font-medium whitespace-nowrap", i ? "text-right" : "pl-0 text-left")}><Markup>{c}</Markup></th>)}</tr></thead>
        <tbody>{table.rows.map((row, k) => <tr key={k}>{row.map((cell, i) => (i ? <td key={i} className="px-3 py-1 text-right whitespace-nowrap"><Markup>{cell}</Markup></td> : <th key={i} scope="row" className="min-w-36 py-1 pr-3 text-left font-normal"><Markup>{cell}</Markup></th>))}</tr>)}</tbody>
      </table>
    </div>
    {table.note && <p className="stat mt-2 text-muted"><i>Note.</i> <Markup>{table.note}</Markup></p>}
  </div>
);

/** A saved result, in the order a reviewer reads it: may this test be used, what did it find, and how to write it up. */
export const RunView = ({ run }: { run: Run & { id: string } }) => (
  <article aria-labelledby={`run-${run.id}`} className="py-10 first:pt-2">
    <h2 id={`run-${run.id}`} className="text-2xl font-bold tracking-tight">{run.title}</h2>
    <div className="mt-6 grid gap-x-12 gap-y-8 lg:grid-cols-[1.35fr_1fr]">
      <figure>
        <ResultFigure figure={run.statisticalResults.figure} />
        <figcaption className="mt-3 text-sm text-muted">{FIGURE_NOTES[run.statisticalResults.figure.kind]}</figcaption>
      </figure>
      <section aria-label="Assumptions">
        <h3 className="text-lg font-bold">Assumptions</h3>
        <ul className="mt-3 divide-y border-y">
          {run.assumptionChecks.map((c) => (
            <li key={c.label} className="py-3">
              <div className="flex items-start justify-between gap-3"><span className="font-medium">{c.label}</span><CheckMark status={c.status} /></div>
              <p><Stat>{c.result}</Stat></p>
              <p className="mt-0.5 text-sm text-muted">{c.meaning}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
    <div className="mt-10 space-y-9">{run.statisticalResults.tables.map((t) => <ApaTable key={t.title} table={t} />)}</div>
    <div className="mt-10"><Publication en={run.apaNarrativeEn} id={run.apaNarrativeId} latex={run.latexTable} python={run.reproduciblePython} r={run.reproducibleR} /></div>
  </article>
);
