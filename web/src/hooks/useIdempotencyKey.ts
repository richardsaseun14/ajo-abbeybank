import { useRef } from "react";
import { newIdempotencyKey } from "@/lib/idempotency";

/**
 * One Idempotency-Key per intended payment. Asking again for the same
 * `request` (say, "topup:500000") returns the same key, so a retry after a
 * network error cannot charge twice. A different request gets a new key,
 * because the server refuses a key reused for something else.
 */
export function useIdempotencyKey() {
  const current = useRef<{ request: string; key: string } | null>(null);

  return {
    keyFor(request: string): string {
      if (current.current?.request !== request) {
        current.current = { request, key: newIdempotencyKey() };
      }
      return current.current.key;
    },
    /** Call after success: the next payment is a new one. */
    reset() {
      current.current = null;
    },
  };
}
