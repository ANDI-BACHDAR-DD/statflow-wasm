import type { Computed } from "@/lib/analysis/compute";
import type { Answers } from "@/lib/analysis/define";
import type { Prepared } from "@/lib/analysis/prepare";
import { report, type Report, type TestName } from "@/lib/analysis/report";
import { latexTable } from "@/lib/stats/latex";
import type { Values } from "@/lib/stats/tests/types";
import type { Figure, Run } from "@/lib/stats/types";
import type { Origin } from "./code";
import { narrative } from "./narrative";
import { scripts } from "./scripts";

const TYPES: Record<TestName, string> = {
  student: "STUDENT_T_TEST", welch: "WELCH_T_TEST", "mann-whitney": "MANN_WHITNEY_U", anova: "ONE_WAY_ANOVA", "welch-anova": "WELCH_ANOVA", kruskal: "KRUSKAL_WALLIS", "paired-t": "PAIRED_T_TEST", wilcoxon: "WILCOXON_SIGNED_RANK",
  pearson: "PEARSON_CORRELATION", spearman: "SPEARMAN_CORRELATION", ols: "LINEAR_REGRESSION", hc3: "LINEAR_REGRESSION_HC3",
};
const KINDS: Partial<Record<Prepared["kind"], string>> = { logistic: "LOGISTIC_REGRESSION", did: "DIFFERENCE_IN_DIFFERENCES", psm: "PROPENSITY_SCORE_MATCHING", reliability: "SCALE_RELIABILITY", pca: "PRINCIPAL_COMPONENTS", kmeans: "K_MEANS", power: "POWER_ANALYSIS" };

/** Which library repeated the calculation, and how many numbers it agreed on. */
export type Confirmed = { by: string; numbers: number };
type Result = { prepared: Prepared; computed: Computed; values: Values; test?: TestName | undefined; answers: Answers; confirmed?: Confirmed | undefined };

/** A result in all the forms it can be handed on in. The figures still hold single cases: see withoutCases. */
export function toRun({ prepared, computed, values, test, answers, confirmed }: Result, origin: Origin | undefined, made: Report = report(prepared, values, computed.extras, test)): Run {
  const text = narrative(prepared, values, made.test);
  const code = scripts(made.title, prepared, made.test, computed.options, values, origin);
  const label = prepared.kind;
  return {
    testType: made.test ? TYPES[made.test] : KINDS[prepared.kind]!, title: made.title.replaceAll("*", "").slice(0, 160),
    parameters: { ...Object.fromEntries(Object.entries(answers).filter(([, v]) => v !== undefined && v !== "")), rows: prepared.rows, used: prepared.used, confidence: 0.95, ...(confirmed && { confirmed }) },
    assumptionChecks: made.checks,
    statisticalResults: {
      estimates: values, tables: made.tables, ...(made.figure && { figure: made.figure }), ...(made.more?.length && { more: made.more }),
      ...(made.notes.length || made.figureNote ? { notes: made.notes } : {}),
    },
    apaNarrativeEn: text.en, apaNarrativeId: text.id,
    latexTable: made.tables.map((t, i) => latexTable(t, i ? `${label}-${i + 1}` : label)).join("\n\n"),
    reproduciblePython: code.python, reproducibleR: code.r,
  };
}

/** A figure without the single cases in it. What is left are curves, quantiles and counts. */
export function withoutCases(figure: Figure): Figure {
  switch (figure.kind) {
    case "raincloud": return { ...figure, groups: figure.groups.map(({ points: _, ...g }) => g) };
    case "qq": return { ...figure, groups: figure.groups.map(({ points: _, ...g }) => g) };
    case "residuals": { const { points: _, ...rest } = figure; return rest; }
    default: return figure;
  }
}
/** The form in which a result leaves the browser: to be saved, or to be read by the AI reviewer. */
export const toSave = (run: Run): Run => {
  const { figure, more, ...rest } = run.statisticalResults;
  return { ...run, statisticalResults: { ...rest, ...(figure && { figure: withoutCases(figure) }), ...(more && { more: more.map(withoutCases) }) } };
};
