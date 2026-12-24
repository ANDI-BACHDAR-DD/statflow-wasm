import { Float64, Table, tableToIPC, Utf8, vectorFromArray, type Vector } from "apache-arrow";
import { AppError } from "@/lib/errors";

export type Format = "csv" | "xlsx" | "parquet" | "json";
export type Decoded = { kind: "csv"; bytes: Uint8Array; delimiter: string } | { kind: "arrow"; /** Names of the columns c0, c1 and so on, as the file has them. */ names: string[]; bytes: Uint8Array; /** Rows above the header. */ skip?: number } | { kind: "sheets"; sheets: string[] };

const MB = 1024 * 1024;
const LARGEST: Record<Format, number> = { csv: 300 * MB, parquet: 300 * MB, json: 150 * MB, xlsx: 60 * MB };

export function formatOf(name: string): Format {
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  if (["csv", "tsv", "txt"].includes(extension)) return "csv";
  if (extension === "xlsx" || extension === "parquet" || extension === "json") return extension;
  if (extension === "xls") throw new AppError(415, "OLD_EXCEL", "This is the Excel format from before 2007. Save it as .xlsx in Excel first.");
  if (["sav", "dta", "sas7bdat"].includes(extension)) throw new AppError(415, "STAT_FORMAT", `StatFlow does not read .${extension} files yet. Export the data as CSV first.`);
  throw new AppError(415, "FORMAT", "StatFlow opens CSV, Excel (.xlsx), Parquet and JSON files.");
}

export function checkSize(format: Format, bytes: number) {
  if (!bytes) throw new AppError(422, "EMPTY", "This file is empty.");
  if (bytes > LARGEST[format]) throw new AppError(413, "TOO_LARGE", `This file is larger than ${LARGEST[format] / MB} MB, more than a browser tab handles well. Parquet files are the smallest.`);
}

/** Turns a file into something DuckDB takes in: CSV bytes in UTF-8, or an Arrow stream. Runs in a worker of its own. */
export async function decode(bytes: Uint8Array, format: Format, sheet?: string): Promise<Decoded> {
  switch (format) {
    case "csv": {
      const utf8 = toUtf8(bytes);
      return { kind: "csv", bytes: utf8, delimiter: delimiterOf(new TextDecoder().decode(utf8.subarray(0, 256 * 1024))) };
    }
    case "parquet": return fromParquet(bytes);
    case "json": return fromJson(bytes);
    case "xlsx": return fromExcel(bytes, sheet);
  }
}

/** Excel on Windows saves CSV in its old code page, where the first é or “ would stop DuckDB. */
export function toUtf8(bytes: Uint8Array): Uint8Array {
  const encode = (encoding: string) => new TextEncoder().encode(new TextDecoder(encoding).decode(bytes));
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return encode("utf-16le");
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return encode("utf-16be");
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) bytes = bytes.subarray(3);
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    for (let at = 0; at < bytes.length; at += 8 * MB) decoder.decode(bytes.subarray(at, at + 8 * MB), { stream: at + 8 * MB < bytes.length });
    return bytes;
  } catch {
    return encode("windows-1252");
  }
}

/** The separator that appears most often in the header, outside of quotation marks. */
export function delimiterOf(start: string): string {
  const seen = new Map([[",", 0], [";", 0], ["\t", 0], ["|", 0]]);
  let quoted = false;
  for (const character of start) {
    if (character === '"') quoted = !quoted;
    else if (!quoted && character === "\n") break;
    else if (!quoted && seen.has(character)) seen.set(character, seen.get(character)! + 1);
  }
  return [...seen].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
}

type Value = unknown;
type RawColumn = { name: string; values: ArrayLike<Value> };

/** One type for each column: numbers when every value is one, otherwise text. "tidy" looks closer at the text. */
function toArrow(columns: RawColumn[]): Decoded {
  const vectors: Record<string, Vector> = {};
  columns.forEach(({ values }, i) => {
    const list = Array.from(values, plain);
    const numbers = list.every((v) => v === null || typeof v === "number");
    // Numbered instead of named: two columns of a file can have the same name, and those of a table cannot.
    vectors[`c${i}`] = numbers ? vectorFromArray(list as (number | null)[], new Float64()) : vectorFromArray(list.map((v) => (v === null ? null : String(v))), new Utf8());
  });
  return { kind: "arrow", names: columns.map((c) => c.name), bytes: tableToIPC(new Table(vectors), "stream") };
}

function plain(value: Value): string | number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "bigint") return Number.isSafeInteger(Number(value)) ? Number(value) : value.toString();
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().replace(/T00:00:00\.000Z$/, "").replace(/\.000Z$/, "").replace("T", " ");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

async function fromParquet(bytes: Uint8Array): Promise<Decoded> {
  const [{ parquetMetadataAsync, parquetRead, parquetSchema }, { compressors }] = await Promise.all([import("hyparquet"), import("hyparquet-compressors")]);
  const file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  let columns: RawColumn[];
  try {
    const metadata = await parquetMetadataAsync(file);
    const read = new Map(parquetSchema(metadata).children.map(({ element }) => [element.name, Array<Value>(Number(metadata.num_rows)).fill(null)]));
    await parquetRead({
      file, metadata, compressors,
      onChunk({ columnName, columnData, rowStart }) {
        const values = read.get(columnName)!;
        for (let i = 0; i < columnData.length; i++) values[rowStart + i] = columnData[i];
      },
    });
    columns = [...read].map(([name, values]) => ({ name, values }));
  } catch {
    throw new AppError(422, "UNREADABLE", "This Parquet file is damaged or uses a feature StatFlow does not know.");
  }
  return toArrow(columns);
}

function fromJson(bytes: Uint8Array): Decoded {
  const source = new TextDecoder().decode(bytes).trim();
  let data: unknown;
  try {
    // Either one array, or one object on each line, which is how databases and logs export.
    data = source.startsWith("[") ? JSON.parse(source) : source.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as unknown);
  } catch {
    throw new AppError(422, "UNREADABLE", "This is not valid JSON. StatFlow reads an array of objects, or one object on each line.");
  }
  if (Array.isArray(data) && data.length === 1 && data[0] && typeof data[0] === "object") data = Object.values(data[0] as object).find((v) => Array.isArray(v) && v.length && typeof v[0] === "object") ?? data;
  const rows = data as Record<string, unknown>[];
  if (!Array.isArray(rows) || !rows.length || rows.some((r) => !r || typeof r !== "object" || Array.isArray(r))) throw new AppError(422, "SHAPE", "StatFlow reads JSON that is an array of objects, one for each row.");
  const names = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return toArrow(names.map((name) => ({ name, values: rows.map((r) => r[name]) })));
}

async function fromExcel(bytes: Uint8Array, wanted?: string): Promise<Decoded> {
  const { default: readExcelFile } = await import("read-excel-file/universal");
  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    sheets = (await readExcelFile(bytes.slice().buffer as ArrayBuffer)) as typeof sheets;
  } catch {
    throw new AppError(422, "UNREADABLE", "This Excel file could not be read. It may be damaged or protected with a password.");
  }
  const filled = sheets.filter((s) => s.data.length > 1);
  if (!filled.length) throw new AppError(422, "EMPTY", "No sheet in this file has a header and rows.");
  if (!wanted && filled.length > 1) return { kind: "sheets", sheets: filled.map((s) => s.sheet) };
  const chosen = filled.find((s) => s.sheet === wanted) ?? filled[0]!;
  // A title above the table is common in Excel. The header is the first row that fills at least half of the widest one.
  const filledCells = (row: unknown[]) => row.filter((c) => c !== null && c !== "").length;
  const widest = Math.max(...chosen.data.slice(0, 50).map(filledCells));
  const at = chosen.data.findIndex((row) => filledCells(row) >= widest / 2);
  const [header, rows] = [chosen.data[at]!, chosen.data.slice(at + 1).filter((row) => filledCells(row) > 0)];
  const width = Math.max(header.length, ...rows.slice(0, 1000).map((r) => r.length));
  const columns = Array.from({ length: width }, (_, i) => ({ name: String(plain(header[i]) ?? ""), values: rows.map((r) => r[i]) })).filter((c) => c.name || c.values.some((v) => v !== null && v !== undefined));
  return { ...toArrow(columns), ...(at > 0 && { skip: at }) } as Decoded;
}
