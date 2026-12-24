import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Cell, Row, Sql } from "@/lib/engine/sql";

const require = createRequire(import.meta.url);

type Bindings = { registerFileBuffer(name: string, bytes: Uint8Array): void; dropFile(name: string): void; copyFileToBuffer(name: string): Uint8Array; connect(): Connection };
type Table = { toArray(): { toJSON(): Record<string, unknown> }[]; schema: { fields: { name: string }[] }; getChildAt(i: number): { toArray(): Float64Array } | null };
type Connection = { query(sql: string): Table; insertArrowFromIPCStream(bytes: Uint8Array, options: { name: string; create?: boolean }): void };
export type TestDb = Sql & { file(name: string, bytes: Uint8Array): void; arrow(bytes: Uint8Array): Promise<void> };

/** The same WebAssembly build the browser loads, here without a worker around it. */
export async function openDuckDb(): Promise<TestDb> {
  const duckdb = require("@duckdb/duckdb-wasm/blocking") as { createDuckDB(bundles: object, logger: object, runtime: object): Promise<Bindings & { instantiate(): Promise<unknown>; open(config: object): void }>; VoidLogger: new () => object; NODE_RUNTIME: object };
  const dist = dirname(require.resolve("@duckdb/duckdb-wasm/blocking"));
  const bundle = (name: string) => ({ mainModule: join(dist, `duckdb-${name}.wasm`), mainWorker: "" });
  const db = await duckdb.createDuckDB({ mvp: bundle("mvp"), eh: bundle("eh") }, new duckdb.VoidLogger(), duckdb.NODE_RUNTIME);
  await db.instantiate();
  db.open({});
  const connection = db.connect();
  const rows = (sql: string): Row[] => connection.query(sql).toArray().map((row) => Object.fromEntries(Object.entries(row.toJSON()).map(([key, value]) => [key, typeof value === "bigint" ? Number(value) : ((value ?? null) as Cell)])));
  const run = async (sql: string) => { connection.query(sql); };
  await run("set autoinstall_known_extensions = false");
  await run("set autoload_known_extensions = false");
  return {
    run, rows: async (sql) => rows(sql),
    numbers: async (sql) => { const table = connection.query(sql); return Object.fromEntries(table.schema.fields.map((f, i) => [f.name, Float64Array.from(table.getChildAt(i)!.toArray())])); },
    file(name, bytes) { db.dropFile(name); db.registerFileBuffer(name, bytes.slice()); },
    async arrow(bytes) { connection.query("drop table if exists imported"); connection.insertArrowFromIPCStream(bytes, { name: "imported", create: true }); },
  };
}
