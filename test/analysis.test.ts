import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { agreement, compute } from "@/lib/analysis/compute";
import { ANALYSES, eligible, findAnalysis, firstAnswers, missing, stillValid, type Active, type Answers } from "@/lib/analysis/define";
import { prepare } from "@/lib/analysis/prepare";
import { normality, report, type TestName } from "@/lib/analysis/report";
import { withStep } from "@/components/studio/health-panel";
import { DATASETS } from "@/lib/datasets";
import { REFERENCE } from "@/lib/datasets/reference";
import type { Column } from "@/lib/engine/compile";
import { guessVariables, readCsv, tidy } from "@/lib/engine/load";
import { clean, type Cleaned } from "@/lib/engine/run";
import type { RecipeStep, StepDraft } from "@/lib/recipe";
import type { Kind } from "@/lib/stats/tests/types";
import { STARTING_RECIPES } from "@/lib/workspaces";
import { openDuckDb, type TestDb } from "./support/duckdb";

let db: TestDb;
beforeAll(async () => { db = await openDuckDb(); });

async function csv(text: string | Uint8Array, change: (v: Column) => Column = (v) => v): Promise<Cleaned> {
  db.file("file.csv", typeof text === "string" ? new TextEncoder().encode(text) : text);
  const loaded = await tidy(db, await readCsv(db, "file.csv", ","));
  return clean(db, (await guessVariables(db, loaded)).map(change), []);
}
/** A built-in dataset, with the recipe its demo workspace starts with. */
async function dataset(slug: string): Promise<Active[]> {
  db.file("file.csv", new Uint8Array(readFileSync(join(import.meta.dirname, `../public/datasets/${slug}.csv`))));
  await tidy(db, await readCsv(db, "file.csv", ","));
  const variables = DATASETS.find((d) => d.slug === slug)!.variables.map(({ summary: _, ...v }) => v);
  return (await clean(db, variables, STARTING_RECIPES[slug as keyof typeof STARTING_RECIPES] ?? [])).variables;
}
async function analyse(variables: Active[], kind: Kind, answers: Answers, asked?: TestName) {
  expect(missing(findAnalysis(kind), answers)).toBeUndefined();
  const prepared = await prepare(db, variables, kind, answers);
  const { values, extras, options } = compute(prepared.input);
  return { prepared, values, extras, options, report: report(prepared, values, extras, asked) };
}
const close = (found: number | undefined, expected: number) => expect(Math.abs(found! - expected)).toBeLessThan(1e-5 * Math.max(1, Math.abs(expected)));

describe("from the cleaned data to the published numbers", () => {
  test("clinical trial: the guard moves from the t test to Mann–Whitney", async () => {
    const variables = await dataset("clinical-trial");
    const answers = firstAnswers("compare", variables);
    expect(answers).toEqual({ y: "crp_week12", g: "arm" });
    const first = await analyse(variables, "compare", answers);
    const known = REFERENCE["mann-whitney-u"].values;
    for (const [ours, theirs] of [["u", "U"], ["u_p", "p"], ["rb", "r"], ["shift", "shift"], ["shift_low", "shift_low"], ["shift_high", "shift_high"], ["t", "t_student"], ["t_p", "p_student"], ["levene", "F_levene"], ["w_0", "W_drug"]] as const) close(first.values[ours], known[theirs]!);
    expect(first.report).toMatchObject({ test: "student", advice: { status: "UNSAFE", use: "mann-whitney" } });
    expect(first.report.notes[0]).toContain("The test of the means and the test of the ranks disagree (p = .120 and p = .004)");
    expect(first.report.headline).toContain("No difference was shown");
    const second = report(first.prepared, first.values, first.extras, "mann-whitney");
    expect(second.advice).toMatchObject({ status: "OK" });
    expect(second.headline).toContain("The groups differ, *p* = .0");
    expect(second.tables.at(-1)!.rows.map((r) => r.at(-1))).toEqual(["Violated", "Violated", "Met"]);
  });

  test("clinical trial: on the log scale the t test is allowed", async () => {
    await dataset("clinical-trial");
    const columns = DATASETS.find((d) => d.slug === "clinical-trial")!.variables.map(({ summary: _, ...v }) => v);
    const { variables } = await clean(db, columns, [{ id: "l", enabled: true, type: "LOG1P", columns: ["crp_week12"] }]);
    const { report: r } = await analyse(variables, "compare", { y: "crp_week12_log", g: "arm" });
    expect(r.advice).toMatchObject({ status: "OK" });
    expect(r.test).toBe("student");
  });

  test("minimum wage: panel estimate, trends and matching", async () => {
    const variables = await dataset("minimum-wage");
    const answers = firstAnswers("did", variables);
    expect(answers).toEqual({ y: "teen_employment_rate", treated: "raised_minimum", post: "post", unit: "region_id", time: "quarter" });
    const { values, report: r } = await analyse(variables, "did", answers);
    for (const [key, value] of Object.entries(REFERENCE["difference-in-differences"].values)) close(values[key], value);
    expect(r.checks.map((c) => c.status)).toEqual(["MET", "MET", "MET"]);
    expect(r.figure).toMatchObject({ kind: "trends", change: 6 });

    const matched = await analyse(variables, "psm", { ...firstAnswers("psm", variables), x: ["median_income", "urban_share", "manufacturing_share", "unemployment_rate"] });
    const known = REFERENCE["propensity-score-matching"].values;
    for (const key of ["pairs", "att", "t", "p", "att_low", "att_high"]) close(matched.values[key], known[key]!);
    ["income", "urban", "manufacturing", "unemployment"].forEach((name, i) => { close(matched.values[`smd_before_${i}`], known[`smd_before_${name}`]!); close(matched.values[`smd_after_${i}`], known[`smd_after_${name}`]!); });
    expect(matched.prepared.input.columns.y).toHaveLength(120);
  });

  test("survey: reliability and dimensions, with the reversed items recoded", async () => {
    const variables = await dataset("customer-survey");
    const known = REFERENCE["scale-reliability"].values;
    const { values, report: r } = await analyse(variables, "reliability", { x: [1, 2, 3, 4, 5].map((i) => `quality_${i}`) });
    close(values.alpha, known.quality_alpha!);
    close(values.omega, known.quality_omega!);
    close(values.deleted_4, known.quality_5_deleted!);
    expect(r.headline).toContain("Without quality_5");
    expect(r.checks.find((c) => c.label === "Every item fits the scale")).toMatchObject({ status: "WARNING", result: "Below .30: quality_5" });
    const components = await analyse(variables, "pca", firstAnswers("pca", variables));
    expect(components.values.kept).toBe(4);
    close(components.values.kmo, known.kmo!);
    const ordinal = await analyse(variables, "compare", { y: "trust_1", g: "renewed" });
    expect(ordinal.report).toMatchObject({ test: "mann-whitney", advice: { status: "OK" } });
  });

  test("churn: 50,000 rows, categories and a variable that knows the outcome", async () => {
    const variables = await dataset("ecommerce-churn");
    const x = ["days_since_order", "sessions_30d", "orders_12m", "tenure_days", "discount_share", "late_deliveries", "tickets_90d", "channel"];
    const { values, prepared, report: r } = await analyse(variables, "logistic", { y: "churned", x, cut: 0.5 });
    const known = REFERENCE["logistic-regression"].values;
    if (prepared.kind !== "logistic") throw new Error();
    expect(prepared.references).toEqual(["channel is compared with Organic search"]);
    for (const [label, key] of [["late_deliveries", "late"], ["channel: Referral", "referral"], ["channel: Paid search", "paid"]] as const) close(values[`or_${prepared.terms.findIndex((t) => (label.includes(":") ? t.label === label : t.name === label)) + 1}`], known[`or_${key}`]!);
    close(values.auc, known.auc!);
    close(values.tp, REFERENCE["logistic-regression"].figure.confusion.tp);
    expect(r.checks.every((c) => c.status === "MET")).toBe(true);
    await expect(analyse(variables, "linear", { y: "revenue_12m", x: ["currency"] })).rejects.toThrow("same value");
  });
});

describe("the assumption guard", () => {
  test("a small p of the normality test matters less with more cases, and more with more skew", () => {
    expect(normality(20, 0.4, 0.2)).toBe("MET");
    expect(normality(20, 0.4, 0.01)).toBe("VIOLATED");
    expect(normality(200, 0.4, 0.001)).toBe("WARNING");
    expect(normality(200, 3, 0.001)).toBe("VIOLATED");
    expect(normality(50_000, 3, undefined)).toBe("MET");
    expect(normality(6000, 20, undefined)).toBe("VIOLATED");
  });

  // Quantiles of a normal distribution: as normal as a sample can be.
  const bell = (n: number, mean: number, sd: number) => Array.from({ length: n }, (_, i) => { const p = (i + 0.5) / n; const t = Math.sqrt(-2 * Math.log(Math.min(p, 1 - p))); const z = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t ** 3); return mean + sd * (p < 0.5 ? -z : z); });
  const table = (groups: Record<string, number[]>) => `g,y\n${Object.entries(groups).flatMap(([g, y]) => y.map((v) => `${g},${v.toFixed(5)}`)).join("\n")}\n`;

  test("equal, unequal and skewed groups each get their own test", async () => {
    const pick = async (groups: Record<string, number[]>, asked?: TestName) => (await analyse((await csv(table(groups))).variables, "compare", { y: "y", g: "g" }, asked)).report.advice;
    const skewed = bell(40, 0, 1).map((v) => Math.exp(1.5 * v));
    expect(await pick({ a: bell(40, 10, 2), b: bell(40, 11, 2) })).toMatchObject({ status: "OK" });
    expect(await pick({ a: bell(40, 10, 1), b: bell(40, 11, 5) })).toMatchObject({ status: "UNSAFE", use: "welch" });
    expect(await pick({ a: skewed, b: skewed.map((v) => v * 1.5) })).toMatchObject({ status: "UNSAFE", use: "mann-whitney" });
    expect(await pick({ a: bell(40, 10, 2), b: bell(40, 11, 2) }, "mann-whitney")).toMatchObject({ status: "BETTER", use: "student" });
    expect(await pick({ a: bell(40, 10, 1), b: bell(40, 11, 5), c: bell(40, 12, 3) })).toMatchObject({ status: "UNSAFE", use: "welch-anova" });
    expect(await pick({ a: skewed, b: skewed, c: skewed })).toMatchObject({ status: "UNSAFE", use: "kruskal" });
  });

  test("regression: residuals that fan out need robust standard errors", async () => {
    const noise = bell(200, 0, 1).map((_, i, all) => all[(i * 73) % 200]!);
    const { variables } = await csv(`x,y\n${noise.map((e, i) => `${i / 10},${(3 + i / 10 + e * (1 + i / 20)).toFixed(6)}`).join("\n")}\n`);
    const { report: r, prepared, values, extras } = await analyse(variables, "linear", { y: "y", x: ["x"] });
    expect(r.advice).toMatchObject({ status: "UNSAFE", use: "hc3" });
    expect(report(prepared, values, extras, "hc3").advice).toMatchObject({ status: "OK" });
  });
});

describe("data a test cannot use", () => {
  const people = "id,g,a,b,yes,flat\n" + Array.from({ length: 40 }, (_, i) => `P${i},${"ABC"[i % 3]},${(i * 7) % 11},${(i * 7) % 11 + (i % 5)},${i % 2 ? "Yes" : "No"},1`).join("\n") + "\n";
  test("says what is wrong instead of printing a number", async () => {
    const { variables } = await csv(people);
    await expect(analyse(variables, "linear", { y: "b", x: ["a", "flat"] })).rejects.toThrow("flat has the same value in every row");
    const separated = await csv(`x,y\n${Array.from({ length: 30 }, (_, i) => `${i},${i < 15 ? "No" : "Yes"}`).join("\n")}\n`);
    await expect(analyse(separated.variables, "logistic", { y: "y", x: ["x"], cut: 0.5 })).rejects.toThrow("tells the two outcomes apart perfectly");
    const twin = await csv(`x,z,y\n${Array.from({ length: 30 }, (_, i) => `${i},${2 * i + 1},${(i * 7) % 5}`).join("\n")}\n`);
    await expect(analyse(twin.variables, "linear", { y: "y", x: ["x", "z"] })).rejects.toThrow("computed from the others");
  });

  test("groups with one or two cases are left out, and said so", async () => {
    const { variables } = await csv("g,y\n" + Array.from({ length: 24 }, (_, i) => `${i < 12 ? "A" : i < 22 ? "B" : "C"},${(i * 7) % 11}.5`).join("\n") + "\n");
    const { report: r, prepared } = await analyse(variables, "compare", { y: "y", g: "g" });
    expect(prepared.notes).toEqual(["C has fewer than three cases and was left out."]);
    expect(r.tables[0]!.rows.map((row) => row[0])).toEqual(["A", "B"]);
  });

  test("a treatment that changes within a case is refused", async () => {
    const { variables } = await csv("unit,t,post,time,y\n" + Array.from({ length: 40 }, (_, i) => `U${i % 10},${i % 10 < 5 || i === 9 ? 1 : 0},${i < 20 ? 0 : 1},${Math.floor(i / 10)},${(i * 7) % 11}`).join("\n") + "\n", (v) => (v.name === "unit" ? { ...v, scale: "NOMINAL" } : v.name === "time" ? { ...v, scale: "ORDINAL" } : v.name === "y" ? { ...v, scale: "CONTINUOUS" } : { ...v, scale: "NOMINAL" }));
    await expect(analyse(variables, "did", { y: "y", treated: "t", post: "post", unit: "unit", time: "time" })).rejects.toThrow("t changes within unit U9");
  });
});

describe("the forms", () => {
  test("offer only variables whose scale allows the test", async () => {
    const variables = await dataset("ecommerce-churn");
    const names = (need: Parameters<typeof eligible>[1]) => eligible(variables, need).map((v) => v.name);
    expect(names("binary")).toEqual(["winback_email_sent", "churned"]);
    expect(names("groups")).not.toContain("currency");
    expect(names("measure")).not.toContain("customer_id");
    const excluded = variables.map((v) => (v.name === "winback_email_sent" ? { ...v, excluded: true } : v));
    expect(eligible(excluded, "binary").map((v) => v.name)).toEqual(["churned"]);
    expect(stillValid(findAnalysis("logistic"), { y: "winback_email_sent", x: ["winback_email_sent", "country"], cut: 0.5 }, excluded)).toEqual({ y: undefined, x: ["country"], cut: 0.5 });
  });

  test("every analysis starts with answers it can use, or says what is missing", { timeout: 60_000 }, async () => {
    for (const d of DATASETS) {
      const variables = await dataset(d.slug);
      for (const { kind } of ANALYSES.flatMap((g) => g.items)) {
        const answers = firstAnswers(kind, variables);
        if (missing(findAnalysis(kind), answers)) continue;
        const { report: r } = await analyse(variables, kind, answers);
        const all = JSON.stringify(r);
        expect(all, `${d.slug}, ${kind}`).not.toMatch(/NaN|undefined|Infinity/);
        expect(r.tables.every((t) => t.rows.every((row) => row.length === t.columns.length)), `${d.slug}, ${kind}`).toBe(true);
      }
    }
  });

  test("a variable cannot play two parts", () => {
    expect(missing(findAnalysis("linear"), { y: "a", x: ["a"] })).toContain("used twice");
    expect(missing(findAnalysis("psm"), { y: "a", t: "b", x: ["c"], post: "d" })).toContain("identifies each case");
    expect(missing(findAnalysis("kmeans"), { x: ["a", "b"], k: 2.5 })).toContain("whole number");
  });
});

test("two engines agree only when every number does", () => {
  expect(agreement({ a: 1, b: 2 }, { a: 1 + 1e-9, b: 2 })).toEqual({ compared: 2, different: [] });
  expect(agreement({ a: 1, b: 2 }, { a: 1.01, c: 3 })).toEqual({ compared: 3, different: ["a", "b", "c"] });
});

test("fixing the same thing again switches the old step on instead of adding another", () => {
  const draft: StepDraft = { type: "IMPUTE", columns: ["nps_score"], method: "MEDIAN" };
  const first = withStep([], draft);
  const off = first.recipe.map((s): RecipeStep => ({ ...s, enabled: false }));
  expect(withStep(off, draft)).toEqual({ recipe: first.recipe, id: first.id });
  expect(withStep(off, { ...draft, method: "MEAN" }).recipe).toHaveLength(2);
});
