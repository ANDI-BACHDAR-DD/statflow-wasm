/**
 * What both engines take and give. TypeScript answers at once, Python answers when it has started, and the two are
 * compared key by key. That only works because they agree on every name here: see public/python/statflow.py.
 */
export type Input = {
  kind: Kind;
  /** Columns of equal length, without missing values except for "correlation", which leaves them out pair by pair (NaN). */
  columns: Record<string, Float64Array>;
  options: Record<string, number | string | number[] | number[][]>;
};
export const KINDS = ["compare", "paired", "correlation", "linear", "logistic", "did", "psm", "reliability", "pca", "kmeans", "power"] as const;
export type Kind = (typeof KINDS)[number];
/** Every number a test produces, by name. NaN is never in here: what does not exist is left out. */
export type Values = Record<string, number>;

/** x0, x1, … as a list. */
export const series = (columns: Input["columns"], prefix = "x") => {
  const list: Float64Array[] = [];
  for (let i = 0; columns[`${prefix}${i}`]; i++) list.push(columns[`${prefix}${i}`]!);
  return list;
};
export const option = (input: Input, name: string, fallback?: number): number => {
  const value = input.options[name] ?? fallback;
  if (typeof value !== "number") throw new Error(`${input.kind} needs the option ${name}`);
  return value;
};
export const keep = (values: Values): Values => Object.fromEntries(Object.entries(values).filter(([, v]) => Number.isFinite(v)));
