import { desc, eq, sql } from "drizzle-orm";
import { asUser, idOf, sessionOf, type Actor } from "./db/client";
import { analysisRuns, workspaces } from "./db/schema";
import { DATASETS, findDataset } from "./datasets";
import { AppError } from "./errors";
import type { RecipeStep } from "./recipe";
import type { NewWorkspace, WorkspaceContent } from "./workspace-input";

/** The caller's workspaces. Built-in ones keep the order of the catalog, and the caller's own come first, newest on top. */
export async function listWorkspaces(actor: Actor) {
  const rows = await asUser(actor, (tx) => tx.select({
    id: workspaces.id, title: workspaces.title, description: workspaces.description, datasetName: workspaces.datasetName, datasetSlug: workspaces.datasetSlug, rowCount: workspaces.rowCount,
    variables: sql<number>`jsonb_array_length(${workspaces.variableSchema})`, isSample: workspaces.isSample, updatedAt: workspaces.updatedAt,
    // Spelled out: in a query on one table Drizzle writes a bare "id", which inside this subquery would be the result's own.
    runs: sql<number>`(select count(*)::int from statflow.analysis_runs r where r.workspace_id = workspaces.id)`,
  }).from(workspaces).orderBy(desc(workspaces.updatedAt)));
  const place = (slug: string | null) => DATASETS.findIndex((d) => d.slug === slug);
  return rows.sort((a, b) => Number(a.isSample) - Number(b.isSample) || (a.isSample ? place(a.datasetSlug) - place(b.datasetSlug) : 0));
}

/** One workspace with its results, or null when it does not exist or belongs to someone else. */
export const loadWorkspace = (actor: Actor, id: string) => asUser(actor, async (tx) => {
  const [workspace] = await tx.select().from(workspaces).where(eq(workspaces.id, id));
  if (!workspace) return null;
  return { ...workspace, runs: await tx.select().from(analysisRuns).where(eq(analysisRuns.workspaceId, id)).orderBy(analysisRuns.createdAt) };
});

/** Steps a dataset needs before its analyses make sense, as the starting recipe of a workspace. */
export const STARTING_RECIPES: Record<string, RecipeStep[]> = {
  "clinical-trial": [{ id: "no-visit", type: "DROP_MISSING", enabled: true, columns: ["crp_week12"] }],
  "customer-survey": [{ id: "reverse", type: "REVERSE_SCORE", enabled: true, columns: ["trust_4", "loyalty_4"], min: 1, max: 5 }],
};

const OWN_LIMIT = 50;

/** Opens a built-in dataset in a workspace of the caller's own. Returns its id. */
export async function createFromDataset(actor: Actor, slug: string): Promise<string> {
  const dataset = findDataset(slug);
  if (!dataset) throw new AppError(404, "NO_DATASET", "This dataset does not exist.");
  return createWorkspace(actor, {
    title: dataset.title, description: dataset.question, datasetName: `${dataset.slug}.csv`, datasetSlug: dataset.slug, rowCount: dataset.rowCount, variables: dataset.variables, recipe: STARTING_RECIPES[slug] ?? [],
  });
}

/** Saves a workspace: the codebook and the steps. The rows of the dataset are not part of it and stay with the caller. */
export async function createWorkspace(actor: Actor, w: NewWorkspace): Promise<string> {
  if (w.datasetSlug && !findDataset(w.datasetSlug)) throw new AppError(404, "NO_DATASET", "This dataset does not exist.");
  return asUser(actor, async (tx) => {
    const [own] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from statflow.workspaces where not is_sample`);
    if (own!.n >= OWN_LIMIT) throw new AppError(409, "TOO_MANY", `You can keep up to ${OWN_LIMIT} workspaces. Delete one first.`);
    // Named columns: Drizzle would list is_sample too, which a member has no right to set.
    const [row] = await tx.execute<{ id: string }>(sql`
      insert into statflow.workspaces (owner_id, session_key, title, description, dataset_name, dataset_slug, row_count, variable_schema, cleaning_recipe)
      values (${idOf(actor)}, ${sessionOf(actor)}, ${w.title}, ${w.description}, ${w.datasetName}, ${w.datasetSlug}, ${w.rowCount},
              ${JSON.stringify(w.variables)}::text::jsonb, ${JSON.stringify(w.recipe)}::text::jsonb)
      returning id`);
    return row!.id;
  });
}

/** Saves the codebook and the steps. False when the workspace is gone, a sample, or someone else's: the database decides. */
export const saveContent = (actor: Actor, id: string, c: WorkspaceContent) =>
  asUser(actor, async (tx) => (await tx.execute(sql`
    update statflow.workspaces set row_count = ${c.rowCount}, variable_schema = ${JSON.stringify(c.variables)}::text::jsonb, cleaning_recipe = ${JSON.stringify(c.recipe)}::text::jsonb
    where id = ${id} returning id`)).length > 0);

export const renameWorkspace = (actor: Actor, id: string, title: string) =>
  asUser(actor, async (tx) => (await tx.execute(sql`update statflow.workspaces set title = ${title} where id = ${id} returning id`)).length > 0);

/** Whether there was something to delete. Sample workspaces and other people's are left alone by the database. */
export const deleteWorkspace = (actor: Actor, id: string) =>
  asUser(actor, async (tx) => (await tx.execute(sql`delete from statflow.workspaces where id = ${id} returning id`)).length > 0);
