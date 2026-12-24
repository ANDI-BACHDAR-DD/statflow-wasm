import { AppError } from "@/lib/errors";
import type { Input } from "@/lib/stats/tests/types";
import { compute, type Computed } from "./compute";

export type ComputeReply = { computed: Computed } | { error: string };

self.onmessage = ({ data }: MessageEvent<Input>) => {
  let reply: ComputeReply;
  try {
    reply = { computed: compute(data) };
  } catch (error) {
    reply = { error: error instanceof AppError ? error.message : "This analysis could not be calculated. Check the variables for unusual values." };
  }
  self.postMessage(reply);
};
