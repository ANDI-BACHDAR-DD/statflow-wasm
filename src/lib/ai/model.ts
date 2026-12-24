import "server-only";
import { createGoogle } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";

/**
 * The spec names gemini-2.5-flash, which Google no longer offers to new API keys. On the free tier the larger Flash models
 * often leave a request waiting for half a minute, and the light one answers in seconds. GEMINI_MODEL overrides this.
 */
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
/** Tried when the first model is overloaded or slow. */
const FALLBACK_MODEL = "gemini-3.6-flash";

export const aiReady = () => Boolean(env().GEMINI_API_KEY);

/** The key is read when a question is asked, so everything else works on a deployment without one. */
export function geminiModels(): LanguageModel[] {
  const { GEMINI_API_KEY: apiKey, GEMINI_MODEL: main = DEFAULT_MODEL } = env();
  if (!apiKey) throw new AppError(503, "AI_DISABLED", "The AI reviewer is not switched on for this site.");
  const google = createGoogle({ apiKey });
  return [...new Set([main, FALLBACK_MODEL])].map((id) => google(id));
}
