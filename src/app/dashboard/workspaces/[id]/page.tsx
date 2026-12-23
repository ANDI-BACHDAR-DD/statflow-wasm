import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { removeWorkspace } from "@/app/dashboard/actions";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { RunView } from "@/components/workspace/run";
import { VariableTable } from "@/components/workspace/variable-table";
import { requireMember } from "@/lib/auth";
import { findDataset } from "@/lib/datasets";
import { describeStep } from "@/lib/recipe";
import { cn, formatBytes, formatCount } from "@/lib/utils";
import { loadWorkspace } from "@/lib/workspaces";

const VIEWS = [["output", "Output"], ["variables", "Variable view"], ["data", "Data view"]] as const;
type View = (typeof VIEWS)[number][0];

const load = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) return null;
  const { user } = await requireMember(`/dashboard/workspaces/${id}`);
  return loadWorkspace(user, id);
});

export async function generateMetadata({ params }: PageProps<"/dashboard/workspaces/[id]">): Promise<Metadata> {
  return { title: (await load((await params).id))?.title ?? "Workspace" };
}

export default async function WorkspacePage({ params, searchParams }: PageProps<"/dashboard/workspaces/[id]">) {
  const { id } = await params;
  const workspace = await load(id);
  if (!workspace) notFound();
  const asked = (await searchParams).view;
  const view: View = VIEWS.find(([key]) => key === asked)?.[0] ?? "output";
  const dataset = findDataset(workspace.datasetSlug);
  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-muted underline underline-offset-4 hover:text-ink">All workspaces</Link>
      <h1 className="mt-4 text-4xl font-bold tracking-tight">{workspace.title}</h1>
      {workspace.description && <p className="mt-2 max-w-3xl text-lg text-muted">{workspace.description}</p>}
      <nav aria-label="Views" className="mt-7 flex flex-wrap gap-x-7 border-b">
        {VIEWS.map(([key, label]) => <Link key={key} href={`/dashboard/workspaces/${id}?view=${key}`} scroll={false} aria-current={view === key ? "page" : undefined} className={cn("-mb-px border-b-3 py-2.5 text-lg font-semibold", view === key ? "border-brand" : "border-transparent text-muted hover:text-ink")}>{label}</Link>)}
      </nav>

      {view === "output" && (workspace.runs.length ? <div className="divide-y pt-8">{workspace.runs.map((run) => <RunView key={run.id} run={run} />)}</div> : (
        <div className="max-w-2xl py-12">
          <h2 className="text-2xl font-bold">No analyses yet</h2>
          <p className="mt-2 text-muted">Running a test comes with the statistics engine in phase 3. Until then, the variable view shows the codebook, and the data view has the file and the first rows. The demo lab has finished analyses of this dataset.</p>
        </div>
      ))}

      {view === "variables" && <div className="py-8"><VariableTable variables={workspace.variableSchema} rowCount={workspace.rowCount} /></div>}

      {view === "data" && (
        <div className="space-y-12 py-8">
          {dataset && (
            <section aria-labelledby="rows">
              <h2 id="rows" className="text-2xl font-bold tracking-tight">First {dataset.preview.length} of {formatCount(dataset.rowCount)} rows</h2>
              <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="First rows">
                <table className="text-sm">
                  <thead className="border-b-2 border-ink"><tr>{dataset.variables.map((v) => <th key={v.name} scope="col" title={v.label} className={cn("px-3 py-2 font-semibold whitespace-nowrap first:pl-0", v.type === "VARCHAR" ? "text-left" : "text-right")}>{v.name}</th>)}</tr></thead>
                  <tbody>{dataset.preview.map((row, i) => <tr key={i} className="border-b">{row.map((cell, k) => <td key={k} className={cn("px-3 py-1.5 whitespace-nowrap first:pl-0", typeof cell === "number" && "text-right")}>{cell ?? <span className="text-muted italic">missing</span>}</td>)}</tr>)}</tbody>
                </table>
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                {dataset.files.map((f) => <Button key={f.format} asChild variant="outline" size="sm"><a href={f.path} download>Download {f.format === "csv" ? "CSV" : "Parquet"} ({formatBytes(f.bytes)})</a></Button>)}
              </div>
            </section>
          )}
          <div className="grid gap-x-14 gap-y-12 lg:grid-cols-2">
            <section aria-labelledby="recipe">
              <h2 id="recipe" className="text-2xl font-bold tracking-tight">Cleaning steps</h2>
              {workspace.cleaningRecipe.length ? <ol className="mt-3 list-decimal space-y-1.5 pl-5 marker:font-semibold">{workspace.cleaningRecipe.map((s) => <li key={s.id} className={cn(!s.enabled && "text-muted line-through")}>{describeStep(s)}</li>)}</ol> : <p className="mt-3 text-muted">None. The data is used as it is.</p>}
            </section>
            {dataset && (
              <section aria-labelledby="notes">
                <h2 id="notes" className="text-2xl font-bold tracking-tight">What was built into this dataset</h2>
                <ul className="mt-3 list-disc space-y-1.5 pl-5">{dataset.notes.map((n) => <li key={n}>{n}</li>)}</ul>
              </section>
            )}
          </div>
        </div>
      )}

      {!workspace.isSample && (
        <details className="mt-4 border-t py-5">
          <summary className="w-fit text-muted underline underline-offset-4 hover:text-ink">Delete this workspace</summary>
          <form action={removeWorkspace} className="mt-4 flex flex-wrap items-center gap-4">
            <input type="hidden" name="id" value={workspace.id} />
            <p>This deletes its cleaning steps and results for good. Files on your computer are not touched.</p>
            <SubmitButton pendingText="Deleting" variant="outline" size="sm">Delete workspace</SubmitButton>
          </form>
        </details>
      )}
    </div>
  );
}
