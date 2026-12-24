import { AppError } from "@/lib/errors";
import { tP, tPpf } from "../math/distributions";
import { mean, sumOfSquares, variance, type Numbers } from "../math/describe";
import { fitLogit } from "./models";
import { keep, option, series, type Input, type Values } from "./types";

/** Takes the mean of every unit and of every period out of a column, over and over until neither is left. */
function within(values: Numbers, unit: Numbers, time: Numbers, units: number, times: number): Float64Array {
  const x = Float64Array.from(values);
  const [sumU, countU, sumT, countT] = [new Float64Array(units), new Float64Array(units), new Float64Array(times), new Float64Array(times)];
  for (let i = 0; i < x.length; i++) { countU[unit[i]!]!++; countT[time[i]!]!++; }
  for (let round = 0; round < 10_000; round++) {
    let largest = 0;
    for (const [code, sum, count] of [[unit, sumU, countU], [time, sumT, countT]] as const) {
      sum.fill(0);
      for (let i = 0; i < x.length; i++) sum[code[i]!]! += x[i]!;
      for (let g = 0; g < sum.length; g++) { sum[g] = count[g] ? sum[g]! / count[g]! : 0; largest = Math.max(largest, Math.abs(sum[g]!)); }
      for (let i = 0; i < x.length; i++) x[i]! -= sum[code[i]!]!;
    }
    if (round && largest < 1e-12) break;
  }
  return x;
}

/** The effect of one column in a regression with a level for each unit and each period, and errors clustered by unit. */
function twoWay(y: Numbers, x: Numbers, unit: Numbers, time: Numbers) {
  const [units, times] = [unit, time].map((c) => Array.from(c).reduce((a, b) => Math.max(a, b), 0) + 1) as [number, number];
  const [ry, rx] = [within(y, unit, time, units, times), within(x, unit, time, units, times)];
  const n = y.length;
  let [xx, xy] = [0, 0];
  for (let i = 0; i < n; i++) { xx += rx[i]! ** 2; xy += rx[i]! * ry[i]!; }
  if (xx < 1e-9 * sumOfSquares(x)) throw new AppError(422, "NO_CONTRAST", "The treatment never changes within a unit, so there is no before and after to compare.");
  const b = xy / xx;
  const score = new Float64Array(units);
  for (let i = 0; i < n; i++) score[unit[i]!]! += rx[i]! * (ry[i]! - b * rx[i]!);
  const clusters = new Set(Array.from(unit)).size;
  const parameters = clusters + new Set(Array.from(time)).size; // both sets of levels, less one, plus the effect
  const factor = (clusters / (clusters - 1)) * ((n - 1) / (n - parameters));
  const se = Math.sqrt(factor * score.reduce((sum, s) => sum + s * s, 0)) / xx;
  return { b, se, t: b / se, p: tP(b / se, clusters - 1), df: clusters - 1, clusters };
}

/** Difference-in-differences: did the treated change more than the others when the treatment began? */
export function did(input: Input): Values {
  const { y, treated, post, unit, time } = input.columns as Record<string, Float64Array>;
  const n = y!.length;
  const cells = [0, 1].map((t) => [0, 1].map((p) => y!.filter((_, i) => treated![i] === t && post![i] === p)));
  if (cells.flat().some((c) => !c.length)) throw new AppError(422, "EMPTY_CELL", "Each group needs rows from before and from after the change.");
  const out: Values = { n, n_treated: treated!.reduce((a, b) => a + b, 0) };
  cells.forEach((row, t) => row.forEach((c, p) => { out[`mean_${t}_${p}`] = mean(c); }));
  const effect = Float64Array.from(treated!, (t, i) => t * post![i]!);
  const report = (e: { b: number; se: number; t: number; p: number; df: number }) => {
    const half = tPpf(0.975, e.df) * e.se;
    return { att: e.b, se: e.se, t: e.t, p: e.p, df: e.df, att_low: e.b - half, att_high: e.b + half };
  };
  if (!unit || !time) {
    // Different people before and after: four means, each with its own spread (HC1).
    const b = mean(cells[1]![1]!) - mean(cells[1]![0]!) - mean(cells[0]![1]!) + mean(cells[0]![0]!);
    const se = Math.sqrt((n / (n - 4)) * cells.flat().reduce((sum, c) => sum + sumOfSquares(c) / c.length ** 2, 0));
    return keep({ ...out, ...report({ b, se, t: b / se, p: tP(b / se, n - 4), df: n - 4 }) });
  }
  const main = twoWay(y!, effect, unit, time);
  Object.assign(out, report(main), { units: main.clusters, units_treated: new Set(Array.from(unit).filter((_, i) => treated![i])).size });
  // Parallel trends: before the change, did the gap between the groups already grow or shrink?
  const before = Array.from(post!.keys()).filter((i) => !post![i]);
  const pick = (c: Numbers) => Float64Array.from(before, (i) => c[i]!);
  if (new Set(before.map((i) => time[i]!)).size > 1) {
    const slope = twoWay(pick(y!), pick(Float64Array.from(treated!, (t, i) => t * time[i]!)), pick(unit), pick(time));
    Object.assign(out, { pre_slope: slope.b, pre_t: slope.t, pre_p: slope.p });
  }
  return keep(out);
}

/** Pairs each treated case with the untreated one that was most likely to be treated too, and compares within the pairs. */
export function psm(input: Input): Values {
  const { t, y } = input.columns as { t: Float64Array; y: Float64Array };
  const x = series(input.columns);
  const { score } = fitLogit(t, x);
  const caliper = option(input, "caliper", 0.2) * Math.sqrt(variance(score));
  const rows = Array.from(t.keys());
  const [treated, controls] = [rows.filter((i) => t[i]), rows.filter((i) => !t[i])];
  if (treated.length * controls.length > 2e9) throw new AppError(422, "TOO_MANY", "Matching compares every treated case with every other one. With this many rows it would take too long in a browser.");
  // The highest scores first: they have the fewest candidates.
  const queue = [...treated].sort((a, b) => score[b]! - score[a]! || a - b);
  const free = new Uint8Array(controls.length).fill(1);
  const pairs: [number, number][] = [];
  for (const i of queue) {
    let [best, distance] = [-1, Infinity];
    for (let c = 0; c < controls.length; c++) {
      const d = Math.abs(score[controls[c]!]! - score[i]!);
      if (free[c] && d < distance) [best, distance] = [c, d];
    }
    if (best >= 0 && distance <= caliper) { free[best] = 0; pairs.push([i, controls[best]!]); }
  }
  if (pairs.length < 3) throw new AppError(422, "NO_MATCHES", "Almost no treated case has a similar untreated one, so matching cannot answer this.");
  const gaps = Float64Array.from(pairs, ([a, b]) => y[a]! - y[b]!);
  const n = pairs.length;
  const att = mean(gaps);
  const se = Math.sqrt(variance(gaps) / n);
  const half = tPpf(0.975, n - 1) * se;
  const out: Values = { n: t.length, treated: treated.length, controls: controls.length, pairs: n, caliper, att, se, t: att / se, p: tP(att / se, n - 1), att_low: att - half, att_high: att + half, naive: mean(treated.map((i) => y[i]!)) - mean(controls.map((i) => y[i]!)) };
  x.forEach((c, j) => {
    const pick = (list: number[]) => list.map((i) => c[i]!);
    const spread = Math.sqrt((variance(pick(treated)) + variance(pick(controls))) / 2);
    out[`smd_before_${j}`] = (mean(pick(treated)) - mean(pick(controls))) / spread;
    out[`smd_after_${j}`] = (mean(pick(pairs.map(([a]) => a))) - mean(pick(pairs.map(([, b]) => b)))) / spread;
  });
  return keep(out);
}
