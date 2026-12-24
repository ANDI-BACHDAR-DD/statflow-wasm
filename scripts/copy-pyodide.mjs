// Python in the browser is served by StatFlow itself too, so the page still contacts nobody else. The runtime comes with
// the npm package. The scientific packages are only on Pyodide's CDN: they are fetched once, while building, and must have
// the checksum that the npm package lists for them.
//
// Without them the app works, and shows the results of the TypeScript engine unconfirmed. A deployment must not go out
// like that unnoticed, so there a failed download stops the build. On a computer it is only a warning.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const ROOTS = ["scipy", "statsmodels", "scikit-learn"];
const CORE = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];

const from = new URL("../node_modules/pyodide/", import.meta.url);
const { version } = JSON.parse(readFileSync(new URL("package.json", from), "utf8"));
const { packages } = JSON.parse(readFileSync(new URL("pyodide-lock.json", from), "utf8"));
const cache = new URL(`../node_modules/.cache/pyodide/${version}/`, import.meta.url);
const root = new URL("../public/pyodide/", import.meta.url);
const to = new URL(`${version}/`, root);

rmSync(root, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
mkdirSync(cache, { recursive: true });
for (const file of CORE) cpSync(new URL(file, from), new URL(file, to));

const needed = new Map();
const add = (name) => {
  const found = packages[name.toLowerCase()];
  if (!found) throw new Error(`Pyodide ${version} has no package ${name}`);
  if (needed.has(found.name)) return;
  needed.set(found.name, found);
  found.depends.forEach(add);
};
ROOTS.forEach(add);

const intact = (bytes, sha256) => createHash("sha256").update(bytes).digest("hex") === sha256;
async function wheel({ file_name: name, sha256 }) {
  const kept = new URL(name, cache);
  if (existsSync(kept) && intact(readFileSync(kept), sha256)) return;
  const response = await fetch(`https://cdn.jsdelivr.net/pyodide/v${version}/full/${name}`);
  if (!response.ok) throw new Error(`${name}: the server answered ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!intact(bytes, sha256)) throw new Error(`${name} does not have the expected checksum`);
  writeFileSync(kept, bytes);
}

try {
  await Promise.all([...needed.values()].map(wheel));
  for (const { file_name: name } of needed.values()) cpSync(new URL(name, cache), new URL(name, to));
  console.log(`Python ${version}: ${needed.size} packages ready`);
} catch (error) {
  if (process.env.CI || process.env.VERCEL) throw error;
  console.warn(`Python packages are missing, so results will not be confirmed by Python. ${error.message}`);
}
