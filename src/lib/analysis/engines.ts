import { AppError } from "@/lib/errors";
import type { Input, Values } from "@/lib/stats/tests/types";
import type { Computed } from "./compute";
import type { ComputeReply } from "./compute.worker";

/** What public/python/worker.mjs takes and gives. */
type PythonRequest = { id: number; base: string; input?: Input };
type PythonReply = { id: number; values?: Values; versions?: string; error?: string };

let running: { worker: Worker; stop: () => void } | undefined;

/** The TypeScript engine. A new analysis stops the one that is still being calculated, because nobody waits for it any more. */
export function computeInWorker(input: Input): Promise<Computed> {
  running?.stop();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./compute.worker.ts", import.meta.url), { type: "module" });
    const finish = (then: () => void) => { worker.terminate(); if (running?.worker === worker) running = undefined; then(); };
    running = { worker, stop: () => finish(() => reject(new AppError(409, "REPLACED", "Another analysis was started."))) };
    worker.onmessage = ({ data }: MessageEvent<ComputeReply>) => finish(() => ("computed" in data ? resolve(data.computed) : reject(new AppError(422, "NOT_COMPUTED", data.error))));
    worker.onerror = () => finish(() => reject(new AppError(500, "ENGINE", "The analysis stopped. There may be too little memory left in this tab.")));
    worker.postMessage(input);
  });
}

let python: Worker | undefined;
let next = 1;
const waiting = new Map<number, (reply: PythonReply) => void>();

function ask(input?: Input): Promise<PythonReply> {
  python ??= (() => {
    const worker = new Worker("/python/worker.mjs", { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<PythonReply>) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
    worker.onerror = () => {
      for (const [id, reply] of waiting) reply({ id, error: "Python could not start" });
      waiting.clear();
      python = undefined;
    };
    return worker;
  })();
  const id = next++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    const base = new URL(process.env.NEXT_PUBLIC_PYODIDE_PATH!, location.origin).href;
    python!.postMessage({ id, base, ...(input && { input }) } satisfies PythonRequest);
  });
}
/** Starts the download early, so that Python is ready sooner. */
export const warmUpPython = () => void ask();

/** The same test in Python. Undefined where Python cannot run: the result is then shown without a second opinion. */
export async function runInPython(input: Input): Promise<{ values: Values; versions: string } | { problem: string }> {
  const reply = await ask(input);
  return reply.values ? { values: reply.values, versions: reply.versions! } : { problem: reply.error ?? "Python gave no answer" };
}
