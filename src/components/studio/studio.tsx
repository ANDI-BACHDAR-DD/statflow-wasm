"use client";

import { Download, LoaderCircle, Pencil } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { renameTo } from "@/app/dashboard/actions";
import { AnalyzePanel } from "@/components/analyze/analyze-panel";
import { Button } from "@/components/ui/button";
import { FormMessage, Input } from "@/components/ui/field";
import type { Ai } from "@/components/workspace/publication";
import { VariableTable } from "@/components/workspace/variable-table";
import { startEngine } from "@/lib/engine/client";
import { keepCopy, openWorkspace, reopenFile, save, useStudio, type OpenedWorkspace } from "@/lib/engine/store";
import { cn, formatCount } from "@/lib/utils";
import { EngineStatus } from "./engine-status";
import { FileDrop } from "./file-drop";
import { HealthPanel } from "./health-panel";
import { RecipePanel } from "./recipe-panel";
import { VariableEditor } from "./variable-editor";

// It measures itself, which has no meaning on the server.
const DataGrid = dynamic(() => import("./data-grid").then((m) => m.DataGrid), { ssr: false });

const VIEWS = [["output", "Output"], ["variables", "Variable view"], ["data", "Data view"], ["check", "Data check"], ["analyze", "Analyze"]] as const;
type View = (typeof VIEWS)[number][0];

/** One workspace. The results come from the server; the other views work on the data, which only this browser has. */
export function Studio({ workspace, hasRuns, ai, output, about }: { workspace: OpenedWorkspace; hasRuns: boolean; ai: Ai; output: ReactNode; about: ReactNode }) {
  const router = useRouter();
  const asked = useSearchParams().get("view");
  const view: View = VIEWS.find(([key]) => key === asked)?.[0] ?? (hasRuns ? "output" : "data");
  const state = useStudio();
  const open = state.workspace?.id === workspace.id;
  const [problem, setProblem] = useState<string>();

  // The database is a large download. Someone who only reads the results does not need it.
  const needsData = view !== "output";
  useEffect(() => { if (needsData) void openWorkspace(workspace); }, [needsData, workspace]);

  const unsaved = open && (state.saving === "pending" || state.saving === "saving");
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  useEffect(() => () => { if (useStudio.getState().saving === "pending") void save(); }, []);

  const show = (next: View) => (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    window.history.pushState(null, "", `?view=${next}`);
  };
  async function copy() {
    setProblem(undefined);
    try {
      const id = await keepCopy();
      router.push(`/dashboard/workspaces/${id}?view=${view}`);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "The copy could not be saved.");
    }
  }

  const cleaned = open && state.phase.at === "ready" ? state.cleaned : undefined;
  return (
    <div className="mx-auto max-w-[96rem] px-5 py-8 sm:px-8">
      <Title workspace={workspace} />
      <div className="mt-7 flex flex-wrap-reverse items-end justify-between gap-x-6 border-b">
        <nav aria-label="Views" className="flex flex-wrap gap-x-7">
          {VIEWS.map(([key, label]) => (
            <a key={key} href={`?view=${key}`} onClick={show(key)} aria-current={view === key ? "page" : undefined} className={cn("-mb-px border-b-3 py-2.5 text-lg font-semibold", view === key ? "border-brand" : "border-transparent text-muted hover:text-ink")}>
              {label}{key === "check" && cleaned && cleaned.findings.length > 0 && <span className="num ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-sm text-warn"><span className="sr-only">, findings: </span>{cleaned.findings.length}</span>}
            </a>
          ))}
        </nav>
        {open && needsData && <Saving onRetry={() => void save()} />}
      </div>
      {open && workspace.isSample && state.edited && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded bg-brand-soft px-4 py-3">
          <p>This is a sample, so your changes are not saved. Keep a copy to continue with them later.</p>
          <Button size="sm" onClick={() => void copy()}>Keep a copy</Button>
        </div>
      )}
      {problem && <div className="mt-4"><FormMessage>{problem}</FormMessage></div>}
      {open && state.problem && <div className="mt-4"><FormMessage>{state.problem}</FormMessage></div>}

      {view === "output" ? <div className="max-w-6xl">{output}</div> : (
        <div className="py-8">
          {cleaned ? (
            <>
              {view === "variables" && <VariableEditor variables={state.variables} cleaned={cleaned} />}
              {view === "analyze" && <AnalyzePanel workspaceId={workspace.id} cleaned={cleaned} version={state.version} ai={ai} />}
              {view === "check" && <HealthPanel variables={state.variables} cleaned={cleaned} busy={state.busy} />}
              {view === "data" && (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
                  <div>
                    <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-3">
                      <p aria-live="polite" className="flex items-center gap-2">
                        <span><b>{cleaned.rowCount === state.rowCount ? formatCount(state.rowCount) : `${formatCount(cleaned.rowCount)} of ${formatCount(state.rowCount)}`}</b> rows, <b>{cleaned.variables.length}</b> variables</span>
                        {state.busy && <LoaderCircle className="size-4 animate-spin text-muted" aria-label="Running the steps" />}
                      </p>
                      <ExportButton name={workspace.datasetName} onError={setProblem} />
                    </div>
                    {cleaned.rowCount ? <DataGrid cleaned={cleaned} version={state.version} /> : <p className="rounded border p-8">No row is left. Switch off a step, or change its condition.</p>}
                    {state.notes.length > 0 && <div className="mt-5"><h2 className="font-semibold">While reading the file</h2><ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted">{state.notes.map((n) => <li key={n}>{n}</li>)}</ul></div>}
                  </div>
                  <RecipePanel variables={state.variables} recipe={state.recipe} cleaned={cleaned} busy={state.busy} />
                </div>
              )}
            </>
          ) : (
            <>
              {open && state.phase.at === "needs-file" ? (
                <div className="max-w-3xl space-y-3">
                  <FileDrop compact title={`Open ${workspace.datasetName} again`} onFile={reopenFile}>This browser has no copy of the data. StatFlow saved your codebook and steps, and never the rows.</FileDrop>
                  <FormMessage>{state.phase.problem}</FormMessage>
                </div>
              ) : open && state.phase.at === "failed" ? (
                <div className="max-w-xl space-y-4"><FormMessage>{state.phase.problem}</FormMessage><Button variant="outline" onClick={() => void openWorkspace(workspace)}>Try again</Button></div>
              ) : <EngineStatus />}
              {view === "variables" && <div className="mt-8"><VariableTable variables={workspace.variables} rowCount={workspace.rowCount} /></div>}
            </>
          )}
          {view === "data" && about}
        </div>
      )}
    </div>
  );
}

function Saving({ onRetry }: { onRetry: () => void }) {
  const saving = useStudio((s) => s.saving);
  if (saving === "sample") return null;
  if (saving === "failed") return <p role="alert" className="pb-3 text-danger">Not saved. <button type="button" className="font-semibold underline underline-offset-4" onClick={onRetry}>Try again</button></p>;
  return <p role="status" className="pb-3 text-muted">{saving === "saved" ? "Steps and codebook saved" : "Saving"}</p>;
}

function Title({ workspace }: { workspace: OpenedWorkspace }) {
  const [title, setTitle] = useState(workspace.title);
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState<string>();
  async function rename() {
    const next = draft?.trim() ?? "";
    if (next === title) return setDraft(undefined);
    const result = await renameTo(workspace.id, next).catch(() => ({ ok: false as const, error: "The title could not be saved. Check your connection." }));
    if (!result.ok) return setError(result.error);
    setTitle(next);
    setDraft(undefined);
    setError(undefined);
  }
  if (draft !== undefined) {
    return (
      <form className="flex max-w-2xl flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void rename(); }}>
        <Input autoFocus aria-label="Title" maxLength={120} className="h-12 min-w-60 flex-1 text-2xl font-bold" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setDraft(undefined); }} />
        <Button type="submit">Save title</Button><Button type="button" variant="ghost" onClick={() => { setDraft(undefined); setError(undefined); }}>Cancel</Button>
        {error && <p role="alert" className="w-full text-sm font-medium text-danger">{error}</p>}
      </form>
    );
  }
  return (
    <>
      <h1 className="text-4xl font-bold tracking-tight wrap-anywhere">{title}{!workspace.isSample && <Button variant="ghost" size="icon" className="ml-2 align-middle text-muted" aria-label="Rename" title="Rename" onClick={() => setDraft(title)}><Pencil /></Button>}</h1>
      <p className="mt-2 max-w-3xl text-lg text-muted">{workspace.description ?? workspace.datasetName}</p>
    </>
  );
}

function ExportButton({ name, onError }: { name: string; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    try {
      const url = URL.createObjectURL(await (await startEngine()).exportCsv());
      const link = Object.assign(document.createElement("a"), { href: url, download: `${name.replace(/\.[a-z]+(, sheet .*)?$/i, "")}-cleaned.csv` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      onError("The file could not be made. There may be too little memory left in this tab.");
    } finally {
      setBusy(false);
    }
  }
  return <Button variant="outline" size="sm" disabled={busy} onClick={() => void download()}><Download aria-hidden />Download as CSV</Button>;
}
