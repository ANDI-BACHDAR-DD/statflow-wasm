"use server";

import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { geminiModels } from "@/lib/ai/model";
import { askAi, type AiAnswer } from "@/lib/ai/review";
import { requireMember } from "@/lib/auth";
import { asServer } from "@/lib/db/client";
import { appUrl } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { newRun } from "@/lib/run-input";
import { createLink, deleteLink, deleteRun, saveRun } from "@/lib/runs";

type Done<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const REFUSED = { ok: false, error: "This could not be saved. Reload the page and try again." } as const;

/** Turns an error written for people into an answer. Anything else goes on to the error page and the log. */
async function answer<T extends object>(work: () => Promise<T>): Promise<Done<T>> {
  try {
    return { ok: true, ...(await work()) };
  } catch (error) {
    if (error instanceof AppError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Saves a finished result. Rows of the dataset are not accepted: see run-input.ts. */
export async function saveResult(workspace: unknown, input: unknown): Promise<Done<{ id: string }>> {
  const { user } = await requireMember();
  const [id, run] = [z.uuid().safeParse(workspace), newRun.safeParse(input)];
  if (!id.success || !run.success) return REFUSED;
  const done = await answer(async () => ({ id: await saveRun(user, id.data, run.data) }));
  revalidatePath("/dashboard", "layout");
  return done;
}

export async function removeResult(input: unknown): Promise<Done> {
  const { user } = await requireMember();
  const id = z.uuid().safeParse(input);
  if (!id.success || !(await deleteRun(user, id.data))) return { ok: false, error: "This result was already gone, or it belongs to a sample." };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

export async function shareReport(workspace: unknown, days: unknown): Promise<Done<{ url: string }>> {
  const { user } = await requireMember();
  const [id, time] = [z.uuid().safeParse(workspace), z.union([z.literal(7), z.literal(30), z.literal(90), z.null()]).safeParse(days)];
  if (!id.success || !time.success) return REFUSED;
  const done = await answer(async () => {
    await rateLimit("share", user.isDemo ? clientIp(await headers()) : user.id, 20, 3600);
    return { url: appUrl(`/report/${await createLink(user, id.data, time.data)}`) };
  });
  revalidatePath("/dashboard", "layout");
  return done;
}

export async function closeLink(input: unknown): Promise<Done> {
  const { user } = await requireMember();
  const id = z.uuid().safeParse(input);
  if (!id.success || !(await deleteLink(user, id.data))) return { ok: false, error: "This link was already deleted." };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

/** Raise this after changing the instructions in ai/review.ts, or old answers keep coming. */
const PROMPT_VERSION = 1;

/** A review or a paragraph from Gemini, about a result that was saved or not. The model sees the summary in run-input.ts and no data. */
export async function askReviewer(input: unknown): Promise<Done<{ answer: AiAnswer }>> {
  const { user } = await requireMember();
  const parsed = z.strictObject({ ask: z.enum(["review", "paragraph"]), language: z.enum(["en", "id"]), run: newRun }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "This result could not be sent to the reviewer. Run the analysis again." };
  return answer(async () => {
    const models = geminiModels();
    const { ask, language, run } = parsed.data;
    const key = createHash("sha256").update(JSON.stringify([PROMPT_VERSION, ask, language, run.testType, run.title, run.parameters, run.assumptionChecks, run.statisticalResults.tables, run.statisticalResults.notes])).digest("base64url");
    const [kept] = await asServer((tx) => tx.execute<{ answer: AiAnswer | null }>(sql`select statflow_private.ai_answer(${key}) as answer`));
    if (kept?.answer) return { answer: kept.answer };
    await rateLimit("ai", user.isDemo ? clientIp(await headers()) : user.id, 12, 3600);
    // The free quota is shared by everybody, so a day has a limit as well.
    await rateLimit("ai-day", "everyone", 250, 86_400);
    const made = await askAi({ models, ask, run, language });
    await asServer((tx) => tx.execute(sql`select statflow_private.keep_ai_answer(${key}, ${JSON.stringify(made)}::text::jsonb)`));
    return { answer: made };
  });
}
