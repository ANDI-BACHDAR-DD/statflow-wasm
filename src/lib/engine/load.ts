import { AppError } from "@/lib/errors";
import type { Variable } from "@/lib/datasets/types";
import { ident, text, type Sql } from "./sql";

export const MAX_COLUMNS = 500;
/** What people write in a cell that has no answer. Stata and SAS use a single point. */
export const EMPTY_WORDS = ["na", "n/a", "nan", "null", "none", "missing", ".", "-", "#n/a"];

export type LoadedColumn = { name: string; type: Variable["type"] };
export type Loaded = { rowCount: number; columns: LoadedColumn[]; /** What was decided while reading, for the person to check. */ notes: string[]; /** Numbers in the file have separators between thousands, or a decimal comma. */ separators: boolean; /** Names that StatFlow changed, because they were empty, repeated or held extra spaces. */ renamed: boolean };

const unreadable = (message: string) => new AppError(422, "UNREADABLE", message);

/**
 * Reads a CSV file that was registered as `file` into the table "imported". Every column arrives as text: DuckDB would
 * guess types from a sample, turn postal codes into numbers and read Namibia's "NA" as missing. `tidy` decides instead,
 * and looks at every value.
 */
export async function readCsv(db: Sql, file: string, delimiter: string): Promise<{ decimalComma: boolean }> {
  await db.run(`drop table if exists imported`);
  try {
    await db.run(`create table imported as select * from read_csv(${text(file)}, delim = ${text(delimiter)}, quote = '"', escape = '"', header = true, all_varchar = true, null_padding = true, nullstr = [''])`);
  } catch (error) {
    const line = /on Line: (\d+)/i.exec(error instanceof Error ? error.message : "")?.[1];
    throw unreadable(line ? `Line ${line} of this file does not fit the header. Check its separators and quotation marks.` : "This file could not be read as a table with one header row. Check that every quotation mark is closed.");
  }
  // Where a semicolon separates the columns, the comma is the decimal sign: the custom in Indonesia and most of Europe.
  return { decimalComma: delimiter === ";" };
}

const NUMBER = String.raw`[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?`;
const COMMA_NUMBER = String.raw`[+-]?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?`;
const THOUSANDS = String.raw`[+-]?([1-9]\d{0,2}(,\d{3})+|\d+)(\.\d+)?`;
const LARGEST = Number.MAX_SAFE_INTEGER;

/** Turns "imported" into the table "raw": numbers as BIGINT or DOUBLE, everything else as text, and "_row" for the order. */
export async function tidy(db: Sql, { decimalComma = false, names: given }: { decimalComma?: boolean; /** Column names, when "imported" only numbers them. */ names?: string[] } = {}): Promise<Loaded> {
  const found = await db.rows(`select column_name as name, data_type as type from duckdb_columns() where table_name = 'imported' order by column_index`);
  if (!found.length) throw unreadable("This file has no columns.");
  if (found.length > MAX_COLUMNS) throw unreadable(`This file has ${found.length} columns. StatFlow opens up to ${MAX_COLUMNS}.`);
  const [{ n: rowCount } = { n: 0 }] = await db.rows(`select count(*) as n from imported`);
  if (!rowCount) throw unreadable("This file has a header and no rows.");

  const names = uniqueNames(given ?? found.map((c) => String(c.name)));
  const words = `(${EMPTY_WORDS.map(text).join(", ")})`;
  const notes: string[] = [];
  let separators = false;
  const columns: LoadedColumn[] = [];
  const select: string[] = [];

  for (const [i, { name: source, type }] of found.entries()) {
    const [name, column] = [names[i]!, ident(String(source))];
    const [kind, expression] = await decide(String(type), column);
    columns.push({ name, type: kind });
    select.push(`${expression} as ${ident(name)}`);
  }

  async function decide(type: string, column: string): Promise<[Variable["type"], string]> {
    if (type === "VARCHAR") {
      const value = `trim(${column})`;
      const full = (pattern: string) => `count(*) filter (where regexp_full_match(${value}, ${text(pattern)}))`;
      const [c] = await db.rows(`select count(*) filter (where ${value} <> '') as filled, count(*) filter (where lower(${value}) in ${words}) as empty,
        ${full(NUMBER)} as numbers, ${full(COMMA_NUMBER)} as commas, ${full(THOUSANDS)} as thousands, ${full(String.raw`[+-]?0\d.*`)} as zeros, count(*) filter (where contains(${value}, ',')) as with_comma from imported`);
      const { filled, empty, numbers, commas, thousands, zeros, with_comma: withComma } = c as Record<string, number>;
      const values = filled! - empty!;
      const asText: [Variable["type"], string] = ["VARCHAR", `nullif(${value}, '')`];
      // 007 and 0274 are codes. As numbers they would lose the zeros that make them what they are.
      if (!filled || !values || zeros) return filled ? asText : ["DOUBLE", "cast(null as double)"];
      const clean = numbers === values ? value
        : withComma && decimalComma && commas === values ? `replace(replace(${value}, '.', ''), ',', '.')`
        : withComma && !decimalComma && thousands === values ? `replace(${value}, ',', '')` : undefined;
      if (!clean) return asText;
      const name = names[columns.length]!;
      if (clean !== value) separators = true;
      if (empty) notes.push(`${name}: ${empty} ${empty === 1 ? "cell says" : "cells say"} NA or similar and ${empty === 1 ? "counts" : "count"} as missing.`);
      if (clean !== value && decimalComma) notes.push(`${name}: read with a decimal comma, so 1.234,5 is 1234.5.`);
      return number(`try_cast(case when lower(${value}) not in ${words} then ${clean} end as double)`);
    }
    if (type === "BOOLEAN") return ["INTEGER", `cast(${column} as bigint)`];
    if (/^(U?(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT)|FLOAT|DOUBLE|DECIMAL.*)$/.test(type)) return number(`cast(${column} as double)`);
    return ["VARCHAR", `cast(${column} as varchar)`];
  }

  /** Whole numbers are stored as such, unless they are too long for a DOUBLE to hold: then they are codes, and stay text. */
  async function number(expression: string): Promise<[Variable["type"], string]> {
    const finite = `case when isfinite(${expression}) then ${expression} end`;
    const [c] = await db.rows(`with v as (select ${finite} as x from imported) select count(*) filter (where x <> floor(x)) as fractions, max(abs(x)) as largest from v`);
    const largest = Number(c?.largest ?? 0);
    if (c?.fractions || largest > LARGEST) return ["DOUBLE", finite];
    return ["INTEGER", `cast(${finite} as bigint)`];
  }

  await db.run(`create or replace table raw as select cast(row_number() over () - 1 as bigint) as _row, ${select.join(", ")} from imported`);
  await db.run(`drop table imported`);
  const originals = given ?? found.map((c) => String(c.name));
  return { rowCount: Number(rowCount), columns, notes, separators, renamed: names.some((n, i) => n !== originals[i]) };
}

/** How the opened file has to be read, for a script that starts from the same file. */
export type Source = { name: string; format: "csv" | "xlsx" | "parquet" | "json"; delimiter?: string; sheet?: string; /** Rows above the header, in Excel. */ skip?: number; separators: boolean; renamed: boolean };

/** Every column needs a name of its own. Empty ones get their position, and DuckDB does not tell "Age" from "age". */
export function uniqueNames(names: string[]): string[] {
  const seen = new Set(["_row", "_at"]);
  return names.map((given, i) => {
    const base = given.replace(/\s+/g, " ").trim().slice(0, 100) || `column_${i + 1}`;
    let name = base;
    for (let n = 2; seen.has(name.toLowerCase()); n++) name = `${base}_${n}`;
    seen.add(name.toLowerCase());
    return name;
  });
}

const LOOKS_LIKE_A_CODE = /(^|[_\s])(id|no|nr|code|key|kode|nomor|nim|nik)$/i;

/** A first guess at what a column measures, which the person can change. It decides which tests are offered. */
export async function guessVariables(db: Sql, loaded: Loaded): Promise<Omit<Variable, "summary">[]> {
  const parts = loaded.columns.map(({ name }, i) => `count(distinct ${ident(name)}) as u${i}, count(${ident(name)}) as n${i}, min(${ident(name)}) as a${i}, max(${ident(name)}) as b${i}`);
  const [seen] = await db.rows(`select ${parts.join(", ")} from raw`);
  return loaded.columns.map(({ name, type }, i) => {
    const [unique, filled, min, max] = ["u", "n", "a", "b"].map((k) => Number(seen?.[`${k}${i}`] ?? 0)) as [number, number, number, number];
    const base = { name, label: name.replace(/_+/g, " ").trim() || name, type };
    const everyRowDiffers = unique === filled && filled === loaded.rowCount && filled > 12;
    const isDate = type === "VARCHAR" && /^\d{4}-\d\d(-\d\d)?/.test(String(seen?.[`a${i}`]));
    if (everyRowDiffers && ((type === "VARCHAR" && !isDate) || (type === "INTEGER" && LOOKS_LIKE_A_CODE.test(name)))) return { ...base, scale: "NOMINAL" as const, role: "ID" as const };
    if (type === "VARCHAR" || (unique <= 2 && unique > 0)) return { ...base, scale: "NOMINAL" as const };
    const ratingScale = type === "INTEGER" && max <= 10 && unique >= 3 && (min >= 1 || (min === 0 && max === 10));
    return { ...base, scale: ratingScale ? ("ORDINAL" as const) : ("CONTINUOUS" as const) };
  });
}

/** Whether a file is the one a workspace was made from. Extra columns are fine, a missing one is not. */
export const missingColumns = (loaded: Loaded, variables: Pick<Variable, "name">[]) => variables.filter((v) => !loaded.columns.some((c) => c.name === v.name)).map((v) => v.name);

