"use client";

import { useState } from "react";
import { CheckMark } from "@/components/check-mark";
import { Raincloud } from "@/components/figures/raincloud";
import { Stat } from "@/components/markup";
import type { TrialScale } from "@/lib/datasets/reference";
import { formatter } from "@/lib/stats/format";
import { cn } from "@/lib/utils";

const f = formatter("en");
const SCALES = [["raw", "mg/L"], ["log", "log(mg/L)"]] as const;

/** The landing page's figure: one outcome of the trial on two scales, with the assumptions and both tests on each. */
export function GuardFigure({ raw, log }: { raw: TrialScale; log: TrialScale }) {
  const [scale, setScale] = useState<"raw" | "log">("raw");
  const s = scale === "raw" ? raw : log;
  const checks = [
    ...s.groups.map((g) => ({ label: `${g.name} is normally distributed`, result: `*W* = ${f.r(g.shapiro.w)}, ${f.p(g.shapiro.p)}`, met: g.shapiro.p >= 0.05 })),
    { label: "Both arms vary equally", result: `*F* = ${f.n(s.levene.f)}, ${f.p(s.levene.p)}`, met: s.levene.p >= 0.05 },
  ];
  const valid = checks.every((c) => c.met);
  return (
    <figure className="grid gap-x-12 gap-y-8 lg:grid-cols-[1.35fr_1fr]">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-semibold">Inflammation after 12 weeks, one dot per patient</p>
          <div role="group" aria-label="Scale" className="flex rounded border p-0.5 text-sm font-semibold">
            {SCALES.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={scale === key} onClick={() => setScale(key)} className={cn("rounded-sm px-3 py-1.5", scale === key ? "bg-brand text-white" : "hover:bg-ground")}>{label}</button>
            ))}
          </div>
        </div>
        <div className="mt-4"><Raincloud groups={s.groups} from={s.from} to={s.to} axis={scale === "raw" ? "C-reactive protein (mg/L)" : "C-reactive protein, natural logarithm of mg/L"} label={`C-reactive protein at week 12 on the ${scale === "raw" ? "original" : "log"} scale. Median ${s.groups.map((g) => `${g.name} ${f.n(g.box.median)}`).join(", ")}.`} /></div>
      </div>
      <figcaption aria-live="polite">
        <h2 className="text-lg font-bold">What a <i className="stat">t</i>-test needs</h2>
        <ul className="mt-3 divide-y border-y">
          {checks.map((c) => (
            <li key={c.label} className="flex items-center justify-between gap-3 py-2.5">
              <span><span className="block">{c.label}</span><Stat className="text-muted">{c.result}</Stat></span>
              <CheckMark status={c.met ? "MET" : "VIOLATED"} />
            </li>
          ))}
        </ul>
        <h2 className="mt-7 text-lg font-bold">What the tests say</h2>
        <dl className="mt-3 divide-y border-y">
          {([["Student’s t-test", s.student.p, !valid], ["Mann–Whitney U test", s.mannWhitney.p, false]] as const).map(([name, p, broken]) => (
            <div key={name} className="flex items-baseline justify-between gap-3 py-2.5">
              <dt><span className="block font-medium">{name}</span><span className="text-sm text-muted">{p < 0.05 ? "Drug A is lower" : "No difference found"}</span></dt>
              <dd className={cn("text-2xl", broken && "text-muted line-through decoration-danger decoration-2")}><Stat>{f.p(p)}</Stat></dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-muted">
          {valid
            ? "On the log scale all three assumptions hold, and the t-test finds the difference as well. Mann–Whitney has not changed, because it only looks at the order of the values."
            : "Two of three assumptions fail. Four patients with very high readings are enough to hide the effect from the t-test. StatFlow says so and points to the test that fits."}
        </p>
      </figcaption>
    </figure>
  );
}
