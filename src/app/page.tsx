import Link from "next/link";
import { DemoButton } from "@/components/auth-forms";
import { ResultFigure } from "@/components/figures/result-figure";
import { GuardFigure } from "@/components/landing/guard-figure";
import { Logo } from "@/components/logo";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { AUTHOR } from "@/lib/author";
import { DATASETS } from "@/lib/datasets";
import { REFERENCE, REFERENCE_COUNT } from "@/lib/datasets/reference";
import { demoRuns } from "@/lib/demo/runs";
import { formatCount } from "@/lib/utils";

const PHASES = [
  ["Datasets, saved results and accounts", "Four datasets with a codebook, five finished analyses with tables, narratives and code, and a private workspace for every account.", true],
  ["Your own data, in the browser", "CSV, Excel, Parquet and JSON files in DuckDB-Wasm, a data and variable view as in SPSS, cleaning steps you can switch off again, and a check for leaks and other problems.", true],
  ["The statistics engine", "Eleven kinds of analysis, from group comparisons to matching and sample size. Each one checks its assumptions first, and SciPy in your browser repeats the calculation.", true],
  ["Publishing", "Raincloud and diagnostic plots at 300 DPI, APA and LaTeX output, an AI reviewer that never sees your rows, and read-only links for your advisor.", false],
] as const;

export default function HomePage() {
  const runs = demoRuns();
  const { raw, log } = REFERENCE["mann-whitney-u"].figure;
  return (
    <>
      <header className="mx-auto flex max-w-6xl items-center px-5 py-5 sm:px-8">
        <Logo />
        <Button asChild variant="outline" size="sm" className="ml-auto"><Link href="/login">Sign in</Link></Button>
      </header>
      <main>
        <section className="mx-auto max-w-6xl px-5 pt-8 pb-16 sm:px-8 lg:pt-12">
          <h1 className="max-w-4xl text-4xl leading-[1.08] font-extrabold tracking-tight sm:text-6xl">The t-test found nothing. It was the wrong test.</h1>
          <div className="mt-6 flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
            <p className="max-w-2xl text-lg leading-relaxed text-muted">StatFlow checks the assumptions of a test before it shows you a <i className="stat">p</i>-value, and points to the test that fits your data. Your files are opened in your browser and never leave your computer.</p>
            <div className="flex flex-wrap gap-3">
              <DemoButton size="lg" />
              <Button asChild variant="outline" size="lg"><Link href="/signup">Create an account</Link></Button>
            </div>
          </div>
          <div className="mt-12 border-t pt-8"><GuardFigure raw={raw} log={log} /></div>
        </section>

        <section className="bg-ground">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
            <h2 className="max-w-3xl text-3xl font-bold tracking-tight">Four datasets with a known answer</h2>
            <p className="mt-3 max-w-2xl text-muted">All four are simulated, and the true effect is written into each of them. So you can see whether a method finds it, and what goes wrong when the method does not fit.</p>
            <ul className="mt-8 divide-y border-y">
              {DATASETS.map((d) => (
                <li key={d.slug} className="grid items-center gap-x-10 gap-y-4 py-7 md:grid-cols-[14rem_1fr]">
                  <div className="max-w-56"><ResultFigure figure={runs[d.slug]![0]!.statisticalResults.figure} compact /></div>
                  <div>
                    <h3 className="text-xl font-bold">{d.question}</h3>
                    <p className="mt-2 max-w-2xl">{d.summary}</p>
                    <p className="mt-2 text-sm text-muted">{d.title}, {formatCount(d.rowCount)} rows, {d.variables.length} variables</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-x-14 gap-y-6 px-5 py-16 sm:px-8 lg:grid-cols-[1fr_1.35fr]">
          <h2 className="text-3xl font-bold tracking-tight">Checked twice, in Python and in R</h2>
          <div className="max-w-2xl space-y-4 text-lg leading-relaxed">
            <p>The saved analyses contain {REFERENCE_COUNT} numbers. Each one was computed with scipy and statsmodels, and again in R. The two agree to at least four significant digits.</p>
            <p>The scripts come with every result, so you can run them yourself. The engine that will do this in your browser has to reproduce the same numbers before it ships.</p>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
            <h2 className="text-3xl font-bold tracking-tight">What works today, and what comes next</h2>
            <ol className="mt-8 grid gap-x-12 gap-y-8 md:grid-cols-2">
              {PHASES.map(([title, text, live], i) => (
                <li key={title} className="border-t-2 border-ink pt-4">
                  <h3 className="flex flex-wrap items-baseline justify-between gap-x-4 text-xl font-bold"><span>{i + 1}. {title}</span><span className={live ? "text-base font-semibold text-ok" : "text-base font-medium text-muted"}>{live ? "Live now" : "Planned"}</span></h3>
                  <p className="mt-2 text-muted">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="about" className="scroll-mt-6 bg-ground">
          <div className="mx-auto grid max-w-6xl gap-x-14 gap-y-6 px-5 py-16 sm:px-8 lg:grid-cols-[1fr_1.35fr]">
            <div>
              <h2 className="text-lg text-muted">About the author</h2>
              <p className="mt-1 text-3xl font-bold tracking-tight">{AUTHOR.name}</p>
              <p className="mt-1 text-muted">Full-stack engineer, Yogyakarta, Indonesia</p>
            </div>
            <div className="max-w-2xl space-y-4 leading-relaxed">
              <p>I am a student in the Master of Information Technology program at Universitas Gadjah Mada and an AWS Certified Solutions Architect – Associate.</p>
              <p>StatFlow is my portfolio project about computing in the browser: databases and Python in WebAssembly, statistics that can be verified, and privacy that follows from the architecture.</p>
              <div className="flex flex-wrap gap-3 pt-1">
                <Button asChild><a href={AUTHOR.portfolio} target="_blank" rel="me noopener noreferrer">See my portfolio</a></Button>
                <Button asChild variant="outline"><a href={AUTHOR.linkedin} target="_blank" rel="me noopener noreferrer">LinkedIn</a></Button>
                <Button asChild variant="outline"><a href={AUTHOR.github} target="_blank" rel="me noopener noreferrer">GitHub</a></Button>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
