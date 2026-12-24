import type { Metadata } from "next";
import Link from "next/link";
import { ResultFigure } from "@/components/figures/result-figure";
import { RuntimeCheck } from "@/components/runtime-check";
import { OpenNewFile } from "@/components/studio/open-new-file";
import { OpenDataset } from "@/components/workspace/open-dataset";
import { requireMember } from "@/lib/auth";
import { DATASETS } from "@/lib/datasets";
import { demoRuns } from "@/lib/demo/runs";
import { formatCount, formatDate } from "@/lib/utils";
import { listWorkspaces } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Workspaces" };

const plural = (n: number, word: string, many = `${word}s`) => `${formatCount(n)} ${n === 1 ? word : many}`;

export default async function DashboardPage() {
  const { user, profile } = await requireMember();
  const list = await listWorkspaces(user);
  const runs = demoRuns();
  return (
    <div className="mx-auto max-w-[96rem] px-5 py-10 sm:px-8">
      <h1 className="max-w-3xl text-4xl font-bold tracking-tight">{profile.institution ?? "Your workspaces"}</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">{user.isDemo ? "A shared lab with four datasets and their finished analyses. Whatever you add is visible to you alone and disappears after a day." : "Each workspace holds one dataset’s codebook, its cleaning steps and your results. The data itself stays on your computer."}</p>

      <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[1fr_19rem]">
        <div className="space-y-12">
          <OpenNewFile />
          <section aria-label="Workspaces">
            {list.length === 0 && <p className="border-y py-8">You have no workspaces yet. Open a file, or start with one of the datasets below.</p>}
            {list.length > 0 && (
              <ul className="divide-y border-y">
                {list.map((w) => {
                  const figure = w.datasetSlug && runs[w.datasetSlug]?.[0]?.statisticalResults.figure;
                  return (
                    <li key={w.id} className="group relative grid items-center gap-x-7 gap-y-4 py-6 sm:grid-cols-[10.500rem_1fr]">
                      <div className="max-w-42">{figure && <ResultFigure figure={figure} compact />}</div>
                      <div>
                        <h2 className="text-xl font-bold"><Link href={`/dashboard/workspaces/${w.id}${w.runs ? "" : "?view=data"}`} className="underline-offset-4 group-hover:underline after:absolute after:inset-0">{w.title}</Link></h2>
                        {w.description && <p className="mt-1">{w.description}</p>}
                        <p className="mt-2 text-sm text-muted">{plural(w.rowCount, "row")}, {plural(w.variables, "variable")}, {w.runs ? plural(w.runs, "saved analysis", "saved analyses") : "no analyses yet"}{!w.isSample && `, changed ${formatDate(w.updatedAt)}`}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section aria-labelledby="datasets">
            <h2 id="datasets" className="text-2xl font-bold tracking-tight">Start from a built-in dataset</h2>
            <ul className="mt-4 divide-y border-y">
              {DATASETS.map((d) => (
                <li key={d.slug} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
                  <div className="max-w-md"><h3 className="font-semibold">{d.title}</h3><p className="text-sm text-muted">{d.design}</p></div>
                  <OpenDataset slug={d.slug} title={d.title} />
                </li>
              ))}
            </ul>
          </section>
        </div>
        <aside><RuntimeCheck /></aside>
      </div>
    </div>
  );
}
