import { describe, expect, test } from "vitest";
import config from "../next.config";
import { DATASETS } from "@/lib/datasets";
import { demoRuns } from "@/lib/demo/runs";
import { safeNext } from "@/lib/safe-next";
import { formatter } from "@/lib/stats/format";
import { latexTable, toLatex } from "@/lib/stats/latex";

const [en, id] = [formatter("en"), formatter("id")];

describe("numbers in APA style", () => {
  test("p values have three decimals, no leading zero, and limits at both ends", () => {
    expect([0.0004, 0.00099, 0.001, 0.0041, 0.05, 0.12, 1].map(en.p)).toEqual(["*p* < .001", "*p* < .001", "*p* = .001", "*p* = .004", "*p* = .050", "*p* = .120", "*p* > .999"]);
  });
  test("a zero before the point stays only where a value can exceed 1", () => {
    expect([en.n(0.5), en.r(0.5), en.n(-0.785), en.r(-0.22), en.n(12)]).toEqual(["0.50", ".50", "−0.79", "−.22", "12.00"]);
    expect(en.n(-0.001)).toBe("0.00");
  });
  test("Indonesian uses a decimal comma, and a semicolon inside intervals", () => {
    expect([id.p(0.0041), id.p(0.0001), id.r(-0.22), id.ci(-3.27, -0.58), id.count(50000)]).toEqual(["*p* = 0,004", "*p* < 0,001", "−0,22", "[−3,27; −0,58]", "50.000"]);
    expect([en.ci(-0.358, -0.073, true), en.count(50000)]).toEqual(["[−.36, −.07]", "50,000"]);
  });
});

describe("LaTeX", () => {
  test("escapes what LaTeX would trip over, and sets symbols in italics", () => {
    expect(toLatex("quality_5 & 50% *p* < .001")).toBe("quality\\_5 \\& 50\\% \\textit{p} $<$ .001");
    expect(toLatex("a\\b{c}$^~#")).toBe("a\\textbackslash{}b\\{c\\}\\$\\textasciicircum{}\\textasciitilde{}\\#");
  });
  test("makes a booktabs table with one column for every heading", () => {
    const text = latexTable({ title: "T", columns: ["Group", "*n*", "*M*"], rows: [["A", "3", "−1.20"]], note: "N." }, "t");
    expect(text).toContain("\\begin{tabular}{lrr}");
    expect(text).toContain("    A & 3 & $-$1.20 \\\\");
    for (const part of ["\\toprule", "\\midrule", "\\bottomrule", "\\label{tab:t}", "\\textit{Note.} N."]) expect(text).toContain(part);
  });
});

describe("the saved analyses", () => {
  const all = Object.entries(demoRuns()).flatMap(([slug, runs]) => runs.map((run) => [slug, run] as const));

  test("cover every dataset, five in total", () => {
    expect(Object.keys(demoRuns())).toEqual(DATASETS.map((d) => d.slug));
    expect(all).toHaveLength(5);
  });

  test.each(all)("%s: complete, with even tables and no number gone wrong", (_, run) => {
    const { tables, estimates } = run.statisticalResults;
    for (const t of tables) for (const row of t.rows) expect(row).toHaveLength(t.columns.length);
    expect(Object.values(estimates).every(Number.isFinite)).toBe(true);
    const text = JSON.stringify(run);
    for (const wrong of ["NaN", "undefined", "Infinity"]) expect(text).not.toContain(wrong);
    for (const part of [run.apaNarrativeEn, run.apaNarrativeId, run.latexTable, run.reproduciblePython, run.reproducibleR]) expect(part.length).toBeGreaterThan(200);
    expect(run.apaNarrativeEn.split("*").length % 2).toBe(1);
    expect(run.apaNarrativeId.split("*").length % 2).toBe(1);
    // A saved result is a summary. The trial's 227 readings are in reference.json for the landing page, and stay there.
    expect(text).not.toContain("points\":[0.");
  });

  test("the trial is reported as a journal would want it", () => {
    const run = all[0]![1];
    expect(run.apaNarrativeEn).toContain("*U* = 5,021, *p* = .004, rank-biserial *r* = −.22, 95% CI [−.36, −.07]");
    expect(run.apaNarrativeId).toContain("*U* = 5.021, *p* = 0,004, *r* rank-biserial = −0,22, 95% CI [−0,36; −0,07]");
  });
});

test("every response asks for cross-origin isolation", async () => {
  const [rule] = await config.headers!();
  expect(rule!.source).toBe("/:path*");
  expect(rule!.headers).toEqual(expect.arrayContaining([{ key: "Cross-Origin-Opener-Policy", value: "same-origin" }, { key: "Cross-Origin-Embedder-Policy", value: "credentialless" }]));
});

test("a page can only send requests to StatFlow itself", async () => {
  const [rule] = await config.headers!();
  expect(rule!.headers.find((h) => h.key === "Content-Security-Policy")!.value).toContain("connect-src 'self';");
});

test("after login, only paths of the app are followed", () => {
  const id = "0f9b0c1e-5b7d-4e8a-9c21-7d4e5f6a8b90";
  expect(safeNext(`/dashboard/workspaces/${id}`)).toBe(`/dashboard/workspaces/${id}`);
  for (const bad of ["https://evil.example", "//evil.example", "/dashboard/../admin", "/\\evil.example", undefined, 5]) expect(safeNext(bad)).toBe("/dashboard");
});
