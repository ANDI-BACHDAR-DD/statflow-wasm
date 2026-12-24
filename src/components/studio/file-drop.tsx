"use client";

import { FolderOpen, LoaderCircle } from "lucide-react";
import { useId, useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import type { StoredFile } from "@/lib/engine/files";
import { SheetChoice } from "@/lib/engine/store";
import { cn } from "@/lib/utils";

/** Takes a file by dropping or choosing it, and asks for the sheet when an Excel file has several. */
export function FileDrop({ title, children, onFile, compact }: { title: string; children: React.ReactNode; onFile: (file: StoredFile) => Promise<void>; compact?: boolean }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ at: "idle" | "over" | "busy"; error?: string; choice?: { file: File; sheets: string[] } }>({ at: "idle" });
  const [sheet, setSheet] = useState("");

  async function take(file: File, chosen?: string) {
    setState({ at: "busy" });
    try {
      await onFile({ name: file.name, blob: file, ...(chosen && { sheet: chosen }) });
      setState({ at: "idle" });
    } catch (error) {
      if (error instanceof SheetChoice) {
        setSheet(error.sheets[0]!);
        setState({ at: "idle", choice: { file, sheets: error.sheets } });
      } else setState({ at: "idle", error: error instanceof Error ? error.message : "This file could not be opened." });
    }
  }
  const drag = (at: "idle" | "over") => (e: DragEvent) => { e.preventDefault(); if (state.at !== "busy") setState((s) => ({ ...s, at })); };

  return (
    <div className="space-y-3">
      <div
        onDragOver={drag("over")} onDragLeave={drag("idle")}
        onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file && state.at !== "busy") void take(file); else setState((s) => ({ ...s, at: s.at === "busy" ? "busy" : "idle" })); }}
        className={cn("rounded border-2 border-dashed border-[#8b8094] transition-colors", compact ? "p-6" : "p-7 sm:p-9", state.at === "over" && "border-brand bg-brand-soft")}
      >
        <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
        <div className="mt-2 max-w-xl text-muted">{children}</div>
        {state.choice ? (
          <form className="mt-5 flex max-w-xl flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void take(state.choice!.file, sheet); }}>
            <div className="min-w-56 flex-1 space-y-1.5"><label htmlFor={`${id}-sheet`} className="block font-medium">Which sheet of {state.choice.file.name}?</label><Select id={`${id}-sheet`} value={sheet} onChange={(e) => setSheet(e.target.value)}>{state.choice.sheets.map((s) => <option key={s}>{s}</option>)}</Select></div>
            <Button type="submit">Open sheet</Button>
          </form>
        ) : (
          <Button className="mt-5" disabled={state.at === "busy"} onClick={() => input.current?.click()}>{state.at === "busy" ? <><LoaderCircle className="animate-spin" aria-hidden />Reading the file</> : <><FolderOpen aria-hidden />Choose a file</>}</Button>
        )}
        <input ref={input} type="file" accept=".csv,.tsv,.txt,.xlsx,.parquet,.json" aria-label={title} className="sr-only" tabIndex={-1} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void take(file); }} />
      </div>
      <FormMessage>{state.error}</FormMessage>
    </div>
  );
}
