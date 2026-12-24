import { fPpf, ncfSf, nctCdf, nctSf, solve, tPpf } from "../math/distributions";
import { option, type Input, type Values } from "./types";

export const DESIGNS = ["independent", "paired", "anova"] as const;
export type Design = (typeof DESIGNS)[number];

/** The chance of finding an effect of this size, two-sided. `n` is the size of each group, or the number of pairs. */
export function power(design: Design, effect: number, n: number, alpha: number, k: number): number {
  if (design === "anova") {
    const [d1, d2] = [k - 1, k * n - k];
    return ncfSf(fPpf(1 - alpha, d1, d2), d1, d2, effect * effect * k * n);
  }
  const df = design === "paired" ? n - 1 : 2 * n - 2;
  const delta = effect * Math.sqrt(design === "paired" ? n : n / 2);
  const critical = tPpf(1 - alpha / 2, df);
  return nctSf(critical, df, delta) + nctCdf(-critical, df, delta);
}

/** The smallest group size with this power, before rounding up. */
export const sampleSize = (design: Design, effect: number, target: number, alpha: number, k: number) => {
  if (power(design, effect, 2.0001, alpha, k) >= target) return 2;
  return Math.exp(solve((x) => power(design, effect, Math.exp(x), alpha, k), target, Math.log(3), Math.log(100)));
};

export function powerValues(input: Input): Values {
  const design = DESIGNS[option(input, "design")]!;
  const [effect, alpha, n, k] = [option(input, "effect"), option(input, "alpha"), option(input, "n"), option(input, "k", 2)];
  return { power: power(design, effect, n, alpha, k), n80: sampleSize(design, effect, 0.8, alpha, k), n90: sampleSize(design, effect, 0.9, alpha, k) };
}
