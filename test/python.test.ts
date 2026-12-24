import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPyodide, version, type PyodideInterface } from "pyodide";
import { beforeAll, describe, expect, test } from "vitest";
import { agreement } from "@/lib/analysis/compute";
import { runTest } from "@/lib/stats/tests";
import type { Values } from "@/lib/stats/tests/types";
import { cases, inputOf } from "./support/cases";

const root = join(import.meta.dirname, "../public");
const base = join(root, "pyodide", version);
const ready = existsSync(base) && readdirSync(base).some((name) => name.startsWith("scipy-"));

// "npm run assets" downloads the packages. Where it could not, this file is skipped, but never in CI.
test("the Python packages are there in CI", () => { if (process.env.CI) expect(ready).toBe(true); });

describe.skipIf(!ready)("the Python engine, in the WebAssembly the browser runs", () => {
  let python: PyodideInterface;
  beforeAll(async () => {
    python = await loadPyodide({ indexURL: `${base}/` });
    await python.loadPackage(["numpy", "scipy", "statsmodels", "scikit-learn"], { messageCallback: () => undefined });
    python.FS.writeFile("statflow.py", readFileSync(join(root, "python/statflow.py"), "utf8"));
    await python.runPythonAsync("import statflow, json");
  }, 240_000);

  test.each(Object.keys(cases))("%s", { timeout: 120_000 }, (name) => {
    const input = inputOf(name);
    python.globals.set("request", python.toPy([input.kind, input.columns, input.options]));
    const found = JSON.parse(python.runPython("json.dumps(statflow.run(*request))") as string) as Values;
    // The rule the page itself uses to say "confirmed".
    expect(agreement(runTest(input), found).different).toEqual([]);
    expect(agreement(cases[name]!.values, found).different).toEqual([]);
  });

  test("names the libraries it used", () => {
    expect(python.runPython("statflow.versions('linear')")).toMatch(/^SciPy \d+\.\d+\.\d+ and statsmodels \d/);
    expect(python.runPython("statflow.versions('compare')")).toMatch(/^SciPy \d+\.\d+\.\d+$/);
  });
});
