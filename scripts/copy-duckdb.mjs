// DuckDB is served by StatFlow itself and not by a CDN, so opening a file contacts nobody else. The version is in the
// path, which lets browsers keep the 34 MB module forever.
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";

const from = new URL("../node_modules/@duckdb/duckdb-wasm/", import.meta.url);
const { version } = JSON.parse(readFileSync(new URL("package.json", from), "utf8"));
const root = new URL("../public/duckdb/", import.meta.url);
const to = new URL(`${version}/`, root);
rmSync(root, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const file of ["duckdb-eh.wasm", "duckdb-browser-eh.worker.js"]) cpSync(new URL(`dist/${file}`, from), new URL(file, to));
