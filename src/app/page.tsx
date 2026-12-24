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
import { SAMPLE_REPORT } from "@/lib/demo/seed";
import { formatCount } from "@/lib/utils";

const STEPS = [
  ["Open", "CSV, Excel, Parquet and JSON files, read by a database inside your browser. A data view and a variable view as in SPSS, for up to a million rows."],
  ["Clean", "Steps that you can switch off again, and a check for missing values, codes like 999, skew, and variables that give the outcome away."],
  ["Test", "Eleven kinds of analysis, from group comparisons to matching and sample size. Each one checks its assumptions first, and SciPy in your browser repeats the calculation."],
  ["Publish", "An APA paragraph in English and Indonesian, LaTeX tables, figures at 300 DPI, Python and R scripts, an AI reviewer that never sees your rows, and a link for your advisor."],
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
                  <div className="max-w-56"><ResultFigure figure={runs[d.slug]![0]!.statisticalResults.figure!} compact /></div>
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
            <p>What you calculate yourself is done twice as well: once by StatFlow, and once by SciPy, statsmodels or scikit-learn inside your browser. Every result comes with its scripts, from your file to the last number, so that anyone can repeat it.</p>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
            <h2 className="text-3xl font-bold tracking-tight">From the file to the manuscript</h2>
            <ol className="mt-8 grid gap-x-12 gap-y-8 md:grid-cols-2">
              {STEPS.map(([title, text], i) => (
                <li key={title} className="border-t-2 border-ink pt-4">
                  <h3 className="text-xl font-bold">{i + 1}. {title}</h3>
                  <p className="mt-2 text-muted">{text}</p>
                </li>
              ))}
            </ol>
            <p className="mt-10 text-lg">Do you want to see the end first? <Link href={`/report/${SAMPLE_REPORT}`} className="font-semibold underline underline-offset-4">Open a finished report</Link>, the way an advisor gets it.</p>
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
