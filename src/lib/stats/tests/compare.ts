import { chi2Sf, fSf, ncfSf, nctCdf, nctSf, normP, normPpf, solve, studentizedRangePpf, studentizedRangeSf, tP, tPpf } from "../math/distributions";
import { mean, quantile, rank, skewness, sorted, sumOfSquares, type Numbers } from "../math/describe";
import { shapiroWilk } from "./normality";
import { keep, option, type Input, type Values } from "./types";

const Z = normPpf(0.975);
/** All differences between two groups fit in memory up to this many. */
export const MOST_PAIRS = 4_000_000;
/** Up to this size of the smaller group, and without ties, the exact distribution of U is counted. */
const EXACT = 8;

/** The standardized effects whose noncentral distribution puts the observed t at its 97.5th and at its 2.5th percentile. */
export function effectInterval(t: number, df: number, scale: number): [number, number] {
  const reach = 3 + Math.abs(t) * 0.1;
  const low = solve((d) => nctSf(t, df, d), 0.025, t - reach, t);
  const high = solve((d) => nctCdf(t, df, d), 0.025, t, t + reach);
  return [low * scale, high * scale];
}

/** Everything about one outcome in two or more groups: the assumptions, the tests that need them, and those that do not. */
export function compare(input: Input): Values {
  const k = option(input, "k");
  const { y, g } = input.columns as { y: Float64Array; g: Float64Array };
  const size = Array<number>(k).fill(0);
  for (const code of g) size[code]!++;
  const groups = size.map((n) => new Float64Array(n));
  const filled = Array<number>(k).fill(0);
  for (let i = 0; i < y.length; i++) groups[g[i]!]![filled[g[i]!]!++] = y[i]!;

  const out: Values = {};
  const means = groups.map((x) => mean(x));
  const ss = groups.map((x, i) => sumOfSquares(x, means[i]));
  const vars = ss.map((s, i) => s / (size[i]! - 1));
  groups.forEach((x, i) => {
    const ordered = sorted(x);
    Object.assign(out, { [`n_${i}`]: size[i], [`mean_${i}`]: means[i], [`sd_${i}`]: Math.sqrt(vars[i]!), [`median_${i}`]: quantile(ordered, 0.5), [`q1_${i}`]: quantile(ordered, 0.25), [`q3_${i}`]: quantile(ordered, 0.75), [`skew_${i}`]: skewness(x) });
    const normal = shapiroWilk(x);
    if (normal) Object.assign(out, { [`w_${i}`]: normal.w, [`wp_${i}`]: normal.p });
  });
  const n = y.length;
  const levene = oneWay(groups.map((x, i) => { const middle = out[`median_${i}`]!; return Float64Array.from(x, (v) => Math.abs(v - middle)); }));
  Object.assign(out, { levene: levene.f, levene_p: levene.p });
  const { ranks, ties } = rank(y);
  const rankSums = Array<number>(k).fill(0);
  for (let i = 0; i < n; i++) rankSums[g[i]!]! += ranks[i]!;
  Object.assign(out, k === 2 ? two() : several());
  return keep(out);

  function two(): Values {
    const [n1, n2] = size as [number, number];
    const difference = means[0]! - means[1]!;
    const df = n - 2;
    const pooled = Math.sqrt((ss[0]! + ss[1]!) / df);
    const root = Math.sqrt(1 / n1 + 1 / n2);
    const t = difference / (pooled * root);
    const half = tPpf(0.975, df) * pooled * root;
    const [dLow, dHigh] = effectInterval(t, df, root);
    const parts = [vars[0]! / n1, vars[1]! / n2] as const;
    const error = Math.sqrt(parts[0] + parts[1]);
    const welch = difference / error;
    const welchDf = (parts[0] + parts[1]) ** 2 / (parts[0] ** 2 / (n1 - 1) + parts[1] ** 2 / (n2 - 1));
    const welchHalf = tPpf(0.975, welchDf) * error;

    const u = rankSums[0]! - (n1 * (n1 + 1)) / 2;
    const exact = Math.min(n1, n2) <= EXACT && ties === 0;
    const spread = Math.sqrt(((n1 * n2) / 12) * (n + 1 - ties / (n * (n - 1))));
    const p = exact ? exactU(u, n1, n2) : normP(Math.max(0, Math.abs(u - (n1 * n2) / 2) - 0.5) / spread);
    const r = (2 * u) / (n1 * n2) - 1;
    const [rLow, rHigh] = fisher(r, Math.sqrt((n + 1) / (3 * n1 * n2)));
    return {
      diff: difference, t, t_df: df, t_p: tP(t, df), diff_low: difference - half, diff_high: difference + half,
      d: difference / pooled, d_low: dLow, d_high: dHigh, g: (difference / pooled) * (1 - 3 / (4 * df - 1)),
      welch_t: welch, welch_df: welchDf, welch_p: tP(welch, welchDf), welch_low: difference - welchHalf, welch_high: difference + welchHalf,
      u, u_p: p, u_exact: exact ? 1 : 0, rb: r, rb_low: rLow, rb_high: rHigh, ...shift(groups[0]!, groups[1]!),
    };
  }

  function several(): Values {
    const f = oneWay(groups);
    const values: Values = { f: f.f, df1: f.d1, df2: f.d2, f_p: f.p, eta2: f.between / (f.between + f.within), omega2: (f.between - f.d1 * (f.within / f.d2)) / (f.between + f.within + f.within / f.d2) };
    // The interval of eta squared, through the noncentral F distributions that fit the observed F.
    const share = (tail: number) => {
      if (fSf(f.f, f.d1, f.d2) > tail) return 0;
      const lambda = solve((l) => ncfSf(f.f, f.d1, f.d2, Math.max(0, l)), tail, 0, f.f * f.d1 + 10);
      return lambda / (lambda + n);
    };
    values.eta2_low = share(0.025);
    values.eta2_high = share(0.975);

    // Welch's test does not assume equal variances: each group counts by how precisely its mean is known.
    const w = vars.map((v, i) => size[i]! / v);
    const total = w.reduce((a, b) => a + b, 0);
    const grand = w.reduce((sum, wi, i) => sum + wi * means[i]!, 0) / total;
    const lambda = w.reduce((sum, wi, i) => sum + (1 - wi / total) ** 2 / (size[i]! - 1), 0);
    const top = w.reduce((sum, wi, i) => sum + wi * (means[i]! - grand) ** 2, 0) / (k - 1);
    values.welch_f = top / (1 + ((2 * (k - 2)) / (k * k - 1)) * lambda);
    values.welch_df2 = (k * k - 1) / (3 * lambda);
    values.welch_fp = fSf(values.welch_f, k - 1, values.welch_df2);

    const correction = 1 - ties / (n ** 3 - n);
    values.h = ((12 / (n * (n + 1))) * rankSums.reduce((sum, r, i) => sum + (r * r) / size[i]!, 0) - 3 * (n + 1)) / correction;
    values.h_p = chi2Sf(values.h, k - 1);
    values.eps2 = values.h / (n - 1);

    const dunn: { key: string; p: number }[] = [];
    const q = studentizedRangePpf(0.95, k, f.d2);
    for (let i = 0; i < k; i++) {
      for (let j = i + 1; j < k; j++) {
        const difference = means[i]! - means[j]!;
        const key = `${i}_${j}`;
        const error = Math.sqrt(((f.within / f.d2) * (1 / size[i]! + 1 / size[j]!)) / 2);
        Object.assign(values, { [`tukey_${key}`]: difference, [`tukey_low_${key}`]: difference - q * error, [`tukey_high_${key}`]: difference + q * error, [`tukey_p_${key}`]: studentizedRangeSf(Math.abs(difference) / error, k, f.d2) });
        // Games–Howell: the same question with each pair's own variances and degrees of freedom.
        const [a, b] = [vars[i]! / size[i]!, vars[j]! / size[j]!];
        const own = Math.sqrt((a + b) / 2);
        const df = (a + b) ** 2 / (a ** 2 / (size[i]! - 1) + b ** 2 / (size[j]! - 1));
        const qOwn = studentizedRangePpf(0.95, k, df);
        Object.assign(values, { [`gh_low_${key}`]: difference - qOwn * own, [`gh_high_${key}`]: difference + qOwn * own, [`gh_p_${key}`]: studentizedRangeSf(Math.abs(difference) / own, k, df) });
        const z = (rankSums[i]! / size[i]! - rankSums[j]! / size[j]!) / Math.sqrt(((n * (n + 1)) / 12 - ties / (12 * (n - 1))) * (1 / size[i]! + 1 / size[j]!));
        values[`dunn_z_${key}`] = z;
        dunn.push({ key, p: normP(z) });
      }
    }
    for (const { key, p } of holm(dunn)) values[`dunn_p_${key}`] = p;
    return values;
  }
}

/** Holm's correction for asking several questions at once: the smallest p counts m times, the next m − 1 times, and so on. */
export function holm<T extends { p: number }>(tests: T[]): T[] {
  const ordered = [...tests].sort((a, b) => a.p - b.p);
  let highest = 0;
  return ordered.map((t, i) => ({ ...t, p: (highest = Math.max(highest, Math.min(1, t.p * (ordered.length - i)))) }));
}

function oneWay(groups: Numbers[]) {
  const n = groups.reduce((sum, x) => sum + x.length, 0);
  const means = groups.map((x) => mean(x));
  const grand = groups.reduce((sum, x, i) => sum + x.length * means[i]!, 0) / n;
  const between = groups.reduce((sum, x, i) => sum + x.length * (means[i]! - grand) ** 2, 0);
  const within = groups.reduce((sum, x, i) => sum + sumOfSquares(x, means[i]), 0);
  const [d1, d2] = [groups.length - 1, n - groups.length];
  const f = between / d1 / (within / d2);
  return { f, d1, d2, between, within, p: fSf(f, d1, d2) };
}

/** An interval for a correlation, on Fisher's scale where its error is the same everywhere. */
export function fisher(r: number, error: number): [number, number] {
  if (Math.abs(r) >= 1) return [r, r];
  return [Math.tanh(Math.atanh(r) - Z * error), Math.tanh(Math.atanh(r) + Z * error)];
}

/** The two-sided exact p value of U, from the number of ways to reach each U when both groups are alike. */
function exactU(u: number, n1: number, n2: number): number {
  const most = n1 * n2;
  let ways = new Float64Array(most + 1);
  ways[0] = 1;
  // The counts are the coefficients of the Gaussian binomial ∏ (1 − q^(n2+i)) / (1 − q^i).
  for (let i = 1; i <= n1; i++) {
    const next = Float64Array.from(ways);
    for (let j = most; j >= n2 + i; j--) next[j]! -= ways[j - n2 - i]!;
    for (let j = i; j <= most; j++) next[j]! += next[j - i]!;
    ways = next;
  }
  const all = ways.reduce((a, b) => a + b, 0);
  let tail = 0;
  for (let j = Math.ceil(Math.max(u, most - u)); j <= most; j++) tail += ways[j]!;
  return Math.min(1, (2 * tail) / all);
}

/** The Hodges–Lehmann estimate: the median of all differences between a value of one group and a value of the other. */
function shift(a: Numbers, b: Numbers): Values {
  const pairs = a.length * b.length;
  if (pairs > MOST_PAIRS) return {};
  const all = new Float64Array(pairs);
  for (let i = 0, at = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) all[at++] = a[i]! - b[j]!;
  all.sort();
  const k = Math.max(0, Math.floor(pairs / 2 - Z * Math.sqrt((pairs * (a.length + b.length + 1)) / 12)));
  return { shift: quantile(all, 0.5), shift_low: all[k]!, shift_high: all[pairs - k - 1]! };
}

const largest = (most: number, v: number) => Math.max(most, Math.abs(v));

/** Two measurements of the same cases. Only the differences matter, so the assumption is about them. */
export function paired(input: Input): Values {
  const { a, b } = input.columns as { a: Float64Array; b: Float64Array };
  // 2.3 − 2.0 and 1.3 − 1.0 differ in the sixteenth digit. Without rounding, Wilcoxon's test would not see that they are equal.
  const unit = 10 ** (12 - Math.ceil(Math.log10(Math.max(1e-290, a.reduce(largest, 0), b.reduce(largest, 0)))));
  const d = Float64Array.from(a, (v, i) => Math.round((v - b[i]!) * unit) / unit);
  const n = d.length;
  const m = mean(d);
  const spread = Math.sqrt(sumOfSquares(d, m) / (n - 1));
  const error = spread / Math.sqrt(n);
  const t = m / error;
  const half = tPpf(0.975, n - 1) * error;
  const [low, high] = effectInterval(t, n - 1, 1 / Math.sqrt(n));
  const normal = shapiroWilk(d);
  const out: Values = { n, mean_a: mean(a), mean_b: mean(b), sd_a: Math.sqrt(sumOfSquares(a) / (n - 1)), sd_b: Math.sqrt(sumOfSquares(b) / (n - 1)), median_a: quantile(sorted(a), 0.5), median_b: quantile(sorted(b), 0.5), median_diff: quantile(sorted(d), 0.5), diff: m, sd_diff: spread, skew: skewness(d), t, df: n - 1, p: tP(t, n - 1), low: m - half, high: m + half, dz: m / spread, dz_low: low, dz_high: high };
  if (normal) Object.assign(out, { w: normal.w, wp: normal.p });

  // Wilcoxon's test drops the cases that did not change.
  const moved = d.filter((v) => v !== 0);
  const r = moved.length;
  if (!r) return keep(out);
  const { ranks, ties } = rank(moved.map(Math.abs));
  const up = moved.reduce((sum, v, i) => sum + (v > 0 ? ranks[i]! : 0), 0);
  const total = (r * (r + 1)) / 2;
  const exact = r <= 25 && ties === 0 && r === n;
  const z = Math.max(0, Math.abs(up - total / 2) - 0.5) / Math.sqrt((r * (r + 1) * (2 * r + 1)) / 24 - ties / 48);
  const rb = (2 * up) / total - 1;
  const [rLow, rHigh] = fisher(rb, Math.sqrt((2 * r ** 3 + 3 * r ** 2 + r) / 6) / total);
  return keep({ ...out, moved: r, v: up, v_p: exact ? exactV(up, r) : normP(z), v_exact: exact ? 1 : 0, rb, rb_low: rLow, rb_high: rHigh });
}

function exactV(v: number, n: number): number {
  const total = (n * (n + 1)) / 2;
  const ways = new Float64Array(total + 1);
  ways[0] = 1;
  for (let i = 1; i <= n; i++) for (let j = total; j >= i; j--) ways[j]! += ways[j - i]!;
  let tail = 0;
  for (let j = Math.max(v, total - v); j <= total; j++) tail += ways[j]!;
  return Math.min(1, (2 * tail) / 2 ** n);
}
