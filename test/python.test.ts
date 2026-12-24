import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPyodide, version, type PyodideInterface } from "pyodide";
import { beforeAll, describe, expect, test } from "vitest";
import { agreement } from "@/lib/analysis/compute";
import { runTest } from "@/lib/stats/tests";
import type { Input, Values } from "@/lib/stats/tests/types";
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

  // NumPy has 32-bit counts here and 64-bit ones on a computer, so only this environment can show an overflow.
  test("a million rows do not overflow a count", { timeout: 300_000 }, () => {
    const n = 1_200_000;
    const column = (step: number, shift = 0) => Float64Array.from({ length: n }, (_, i) => Math.sin(i * step) * 3 + ((i * 7919) % 101) / 50 + shift * (i % 3));
    const [a, b] = [column(0.7, 0.01), column(1.3)];
    const inputs: Input[] = [
      { kind: "compare", columns: { y: a, g: Float64Array.from(a, (_, i) => i % 2) }, options: { k: 2 } },
      { kind: "compare", columns: { y: a, g: Float64Array.from(a, (_, i) => i % 3) }, options: { k: 3 } },
      { kind: "paired", columns: { a, b }, options: {} },
      { kind: "correlation", columns: { x0: a, x1: b }, options: {} },
      { kind: "logistic", columns: { y: Float64Array.from(a, (v, i) => Number(v + 4 * Math.sin(i * 2.9) > 1)), x0: a, x1: b }, options: { cut: 0.5 } },
      { kind: "kmeans", columns: { x0: a, x1: b }, options: { start: [[-1, 0], [1, 0]] } },
    ];
    for (const input of inputs) {
      python.globals.set("request", python.toPy([input.kind, input.columns, input.options]));
      const found = JSON.parse(python.runPython("json.dumps(statflow.run(*request))") as string) as Values;
      expect(agreement(runTest(input), found).different, `${input.kind}, ${input.options.k ?? ""}`).toEqual([]);
    }
  });

  test("names the libraries it used", () => {
    expect(python.runPython("statflow.versions('linear')")).toMatch(/^SciPy \d+\.\d+\.\d+ and statsmodels \d/);
    expect(python.runPython("statflow.versions('compare')")).toMatch(/^SciPy \d+\.\d+\.\d+$/);
  });
});
