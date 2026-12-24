"use client";

import { LoaderCircle } from "lucide-react";
import { useId, useState } from "react";
import { askReviewer } from "@/app/dashboard/results";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import type { AiAnswer, Ask, Review } from "@/lib/ai/review";
import { toSave } from "@/lib/publish/run";
import type { Language } from "@/lib/stats/format";
import type { Run } from "@/lib/stats/types";
import { cn } from "@/lib/utils";
import { Narrative } from "./publication";

const TOPICS: Record<Review["points"][0]["topic"], string> = {
  SAMPLE_SIZE: "Sample size", ASSUMPTIONS: "Assumptions", CONFOUNDING: "Confounding", EFFECT_SIZE: "Effect size", MULTIPLE_TESTING: "Many tests", MEASUREMENT: "Measurement", MISSING_DATA: "Missing data", REPORTING: "Reporting",
};
const VERDICTS: Record<Review["verdict"], { text: string; tone: string }> = {
  SOUND: { text: "Ready to report", tone: "bg-ok-soft text-ok" }, WITH_CARE: { text: "Report with care", tone: "bg-warn-soft text-warn" }, NOT_YET: { text: "Not ready yet", tone: "bg-danger-soft text-danger" },
};
type Answers = Partial<Record<`${Ask}-${Language}`, AiAnswer>>;

/** Gemini as a second reader. It gets the tables and checks of one result, and never a row of the data. */
export function AiReviewer({ run, on }: { run: Run; on: boolean }) {
  const id = useId();
  const [language, setLanguage] = useState<Language>("en");
  const [state, setState] = useState<{ busy?: Ask; error?: string }>({});
  // Answers belong to the result they are about. After another test or a new run, the old ones are not shown.
  const about = `${run.testType}|${JSON.stringify(run.statisticalResults.estimates)}`;
  const [kept, setKept] = useState<{ about: string; answers: Answers }>({ about, answers: {} });
  const answers = kept.about === about ? kept.answers : {};
  const [review, paragraph] = [answers[`review-${language}`], answers[`paragraph-${language}`]];

  async function ask(what: Ask) {
    setState({ busy: what });
    const done = await askReviewer({ ask: what, language, run: toSave(clean(run)) }).catch(() => ({ ok: false as const, error: "The reviewer could not be reached. Check your connection, then try again." }));
    if (!done.ok) return setState({ error: done.error });
    setKept((now) => ({ about, answers: { ...(now.about === about ? now.answers : {}), [`${what}-${language}`]: done.answer } }));
    setState({});
  }

  if (!on) return <p className="max-w-2xl text-muted">The AI reviewer is not switched on for this site. Everything else on this page works without it.</p>;
  const working = (what: Ask) => state.busy === what && <LoaderCircle className="animate-spin" aria-hidden />;
  return (
    <div className="max-w-3xl">
      <p className="text-muted">Gemini reads the tables, the checks and the names of your variables, and never a row of your data. It can be wrong: treat it as a critical colleague, and check what it says.</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-language`} className="block text-sm font-medium">Write in</label>
          <Select id={`${id}-language`} className="w-48" value={language} onChange={(e) => setLanguage(e.target.value as Language)}><option value="en">English</option><option value="id">Bahasa Indonesia</option></Select>
        </div>
        <Button type="button" disabled={Boolean(state.busy)} onClick={() => void ask("review")}>{working("review")}{state.busy === "review" ? "Reviewing" : "Review the method"}</Button>
        <Button type="button" variant="outline" className="h-11" disabled={Boolean(state.busy)} onClick={() => void ask("paragraph")}>{working("paragraph")}{state.busy === "paragraph" ? "Writing" : "Draft a discussion paragraph"}</Button>
      </div>
      <div aria-live="polite" className="mt-5 space-y-8">
        <FormMessage>{state.error}</FormMessage>
        {review?.kind === "review" && <ReviewView review={review.review} lang={language} />}
        {paragraph?.kind === "paragraph" && (
          <section aria-label="Discussion paragraph">
            <h4 className="mb-2 font-bold">Discussion paragraph, a draft</h4>
            <Narrative text={paragraph.paragraph} lang={language} />
            <p className="mt-3 text-sm text-muted">Every number in it was compared with the result. The wording is Gemini’s, so read it before you use it, and follow the rules of your institution on AI.</p>
          </section>
        )}
      </div>
    </div>
  );
}

/** A result from the database also has an id and a date, which are none of the reviewer's business. */
const clean = ({ testType, title, parameters, assumptionChecks, statisticalResults, apaNarrativeEn, apaNarrativeId, latexTable, reproduciblePython, reproducibleR }: Run): Run => ({ testType, title, parameters, assumptionChecks, statisticalResults, apaNarrativeEn, apaNarrativeId, latexTable, reproduciblePython, reproducibleR });

const ReviewView = ({ review, lang }: { review: Review; lang: Language }) => (
  <section aria-label="Review">
    <p><span className={cn("rounded-sm px-2 py-0.5 text-sm font-semibold", VERDICTS[review.verdict].tone)}>{VERDICTS[review.verdict].text}</span></p>
    <p lang={lang} className="mt-3 text-lg">{review.summary}</p>
    <ul className="mt-5 divide-y border-y">
      {review.points.map((p, i) => (
        <li key={i} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[8.5rem_1fr]">
          <div><p className="font-semibold">{TOPICS[p.topic]}</p><p className={cn("text-sm", p.major ? "font-semibold text-danger" : "text-muted")}>{p.major ? "Major" : "Minor"}</p></div>
          <div lang={lang}><p>{p.finding}</p><p className="mt-1 text-muted">{p.advice}</p></div>
        </li>
      ))}
    </ul>
    {review.robustness.length > 0 && <div className="mt-5"><h4 className="font-bold">Further checks</h4><ul lang={lang} className="mt-2 list-disc space-y-1 pl-5">{review.robustness.map((t) => <li key={t}>{t}</li>)}</ul></div>}
  </section>
);
