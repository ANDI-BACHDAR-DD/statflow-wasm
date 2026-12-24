export type Numbers = ArrayLike<number>;

export function mean(x: Numbers): number {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i]!;
  const first = sum / x.length;
  // A second pass takes out most of what rounding did in the first.
  let rest = 0;
  for (let i = 0; i < x.length; i++) rest += x[i]! - first;
  return first + rest / x.length;
}
export function sumOfSquares(x: Numbers, m = mean(x)): number {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += (x[i]! - m) ** 2;
  return sum;
}
export const variance = (x: Numbers) => sumOfSquares(x) / (x.length - 1);
export const sd = (x: Numbers) => Math.sqrt(variance(x));
export const sorted = (x: Numbers) => Float64Array.from(x).sort();

/** A quantile between two values is interpolated, as in R, numpy and DuckDB's quantile_cont. */
export function quantile(ordered: Numbers, p: number): number {
  const at = (ordered.length - 1) * p;
  const low = Math.floor(at);
  const high = Math.min(low + 1, ordered.length - 1);
  return ordered[low]! + (at - low) * (ordered[high]! - ordered[low]!);
}

/** The adjusted Fisher–Pearson coefficient, the one SPSS and pandas print. */
export function skewness(x: Numbers): number {
  const n = x.length;
  const m = mean(x);
  let [s2, s3] = [0, 0];
  for (let i = 0; i < n; i++) { const d = x[i]! - m; s2 += d * d; s3 += d * d * d; }
  return n < 3 || !s2 ? 0 : ((n * Math.sqrt(n - 1)) / (n - 2)) * (s3 / s2 ** 1.5);
}

/** Ranks from 1, where equal values share the average of their places. `ties` is the sum of t³ − t over the groups of equals. */
export function rank(x: Numbers): { ranks: Float64Array; ties: number } {
  const order = Uint32Array.from({ length: x.length }, (_, i) => i).sort((a, b) => x[a]! - x[b]!);
  const ranks = new Float64Array(x.length);
  let ties = 0;
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && x[order[j + 1]!] === x[order[i]!]) j++;
    const size = j - i + 1;
    for (let k = i; k <= j; k++) ranks[order[k]!] = (i + j) / 2 + 1;
    ties += size ** 3 - size;
    i = j + 1;
  }
  return { ranks, ties };
}

export function correlation(x: Numbers, y: Numbers): number {
  const [mx, my] = [mean(x), mean(y)];
  let [xy, xx, yy] = [0, 0, 0];
  for (let i = 0; i < x.length; i++) { const [a, b] = [x[i]! - mx, y[i]! - my]; xy += a * b; xx += a * a; yy += b * b; }
  return xy / Math.sqrt(xx * yy);
}
