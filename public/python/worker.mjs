// Runs statflow.py on Pyodide. A plain file and not a part of the bundle, because Pyodide needs a module worker and the
// bundler makes classic ones.
//
// In:  { id, base, input? }, with input = { kind, columns, options }. Without input, Python only starts.
// Out: { id, values, versions } or { id, error }.

/** @type {Promise<import("pyodide").PyodideInterface> | undefined} */
let starting;
const quiet = { messageCallback: () => undefined };

async function start(base) {
  const { loadPyodide } = await import(`${base}/pyodide.mjs`);
  const python = await loadPyodide({ indexURL: `${base}/` });
  await python.loadPackage(["numpy", "scipy"], quiet);
  const response = await fetch(new URL("statflow.py", import.meta.url));
  if (!response.ok) throw new Error("statflow.py is missing");
  python.FS.writeFile("statflow.py", await response.text());
  await python.runPythonAsync("import json, statflow");
  return python;
}

async function answer({ id, base, input }) {
  // After a failed download the next analysis tries again.
  starting ??= start(base).catch((error) => { starting = undefined; throw error; });
  const python = await starting;
  if (!input) return { id };
  const request = python.toPy([input.kind, input.columns, input.options]);
  python.globals.set("request", request);
  try {
    const extra = python.runPython("statflow.PACKAGES.get(request[0])");
    // Packages that are already there are skipped.
    if (extra) await python.loadPackage(extra, quiet);
    return { id, values: JSON.parse(python.runPython("json.dumps(statflow.run(*request))")), versions: python.runPython("statflow.versions(request[0])") };
  } finally {
    // The rows do not stay in Python's memory.
    python.runPython("request = None");
    request.destroy();
  }
}

// One at a time: Python has a single thread, and a request may still be loading packages.
let last = Promise.resolve();
self.onmessage = ({ data }) => {
  last = last.then(() => answer(data)).then(
    (reply) => self.postMessage(reply),
    (error) => self.postMessage({ id: data.id, error: error instanceof Error ? error.message.trim().split("\n").at(-1) : "Python stopped" }),
  );
};
