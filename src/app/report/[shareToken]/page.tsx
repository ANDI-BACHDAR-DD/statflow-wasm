import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Logo } from "@/components/logo";
import { SiteFooter } from "@/components/site-footer";
import { PrintButton } from "@/components/workspace/print-button";
import { RunView } from "@/components/workspace/run";
import { DATASETS } from "@/lib/datasets";
import { describeStep } from "@/lib/recipe";
import { loadReport } from "@/lib/runs";
import { formatCount } from "@/lib/utils";

export const dynamic = "force-dynamic";
const load = cache(loadReport);

/** Whoever has the link may read the report. Search engines may not list it, and a page it links to does not learn its address. */
export async function generateMetadata({ params }: PageProps<"/report/[shareToken]">): Promise<Metadata> {
  const report = await load((await params).shareToken);
  return { title: report ? `${report.title}, a report by ${report.author}` : "Report not found", robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const SCALES = { NOMINAL: "Nominal", ORDINAL: "Ordinal", CONTINUOUS: "Continuous" } as const;

export default async function ReportPage({ params }: PageProps<"/report/[shareToken]">) {
  const report = await load((await params).shareToken);
  if (!report) notFound();
  const steps = report.recipe.filter((s) => s.enabled);
  const builtIn = DATASETS.find((d) => report.dataset === `${d.slug}.csv` && report.rows === d.rowCount);
  const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(report.updated));
  return (
    <>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8"><Logo /><PrintButton /></header>
      <main className="mx-auto max-w-6xl px-5 pb-16 sm:px-8">
        <div className="border-b pb-8">
          <h1 className="mt-6 max-w-4xl text-4xl font-bold tracking-tight wrap-anywhere">{report.title}</h1>
          {report.description && <p className="mt-3 max-w-3xl text-lg text-muted">{report.description}</p>}
          <p className="mt-5">{report.author}{report.institution && `, ${report.institution}`}</p>
          <p className="text-muted">{day}. Data: {report.dataset}, {formatCount(report.rows)} rows, {report.variables.length} variables.</p>
        </div>
        {report.runs.length > 1 && (
          <nav aria-label="Results" className="pt-8 print:hidden">
            <h2 className="text-lg font-bold">In this report</h2>
            <ol className="mt-2 list-decimal space-y-1 pl-6">{report.runs.map((r) => <li key={r.id}><a href={`#run-${r.id}`} className="underline underline-offset-4">{r.title}</a></li>)}</ol>
          </nav>
        )}
        {report.runs.length ? <div className="divide-y pt-8">{report.runs.map((run) => <RunView key={run.id} run={run} ai="hidden" showText />)}</div> : <p className="py-10 text-lg">The author has not saved a result yet, or has deleted them.</p>}
        <section aria-labelledby="cleaning" className="border-t pt-8">
          <h2 id="cleaning" className="text-2xl font-bold tracking-tight">How the data was cleaned</h2>
          {steps.length ? <ol className="mt-3 max-w-3xl list-decimal space-y-1 pl-6">{steps.map((s) => <li key={s.id} className="wrap-anywhere">{describeStep(s)}</li>)}</ol> : <p className="mt-3">The file was analysed as it is, without a cleaning step.</p>}
          <p className="mt-3 text-muted">These are the steps of the workspace on {day}. A result keeps the numbers it had when it was saved, and its scripts hold the steps it was made with.</p>
        </section>
        <section aria-labelledby="codebook" className="mt-10">
          <h2 id="codebook" className="text-2xl font-bold tracking-tight">Codebook</h2>
          <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Codebook">
            <table className="w-full text-left">
              <thead><tr className="border-b border-ink">{["Variable", "Meaning", "Scale", "Missing"].map((h, i) => <th key={h} scope="col" className={`py-2 pr-4 font-semibold ${i === 3 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
              <tbody>{report.variables.map((v) => <tr key={v.name} className="border-b"><th scope="row" className="py-1.5 pr-4 font-medium wrap-anywhere">{v.name}</th><td className="min-w-40 py-1.5 pr-4">{v.label}</td><td className="py-1.5 pr-4">{SCALES[v.scale]}</td><td className="py-1.5 pr-4 text-right tabular-nums">{formatCount(v.summary.missing)}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
        <p className="mt-10 max-w-3xl text-muted print:hidden">Made with StatFlow, which calculates in the browser of its user. {builtIn ? <>The data is simulated and public: <a href={builtIn.files[0]!.path} download className="underline underline-offset-4 hover:text-ink">{report.dataset}</a>. Put it beside a script, and the script repeats every number.</> : "The data itself is not part of this report. With the file from the author, the scripts repeat every number."} <Link href="/" className="underline underline-offset-4 hover:text-ink">What is StatFlow?</Link></p>
      </main>
      <SiteFooter />
    </>
  );
}
