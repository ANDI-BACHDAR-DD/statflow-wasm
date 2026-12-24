import { sql } from "drizzle-orm";
import { DATASETS } from "@/lib/datasets";
import { asServer } from "@/lib/db/client";
import { env } from "@/lib/env";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

/** What a deploy check needs to know, and nothing more: is it configured, and does the database answer as the right role. */
export async function GET() {
  const config = (() => {
    try {
      return { env: "ok" as const, demo: !!env().DEMO_PASSWORD, ai: !!env().GEMINI_API_KEY };
    } catch {
      return { env: "missing" as const, demo: false, ai: false };
    }
  })();
  let database: "ok" | string = "skipped";
  if (config.env === "ok") {
    try {
      const rows = await asServer((tx) => tx.execute<{ role: string }>(sql`select current_user as role, (select count(*) from statflow.workspaces) as n`));
      database = rows[0]?.role === "statflow_app" ? "ok" : "wrong role";
    } catch (error) {
      log("error", "health.database_failed", { error });
      // The driver's message, which names the problem (wrong password, unknown tenant) but never the secret itself.
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
      database = cause instanceof Error ? cause.message.slice(0, 160) : "error";
    }
  }
  const healthy = config.env === "ok" && database === "ok";
  return Response.json({ ok: healthy, ...config, database, datasets: DATASETS.length }, { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
