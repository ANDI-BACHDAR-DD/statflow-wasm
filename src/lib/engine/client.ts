import type { AsyncDuckDB, AsyncDuckDBConnection } from "@duckdb/duckdb-wasm";
import { AppError } from "@/lib/errors";
import type { Decoded, Format } from "./decode";
import { readCsv, tidy, type Loaded } from "./load";
import type { Cell, Row, Sql } from "./sql";

const BASE = process.env.NEXT_PUBLIC_DUCKDB_PATH!;
const FILE = "opened.csv";

export type Engine = Sql & {
  load(decoded: Exclude<Decoded, { kind: "sheets" }>): Promise<Loaded>;
  exportCsv(): Promise<Blob>;
};
type Progress = (loadedBytes: number) => void;

let starting: Promise<Engine> | undefined;

/**
 * One database for the whole tab, on one thread. DuckDB also has a build with several, which its authors call
 * experimental. With a million rows it was about 15% faster here, and in one of three runs it broke down while reading.
 *
 * It starts with the first file, because its module is a download of several megabytes.
 */
export function startEngine(onProgress?: Progress): Promise<Engine> {
  starting ??= start(onProgress).catch((error: unknown) => {
    starting = undefined;
    throw error instanceof AppError ? error : new AppError(500, "ENGINE", "The database could not start in this browser. Reload the page, or try a current version of Chrome, Edge, Firefox or Safari.");
  });
  return starting;
}

async function start(onProgress?: Progress): Promise<Engine> {
  const duckdb = await import("@duckdb/duckdb-wasm");
  const { wasmExceptions } = await duckdb.getPlatformFeatures();
  if (!wasmExceptions) throw new AppError(400, "OLD_BROWSER", "This browser is too old for the database. Update it, and open the file again.");
  const worker = new Worker(`${BASE}/duckdb-browser-eh.worker.js`);
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await db.instantiate(`${BASE}/duckdb-eh.wasm`, null, (p) => onProgress?.(p.bytesLoaded));
  await db.open({ query: { castBigIntToDouble: true, castDecimalToDouble: true } });
  const connection = await db.connect();
  // Extensions would be fetched from another server. Everything StatFlow needs is built in.
  await connection.query("set autoinstall_known_extensions = false");
  await connection.query("set autoload_known_extensions = false");
  return wrap(db, connection);
}

function wrap(db: AsyncDuckDB, connection: AsyncDuckDBConnection): Engine {
  // A connection answers one query at a time.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = last.then(work, work);
    last = next.catch(() => undefined);
    return next;
  };
  const run = (sql: string) => inTurn(async () => { await connection.query(sql); });
  const rows = (sql: string) => inTurn(async () => {
    const table = await connection.query(sql);
    const names = table.schema.fields.map((f) => f.name);
    const columns = names.map((_, i) => table.getChildAt(i)!);
    return Array.from({ length: table.numRows }, (_, r): Row => Object.fromEntries(names.map((name, i) => {
      const value: unknown = columns[i]!.get(r);
      return [name, typeof value === "bigint" ? Number(value) : ((value ?? null) as Cell)];
    })));
  });
  const numbers = (sql: string) => inTurn(async () => {
    const table = await connection.query(sql);
    // A copy: the array may be a view of the whole answer, which would stay in memory as long as the view does.
    return Object.fromEntries(table.schema.fields.map((f, i) => [f.name, Float64Array.from(table.getChildAt(i)!.toArray() as Float64Array)]));
  });
  const engine: Engine = {
    run, rows, numbers,
    async load(decoded) {
      if (decoded.kind === "arrow") {
        await run("drop table if exists imported");
        await inTurn(() => connection.insertArrowFromIPCStream(decoded.bytes, { name: "imported", create: true }));
        return tidy(engine, { names: decoded.names });
      }
      await db.registerFileBuffer(FILE, decoded.bytes);
      try {
        return await tidy(engine, await readCsv(engine, FILE, decoded.delimiter));
      } finally {
        await db.dropFile(FILE);
      }
    },
    async exportCsv() {
      await run("copy (select * exclude (_row, _at) from cleaned order by _at) to 'export.csv' (header, delimiter ',')");
      const bytes = await db.copyFileToBuffer("export.csv");
      await db.dropFile("export.csv");
      return new Blob([bytes as BlobPart], { type: "text/csv" });
    },
  };
  return engine;
}

export type ReadRequest = { blob: Blob; format: Format; sheet?: string };
export type ReadReply = { decoded: Decoded } | { error: { code: string; message: string } };

/** Unpacks a file in a worker of its own, so a large Excel file does not freeze the page. */
export function readFile(request: ReadRequest): Promise<Decoded> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./read-file.worker.ts", import.meta.url), { type: "module" });
    const done = (finish: () => void) => { worker.terminate(); finish(); };
    worker.onmessage = ({ data }: MessageEvent<ReadReply>) => done(() => ("decoded" in data ? resolve(data.decoded) : reject(new AppError(422, data.error.code, data.error.message))));
    worker.onerror = () => done(() => reject(new AppError(500, "READER", "This file could not be read. It may be too large for this browser.")));
    worker.postMessage(request);
  });
}
