import { randomBytes } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Variable } from "./datasets/types";
import { asServer, asUser, type Actor } from "./db/client";
import { sharedReports } from "./db/schema";
import { AppError } from "./errors";
import type { RecipeStep } from "./recipe";
import type { newRun } from "./run-input";
import type { Run } from "./stats/types";

const [MOST_RUNS, MOST_LINKS] = [60, 10];
const gone = () => new AppError(404, "NO_WORKSPACE", "This workspace no longer exists, or it is a sample.");

/** Whether the caller may add to this workspace. The policies decide again; this only gives a better message. */
const writable = (id: string) => sql`select (select count(*)::int from statflow.analysis_runs r where r.workspace_id = w.id) as runs, (select count(*)::int from statflow.shared_reports s where s.workspace_id = w.id) as links
  from statflow.workspaces w where w.id = ${id} and statflow_private.may_write(w.id) for update`;

/** Saves a finished result. It can be deleted later, and never changed. */
export async function saveRun(actor: Actor, workspaceId: string, run: z.infer<typeof newRun>): Promise<string> {
  return asUser(actor, async (tx) => {
    const [workspace] = await tx.execute<{ runs: number }>(writable(workspaceId));
    if (!workspace) throw gone();
    if (workspace.runs >= MOST_RUNS) throw new AppError(409, "TOO_MANY", `A workspace holds up to ${MOST_RUNS} results. Delete one first.`);
    const json = (v: unknown) => sql`${JSON.stringify(v)}::text::jsonb`;
    const [row] = await tx.execute<{ id: string }>(sql`
      insert into statflow.analysis_runs (workspace_id, test_type, title, parameters, assumption_checks, statistical_results, apa_narrative_en, apa_narrative_id, latex_table, reproducible_python, reproducible_r)
      values (${workspaceId}, ${run.testType}, ${run.title}, ${json(run.parameters)}, ${json(run.assumptionChecks)}, ${json(run.statisticalResults)}, ${run.apaNarrativeEn}, ${run.apaNarrativeId}, ${run.latexTable}, ${run.reproduciblePython}, ${run.reproducibleR})
      returning id`);
    return row!.id;
  });
}

export const deleteRun = (actor: Actor, id: string) =>
  asUser(actor, async (tx) => (await tx.execute(sql`delete from statflow.analysis_runs where id = ${id} returning id`)).length > 0);

// Links to a report ----------------------------------------------------------------------------------------------------

export type ShareLink = { id: string; token: string; active: boolean; expiresAt: Date | null; createdAt: Date };

export const listLinks = (actor: Actor, workspaceId: string): Promise<ShareLink[]> =>
  asUser(actor, (tx) => tx.select({ id: sharedReports.id, token: sharedReports.shareToken, active: sharedReports.isActive, expiresAt: sharedReports.expiresAt, createdAt: sharedReports.createdAt })
    .from(sharedReports).where(eq(sharedReports.workspaceId, workspaceId)).orderBy(desc(sharedReports.createdAt)));

/** A link that opens the report without an account. `days` is how long it works, and null means until it is switched off. */
export async function createLink(actor: Actor, workspaceId: string, days: number | null): Promise<string> {
  return asUser(actor, async (tx) => {
    const [workspace] = await tx.execute<{ runs: number; links: number }>(writable(workspaceId));
    if (!workspace) throw gone();
    if (!workspace.runs) throw new AppError(409, "EMPTY", "Save a result first, so that the report has something to show.");
    if (workspace.links >= MOST_LINKS) throw new AppError(409, "TOO_MANY", `A workspace can have up to ${MOST_LINKS} links. Delete one first.`);
    const token = randomBytes(24).toString("base64url");
    await tx.execute(sql`insert into statflow.shared_reports (workspace_id, share_token, expires_at) values (${workspaceId}, ${token}, ${days === null ? null : sql`now() + make_interval(days => ${days})`})`);
    return token;
  });
}

/** After this the link is dead for good. A new one gets a new address. */
export const deleteLink = (actor: Actor, id: string) =>
  asUser(actor, async (tx) => (await tx.execute(sql`delete from statflow.shared_reports where id = ${id} returning id`)).length > 0);

export type Report = {
  title: string; description: string | null; dataset: string; rows: number; variables: Variable[]; recipe: RecipeStep[]; author: string; institution: string | null; updated: string;
  runs: (Run & { id: string; createdAt: string })[];
};
type Row = { id: string; test_type: string; title: string; parameters: Record<string, unknown>; assumption_checks: Run["assumptionChecks"]; statistical_results: Run["statisticalResults"]; apa_narrative_en: string; apa_narrative_id: string; latex_table: string; reproducible_python: string; reproducible_r: string; created_at: string };

/** The report behind a link, for whoever has it. Null when the link is unknown, switched off or expired: a visitor is not told which. */
export async function loadReport(token: string): Promise<Report | null> {
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) return null;
  const [row] = await asServer((tx) => tx.execute<{ report: (Omit<Report, "runs"> & { runs: Row[] }) | null }>(sql`select statflow_private.shared_report(${token}) as report`));
  if (!row?.report) return null;
  return {
    ...row.report,
    runs: row.report.runs.map((r) => ({
      id: r.id, createdAt: r.created_at, testType: r.test_type, title: r.title, parameters: r.parameters, assumptionChecks: r.assumption_checks, statisticalResults: r.statistical_results,
      apaNarrativeEn: r.apa_narrative_en, apaNarrativeId: r.apa_narrative_id, latexTable: r.latex_table, reproduciblePython: r.reproducible_python, reproducibleR: r.reproducible_r,
    })),
  };
}
