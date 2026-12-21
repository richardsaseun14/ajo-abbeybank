/**
 * A fresh key for one money action. Create it when the person confirms the
 * action, and reuse it if that same request is retried, so the server can
 * tell a retry (do nothing new) from a second payment (do it again).
 */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}
