import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { Studio } from "@/components/studio/studio";
import { Button } from "@/components/ui/button";
import { DeleteRun } from "@/components/workspace/delete-run";
import { DeleteWorkspace } from "@/components/workspace/delete-workspace";
import { RunView } from "@/components/workspace/run";
import { ShareReport } from "@/components/workspace/share-report";
import { requireMember } from "@/lib/auth";
import { aiReady } from "@/lib/ai/model";
import { DATASETS, findDataset } from "@/lib/datasets";
import { SAMPLE_REPORT } from "@/lib/demo/seed";
import { appUrl } from "@/lib/env";
import { listLinks } from "@/lib/runs";
import { formatBytes } from "@/lib/utils";
import { loadWorkspace } from "@/lib/workspaces";

/** The reviewer can take most of a minute when Google is busy. */
export const maxDuration = 60;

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
  const ai = aiReady() ? "on" : "off";
  const { user } = await requireMember();
  const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
  const now = new Date();
  const links = w.isSample ? [] : (await listLinks(user, id)).map((l) => {
    const over = l.expiresAt !== null && l.expiresAt <= now;
    return { id: l.id, url: appUrl(`/report/${l.token}`), works: l.active && !over, status: user.isDemo ? "Works for up to a day, like everything you make in the demo" : over ? `Stopped working on ${day.format(l.expiresAt!)}` : l.expiresAt ? `Works until ${day.format(l.expiresAt)}` : "Works until you delete it" };
  });
  return (
    <>
      <div className="mx-auto max-w-[96rem] px-5 pt-6 sm:px-8"><Link href="/dashboard" className="text-muted underline underline-offset-4 hover:text-ink">All workspaces</Link></div>
      <Studio
        key={id}
        workspace={{ id, title: w.title, description: w.description, datasetName: w.datasetName, datasetSlug: w.datasetSlug, rowCount: w.rowCount, variables: w.variableSchema, recipe: w.cleaningRecipe, isSample: w.isSample }}
        hasRuns={w.runs.length > 0}
        ai={ai}
        output={w.runs.length ? (
          <>
            {w.isSample
              ? w.datasetSlug === DATASETS[0]!.slug && <p className="mt-6 rounded bg-brand-soft px-4 py-3">This is what you save and hand on. <Link href={`/report/${SAMPLE_REPORT}`} className="font-semibold underline underline-offset-4">See this analysis as an advisor gets it</Link></p>
              : <div className="pt-4"><ShareReport workspaceId={id} links={links} /></div>}
            <div className="divide-y pt-8">{w.runs.map((run) => <RunView key={run.id} run={run} ai={ai} actions={!w.isSample && <DeleteRun id={run.id} title={run.title} />} />)}</div>
          </>
        ) : (
          <div className="max-w-2xl py-12">
            <h2 className="text-2xl font-bold">No analyses yet</h2>
            <p className="mt-2 text-muted">Tests run in your browser, on the cleaned data. Save a result and it appears here, with its paragraph, tables, code and figures, ready to share with your advisor.</p>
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
