import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPyodide, version, type PyodideInterface } from "pyodide";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Answers } from "@/lib/analysis/define";
import type { TestName } from "@/lib/analysis/report";
import { scripts } from "@/lib/publish/scripts";
import type { RecipeStep } from "@/lib/recipe";
import type { Kind } from "@/lib/stats/tests/types";
import { analyse, openCsv, openDataset, type Opened } from "./support/analyses";
import { openDuckDb, type TestDb } from "./support/duckdb";

/**
 * Every script StatFlow hands out is run here, on the file it reads, and has to print the numbers of the page. Python is
 * the one on this computer or, in CI, the one the browser runs. R is run where it is installed.
 */
const has = (command: string, args: string[]) => spawnSync(command, args, { stdio: "ignore" }).status === 0;
const native = has("python3", ["-c", "import pandas, scipy, statsmodels, sklearn"]);
const base = join(import.meta.dirname, "../public/pyodide", version);
const browser = !native && existsSync(base) && readdirSync(base).some((name) => name.startsWith("scipy-"));
const withR = has("Rscript", ["-e", "library(sandwich); library(cluster)"]);

let db: TestDb;
let python: PyodideInterface | undefined;
const folder = mkdtempSync(join(tmpdir(), "statflow-"));
beforeAll(async () => {
  db = await openDuckDb();
  if (browser) {
    python = await loadPyodide({ indexURL: `${base}/` });
    await python.loadPackage(["scipy", "statsmodels", "scikit-learn"], { messageCallback: () => undefined });
  }
}, 240_000);
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const runs = {
  python(code: string, file?: { name: string; bytes: Uint8Array }) {
    if (!python) return execute("python3", ["-W", "ignore", "script.py"], "script.py", code, file);
    if (file) python.FS.writeFile(file.name, file.bytes);
    let printed = "";
    python.setStdout({ batched: (line) => { printed += `${line}\n`; } });
    python.runPython(code, { globals: python.toPy({ __name__: "__main__" }) });
    return printed;
  },
  r: (code: string, file?: { name: string; bytes: Uint8Array }) => execute("Rscript", ["script.R"], "script.R", code, file),
};
function execute(command: string, args: string[], name: string, code: string, file?: { name: string; bytes: Uint8Array }): string {
  if (file) writeFileSync(join(folder, file.name), file.bytes);
  writeFileSync(join(folder, name), code);
  const { status, stdout, stderr } = spawnSync(command, args, { cwd: folder, encoding: "utf8", maxBuffer: 1e8 });
  if (status !== 0) throw new Error(`${stderr}\n---\n${code}`);
  return stdout;
}

const printed = (output: string) => new Map([...output.matchAll(/^(\w+) = (-?[\d.]+(?:e[+-]?\d+)?)\s*$/gm)].map((m) => [m[1]!, Number(m[2])]));
/** Lines that differ from the page. R rounds the studentized range at many degrees of freedom, and logit intervals to fewer digits. */
function differences(output: string, values: Record<string, number>, tolerance: number) {
  const found = printed(output);
  expect(found.size).toBeGreaterThan(2);
  return [...found].flatMap(([key, v]) => {
    const page = values[key];
    const loose = /^(tukey|gh)_(low|high|p)_/.test(key) ? 3e-3 : tolerance;
    return page !== undefined && Math.abs(page - v) <= loose * Math.max(Math.abs(page), Math.abs(v)) + 1e-7 ? [] : [`${key}: ${v}, and ${page} on the page`];
  });
}

async function check(opened: Opened | undefined, kind: Kind, answers: Answers, asked?: TestName) {
  const { prepared, values, options, report: r } = await analyse(db, opened?.variables ?? [], kind, answers, asked);
  if (asked) expect(r.test).toBe(asked);
  const made = scripts(r.title, prepared, r.test, options, values, opened?.origin);
  const file = opened && kind !== "power" ? { name: opened.origin.source.name, bytes: opened.bytes } : undefined;
  if (native || browser) expect(differences(runs.python(made.python, file), values, 2e-5), made.python).toEqual([]);
  if (withR) expect(differences(runs.r(made.r, file), values, 1e-4), made.r).toEqual([]);
  expect(Math.max(made.python.length, made.r.length)).toBeLessThan(40_000);
}

describe.skipIf(!native && !browser && !withR)("the scripts print the numbers of the page", () => {
  const trial: [Kind, Answers, TestName?][] = [
    ...(["student", "welch", "mann-whitney"] as const).map((t): [Kind, Answers, TestName] => ["compare", { y: "crp_week12", g: "arm" }, t]),
    ...(["anova", "welch-anova", "kruskal"] as const).map((t): [Kind, Answers, TestName] => ["compare", { y: "pain_week12", g: "site" }, t]),
    ...(["paired-t", "wilcoxon"] as const).map((t): [Kind, Answers, TestName] => ["paired", { a: "crp_week12", b: "crp_baseline" }, t]),
    ...(["pearson", "spearman"] as const).map((t): [Kind, Answers, TestName] => ["correlation", { x: ["age", "bmi", "crp_baseline", "pain_week12"] }, t]),
    ...(["ols", "hc3"] as const).map((t): [Kind, Answers, TestName] => ["linear", { y: "pain_week12", x: ["pain_baseline", "arm", "age", "site"] }, t]),
    ["linear", { y: "crp_week12", x: ["crp_baseline"] }],
    ["logistic", { y: "adverse_event", x: ["arm", "age", "smoker"], cut: 0.25 }],
    ["psm", { y: "pain_week12", t: "smoker", x: ["age", "bmi", "sex"] }],
    ["kmeans", { x: ["age", "bmi", "crp_baseline"], k: 3 }],
  ];
  test.each(trial)("clinical trial: %s %o %s", { timeout: 60_000 }, async (kind, answers, asked) => check(await openDataset(db, "clinical-trial"), kind, answers, asked));

  const wage: [Kind, Answers][] = [
    ["did", { y: "teen_employment_rate", treated: "raised_minimum", post: "post", unit: "region_id", time: "quarter" }],
    ["did", { y: "teen_employment_rate", treated: "raised_minimum", post: "post" }],
    ["psm", { y: "teen_employment_rate", t: "raised_minimum", x: ["median_income", "urban_share", "manufacturing_share", "unemployment_rate"], unit: "region_id", post: "post" }],
    ["psm", { y: "teen_employment_rate", t: "raised_minimum", x: ["median_income", "population"], unit: "region_id" }],
  ];
  test.each(wage)("minimum wage: %s %o", { timeout: 60_000 }, async (kind, answers) => check(await openDataset(db, "minimum-wage"), kind, answers));

  const items = (scale: string) => [1, 2, 3, 4, 5].map((i) => `${scale}_${i}`);
  const survey: [Kind, Answers][] = [
    ["reliability", { x: items("quality") }], ["reliability", { x: ["trust_1", "trust_2"] }],
    ["pca", { x: ["trust", "quality", "satisfaction", "loyalty"].flatMap(items) }], ["pca", { x: items("trust") }],
  ];
  test.each(survey)("survey: %s %o", { timeout: 60_000 }, async (kind, answers) => check(await openDataset(db, "customer-survey"), kind, answers));

  test("churn: 50,000 rows and categories", { timeout: 120_000 }, async () => {
    const churn = await openDataset(db, "ecommerce-churn");
    await check(churn, "logistic", { y: "churned", x: ["days_since_order", "tenure_days", "discount_share", "channel"], cut: 0.5 });
    await check(churn, "compare", { y: "revenue_12m", g: "churned" }, "welch");
  });

  test.each(["0", "1", "2"])("planner, design %s", { timeout: 60_000 }, (design) => check(undefined, "power", { design, effect: 0.4, k: 4, n: 25, alpha: 0.05 }));

  test("a file with semicolons, decimal commas, codes, odd names and every cleaning step", { timeout: 60_000 }, async () => {
    const cities = ["Sleman", "Bantul", "Kota \"Yogya\""];
    const rows = Array.from({ length: 90 }, (_, i) => {
      const income = `${1 + (i % 4)}.${String((i * 137) % 1000).padStart(3, "0")},${(i * 7) % 10}`;
      return [`007${i}`, `"${cities[i % 3]!.replaceAll('"', '""')}"`, i % 17 === 3 ? "NA" : income, i % 13 === 5 ? "999" : String(18 + ((i * 11) % 40)), ...[1, 2, 3].map((k) => (i % 19 === k ? "" : String(1 + ((i * k + (i >> 2)) % 5))))].join(";");
    });
    const recipe = ([
      { type: "FILTER_ROWS", column: "kode  pos", operator: ">=", value: "0071" }, { type: "REVERSE_SCORE", columns: ["q3"], min: 1, max: 5 }, { type: "COMPUTE_SCALE", columns: ["q1", "q2", "q3"], method: "MEAN", into: "skor", atLeast: 2 },
      { type: "COMPUTE_SCALE", columns: ["q1", "q2"], method: "SUM", into: "jumlah" }, { type: "IMPUTE", columns: ["pendapatan bulanan"], method: "MEDIAN" }, { type: "WINSORIZE", columns: ["pendapatan bulanan"], lower: 0.05, upper: 0.95 },
      { type: "LOG1P", columns: ["pendapatan bulanan"] }, { type: "DROP_MISSING", columns: ["umur"] }, { type: "FILTER_ROWS", column: "umur", operator: "<>", value: 20 },
    ] as const).map((s, i) => ({ ...s, id: `s${i}`, enabled: true }) as unknown as RecipeStep);
    recipe[0] = { ...recipe[0], column: "kode pos" } as RecipeStep;
    const opened = await openCsv(db, "data desa.csv", `\uFEFFkode  pos;kota;pendapatan bulanan;umur;q1;q2;q3\n${rows.join("\n")}\n`.replace("\uFEFF", ""), { recipe, change: (v) => (v.name === "umur" ? { ...v, missingCodes: [999] } : v) });
    expect(opened.origin.recipe).toHaveLength(9);
    expect(opened.origin.source).toMatchObject({ delimiter: ";", separators: true, renamed: true });
    await check(opened, "compare", { y: "pendapatan bulanan", g: "kota" }, "anova");
    await check(opened, "linear", { y: "pendapatan bulanan_log", x: ["umur", "skor", "kota"] }, "hc3");
    await check(opened, "correlation", { x: ["umur", "skor", "jumlah"] }, "spearman");
  });
});

test("nothing from a file can leave its comment or its quotation marks", async () => {
  const opened = await openCsv(db, "x.csv", `g,"y""\n+ system(1)"\n${Array.from({ length: 20 }, (_, i) => `${i % 2 ? "a\"b" : "c\\"},${(i * 7) % 11}`).join("\n").replace(/a"b/g, '"a""b"')}\n`);
  const { prepared, values, options } = await analyse(db, opened.variables, "compare", { y: opened.variables[1]!.name, g: "g" });
  const made = scripts("A title\nimport os", prepared, "student", options, values, opened.origin);
  for (const code of [made.python, made.r]) {
    expect(code.split("\n")[0]).toBe("# A title import os. Made with StatFlow.");
    expect(code).toContain(JSON.stringify('a"b'));
    expect(code).toContain(JSON.stringify("c\\"));
  }
});
