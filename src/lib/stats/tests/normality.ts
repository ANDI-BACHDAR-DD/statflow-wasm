import { normPpf, normSf } from "../math/distributions";
import { sorted, type Numbers } from "../math/describe";

const poly = (c: number[], x: number) => c.reduceRight((sum, k) => sum * x + k, 0);

/**
 * The Shapiro–Wilk test, after Royston's algorithm AS R94, which R and scipy use as well. It is made for 3 to 5,000 values.
 * With more, it calls every real dataset not normal, so the callers leave it out.
 */
export function shapiroWilk(values: Numbers): { w: number; p: number } | undefined {
  const x = sorted(values);
  const n = x.length;
  if (n < 3 || n > 5000 || x[0] === x[n - 1]) return undefined;
  const half = Math.floor(n / 2);
  const a = new Float64Array(half);
  if (n === 3) a[0] = Math.SQRT1_2;
  else {
    const m = Float64Array.from({ length: half }, (_, i) => normPpf((i + 1 - 0.375) / (n + 0.25)));
    const total = 2 * m.reduce((sum, v) => sum + v * v, 0);
    const root = Math.sqrt(total);
    const r = 1 / Math.sqrt(n);
    const first = poly([0, 0.221157, -0.147981, -2.07119, 4.434685, -2.706056], r) - m[0]! / root;
    let [from, scale] = [1, 0];
    if (n > 5) {
      const second = -m[1]! / root + poly([0, 0.042981, -0.293762, -1.752461, 5.682633, -3.582633], r);
      scale = Math.sqrt((total - 2 * m[0]! ** 2 - 2 * m[1]! ** 2) / (1 - 2 * first ** 2 - 2 * second ** 2));
      a[1] = second;
      from = 2;
    } else scale = Math.sqrt((total - 2 * m[0]! ** 2) / (1 - 2 * first ** 2));
    a[0] = first;
    for (let i = from; i < half; i++) a[i] = -m[i]! / scale;
  }
  // 1 − W is computed directly, because W is so close to 1 that subtracting it later would cost most of its digits.
  const mean = x.reduce((sum, v) => sum + v, 0) / n;
  const weight = (i: number) => (i < half ? -a[i]! : n - 1 - i < half ? a[n - 1 - i]! : 0);
  let [ssx, ssa, sax] = [0, 0, 0];
  for (let i = 0; i < n; i++) { const [d, c] = [x[i]! - mean, weight(i)]; ssx += d * d; ssa += c * c; sax += c * d; }
  const both = Math.sqrt(ssa * ssx);
  const rest = ((both - sax) * (both + sax)) / (ssa * ssx);
  const w = 1 - rest;
  if (n === 3) return { w, p: Math.max(0, 1.90985931710274 * (Math.asin(Math.sqrt(w)) - 1.0471975511966)) };
  let y = Math.log(rest);
  const log = Math.log(n);
  let [m, s] = [0, 0];
  if (n <= 11) {
    const gamma = poly([-2.273, 0.459], n);
    if (y >= gamma) return { w, p: 1e-99 };
    y = -Math.log(gamma - y);
    m = poly([0.544, -0.39978, 0.025054, -6.714e-4], n);
    s = Math.exp(poly([1.3822, -0.77857, 0.062767, -0.0020322], n));
  } else {
    m = poly([-1.5861, -0.31082, -0.083751, 0.0038915], log);
    s = Math.exp(poly([-0.4803, -0.082676, 0.0030302], log));
  }
  return { w, p: normSf((y - m) / s) };
}
