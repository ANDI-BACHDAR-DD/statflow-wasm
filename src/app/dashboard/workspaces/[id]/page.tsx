import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { Studio } from "@/components/studio/studio";
import { Button } from "@/components/ui/button";
import { DeleteWorkspace } from "@/components/workspace/delete-workspace";
import { RunView } from "@/components/workspace/run";
import { requireMember } from "@/lib/auth";
import { findDataset } from "@/lib/datasets";
import { formatBytes } from "@/lib/utils";
import { loadWorkspace } from "@/lib/workspaces";

const load = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) return null;
  const { user } = await requireMember(`/dashboard/workspaces/${id}`);
  return loadWorkspace(user, id);
});

export async function generateMetadata({ params }: PageProps<"/dashboard/workspaces/[id]">): Promise<Metadata> {
  return { title: (await load((await params).id))?.title ?? "Workspace" };
}

export default async function WorkspacePage({ params }: PageProps<"/dashboard/workspaces/[id]">) {
  const { id } = await params;
  const w = await load(id);
  if (!w) notFound();
  const dataset = findDataset(w.datasetSlug);
  return (
    <>
      <div className="mx-auto max-w-[96rem] px-5 pt-6 sm:px-8"><Link href="/dashboard" className="text-muted underline underline-offset-4 hover:text-ink">All workspaces</Link></div>
      <Studio
        key={id}
        workspace={{ id, title: w.title, description: w.description, datasetName: w.datasetName, datasetSlug: w.datasetSlug, rowCount: w.rowCount, variables: w.variableSchema, recipe: w.cleaningRecipe, isSample: w.isSample }}
        hasRuns={w.runs.length > 0}
        output={w.runs.length ? <div className="divide-y pt-8">{w.runs.map((run) => <RunView key={run.id} run={run} />)}</div> : (
          <div className="max-w-2xl py-12">
            <h2 className="text-2xl font-bold">No analyses yet</h2>
            <p className="mt-2 text-muted">Tests run in your browser, on the cleaned data. Their results stay in this tab for now: saving them, with a report to share, comes in phase 4.</p>
            <Button asChild className="mt-5"><Link href="?view=analyze">Run an analysis</Link></Button>
          </div>
        )}
        about={dataset && (
          <section aria-labelledby="notes" className="mt-12 border-t pt-8">
            <h2 id="notes" className="text-2xl font-bold tracking-tight">What was built into this dataset</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5">{dataset.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            <div className="mt-5 flex flex-wrap gap-3">{dataset.files.map((f) => <Button key={f.format} asChild variant="outline" size="sm"><a href={f.path} download>Download {f.format === "csv" ? "CSV" : "Parquet"} ({formatBytes(f.bytes)})</a></Button>)}</div>
          </section>
        )}
      />
      {!w.isSample && <div className="mx-auto max-w-[96rem] px-5 sm:px-8"><DeleteWorkspace id={id} /></div>}
    </>
  );
}
