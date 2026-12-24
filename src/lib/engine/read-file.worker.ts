import { AppError } from "@/lib/errors";
import type { ReadReply, ReadRequest } from "./client";
import { decode } from "./decode";

const scope = self as unknown as { onmessage: (event: MessageEvent<ReadRequest>) => void; postMessage(reply: ReadReply, transfer?: Transferable[]): void };

scope.onmessage = async ({ data: { blob, format, sheet } }) => {
  try {
    const decoded = await decode(new Uint8Array(await blob.arrayBuffer()), format, sheet);
    scope.postMessage({ decoded }, "bytes" in decoded ? [decoded.bytes.buffer as ArrayBuffer] : []);
  } catch (error) {
    const known = error instanceof AppError;
    scope.postMessage({ error: { code: known ? error.code : "READER", message: known ? error.message : "This file could not be read." } });
  }
};
