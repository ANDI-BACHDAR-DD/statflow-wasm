import { AppError } from "@/lib/errors";
import { chi2Sf, fSf, normP, normPpf, tP, tPpf } from "../math/distributions";
import { cholesky, choleskySolve, inverse, zeros, type Matrix } from "../math/linalg";
import { correlation, mean, rank, skewness, sumOfSquares, variance, type Numbers } from "../math/describe";
import { fisher } from "./compare";
import { shapiroWilk } from "./normality";
import { keep, option, series, type Input, type Values } from "./types";

const Z = normPpf(0.975);

/** Pearson and Spearman for every pair, on the rows where both are known. */
export function correlations(input: Input): Values {
  const x = series(input.columns);
  const out: Values = {};
  for (let i = 0; i < x.length; i++) {
    for (let j = i + 1; j < x.length; j++) {
      const rows: number[] = [];
      for (let k = 0; k < x[i]!.length; k++) if (!Number.isNaN(x[i]![k]!) && !Number.isNaN(x[j]![k]!)) rows.push(k);
      const [a, b] = [Float64Array.from(rows, (k) => x[i]![k]!), Float64Array.from(rows, (k) => x[j]![k]!)];
      const n = rows.length;
      const key = `${i}_${j}`;
      out[`n_${key}`] = n;
      if (n < 4) continue;
      const r = correlation(a, b);
      const rho = correlation(rank(a).ranks, rank(b).ranks);
      const p = (value: number) => tP(value * Math.sqrt((n - 2) / Math.max(1 - value * value, 1e-300)), n - 2);
      const [low, high] = fisher(r, 1 / Math.sqrt(n - 3));
      const [rhoLow, rhoHigh] = fisher(rho, Math.sqrt((1 + (rho * rho) / 2) / (n - 3)));
      Object.assign(out, { [`r_${key}`]: r, [`p_${key}`]: p(r), [`low_${key}`]: low, [`high_${key}`]: high, [`rho_${key}`]: rho, [`rho_p_${key}`]: p(rho), [`rho_low_${key}`]: rhoLow, [`rho_high_${key}`]: rhoHigh });
    }
  }
  return keep(out);
}

/** Predictors in standard units, so that a variable in millions and one in thousandths do not spoil each other's digits. */
function standardize(x: Numbers[]) {
  const [means, scales] = [x.map((c) => mean(c)), x.map((c) => Math.sqrt(variance(c)))];
  if (scales.some((s) => !(s > 0))) throw new AppError(422, "CONSTANT", "One of these variables has the same value in every row that is used. Leave it out.");
  return { means, scales, z: x.map((c, j) => Float64Array.from(c, (v) => (v - means[j]!) / scales[j]!)) };
}

/** Xᵀ·W·X with a constant in front. */
function cross(z: Float64Array[], weights?: Numbers): Matrix {
  const p = z.length + 1;
  const a = zeros(p);
  const n = z[0]?.length ?? 0;
  const row = new Float64Array(p);
  row[0] = 1;
  for (let i = 0; i < n; i++) {
    const w = weights ? weights[i]! : 1;
    for (let j = 1; j < p; j++) row[j] = z[j - 1]![i]!;
    for (let j = 0; j < p; j++) { const v = w * row[j]!; for (let k = 0; k <= j; k++) a[j]![k]! += v * row[k]!; }
  }
  for (let j = 0; j < p; j++) for (let k = 0; k < j; k++) a[k]![j] = a[j]![k]!;
  return a;
}
function crossY(z: Float64Array[], y: Numbers): number[] {
  const out = Array<number>(z.length + 1).fill(0);
  for (let i = 0; i < y.length; i++) { out[0]! += y[i]!; for (let j = 0; j < z.length; j++) out[j + 1]! += z[j]![i]! * y[i]!; }
  return out;
}

/** Coefficients and their covariance, back in the units of the data. The first is the constant. */
function unscale(b: number[], cov: Matrix, means: number[], scales: number[]) {
  const p = b.length;
  // b = T·β, where T undoes the centring and the scaling.
  const t = zeros(p);
  t[0]![0] = 1;
  for (let j = 1; j < p; j++) { t[j]![j] = 1 / scales[j - 1]!; t[0]![j] = -means[j - 1]! / scales[j - 1]!; }
  const apply = (v: number[]) => t.map((row) => row.reduce((sum, x, k) => sum + x * v[k]!, 0));
  const half = cov.map(apply); // cov·Tᵀ, because cov is symmetric
  return { b: apply(b), se: t.map((row) => Math.sqrt(row.reduce((sum, x, k) => sum + x * row.reduce((s, y, l) => s + y * cov[k]![l]!, 0), 0))), half };
}

/** How much of each predictor the others explain, from the inverse of their correlations. */
function inflation(z: Float64Array[]): number[] {
  const n = z[0]!.length;
  const r = cross(z).slice(1).map((row) => row.slice(1).map((v) => v / (n - 1)));
  return inverse(r).inverse.map((row, i) => row[i]!);
}

/** Ordinary least squares, with the checks its p values rest on and, beside the usual errors, those that survive unequal spread (HC3). */
export function linear(input: Input): Values {
  const y = input.columns.y!;
  const x = series(input.columns);
  const [n, k] = [y.length, x.length];
  const df2 = n - k - 1;
  if (df2 < 1) throw new AppError(422, "TOO_FEW", `There are ${n} complete rows for ${k} predictors. A regression needs more rows than that.`);
  const { means, scales, z } = standardize(x);
  const { inverse: xtx } = inverse(cross(z));
  const xty = crossY(z, y);
  const beta = xtx.map((row) => row.reduce((sum, v, j) => sum + v * xty[j]!, 0));
  const fitted = Float64Array.from(y, (_, i) => z.reduce((sum, c, j) => sum + beta[j + 1]! * c[i]!, beta[0]!));
  const residuals = Float64Array.from(y, (v, i) => v - fitted[i]!);
  const rss = residuals.reduce((sum, e) => sum + e * e, 0);
  const tss = sumOfSquares(y);
  const s2 = rss / df2;
  const plain = unscale(beta, xtx.map((row) => row.map((v) => v * s2)), means, scales);

  // HC3: each residual is enlarged by how strongly its own row pulls the line towards itself.
  const meat = zeros(k + 1);
  const row = Array<number>(k + 1).fill(1);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < k; j++) row[j + 1] = z[j]![i]!;
    const leverage = row.reduce((sum, v, a) => sum + v * row.reduce((s, w, b) => s + xtx[a]![b]! * w, 0), 0);
    const e = (residuals[i]! / (1 - leverage)) ** 2;
    for (let a = 0; a <= k; a++) for (let b = 0; b <= k; b++) meat[a]![b]! += e * row[a]! * row[b]!;
  }
  const times = (a: Matrix, b: Matrix) => a.map((r) => b.map((_, j) => r.reduce((sum, v, l) => sum + v * b[l]![j]!, 0)));
  const robust = unscale(beta, times(times(xtx, meat), xtx), means, scales);

  const r2 = 1 - rss / tss;
  const f = (tss - rss) / k / s2;
  const critical = tPpf(0.975, df2);
  const spread = Math.sqrt(tss / (n - 1));
  const out: Values = { n, r2, adj_r2: 1 - (rss / df2) / (tss / (n - 1)), f, df1: k, df2, f_p: fSf(f, k, df2), sigma: Math.sqrt(s2) };
  plain.b.forEach((b, i) => {
    const [se, hc] = [plain.se[i]!, robust.se[i]!];
    Object.assign(out, { [`b_${i}`]: b, [`se_${i}`]: se, [`t_${i}`]: b / se, [`p_${i}`]: tP(b / se, df2), [`low_${i}`]: b - critical * se, [`high_${i}`]: b + critical * se, [`hc_se_${i}`]: hc, [`hc_t_${i}`]: b / hc, [`hc_p_${i}`]: tP(b / hc, df2), [`hc_low_${i}`]: b - critical * hc, [`hc_high_${i}`]: b + critical * hc });
    if (i) out[`beta_${i}`] = beta[i]! / spread;
  });
  if (k > 1) inflation(z).forEach((v, i) => { out[`vif_${i + 1}`] = v; });
  let steps = 0;
  for (let i = 1; i < n; i++) steps += (residuals[i]! - residuals[i - 1]!) ** 2;
  out.dw = steps / rss;
  // Breusch–Pagan in Koenker's version: do the predictors explain how large the residuals are?
  const squares = residuals.map((e) => e * e);
  const c = crossY(z, squares);
  const g = xtx.map((r) => r.reduce((sum, v, j) => sum + v * c[j]!, 0));
  let left = 0;
  for (let i = 0; i < n; i++) left += (squares[i]! - z.reduce((sum, col, j) => sum + g[j + 1]! * col[i]!, g[0]!)) ** 2;
  out.bp = n * (1 - left / sumOfSquares(squares));
  out.bp_p = chi2Sf(out.bp, k);
  out.skew = skewness(residuals);
  const normal = shapiroWilk(residuals);
  if (normal) Object.assign(out, { w: normal.w, wp: normal.p });
  return keep(out);
}

type Logit = { b: number[]; se: number[]; score: Float64Array; p: Float64Array; logLik: number };

/** Logistic regression by Newton's method, on standardized predictors. `score` is the prediction before it becomes a probability. */
export function fitLogit(y: Numbers, x: Numbers[]): Logit {
  const { means, scales, z } = standardize(x);
  const n = y.length;
  const beta = Array<number>(x.length + 1).fill(0);
  const share = mean(y);
  if (share <= 0 || share >= 1) throw new AppError(422, "ONE_OUTCOME", "Every row that is used has the same outcome, so there is nothing to predict.");
  beta[0] = Math.log(share / (1 - share));
  const [score, p, w, r] = [new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  for (let round = 0; round < 60; round++) {
    for (let i = 0; i < n; i++) {
      let s = beta[0]!;
      for (let j = 0; j < z.length; j++) s += beta[j + 1]! * z[j]![i]!;
      score[i] = s;
      p[i] = 1 / (1 + Math.exp(-s));
      w[i] = p[i]! * (1 - p[i]!);
      r[i] = y[i]! - p[i]!;
    }
    // Perfect separation: the best coefficient is infinite, and what Newton's method finds is only where it stopped.
    if (beta.some((b, j) => j && Math.abs(b) > 30)) throw separated();
    const l = cholesky(cross(z, w));
    const step = choleskySolve(l, crossY(z, r));
    for (let j = 0; j < beta.length; j++) beta[j]! += step[j]!;
    if (Math.max(...step.map(Math.abs)) < 1e-11) {
      const cov = inverse(cross(z, w)).inverse;
      let logLik = 0;
      for (let i = 0; i < n; i++) logLik += y[i] ? -Math.log1p(Math.exp(-score[i]!)) : -Math.log1p(Math.exp(score[i]!));
      const { b, se } = unscale(beta, cov, means, scales);
      return { b, se, score, p, logLik };
    }
  }
  throw separated();
}
const separated = () => new AppError(422, "SEPARATED", "One of these predictors tells the two outcomes apart perfectly, so its odds ratio is infinite. It may be recorded after the outcome. Leave it out.");

/** How often a randomly chosen event scores higher than a randomly chosen non-event. */
function auc(score: Numbers, y: Numbers): number {
  const { ranks } = rank(score);
  let [sum, events] = [0, 0];
  for (let i = 0; i < y.length; i++) if (y[i]) { sum += ranks[i]!; events++; }
  return (sum - (events * (events + 1)) / 2) / (events * (y.length - events));
}

export function logistic(input: Input): Values {
  const y = input.columns.y!;
  const x = series(input.columns);
  const cut = option(input, "cut", 0.5);
  const fit = fitLogit(y, x);
  const n = y.length;
  const events = y.reduce((a, b) => a + b, 0);
  const share = events / n;
  const nothing = events * Math.log(share) + (n - events) * Math.log(1 - share);
  const chi2 = 2 * (fit.logLik - nothing);
  const cell = { tp: 0, fp: 0, fn: 0, tn: 0 };
  for (let i = 0; i < n; i++) cell[fit.p[i]! >= cut ? (y[i] ? "tp" : "fp") : y[i] ? "fn" : "tn"]++;
  const out: Values = { n, events, chi2, df: x.length, chi2_p: chi2Sf(chi2, x.length), mcfadden: 1 - fit.logLik / nothing, aic: 2 * (x.length + 1) - 2 * fit.logLik, auc: auc(fit.p, y), ...cell, sensitivity: cell.tp / events, specificity: cell.tn / (n - events) };
  fit.b.forEach((b, i) => {
    const se = fit.se[i]!;
    Object.assign(out, { [`b_${i}`]: b, [`se_${i}`]: se, [`z_${i}`]: b / se, [`p_${i}`]: normP(b / se), [`or_${i}`]: Math.exp(b), [`low_${i}`]: Math.exp(b - Z * se), [`high_${i}`]: Math.exp(b + Z * se) });
  });
  if (x.length > 1) inflation(standardize(x).z).forEach((v, i) => { out[`vif_${i + 1}`] = v; });
  return keep(out);
}

/** The ROC curve at sixty cut-offs, for the figure. */
export function rocPoints(y: Numbers, x: Numbers[]): [number, number][] {
  const { p } = fitLogit(y, x);
  const order = Uint32Array.from({ length: y.length }, (_, i) => i).sort((a, b) => p[b]! - p[a]!);
  const events = Array.from(y).reduce((a, b) => a + b, 0);
  const points: [number, number][] = [];
  let [tp, fp] = [0, 0];
  order.forEach((row, i) => {
    if (y[row]) tp++; else fp++;
    const last = i === order.length - 1 || p[order[i + 1]!] !== p[row];
    if (last && (i + 1 >= ((points.length + 1) * order.length) / 60 || i === order.length - 1)) points.push([fp / (y.length - events), tp / events]);
  });
  return points;
}
