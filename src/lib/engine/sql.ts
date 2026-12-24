export type Cell = string | number | null;
export type Row = Record<string, Cell>;

/** What the engine needs from a database. The browser runs DuckDB in a worker and the tests run the same build in Node. */
export interface Sql {
  run(sql: string): Promise<void>;
  rows(sql: string): Promise<Row[]>;
  /** Whole columns at once, for a test. Every column has to be a DOUBLE without missing values: write NaN where one can be missing. */
  numbers(sql: string): Promise<Record<string, Float64Array>>;
}

/** A column name comes from the user's file and can hold anything, a quote included. */
export const ident = (name: string) => `"${name.replaceAll('"', '""')}"`;
export const text = (value: string) => `'${value.replaceAll("'", "''")}'`;
export const literal = (value: string | number) => {
  if (typeof value === "string") return text(value);
  if (!Number.isFinite(value)) throw new RangeError("Not a number DuckDB can store");
  // The exponent makes it a DOUBLE. A plain 0.1 would be a DECIMAL, which rounds the column it meets.
  return Number.isInteger(value) ? String(value) : `${value}${String(value).includes("e") ? "" : "e0"}`;
};
