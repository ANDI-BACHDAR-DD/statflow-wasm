/**
 * The probability distributions behind every p value, to about ten correct digits. The tests compare them with scipy and R.
 * Tails are computed as tails: 1 − cdf would turn every p below 1e-16 into zero.
 */
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function lgamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  if (x > 30) {
    // Stirling's series: the shorter road for the large arguments that large samples bring.
    const z = 1 / (x * x);
    return (x - 0.5) * Math.log(x) - x + 0.91893853320467274 + (1 / 12 - z * (1 / 360 - z * (1 / 1260 - z / 1680))) / x;
  }
  let sum = LANCZOS[0]!;
  for (let i = 1; i < 9; i++) sum += LANCZOS[i]! / (x - 1 + i);
  const t = x + 6.5;
  return 0.91893853320467274 + (x - 0.5) * Math.log(t) - t + Math.log(sum);
}

/** I_x(a, b), the regularized incomplete beta function, by its continued fraction (Lentz). `y` is 1 − x, given apart so it keeps its digits. */
export function betainc(a: number, b: number, x: number, y = 1 - x): number {
  if (x <= 0) return 0;
  if (y <= 0) return 1;
  if (x > (a + 1) / (a + b + 2)) return 1 - fraction(b, a, y, x);
  return fraction(a, b, x, y);
}
function fraction(a: number, b: number, x: number, y: number): number {
  const front = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(y)) / a;
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < tiny ? tiny : d);
  let h = d;
  for (let m = 1; m < 5000; m++) {
    let term = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 + term * d; c = 1 + term / c;
    d = 1 / (Math.abs(d) < tiny ? tiny : d); if (Math.abs(c) < tiny) c = tiny;
    h *= d * c;
    term = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 + term * d; c = 1 + term / c;
    d = 1 / (Math.abs(d) < tiny ? tiny : d); if (Math.abs(c) < tiny) c = tiny;
    const step = d * c;
    h *= step;
    if (Math.abs(step - 1) < 1e-15) break;
  }
  return front * h;
}

/** Q(a, x), the upper regularized incomplete gamma function. */
export function gammaincc(a: number, x: number): number {
  if (x <= 0) return 1;
  const front = Math.exp(a * Math.log(x) - x - lgamma(a));
  if (x < a + 1) {
    let [sum, term] = [1 / a, 1 / a];
    for (let n = 1; n < 100000; n++) {
      term *= x / (a + n);
      sum += term;
      if (term < sum * 1e-16) break;
    }
    return 1 - front * sum;
  }
  let b = x + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 100000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const step = d * c;
    h *= step;
    if (Math.abs(step - 1) < 1e-15) break;
  }
  return front * h;
}

export const chi2Sf = (x: number, df: number) => gammaincc(df / 2, x / 2);
/** Upper tail of the standard normal distribution. */
export const normSf = (z: number): number => (z < 0 ? 1 - normSf(-z) : z < 38 ? 0.5 * gammaincc(0.5, (z * z) / 2) : 0);
export const normCdf = (z: number) => normSf(-z);
/** Two-sided p value of a z statistic. */
export const normP = (z: number) => Math.min(1, 2 * normSf(Math.abs(z)));

/** Wichura's AS 241, correct to about sixteen digits. */
export function normPpf(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const q = p - 0.5;
  const poly = (c: number[], r: number) => c.reduceRight((sum, k) => sum * r + k, 0);
  if (Math.abs(q) <= 0.425) {
    const r = 0.180625 - q * q;
    return (q * poly([3.387132872796366608, 133.14166789178437745, 1971.5909503065514427, 13731.693765509461125, 45921.953931549871457, 67265.770927008700853, 33430.575583588128105, 2509.0809287301226727], r)) /
      poly([1, 42.313330701600911252, 687.1870074920579083, 5394.1960214247511077, 21213.794301586595867, 39307.89580009271061, 28729.085735721942674, 5226.495278852545925], r);
  }
  let r = Math.sqrt(-Math.log(q < 0 ? p : 1 - p));
  let value: number;
  if (r <= 5) {
    r -= 1.6;
    value = poly([1.42343711074968357734, 4.6303378461565452959, 5.7694972214606914055, 3.64784832476320460504, 1.27045825245236838258, 0.24178072517745061177, 0.0227238449892691845833, 7.7454501427834140764e-4], r) /
      poly([1, 2.05319162663775882187, 1.6763848301838038494, 0.68976733498510000455, 0.14810397642748007459, 0.0151986665636164571966, 5.475938084995344946e-4, 1.05075007164441684324e-9], r);
  } else {
    r -= 5;
    value = poly([6.6579046435011037772, 5.4637849111641143699, 1.7848265399172913358, 0.29656057182850489123, 0.026532189526576123093, 0.0012426609473880784386, 2.71155556874348757815e-5, 2.01033439929228813265e-7], r) /
      poly([1, 0.59983220655588793769, 0.13692988092273580531, 0.0148753612908506148525, 7.868691311456132591e-4, 1.8463183175100546818e-5, 1.4215117583164458887e-7, 2.04426310338993978564e-15], r);
  }
  return q < 0 ? -value : value;
}

export const tSf = (t: number, df: number): number => (t < 0 ? 1 - tSf(-t, df) : 0.5 * betainc(df / 2, 0.5, df / (df + t * t), (t * t) / (df + t * t)));
/** Two-sided p value of a t statistic. */
export const tP = (t: number, df: number) => Math.min(1, 2 * tSf(Math.abs(t), df));
export const fSf = (f: number, d1: number, d2: number) => (f <= 0 ? 1 : betainc(d2 / 2, d1 / 2, d2 / (d2 + d1 * f), (d1 * f) / (d2 + d1 * f)));

/** Where a decreasing or increasing function crosses `target`, by bisection with secant steps (Illinois). */
export function solve(f: (x: number) => number, target: number, low: number, high: number): number {
  let [a, b, fa, fb] = [low, high, f(low) - target, f(high) - target];
  for (let i = 0; i < 60 && fa * fb > 0; i++) {
    const width = b - a;
    if (Math.abs(fa) < Math.abs(fb)) fa = f((a -= width)) - target;
    else fb = f((b += width)) - target;
  }
  if (fa * fb > 0) return NaN;
  let side = 0;
  for (let i = 0; i < 200; i++) {
    const middle = i % 8 === 7 ? (a + b) / 2 : (a * fb - b * fa) / (fb - fa);
    const fm = f(middle) - target;
    if (fm === 0 || Math.abs(b - a) < 1e-13 * (Math.abs(a) + Math.abs(b)) + 1e-300) return middle;
    if (fm * fb > 0) { [b, fb] = [middle, fm]; if (side === -1) fa /= 2; side = -1; } else { [a, fa] = [middle, fm]; if (side === 1) fb /= 2; side = 1; }
  }
  return (a + b) / 2;
}

export const tPpf = (p: number, df: number): number => {
  if (p === 0.5) return 0;
  if (p < 0.5) return -tPpf(1 - p, df);
  const z = normPpf(p);
  return solve((t) => tSf(t, df), 1 - p, z, z * 1.5 + 1);
};
export const fPpf = (p: number, d1: number, d2: number) => Math.exp(solve((x) => fSf(Math.exp(x), d1, d2), 1 - p, -1, 1));

/** Nodes and weights of Gauss–Legendre quadrature on [−1, 1]. */
function legendre(n: number): [number, number][] {
  return Array.from({ length: n }, (_, i): [number, number] => {
    let x = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5));
    for (;;) {
      let [p0, p1] = [1, x];
      for (let k = 2; k <= n; k++) [p0, p1] = [p1, ((2 * k - 1) * x * p1 - (k - 1) * p0) / k];
      const slope = (n * (x * p1 - p0)) / (x * x - 1);
      const step = p1 / slope;
      x -= step;
      if (Math.abs(step) < 1e-15) return [x, 2 / ((1 - x * x) * slope * slope)];
    }
  });
}
const NODES = legendre(96);

/** The mean of g(s), where s is an estimated standard deviation divided by the true one, with `df` degrees of freedom. */
function overScale(df: number, g: (s: number) => number): number {
  const spread = 1 / Math.sqrt(2 * df);
  const [low, high] = [Math.max(0, 1 - 9 * spread), 1 + 10 * spread];
  const log = Math.log(2) + (df / 2) * Math.log(df / 2) - lgamma(df / 2);
  let sum = 0;
  for (const [x, w] of NODES) {
    const s = ((high - low) * x + high + low) / 2;
    if (s > 0) sum += w * Math.exp(log + (df - 1) * Math.log(s) - (df * s * s) / 2) * g(s);
  }
  return (sum * (high - low)) / 2;
}

/** P(T ≤ t) for a noncentral t: what a t statistic looks like when there is an effect. */
export const nctCdf = (t: number, df: number, delta: number) => overScale(df, (s) => normCdf(t * s - delta));
/** P(T > t), as a tail of its own. */
export const nctSf = (t: number, df: number, delta: number) => overScale(df, (s) => normSf(t * s - delta));

/** P(F > f) for a noncentral F, as a mixture of central ones with Poisson weights. */
export function ncfSf(f: number, d1: number, d2: number, lambda: number): number {
  if (lambda < 1e-12) return fSf(f, d1, d2);
  const half = lambda / 2;
  const [x, y] = [(d1 * f) / (d1 * f + d2), d2 / (d1 * f + d2)];
  const reach = 12 * Math.sqrt(half) + 40;
  let sum = 0;
  for (let j = Math.max(0, Math.floor(half - reach)); j <= half + reach; j++) sum += Math.exp(j * Math.log(half) - half - lgamma(j + 1)) * betainc(d2 / 2, d1 / 2 + j, y, x);
  return Math.min(1, sum);
}

/** Upper tail of the studentized range: how far apart the largest and the smallest of k equal means fall by chance. */
export function studentizedRangeSf(q: number, k: number, df: number): number {
  if (q <= 0) return 1;
  // k ∫ φ(z) Φ(z)^(k−1) dz is exactly 1. Subtracting inside the integral means that a small tail is not the difference of two numbers near 1.
  const tail = (w: number) => {
    let sum = 0;
    for (const [x, weight] of NODES) {
      const z = 9 * x;
      const inside = normCdf(z) - normCdf(z - w);
      sum += weight * 9 * Math.exp((-z * z) / 2) * 0.3989422804014327 * k * (normCdf(z) ** (k - 1) - inside ** (k - 1));
    }
    return sum;
  };
  // From here on the spread counts as known, as in scipy. The difference is in the fifth digit.
  return Math.min(1, Math.max(0, df >= 100_000 ? tail(q) : overScale(df, (s) => tail(q * s))));
}
export const studentizedRangePpf = (p: number, k: number, df: number) => solve((q) => studentizedRangeSf(q, k, df), 1 - p, 2, 5);
