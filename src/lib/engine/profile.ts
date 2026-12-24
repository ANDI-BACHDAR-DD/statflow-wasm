import type { Summary, Variable } from "@/lib/datasets/types";
import { ident, type Sql } from "./sql";

const BINS = 24;
export const MAX_CATEGORIES = 12;
/** The same six digits scripts/datasets/generate.py keeps, so both describe a dataset with the same numbers. */
const six = (value: unknown) => Number(Number(value).toPrecision(6));

/**
 * Describes each variable of a table. Quartiles are interpolated and the standard deviation divides by n − 1, as in SPSS,
 * R and pandas. A column of the result is a sum or a count, never a row of the data.
 */
export async function summarize(db: Sql, table: string, variables: Omit<Variable, "summary">[]): Promise<Summary[]> {
  if (!variables.length) return [];
  const numeric = (v: Omit<Variable, "summary">) => v.type !== "VARCHAR" && v.role !== "ID";
  const parts = variables.flatMap((v, i) => {
    const x = ident(v.name);
    const base = [`count(*) - count(${x}) as missing${i}`];
    if (v.scale !== "CONTINUOUS") base.push(`count(distinct ${x}) as unique${i}`);
    if (numeric(v)) base.push(`avg(${x}) as mean${i}`, `stddev_samp(${x}) as sd${i}`, `median(${x}) as median${i}`);
    if (numeric(v) && v.scale === "CONTINUOUS") base.push(`min(${x}) as min${i}`, `max(${x}) as max${i}`, `quantile_cont(${x}, 0.25) as q1${i}`, `quantile_cont(${x}, 0.75) as q3${i}`,
      // The adjusted Fisher–Pearson coefficient. DuckDB raises an error when all values are the same.
      `case when count(${x}) > 2 and min(${x}) < max(${x}) then skewness(${x}) end as skew${i}`);
    return base;
  });
  const [all] = await db.rows(`select ${parts.join(", ")} from ${table}`);
  const out: Summary[] = [];
  for (const [i, v] of variables.entries()) {
    const get = (key: string) => all?.[`${key}${i}`];
    const put = (...keys: (keyof Summary)[]) => Object.fromEntries(keys.filter((k) => get(k) !== null && get(k) !== undefined).map((k) => [k, six(get(k))]));
    const summary: Summary = { missing: Number(get("missing")) };
    if (v.role === "ID") summary.unique = Number(get("unique") ?? 0);
    else if (v.scale === "CONTINUOUS" && numeric(v)) {
      Object.assign(summary, put("mean", "sd", "min", "q1", "median", "q3", "max", "skew"));
      const [from, to] = [Number(get("min")), Number(get("max"))];
      if (get("min") !== null) summary.histogram = { from: six(from), to: six(to), counts: await histogram(db, table, v.name, from, to) };
    } else {
      summary.unique = Number(get("unique") ?? 0);
      Object.assign(summary, put("mean", "sd", "median"));
      summary.counts = await categories(db, table, v);
    }
    out.push(summary);
  }
  return out;
}

/** Equal bins from the smallest value to the largest, the last one closed. The edges are those of numpy.histogram. */
async function histogram(db: Sql, table: string, name: string, min: number, max: number): Promise<number[]> {
  const counts = Array<number>(BINS).fill(0);
  if (min === max) [min, max] = [min - 0.5, max + 0.5];
  const step = (max - min) / BINS;
  const edge = (k: string) => `(${min}::double + (${k}) * ${step}::double)`;
  const rows = await db.rows(`
    with v as (select cast(${ident(name)} as double) as x from ${table} where ${ident(name)} is not null),
         b as (select x, least(${BINS - 1}, greatest(0, cast(floor((x - ${min}::double) / ${step}::double) as integer))) as k from v)
    select case when k > 0 and x < ${edge("k")} then k - 1 when k < ${BINS - 1} and x >= ${edge("k + 1")} then k + 1 else k end as bin, count(*) as n from b group by 1`);
  for (const { bin, n } of rows) counts[Number(bin)] = Number(n);
  return counts;
}

/** Up to twelve categories: in the order of their labels, by value where the order means something, or the largest first. */
async function categories(db: Sql, table: string, v: Omit<Variable, "summary">): Promise<[string, number][]> {
  const x = ident(v.name);
  const labels = v.valueLabels && Object.keys(v.valueLabels);
  const order = v.scale === "ORDINAL" ? x : `count(*) desc, ${x}`;
  const rows = await db.rows(`select cast(${x} as varchar) as name, count(*) as n from ${table} where ${x} is not null group by ${x} order by ${order} limit ${MAX_CATEGORIES}`);
  const found = rows.map((r): [string, number] => [String(r.name), Number(r.n)]);
  if (!labels || !found.every(([name]) => labels.includes(name))) return found;
  return labels.map((name): [string, number] => [name, found.find(([f]) => f === name)?.[1] ?? 0]).slice(0, MAX_CATEGORIES);
}

/** Below this, a category can point to a person. */
const SMALLEST_SAVED = 5;

/**
 * The codebook as it may leave the browser. Categories come from the data itself: in a column of names each one is a
 * person. Rare ones are therefore added up, and an identifier is saved without any.
 */
export const withoutRareCategories = (variables: Variable[]): Variable[] => variables.map((v) => {
  const counts = v.summary.counts;
  if (!counts) return v;
  const { counts: _, ...summary } = v.summary;
  if (v.role === "ID" || (summary.unique ?? 0) > MAX_CATEGORIES) return { ...v, summary };
  const [common, rare] = [counts.filter(([, n]) => n === 0 || n >= SMALLEST_SAVED), counts.filter(([, n]) => n > 0 && n < SMALLEST_SAVED)];
  if (!rare.length) return v;
  if (!common.length) return { ...v, summary };
  return { ...v, summary: { ...summary, counts: [...common, [RARE, rare.reduce((sum, [, n]) => sum + n, 0)]] } };
});
export const RARE = "(rare)";
