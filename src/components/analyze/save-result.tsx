"use client";

import { Check, LoaderCircle, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveResult } from "@/app/dashboard/results";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { markSaved, type Result } from "@/lib/analysis/store";
import { keepCopy, useStudio } from "@/lib/engine/store";
import { toSave } from "@/lib/publish/run";
import type { Kind } from "@/lib/stats/tests/types";
import type { Run } from "@/lib/stats/types";

/** Saves what is shown to the workspace. A sample cannot be changed, so there the visitor's own copy is made first. */
export function SaveResult({ kind, result, run, stale }: { kind: Kind; result: Result; run: Run; stale: boolean }) {
  const router = useRouter();
  const workspace = useStudio((s) => s.workspace);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const saved = result.saved?.includes(run.testType);

  async function save() {
    if (!workspace) return;
    setState({ busy: true });
    try {
      const ready = toSave(run);
      const id = workspace.isSample ? await keepCopy() : workspace.id;
      const done = await saveResult(id, ready);
      if (!done.ok) return setState({ error: done.error });
      setState({});
      if (workspace.isSample) router.push(`/dashboard/workspaces/${id}?view=output`);
      else markSaved(kind, run.testType);
    } catch (error) {
      setState({ error: error instanceof Error && error.name !== "TypeError" ? error.message : "The result could not be saved. Check your connection, then try again." });
    }
  }
  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      {saved ? (
        <p role="status" className="flex h-9 items-center gap-1.5 font-semibold text-ok"><Check className="size-4" aria-hidden />Saved <a href="?view=output" className="ml-1 font-normal text-ink underline underline-offset-4" onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); window.history.pushState(null, "", "?view=output"); }}>See it in Output</a></p>
      ) : (
        <Button type="button" variant="outline" size="sm" disabled={Boolean(state.busy) || stale} title={stale ? "Run the analysis again first" : undefined} onClick={() => void save()}>
          {state.busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <Save aria-hidden />}{state.busy ? "Saving" : workspace?.isSample ? "Save in a copy of my own" : "Save this result"}
        </Button>
      )}
      <FormMessage>{state.error}</FormMessage>
    </div>
  );
}
