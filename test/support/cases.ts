import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Input, Kind, Values } from "@/lib/stats/tests/types";

/**
 * The numbers in engine.json come from scipy, statsmodels and scikit-learn, and R confirmed them (scripts/engine).
 * The tests hold the other two against them: the TypeScript engine, and the same Python code inside WebAssembly.
 */
type Case = { kind: Kind; options: Input["options"]; values: Values; columns?: Record<string, (number | null)[]> };
export const cases = JSON.parse(readFileSync(join(import.meta.dirname, "../fixtures/engine.json"), "utf8")) as Record<string, Case>;

const [head, ...rows] = readFileSync(join(import.meta.dirname, "../../public/datasets/ecommerce-churn.csv"), "utf8").trimEnd().split("\n").map((line) => line.split(","));
const churn = (name: string) => rows.map((r) => r[head!.indexOf(name)]!);
const numbers = (name: string) => Float64Array.from(churn(name), Number);
const levels = [...new Set(churn("channel"))].sort();
const list = (columns: Float64Array[]) => Object.fromEntries(columns.map((c, i) => [`x${i}`, c]));
/** The four cases with 50,000 rows are read from the dataset. */
const LARGE: Record<string, () => Input["columns"]> = {
  "two-large": () => ({ y: numbers("revenue_12m"), g: numbers("churned") }),
  channels: () => ({ y: numbers("days_since_order"), g: Float64Array.from(churn("channel"), (v) => levels.indexOf(v)) }),
  "linear-large": () => ({ y: numbers("revenue_12m"), ...list(["tenure_days", "sessions_30d", "discount_share"].map(numbers)) }),
  "logistic-large": () => ({
    y: numbers("churned"),
    ...list([
      ...["days_since_order", "sessions_30d", "orders_12m", "tenure_days", "discount_share", "late_deliveries", "tickets_90d"].map(numbers),
      ...levels.filter((v) => v !== "Organic search").map((v) => Float64Array.from(churn("channel"), (x) => Number(x === v))),
    ]),
  }),
};

export const inputOf = (name: string): Input => {
  const c = cases[name]!;
  return { kind: c.kind, options: c.options, columns: c.columns ? Object.fromEntries(Object.entries(c.columns).map(([k, v]) => [k, Float64Array.from(v, (x) => x ?? NaN)])) : LARGE[name]!() };
};
