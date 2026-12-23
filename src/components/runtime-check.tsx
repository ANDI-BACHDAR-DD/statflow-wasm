"use client";

import { useSyncExternalStore } from "react";
import { CheckMark } from "./check-mark";

type Runtime = { isolated: boolean; shared: boolean; wasm: boolean; simd: boolean; cores: number };

// The smallest module with a SIMD instruction. A browser without SIMD refuses it.
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
let found: Runtime | undefined;
const look = (): Runtime => (found ??= {
  isolated: window.crossOriginIsolated, shared: typeof SharedArrayBuffer !== "undefined", wasm: typeof WebAssembly === "object",
  simd: typeof WebAssembly === "object" && WebAssembly.validate(SIMD), cores: navigator.hardwareConcurrency || 1,
});
const never = () => () => {};

/** What this browser offers the engine. The first two depend on the COOP and COEP headers of next.config.ts. */
export function RuntimeCheck() {
  const runtime = useSyncExternalStore(never, look, () => undefined);
  const rows = [
    ["Page is cross-origin isolated", runtime?.isolated], ["Memory shared between threads", runtime?.shared], ["WebAssembly with vector instructions", runtime && runtime.wasm && runtime.simd],
  ] as const;
  return (
    <section aria-labelledby="runtime" className="rounded border p-5">
      <h2 id="runtime" className="font-bold">Is this browser ready for the engine?</h2>
      <ul className="mt-3 divide-y border-y">
        {rows.map(([label, ok]) => <li key={label} className="flex items-center justify-between gap-3 py-2">{label}{ok === undefined ? <span className="text-sm text-muted">Checking</span> : <CheckMark status={ok ? "MET" : "WARNING"} />}</li>)}
        <li className="flex items-center justify-between gap-3 py-2">Processor threads<span className="num font-semibold">{runtime?.cores ?? "–"}</span></li>
      </ul>
      <p className="mt-3 text-sm text-muted">{runtime && !runtime.isolated ? "This browser will run the engine on one thread. That is slower, and gives the same results." : "The engine arrives in phase 2. It will load your files here, without sending them anywhere."}</p>
    </section>
  );
}
