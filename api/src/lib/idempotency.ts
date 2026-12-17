import type { Request } from "express";
import { z } from "zod";
import { badRequest } from "./errors";

/** Every request that moves money must carry a key, so that a retry is recognisable. */
export function readIdempotencyKey(req: Request): string {
  const key = z.uuid().safeParse(req.get("Idempotency-Key"));
  if (!key.success) {
    throw badRequest(
      "IDEMPOTENCY_KEY_REQUIRED",
      "Send a unique UUID in the Idempotency-Key header",
    );
  }
  return key.data.toLowerCase();
}
