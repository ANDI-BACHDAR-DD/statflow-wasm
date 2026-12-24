import { APICallError, generateText, NoObjectGeneratedError, NoOutputGeneratedError, Output, RetryError, type LanguageModel } from "ai";
import type { z } from "zod";
import { AppError } from "@/lib/errors";
import { log } from "@/lib/log";

const DEADLINE_MS = 50_000;
const PATIENCE_MS = 20_000;

/** One structured answer. The models are tried in order, and a later one only when the one before is overloaded or slow. */
export async function generate<T>(models: LanguageModel[], { schema, system, prompt, startedAt = Date.now() }: { schema: z.ZodType<T>; system: string; prompt: string; startedAt?: number }): Promise<T> {
  const deadline = startedAt + DEADLINE_MS;
  for (const [index, model] of models.entries()) {
    const last = index === models.length - 1;
    const left = deadline - Date.now();
    if (left < 3_000) break;
    try {
      const { output } = await generateText({
        model, output: Output.object({ schema }), system, prompt, temperature: 0.2,
        // "Overloaded" often passes within two seconds, which is less than the next model needs to answer.
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(last ? left : Math.min(left, PATIENCE_MS)),
        providerOptions: { google: { thinkingConfig: { thinkingLevel: "medium" } } },
      });
      return output;
    } catch (error) {
      const failure = toAppError(error);
      if (last || (failure.code !== "AI_BUSY" && failure.code !== "AI_TIMEOUT")) throw failure;
      log("warn", "ai.fallback", { reason: failure.code });
    }
  }
  throw timedOut();
}

const timedOut = () => new AppError(504, "AI_TIMEOUT", "The AI took too long to answer. Try again in a moment.");

/** The provider's own message can name the model, the quota or the key, so it only goes to the log. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (RetryError.isInstance(error)) return toAppError(error.lastError);
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) return timedOut();
  if (APICallError.isInstance(error) && (error.statusCode === 429 || error.statusCode === 503)) return new AppError(503, "AI_BUSY", "The AI service is busy. Try again in a moment.");
  if (NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error)) {
    log("warn", "ai.bad_output", { error });
    return new AppError(502, "AI_BAD_OUTPUT", "The AI did not return a readable answer. Try again.");
  }
  log("error", "ai.failed", { error });
  return new AppError(502, "AI_FAILED", "The AI could not answer. Try again in a moment.");
}
