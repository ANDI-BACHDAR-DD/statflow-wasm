import { createHash } from "node:crypto";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { DATASETS } from "../datasets";
import { asServer } from "../db/client";
import { analysisRuns, profiles, sharedReports, workspaces } from "../db/schema";
import { STARTING_RECIPES } from "../workspaces";
import { demoRuns } from "./runs";

export const DEMO_EMAIL = "demo@statflow.dev";
/** The report of the clinical trial, shared on purpose. Real links are random: see createLink. */
export const SAMPLE_REPORT = "sample-report-randomized-clinical-trial";
export const DEMO_LAB = "Clinical & Econometric Research Lab";

const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];

/** The same id after every rebuild, so a page someone has open keeps working. Shaped like a version 4 UUID. */
export function stableId(name: string): string {
  const h = createHash("sha256").update(name).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * The lab behind the demo button: one workspace for each built-in dataset, with its saved analyses. Rebuilt when it is
 * older than `olderThanMinutes`, so a new version of the app brings its own results. The row lock makes visitors who
 * arrive together share one rebuild. Returns whether it rebuilt.
 */
export async function seedDemo({ userId, olderThanMinutes, now = new Date() }: { userId: string; olderThanMinutes?: number; now?: Date }): Promise<boolean> {
  const runs = demoRuns();
  return asServer(async (tx) => {
    const [profile] = await tx.select().from(profiles).where(eq(profiles.id, userId)).for("update");
    if (!profile) throw new Error("The demo profile does not exist yet");
    const fresh = olderThanMinutes && profile.demoSeededAt && now.getTime() - profile.demoSeededAt.getTime() < olderThanMinutes * MINUTE;
    // A lab without its public report was built by an older version of the app.
    if (fresh && (await tx.select({ id: sharedReports.id }).from(sharedReports).where(eq(sharedReports.shareToken, SAMPLE_REPORT))).length) return false;

    // The prepared workspaces start over. What a visitor made goes after a day.
    await tx.delete(workspaces).where(and(eq(workspaces.ownerId, userId), or(isNull(workspaces.sessionKey), lt(workspaces.createdAt, new Date(now.getTime() - DAY)))));
    const samples = DATASETS.map((d, i) => ({ ...d, id: stableId(`demo-workspace:${userId}:${d.slug}`), created: new Date(now.getTime() - (DATASETS.length - i) * DAY) }));
    await tx.insert(workspaces).values(samples.map((d) => ({
      id: d.id, ownerId: userId, title: d.title, description: d.question, datasetName: `${d.slug}.csv`, datasetSlug: d.slug, rowCount: d.rowCount,
      variableSchema: d.variables, cleaningRecipe: STARTING_RECIPES[d.slug] ?? [], isSample: true, createdAt: d.created,
    })));
    await tx.insert(analysisRuns).values(samples.flatMap((d) => (runs[d.slug] ?? []).map((run, i) => ({
      ...run, id: stableId(`demo-run:${userId}:${d.slug}:${run.testType}`), workspaceId: d.id, createdAt: new Date(d.created.getTime() + (i + 1) * HOUR),
    }))));
    // The seed is the only place that writes this token, so the link in the lab and on the landing page always opens.
    await tx.delete(sharedReports).where(eq(sharedReports.shareToken, SAMPLE_REPORT));
    await tx.insert(sharedReports).values({ workspaceId: samples[0]!.id, shareToken: SAMPLE_REPORT });
    await tx.update(profiles).set({ institution: DEMO_LAB, demoSeededAt: now }).where(eq(profiles.id, userId));
    return true;
  });
}
