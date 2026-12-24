import type { Summary, Variable } from "@/lib/datasets/types";
import type { Kind } from "@/lib/stats/tests/types";

export type Active = Omit<Variable, "summary"> & { summary: Summary };

/** What a field accepts. The measurement scale decides, which is why it is worth setting in the Variable view. */
export type Need = "measure" | "groups" | "binary" | "predictor" | "case" | "time";
export type Field =
  | { key: string; label: string; type: "one"; need: Need; optional?: boolean; hint?: string }
  | { key: string; label: string; type: "many"; need: Need; least: number; most: number; hint?: string }
  | { key: string; label: string; type: "number"; min: number; max: number; step: number; whole?: boolean; optional?: boolean; hint?: string }
  | { key: string; label: string; type: "choice"; options: [string, string][]; hint?: string };
export type Analysis = { kind: Kind; name: string; question: string; fields: Field[] };
export type Answers = Record<string, string | string[] | number | undefined>;

const MOST_LEVELS = 12;
const distinct = (v: Active) => v.summary.unique ?? Infinity;
const ACCEPTS: Record<Need, { test: (v: Active) => boolean; words: string }> = {
  measure: { test: (v) => v.type !== "VARCHAR" && v.scale !== "NOMINAL" && v.role !== "ID", words: "continuous variables, and ordinal ones stored as numbers" },
  groups: { test: (v) => v.scale !== "CONTINUOUS" && v.role !== "ID" && distinct(v) >= 2 && distinct(v) <= MOST_LEVELS, words: `nominal and ordinal variables with 2 to ${MOST_LEVELS} categories` },
  binary: { test: (v) => v.role !== "ID" && v.scale !== "CONTINUOUS" && distinct(v) === 2, words: "nominal and ordinal variables with exactly two values" },
  predictor: { test: (v) => v.role !== "ID" && (v.type !== "VARCHAR" && v.scale !== "NOMINAL" ? true : distinct(v) >= 2 && distinct(v) <= MOST_LEVELS), words: `numbers, and categories with up to ${MOST_LEVELS} levels` },
  case: { test: (v) => v.role === "ID" || v.scale === "NOMINAL", words: "identifiers and nominal variables" },
  time: { test: (v) => v.role !== "ID" && v.scale !== "NOMINAL", words: "ordinal and continuous variables" },
};
export const eligible = (variables: Active[], need: Need) => variables.filter((v) => !v.excluded && ACCEPTS[need].test(v));
export const accepted = (need: Need) => ACCEPTS[need].words;

const PANEL_HINT = "Leave this empty if every row is a different case.";
export const ANALYSES: { group: string; items: Analysis[] }[] = [
  { group: "Compare groups", items: [
    { kind: "compare", name: "Compare groups", question: "Does an outcome differ between two or more groups?", fields: [
      { key: "y", label: "Outcome", type: "one", need: "measure" },
      { key: "g", label: "Groups", type: "one", need: "groups" },
    ] },
    { kind: "paired", name: "Compare two measurements", question: "Did the same cases change from one measurement to another?", fields: [
      { key: "a", label: "Measurement", type: "one", need: "measure" },
      { key: "b", label: "Compared with", type: "one", need: "measure", hint: "Usually the earlier one." },
    ] },
  ] },
  { group: "Relationships", items: [
    { kind: "correlation", name: "Correlation", question: "Which variables rise and fall together?", fields: [{ key: "x", label: "Variables", type: "many", need: "measure", least: 2, most: 15 }] },
    { kind: "linear", name: "Linear regression", question: "How does a number depend on several things at once?", fields: [
      { key: "y", label: "Outcome", type: "one", need: "measure" },
      { key: "x", label: "Predictors", type: "many", need: "predictor", least: 1, most: 25 },
    ] },
    { kind: "logistic", name: "Logistic regression", question: "What makes a yes-or-no outcome more likely?", fields: [
      { key: "y", label: "Outcome", type: "one", need: "binary" },
      { key: "x", label: "Predictors", type: "many", need: "predictor", least: 1, most: 25 },
      { key: "cut", label: "Predict “yes” from a probability of", type: "number", min: 0.01, max: 0.99, step: 0.01 },
    ] },
  ] },
  { group: "Causes", items: [
    { kind: "did", name: "Difference-in-differences", question: "Did a change affect the group it was made for?", fields: [
      { key: "y", label: "Outcome", type: "one", need: "measure" },
      { key: "treated", label: "Treated group", type: "one", need: "binary", hint: "Whether a case belongs to the group that was changed." },
      { key: "post", label: "After the change", type: "one", need: "binary", hint: "Whether a row was measured after it, in either group." },
      { key: "unit", label: "Case", type: "one", need: "case", optional: true, hint: "What was measured again and again, such as a region. Leave it empty if every row is a different case." },
      { key: "time", label: "Period", type: "one", need: "time", optional: true, hint: "Needed to check the trends before the change." },
    ] },
    { kind: "psm", name: "Propensity score matching", question: "What did a treatment do, when treated cases are compared with similar untreated ones?", fields: [
      { key: "y", label: "Outcome", type: "one", need: "measure" },
      { key: "t", label: "Treatment", type: "one", need: "binary" },
      { key: "x", label: "Match on", type: "many", need: "predictor", least: 1, most: 25, hint: "Whatever could affect both the treatment and the outcome, as it was before the treatment." },
      { key: "unit", label: "Case", type: "one", need: "case", optional: true, hint: PANEL_HINT },
      { key: "post", label: "After the treatment", type: "one", need: "binary", optional: true, hint: "With this, the outcome is the change of each case, and matching uses the rows from before." },
    ] },
  ] },
  { group: "Scales and structure", items: [
    { kind: "reliability", name: "Scale reliability", question: "Do the items of a questionnaire scale measure the same thing?", fields: [{ key: "x", label: "Items", type: "many", need: "measure", least: 2, most: 40, hint: "Reverse the scores of negatively worded items first, in the Data view." }] },
    { kind: "pca", name: "Principal components", question: "How many dimensions lie behind many variables?", fields: [
      { key: "x", label: "Variables", type: "many", need: "measure", least: 3, most: 40 },
      { key: "components", label: "Components", type: "number", min: 1, max: 40, step: 1, whole: true, optional: true, hint: "Left empty, it keeps those with an eigenvalue above 1." },
    ] },
    { kind: "kmeans", name: "K-means clusters", question: "Which cases resemble each other?", fields: [
      { key: "x", label: "Variables", type: "many", need: "measure", least: 2, most: 15 },
      { key: "k", label: "Clusters", type: "number", min: 2, max: 8, step: 1, whole: true },
    ] },
  ] },
  { group: "Planning", items: [
    { kind: "power", name: "Sample size and power", question: "How many cases does a study need?", fields: [
      { key: "design", label: "Design", type: "choice", options: [["0", "Two separate groups"], ["1", "Two measurements of the same cases"], ["2", "Three or more groups"]] },
      { key: "effect", label: "Effect size", type: "number", min: 0.05, max: 3, step: 0.05, hint: "The smallest effect worth finding." },
      { key: "k", label: "Groups", type: "number", min: 3, max: 12, step: 1, whole: true },
      { key: "n", label: "Cases", type: "number", min: 3, max: 100_000, step: 1, whole: true },
      { key: "alpha", label: "Significance level", type: "number", min: 0.001, max: 0.2, step: 0.001 },
    ] },
  ] },
];
export const findAnalysis = (kind: Kind): Analysis => ANALYSES.flatMap((g) => g.items).find((a) => a.kind === kind)!;

/** What a form starts with, from the roles and names in the codebook. A visitor can change all of it. */
export function firstAnswers(kind: Kind, variables: Active[]): Answers {
  const one = (need: Need, ...wishes: ((v: Active) => boolean)[]) => {
    const list = eligible(variables, need);
    for (const wish of wishes) { const found = list.find(wish); if (found) return found.name; }
    return undefined;
  };
  const role = (r: Variable["role"]) => (v: Active) => v.role === r;
  const anything = () => true;
  const measured = eligible(variables, "measure");
  const outcome = one("measure", role("OUTCOME"), (v) => v.scale === "CONTINUOUS", anything);
  const after = (v: Active) => /^(post|after|sesudah|setelah)/i.test(v.name);
  switch (kind) {
    case "compare": return { y: outcome, g: one("groups", role("GROUP"), anything) };
    case "paired": {
      const stem = outcome?.replace(/_[^_]*$/, "");
      // crp_week12 and crp_baseline. Two variables that measure different things are no pair, so nothing else is suggested.
      const partner = measured.find((v) => v.name !== outcome && stem !== outcome && v.name.startsWith(`${stem}_`));
      return partner ? { a: outcome, b: partner.name } : {};
    }
    case "correlation": return { x: measured.filter((v) => v.scale === "CONTINUOUS").slice(0, 6).map((v) => v.name) };
    case "linear": return { y: outcome, x: [] };
    case "logistic": return { y: one("binary", role("OUTCOME"), (v) => v.role !== "GROUP", anything), x: [], cut: 0.5 };
    case "did": return { y: outcome, treated: one("binary", role("GROUP"), (v) => !after(v)), post: one("binary", after), unit: one("case", role("ID")), time: one("time", (v) => /period|time|year|quarter|month|week|wave|tahun|bulan/i.test(v.name) && v.scale === "ORDINAL") };
    case "psm": {
      const post = one("binary", after);
      return { y: outcome, t: one("binary", role("GROUP"), (v) => !after(v)), x: [], ...(post && { unit: one("case", role("ID")), post }) };
    }
    case "reliability": {
      const first = measured.find((v) => v.construct)?.construct;
      return { x: first ? measured.filter((v) => v.construct === first).map((v) => v.name) : [] };
    }
    case "pca": {
      const items = measured.filter((v) => v.construct);
      return { x: (items.length > 2 ? items : measured.filter((v) => v.scale === "CONTINUOUS").slice(0, 10)).slice(0, 40).map((v) => v.name) };
    }
    case "kmeans": return { x: measured.filter((v) => v.scale === "CONTINUOUS").slice(0, 3).map((v) => v.name), k: 3 };
    case "power": return { design: "0", effect: 0.5, k: 3, n: 30, alpha: 0.05 };
  }
}

/** Takes out what no longer exists, after a step or a scale was changed. */
export function stillValid(analysis: Analysis, answers: Answers, variables: Active[]): Answers {
  return Object.fromEntries(analysis.fields.map((f) => {
    const value = answers[f.key];
    if (f.type !== "one" && f.type !== "many") return [f.key, value];
    const names = new Set(eligible(variables, f.need).map((v) => v.name));
    return [f.key, Array.isArray(value) ? value.filter((n) => names.has(n)) : names.has(value as string) ? value : undefined];
  }));
}

/** The first thing that is wrong with a form, in words, or nothing. */
export function missing(analysis: Analysis, answers: Answers): string | undefined {
  const used = new Map<string, string>();
  for (const f of analysis.fields) {
    if (analysis.kind === "power" && f.key === "k" && answers.design !== "2") continue;
    const value = answers[f.key];
    if (f.type === "one") {
      if (!value && !f.optional) return `Choose a variable for “${f.label}”.`;
      if (value) {
        if (used.has(value as string)) return `${value as string} is used twice, as “${used.get(value as string)}” and as “${f.label}”.`;
        used.set(value as string, f.label);
      }
    } else if (f.type === "many") {
      const list = (value as string[] | undefined) ?? [];
      if (list.length < f.least) return `Choose ${f.least === 1 ? "at least one variable" : `at least ${f.least} variables`} for “${f.label}”.`;
      if (list.length > f.most) return `Choose at most ${f.most} variables for “${f.label}”.`;
      const twice = list.find((n) => used.has(n));
      if (twice) return `${twice} is used twice, as “${used.get(twice)}” and in “${f.label}”.`;
      list.forEach((n) => used.set(n, f.label));
    } else if (f.type === "number") {
      if (value === undefined && f.optional) continue;
      if (typeof value !== "number" || !(value >= f.min && value <= f.max) || (f.whole && !Number.isInteger(value))) return `“${f.label}” has to be ${f.whole ? "a whole number" : "a number"} from ${f.min} to ${f.max.toLocaleString("en-US")}.`;
    }
  }
  if (analysis.kind === "psm" && answers.post && !answers.unit) return "To measure a change, choose the variable that identifies each case.";
  if (analysis.kind === "did" && answers.unit && !answers.time) return "Choose the period, so that each case can be followed over time.";
  return undefined;
}
