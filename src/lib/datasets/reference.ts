import type { Box } from "../stats/types";
import reference from "./reference.json";

type Entry<F = undefined> = { dataset: string; values: Record<string, number>; python: string; r: string } & (F extends undefined ? unknown : { figure: F });
type Arm = { name: string; n: number; density: number[]; box: Box; points: number[]; shapiro: { w: number; p: number } };
export type TrialScale = {
  from: number; to: number; groups: Arm[]; levene: { f: number; p: number; df: number[] };
  student: { t: number; p: number; df: number; d: number }; mannWhitney: { u: number; p: number };
};
export type Reference = {
  "mann-whitney-u": Entry<{ raw: TrialScale; log: TrialScale }>;
  "difference-in-differences": Entry<{ periods: string[]; change: number; raised: number[]; others: number[]; regions: { raised: number; others: number }; naive: number }>;
  "propensity-score-matching": Entry;
  "scale-reliability": Entry;
  "logistic-regression": Entry<{ leak: number; points: [number, number][]; confusion: { tp: number; fp: number; fn: number; tn: number } }>;
};

/** Results of scipy and statsmodels on the built-in datasets, confirmed in R. Written by scripts/datasets/reference.py. */
export const REFERENCE = reference as unknown as Reference;

/** How many numbers Python and R agree on. */
export const REFERENCE_COUNT = Object.values(REFERENCE).reduce((sum, entry) => sum + Object.keys(entry.values).length, 0);
