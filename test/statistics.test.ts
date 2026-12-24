import { describe, expect, test } from "vitest";
import { runTest } from "@/lib/stats/tests";
import { cases, inputOf } from "./support/cases";

describe("the TypeScript engine agrees with scipy, statsmodels and scikit-learn", () => {
  test.each(Object.keys(cases))("%s", (name) => {
    const { values } = cases[name]!;
    const found = runTest(inputOf(name));
    expect(Object.keys(found).sort()).toEqual(Object.keys(values).sort());
    const wrong = Object.entries(values).filter(([key, v]) => Math.abs(found[key]! - v) > 1e-6 * Math.max(Math.abs(v), Math.abs(found[key]!)) + 1e-10).map(([key, v]) => `${key}: ${found[key]} instead of ${v}`);
    expect(wrong).toEqual([]);
  });
});
