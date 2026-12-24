"use client";

import { Download } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { download, fileName } from "@/lib/download";
import { DPI, figureFile, type FigureFormat } from "@/lib/publish/export-figure";
import type { Figure } from "@/lib/stats/types";
import { FIGURE_NOTES, ResultFigure } from "./result-figure";

const STARS = "Stars mark groups that differ (∗ p < .05, ∗∗ p < .01, ∗∗∗ p < .001, ns: not shown).";

/** A figure with what the reader has to know, and two buttons that turn it into a file for a manuscript. */
export function FigureFrame({ figure, note, name }: { figure: Figure; note?: string | undefined; name: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  async function save(format: FigureFormat) {
    const svg = frame.current?.querySelector("svg");
    if (!svg) return;
    setState("busy");
    try {
      download(await figureFile(svg, format), fileName(name, format));
      setState("idle");
    } catch {
      setState("failed");
    }
  }
  return (
    <figure className="min-w-0 break-inside-avoid">
      <div ref={frame}><ResultFigure figure={figure} /></div>
      <figcaption className="mt-3 text-sm text-muted">{[FIGURE_NOTES[figure.kind], "brackets" in figure && figure.brackets?.length ? STARS : undefined, note].filter(Boolean).join(" ")}</figcaption>
      <div className="mt-3 flex flex-wrap items-center gap-2 print:hidden">
        <Button type="button" variant="outline" size="sm" disabled={state === "busy"} onClick={() => void save("png")}><Download aria-hidden />PNG, {DPI} DPI</Button>
        <Button type="button" variant="outline" size="sm" disabled={state === "busy"} onClick={() => void save("svg")}><Download aria-hidden />SVG</Button>
        {state === "failed" && <p role="alert" className="text-sm font-medium text-danger">This browser could not make the file.</p>}
      </div>
    </figure>
  );
}
