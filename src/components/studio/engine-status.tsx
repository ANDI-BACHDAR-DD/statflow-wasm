"use client";

import { useStudio } from "@/lib/engine/store";
import { formatCount } from "@/lib/utils";

/** Size of the database module, to show how far its download is. */
const MODULE_MB = 34.3;

/** What the engine is doing, until the data can be shown. */
export function EngineStatus() {
  const phase = useStudio((s) => s.phase);
  const rows = useStudio((s) => s.rowCount);
  const share = phase.at === "starting" ? Math.min(1, phase.megabytes / MODULE_MB) : 1;
  return (
    <div role="status" className="max-w-xl py-4">
      <p className="font-semibold">{phase.at === "reading" ? `Reading ${rows ? `${formatCount(rows)} rows` : "the data"}` : "Starting the database in your browser"}</p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full bg-brand transition-[width]" style={{ width: `${Math.max(4, share * 100)}%` }} /></div>
      <p className="mt-3 text-sm text-muted">The first visit downloads it once. After that it opens from your browser’s cache.</p>
    </div>
  );
}
