import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { DATASETS, findDataset } from "@/lib/datasets";
import { REFERENCE } from "@/lib/datasets/reference";
import { SCALES } from "@/lib/datasets/types";
import { recipe } from "@/lib/recipe";
import { STARTING_RECIPES } from "@/lib/workspaces";

const root = join(import.meta.dirname, "..");
const file = (path: string) => readFileSync(join(root, "public", path));
/** The files hold no quoted fields, so a comma always separates two values. */
const table = (slug: string) => {
  const [head, ...rows] = file(`/datasets/${slug}.csv`).toString().trimEnd().split("\n").map((line) => line.split(","));
  return { head: head!, rows, column: (name: string) => rows.map((r) => r[head!.indexOf(name)]!) };
};
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

describe.each(DATASETS.map((d) => [d.slug, d] as const))("%s", (slug, d) => {
  test("the files are the ones the catalog describes", () => {
    for (const f of d.files) {
      const bytes = file(f.path);
      expect(bytes.length).toBe(f.bytes);
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(f.sha256);
    }
    const { head, rows } = table(slug);
    expect(head).toEqual(d.variables.map((v) => v.name));
    expect(rows).toHaveLength(d.rowCount);
    expect(rows.every((r) => r.length === head.length)).toBe(true);
  });

  test("the codebook agrees with the data", () => {
    const { column } = table(slug);
    for (const v of d.variables) {
      expect(SCALES).toContain(v.scale);
      const values = column(v.name);
      const known = values.filter((x) => x !== "");
      expect(values.length - known.length).toBe(v.summary.missing);
      if (v.summary.histogram) {
        expect(mean(known.map(Number))).toBeCloseTo(v.summary.mean!, 1);
        expect(v.summary.histogram.counts.reduce((a, b) => a + b, 0)).toBe(known.length);
      }
      if (v.valueLabels) expect(Object.keys(v.valueLabels)).toEqual(expect.arrayContaining([...new Set(known)]));
    }
  });

  test("the first rows are really the first rows", () => {
    const { rows } = table(slug);
    d.preview.forEach((row, i) => row.forEach((cell, k) => expect(cell === null ? "" : typeof cell === "number" ? Number(rows[i]![k]) : rows[i]![k]).toBe(cell ?? "")));
  });
});

describe("each dataset shows what it was built to show", () => {
  test("clinical trial: the t-test misses the effect that the rank test finds", () => {
    const { raw, log } = REFERENCE["mann-whitney-u"].figure;
    expect(raw.groups.every((g) => g.shapiro.p < 0.05)).toBe(true);
    expect(raw.student.p).toBeGreaterThan(0.05);
    expect(raw.mannWhitney.p).toBeLessThan(0.01);
    expect(log.groups.every((g) => g.shapiro.p > 0.05)).toBe(true);
    expect(log.student.p).toBeLessThan(0.05);
    expect(log.mannWhitney).toEqual(raw.mannWhitney);
  });

  test("minimum wage: both methods find the true effect of −0.90, and a plain comparison has the wrong sign", () => {
    for (const key of ["difference-in-differences", "propensity-score-matching"] as const) {
      const { att_low: low, att_high: high } = REFERENCE[key].values;
      expect(low).toBeLessThan(-0.9);
      expect(high).toBeGreaterThan(-0.9);
    }
    expect(REFERENCE["difference-in-differences"].figure.naive).toBeGreaterThan(0);
    const { column } = table("minimum-wage");
    const regions = new Map(column("region_id").map((r, i) => [r, column("raised_minimum")[i]]));
    expect([regions.size, [...regions.values()].filter((v) => v === "1").length]).toEqual([120, 42]);
  });

  test("survey: one item does not belong, and four factors remain", () => {
    const v = REFERENCE["scale-reliability"].values;
    const totals = Object.entries(v).filter(([k]) => k.endsWith("_total"));
    expect(totals).toHaveLength(20);
    expect(totals.filter(([, r]) => r < 0.3).map(([k]) => k)).toEqual(["quality_5_total"]);
    expect(v.quality_5_deleted).toBeGreaterThan(v.quality_alpha! + 0.05);
    expect([v.eigen_4! > 1, v.eigen_5! > 1]).toEqual([true, false]);
  });

  test("churn: holds one of every problem the health check has to find", () => {
    const variable = (name: string) => findDataset("ecommerce-churn")!.variables.find((v) => v.name === name)!;
    expect(REFERENCE["logistic-regression"].figure.leak).toBeGreaterThan(0.98);
    expect(variable("currency").summary.unique).toBe(1);
    expect(variable("nps_score").summary.missing / 50_000).toBeGreaterThan(0.15);
    expect(variable("revenue_12m").summary.skew).toBeGreaterThan(2);
  });
});

test("the starting recipes are valid and name real columns", () => {
  for (const [slug, steps] of Object.entries(STARTING_RECIPES)) {
    const names = findDataset(slug)!.variables.map((v) => v.name);
    for (const step of recipe.parse(steps)) if ("columns" in step) expect(names).toEqual(expect.arrayContaining(step.columns));
  }
});
