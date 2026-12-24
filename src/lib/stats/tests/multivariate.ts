import { AppError } from "@/lib/errors";
import { chi2Sf, fPpf } from "../math/distributions";
import { eigen, inverse, type Matrix } from "../math/linalg";
import { correlation, mean, sumOfSquares, variance, type Numbers } from "../math/describe";
import { keep, option, series, type Input, type Values } from "./types";

const correlationMatrix = (x: Numbers[]): Matrix => {
  const r = x.map(() => x.map(() => 1));
  for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) r[i]![j] = r[j]![i] = correlation(x[i]!, x[j]!);
  return r;
};
const total = (x: Numbers[]) => Float64Array.from(x[0]!, (_, i) => x.reduce((sum, c) => sum + c[i]!, 0));
const alpha = (x: Numbers[]) => (x.length / (x.length - 1)) * (1 - x.reduce((sum, c) => sum + variance(c), 0) / variance(total(x)));

/** The loadings of one common factor by maximum likelihood, found with the EM algorithm. */
function oneFactor(r: Matrix): number[] {
  const k = r.length;
  const first = eigen(r);
  let l = first.vectors[0]!.map((v) => v * Math.sqrt(Math.max(first.values[0]! - 1, 0.1) * 0.9));
  if (l.reduce((a, b) => a + b, 0) < 0) l = l.map((v) => -v);
  let psi = l.map((v) => Math.max(1 - v * v, 0.005));
  for (let round = 0; round < 200_000; round++) {
    const weighted = l.map((v, i) => v / psi[i]!);
    const precision = 1 + weighted.reduce((sum, v, i) => sum + v * l[i]!, 0);
    const b = weighted.map((v) => v / precision);
    const rb = r.map((row) => row.reduce((sum, v, j) => sum + v * b[j]!, 0));
    const expected = 1 / precision + b.reduce((sum, v, i) => sum + v * rb[i]!, 0);
    const next = rb.map((v) => v / expected);
    const change = Math.max(...next.map((v, i) => Math.abs(v - l[i]!)));
    l = next;
    psi = l.map((v, i) => Math.max(r[i]![i]! - v * rb[i]!, 0.005));
    if (change < 1e-13) break;
  }
  return l.slice(0, k);
}

/** Whether the items of one scale measure the same thing. */
export function reliability(input: Input): Values {
  const x = series(input.columns);
  const [n, k] = [x[0]!.length, x.length];
  if (x.some((c) => !(variance(c) > 0))) throw new AppError(422, "CONSTANT", "One of these items has the same answer in every row that is used. Leave it out.");
  const a = alpha(x);
  const out: Values = { n, k, alpha: a, low: 1 - (1 - a) * fPpf(0.975, n - 1, (n - 1) * (k - 1)), high: 1 - (1 - a) * fPpf(0.025, n - 1, (n - 1) * (k - 1)) };
  const r = correlationMatrix(x);
  out.mean_r = r.reduce((sum, row, i) => sum + row.reduce((s, v, j) => s + (j > i ? v : 0), 0), 0) / ((k * (k - 1)) / 2);
  if (k > 2) {
    const l = oneFactor(r);
    const common = l.reduce((s, v) => s + v, 0) ** 2;
    out.omega = common / (common + l.reduce((s, v) => s + 1 - v * v, 0));
  }
  x.forEach((item, i) => {
    const rest = x.filter((_, j) => j !== i);
    out[`mean_${i}`] = mean(item);
    out[`sd_${i}`] = Math.sqrt(variance(item));
    out[`total_${i}`] = correlation(item, total(rest));
    if (k > 2) out[`deleted_${i}`] = alpha(rest);
  });
  return keep(out);
}

/** Kaiser's varimax rotation with his normalization: turns the axes until each variable leans on as few of them as possible. */
function varimax(loadings: Matrix): Matrix {
  const [p, k] = [loadings.length, loadings[0]!.length];
  const length = loadings.map((row) => Math.sqrt(row.reduce((s, v) => s + v * v, 0)));
  const a = loadings.map((row, i) => row.map((v) => v / length[i]!));
  for (let sweep = 0; sweep < 1000; sweep++) {
    let turned = 0;
    for (let i = 0; i < k; i++) {
      for (let j = i + 1; j < k; j++) {
        let [u, v, c, d] = [0, 0, 0, 0];
        for (const row of a) {
          const [x, y] = [row[i]!, row[j]!];
          const [m, w] = [x * x - y * y, 2 * x * y];
          u += m; v += w; c += m * m - w * w; d += 2 * m * w;
        }
        const angle = Math.atan2(d - (2 * u * v) / p, c - (u * u - v * v) / p) / 4;
        turned = Math.max(turned, Math.abs(angle));
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        for (const row of a) [row[i], row[j]] = [cos * row[i]! + sin * row[j]!, cos * row[j]! - sin * row[i]!];
      }
    }
    if (turned < 1e-12) break;
  }
  return a.map((row, i) => row.map((v) => v * length[i]!));
}

/** The largest component first, and each one pointing the way most of its loadings do. */
function tidy(loadings: Matrix): Matrix {
  const columns = loadings[0]!.map((_, j) => loadings.map((row) => row[j]!));
  const ordered = columns.map((c) => ({ c: c.reduce((a, b) => a + b, 0) < 0 ? c.map((v) => -v) : c, size: c.reduce((a, b) => a + b * b, 0) })).sort((a, b) => b.size - a.size);
  return loadings.map((_, i) => ordered.map(({ c }) => c[i]!));
}

/** Principal components of the correlations, with the two checks whether the variables share enough for it. */
export function pca(input: Input): Values {
  const x = series(input.columns);
  const [n, k] = [x[0]!.length, x.length];
  if (x.some((c) => !(variance(c) > 0))) throw new AppError(422, "CONSTANT", "One of these variables has the same value in every row that is used. Leave it out.");
  const r = correlationMatrix(x);
  const { inverse: inv, logDet } = inverse(r);
  let [direct, partial] = [0, 0];
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (i !== j) { direct += r[i]![j]! ** 2; partial += inv[i]![j]! ** 2 / (inv[i]![i]! * inv[j]![j]!); }
  const { values, vectors } = eigen(r);
  const df = (k * (k - 1)) / 2;
  const chi2 = -(n - 1 - (2 * k + 5) / 6) * logDet;
  const kept = option(input, "components", 0) || Math.max(1, values.filter((v) => v > 1).length);
  const out: Values = { n, k, kmo: direct / (direct + partial), chi2, df, chi2_p: chi2Sf(chi2, df), kept, explained: values.slice(0, kept).reduce((a, b) => a + b, 0) / k };
  values.forEach((v, i) => { out[`eigen_${i}`] = v; });
  const raw = x.map((_, i) => Array.from({ length: kept }, (_, j) => vectors[j]![i]! * Math.sqrt(values[j]!)));
  const loadings = tidy(kept > 1 ? varimax(raw) : raw);
  loadings.forEach((row, i) => {
    row.forEach((v, j) => { out[`l_${i}_${j}`] = v; });
    out[`h2_${i}`] = row.reduce((s, v) => s + v * v, 0);
  });
  for (let j = 0; j < kept; j++) out[`ss_${j}`] = loadings.reduce((s, row) => s + row[j]! ** 2, 0);
  return keep(out);
}

export const zScores = (x: Numbers[]) => x.map((c) => { const [m, s] = [mean(c), Math.sqrt(sumOfSquares(c) / (c.length - 1))]; return Float64Array.from(c, (v) => (v - m) / s); });

type Clustering = { centers: number[][]; labels: Uint16Array; inertia: number };

/** Lloyd's algorithm: every case to its nearest centre, every centre to the mean of its cases, until nothing moves. */
function lloyd(z: Float64Array[], start: number[][]): Clustering {
  const [n, p, k] = [z[0]!.length, z.length, start.length];
  let centers = start.map((c) => [...c]);
  const labels = new Uint16Array(n);
  let inertia = 0;
  for (let round = 0; round < 300; round++) {
    inertia = 0;
    let moved = false;
    const [sums, counts] = [centers.map(() => Array<number>(p).fill(0)), Array<number>(k).fill(0)];
    for (let i = 0; i < n; i++) {
      let [best, distance] = [0, Infinity];
      for (let c = 0; c < k; c++) {
        let d = 0;
        for (let j = 0; j < p; j++) d += (z[j]![i]! - centers[c]![j]!) ** 2;
        if (d < distance) [best, distance] = [c, d];
      }
      if (labels[i] !== best || !round) moved = true;
      labels[i] = best;
      inertia += distance;
      counts[best]!++;
      for (let j = 0; j < p; j++) sums[best]![j]! += z[j]![i]!;
    }
    if (!moved) break;
    centers = centers.map((c, g) => (counts[g] ? sums[g]!.map((s) => s / counts[g]!) : c));
  }
  return { centers, labels, inertia };
}

/** A repeatable source of chance (mulberry32), so the same data always gives the same clusters. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The start (k-means++) from which twenty tries came closest. Both engines continue from here, so they can be compared. */
export function bestStart(z: Float64Array[], k: number, tries = 20): number[][] {
  const n = z[0]!.length;
  const next = random(k * 7919 + n);
  let best: { start: number[][]; inertia: number } | undefined;
  for (let t = 0; t < tries; t++) {
    const row = (i: number) => z.map((c) => c[i]!);
    const start = [row(Math.floor(next() * n))];
    const distance = new Float64Array(n).fill(Infinity);
    while (start.length < k) {
      const last = start.at(-1)!;
      let sum = 0;
      for (let i = 0; i < n; i++) { let d = 0; for (let j = 0; j < z.length; j++) d += (z[j]![i]! - last[j]!) ** 2; distance[i] = Math.min(distance[i]!, d); sum += distance[i]!; }
      let at = next() * sum;
      let chosen = 0;
      while (chosen < n - 1 && (at -= distance[chosen]!) > 0) chosen++;
      start.push(row(chosen));
    }
    const { inertia } = lloyd(z, start);
    if (!best || inertia < best.inertia - 1e-9) best = { start, inertia };
  }
  return best!.start;
}

/** How much closer each case is to its own cluster than to the next one, on at most this many evenly spaced cases. */
const SILHOUETTE = 2000;
function silhouette(z: Float64Array[], labels: ArrayLike<number>, k: number): number {
  const n = labels.length;
  const m = Math.min(n, SILHOUETTE);
  const rows = Array.from({ length: m }, (_, i) => Math.floor((i * n) / m));
  let sum = 0;
  for (const i of rows) {
    const [totals, counts] = [new Float64Array(k), new Float64Array(k)];
    for (const o of rows) {
      if (o === i) continue;
      let d = 0;
      for (const c of z) d += (c[i]! - c[o]!) ** 2;
      totals[labels[o]!]! += Math.sqrt(d);
      counts[labels[o]!]!++;
    }
    const own = labels[i]!;
    if (!counts[own]) continue;
    const a = totals[own]! / counts[own]!;
    let b = Infinity;
    for (let g = 0; g < k; g++) if (g !== own && counts[g]) b = Math.min(b, totals[g]! / counts[g]!);
    sum += (b - a) / Math.max(a, b);
  }
  return sum / m;
}

/** Groups of similar cases, on standardized variables. The largest cluster comes first. */
export function kmeans(input: Input): Values {
  const x = series(input.columns);
  const start = input.options.start as number[][];
  const k = start.length;
  const z = zScores(x);
  const { centers, labels, inertia } = lloyd(z, start);
  const counts = Array<number>(k).fill(0);
  labels.forEach((l) => { counts[l]!++; });
  const order = counts.map((_, i) => i).sort((a, b) => counts[b]! - counts[a]! || centers[a]![0]! - centers[b]![0]!);
  const out: Values = { n: labels.length, k, inertia, explained: 1 - inertia / z.reduce((s, c) => s + sumOfSquares(c), 0), silhouette: silhouette(z, labels, k) };
  order.forEach((c, i) => {
    out[`size_${i}`] = counts[c]!;
    x.forEach((column, j) => {
      out[`z_${i}_${j}`] = centers[c]![j]!;
      let s = 0;
      for (let row = 0; row < labels.length; row++) if (labels[row] === c) s += column[row]!;
      out[`mean_${i}_${j}`] = s / counts[c]!;
    });
  });
  return keep(out);
}

/** The silhouette for two to eight clusters, to help choose how many. */
export function clusterScan(z: Float64Array[], most = 8): { k: number; silhouette: number }[] {
  return Array.from({ length: most - 1 }, (_, i) => i + 2).map((k) => ({ k, silhouette: silhouette(z, lloyd(z, bestStart(z, k, 5)).labels, k) }));
}
