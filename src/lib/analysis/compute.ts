import { mean, quantile, sorted, variance, type Numbers } from "@/lib/stats/math/describe";
import { normPpf } from "@/lib/stats/math/distributions";
import { runTest } from "@/lib/stats/tests";
import { rocPoints } from "@/lib/stats/tests/models";
import { bestStart, clusterScan, zScores } from "@/lib/stats/tests/multivariate";
import { DESIGNS, power } from "@/lib/stats/tests/power";
import { option, series, type Input, type Values } from "@/lib/stats/tests/types";
import type { Box } from "@/lib/stats/types";

export type Cloud = { from: number; to: number; trimmed: boolean; groups: { n: number; density: number[]; box: Box; points: number[] }[] };
export type Normal = { quantiles: [number, number][]; points: [number, number][] };
export type Spread = { bins: { x: number; low: number; mid: number; high: number }[]; points: [number, number][] };
/** Curves for the figures. What is called "points" are single cases, for this tab alone: see Figure in stats/types.ts. */
export type Extras = { cloud?: Cloud; roc?: [number, number][]; scan?: { k: number; silhouette: number }[]; curve?: [number, number][]; /** Against a normal distribution: each group, the differences, or the residuals. */ normal?: Normal[]; spread?: Spread };
export type Computed = { values: Values; extras: Extras; /** What Python has to be given to repeat the test. */ options: Input["options"] };

const POINTS = 96;
/** From here on, the outermost half percent is left off the axis. Otherwise one value in fifty thousand decides its length. */
const MANY = 2000;

/** Smooth distributions on one axis (a Gaussian kernel with Scott's width), and the numbers of a box plot. */
export function cloudOf(groups: Numbers[]): Cloud {
  const ordered = groups.map((g) => sorted(g));
  const trimmed = ordered.some((g) => g.length > MANY);
  const edge = (share: number) => ordered.map((g) => quantile(g, share));
  let [from, to] = [Math.min(...edge(trimmed ? 0.005 : 0)), Math.max(...edge(trimmed ? 0.995 : 1))];
  if (from === to) [from, to] = [from - 1, to + 1];
  return {
    from, to, trimmed,
    groups: ordered.map((g) => {
      const n = g.length;
      const width = Math.sqrt(variance(g)) * n ** -0.2;
      // Two thousand evenly spaced quantiles draw the same curve as a million values.
      const sample = n > MANY ? Float64Array.from({ length: MANY }, (_, i) => quantile(g, (i + 0.5) / MANY)) : g;
      const density = Array.from({ length: POINTS }, (_, i) => {
        const at = from + (i / (POINTS - 1)) * (to - from);
        let sum = 0;
        for (const v of sample) sum += Math.exp(-0.5 * ((at - v) / width) ** 2);
        return Number((sum / (sample.length * width * Math.sqrt(2 * Math.PI))).toPrecision(5));
      });
      const [q1, median, q3] = [0.25, 0.5, 0.75].map((p) => quantile(g, p)) as [number, number, number];
      const reach = 1.5 * (q3 - q1);
      const inside = g.filter((v) => v >= q1 - reach && v <= q3 + reach);
      return { n, density, box: { low: Math.max(from, inside[0]!), q1, median, q3, high: Math.min(to, inside.at(-1)!), mean: mean(g) }, points: evenly(g, SHOWN).filter((v) => v >= from && v <= to) };
    }),
  };
}

/** At most this many cases are drawn one by one. More would only make a solid band. */
const SHOWN = 300;
const evenly = (ordered: Numbers, most: number): number[] => (ordered.length <= most ? Array.from(ordered) : Array.from({ length: most }, (_, i) => ordered[Math.floor(((i + 0.5) * ordered.length) / most)]!));

/** How far the ordered values are from where a normal distribution would put them. */
export function normalPlot(values: Numbers): Normal {
  const [m, s] = [mean(values), Math.sqrt(variance(values))];
  const z = sorted(values).map((v) => (v - m) / s);
  const n = z.length;
  const shown = Math.min(n, SHOWN);
  // A summary for the saved figure: far fewer quantiles than cases, so that it does not hold the cases.
  const few = Math.max(6, Math.min(40, Math.floor(n / 4)));
  const round = (v: number) => Number(v.toPrecision(5));
  return {
    quantiles: Array.from({ length: few }, (_, i) => (i + 0.5) / few).map((p) => [round(normPpf(p)), round(quantile(z, p))]),
    points: Array.from({ length: shown }, (_, i) => Math.floor(((i + 0.5) * n) / shown)).map((i) => [round(normPpf((i + 0.5) / n)), round(z[i]!)]),
  };
}

/** Residuals over the predictions. Where the model fits, the medians stay near zero and the spread stays the same. */
function spreadOf(fitted: Numbers, residuals: Numbers): Spread {
  const order = Array.from({ length: fitted.length }, (_, i) => i).sort((a, b) => fitted[a]! - fitted[b]!);
  const count = Math.max(3, Math.min(14, Math.floor(order.length / 10)));
  const round = (v: number) => Number(v.toPrecision(6));
  const step = Math.max(1, Math.floor(order.length / SHOWN));
  return {
    bins: Array.from({ length: count }, (_, i) => {
      const part = order.slice(Math.floor((i * order.length) / count), Math.floor(((i + 1) * order.length) / count));
      const own = sorted(part.map((k) => residuals[k]!));
      return { x: round(mean(part.map((k) => fitted[k]!))), low: round(quantile(own, 0.25)), mid: round(quantile(own, 0.5)), high: round(quantile(own, 0.75)) };
    }),
    points: order.filter((_, i) => i % step === 0).slice(0, SHOWN + 50).map((k) => [round(fitted[k]!), round(residuals[k]!)]),
  };
}

function powerCurve(input: Input): [number, number][] {
  const [design, effect, alpha, k, n] = [DESIGNS[option(input, "design")]!, option(input, "effect"), option(input, "alpha"), option(input, "k", 2), option(input, "n")];
  // Far enough to see the curve flatten, and to show the size that was asked about.
  let end = 10;
  while (end < 1e6 && (power(design, effect, end, alpha, k) < 0.97 || end < n)) end *= 1.15;
  return Array.from({ length: 60 }, (_, i) => 3 + (i / 59) * (end - 3)).map((x) => [x, power(design, effect, x, alpha, k)]);
}

/** One test and the curves of its figure. Runs in a worker, so that the page keeps answering. */
export function compute(input: Input): Computed {
  let { options } = input;
  const extras: Extras = {};
  if (input.kind === "kmeans") {
    // Starting points are tried out on a sample. The clusters themselves are then made from every row.
    const z = zScores(series(input.columns));
    const step = Math.max(1, Math.floor(z[0]!.length / 5000));
    const sample = z.map((c) => c.filter((_, i) => i % step === 0));
    options = { ...options, start: bestStart(sample, option(input, "k")) };
    extras.scan = clusterScan(sample);
  }
  const values = runTest({ ...input, options });
  if (input.kind === "compare") extras.cloud = cloudOf(Array.from({ length: option(input, "k") }, (_, i) => input.columns.y!.filter((_v, k) => input.columns.g![k] === i)));
  if (input.kind === "compare") extras.normal = Array.from({ length: option(input, "k") }, (_, i) => normalPlot(input.columns.y!.filter((_v, k) => input.columns.g![k] === i)));
  if (input.kind === "paired") {
    extras.cloud = cloudOf([input.columns.a!, input.columns.b!]);
    extras.normal = [normalPlot(input.columns.a!.map((v, i) => v - input.columns.b![i]!))];
  }
  if (input.kind === "linear") {
    const x = series(input.columns);
    const fitted = input.columns.y!.map((_, i) => x.reduce((sum, c, j) => sum + values[`b_${j + 1}`]! * c[i]!, values.b_0!));
    const residuals = input.columns.y!.map((v, i) => v - fitted[i]!);
    extras.normal = [normalPlot(residuals)];
    extras.spread = spreadOf(fitted, residuals);
  }
  if (input.kind === "logistic") extras.roc = rocPoints(input.columns.y!, series(input.columns));
  if (input.kind === "power") extras.curve = powerCurve(input);
  return { values, extras, options };
}

/** How far the two engines may be apart. Both work with sixteen digits and stop iterating at about ten. */
const TOLERANCE = 1e-5;
export type Agreement = { compared: number; different: string[] };
export function agreement(ours: Values, theirs: Values): Agreement {
  const names = [...new Set([...Object.keys(ours), ...Object.keys(theirs)])];
  const different = names.filter((name) => {
    const [a, b] = [ours[name], theirs[name]];
    return a === undefined || b === undefined || Math.abs(a - b) > TOLERANCE * Math.max(Math.abs(a), Math.abs(b)) + 1e-9;
  });
  return { compared: names.length, different };
}
