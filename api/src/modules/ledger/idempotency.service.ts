import { and, eq } from "drizzle-orm";
import { withTransaction, type Db, type DbTx } from "../../db/client";
import { idempotencyKeys } from "../../db/schema";
import { unprocessable } from "../../lib/errors";

export type IdempotentRequest = {
  userId: string;
  /** Sent by the client in the Idempotency-Key header; the same on a retry. */
  key: string;
  /** What is being asked for, including the amount or target: "topup:500000". */
  operation: string;
};

/**
 * Runs work at most once per (user, key). A repeat gets the saved response.
 *
 * The key is claimed BEFORE the work, in the same database transaction. If an
 * identical request is already running, the insert waits for it to finish, so
 * two copies arriving together cannot both do the work. If the work fails, the
 * claim is rolled back with it and the user can retry.
 *
 * The response must be plain JSON (no Dates), because it is stored as JSON.
 */
export function runIdempotent<T>(
  db: Db,
  { userId, key, operation }: IdempotentRequest,
  work: (tx: DbTx) => Promise<T>,
): Promise<T> {
  return withTransaction(db, async (tx) => {
    const thisKey = and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key));

    const claimed = await tx
      .insert(idempotencyKeys)
      .values({ userId, key, operation })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key });

    if (claimed.length === 0) {
      const [previous] = await tx.select().from(idempotencyKeys).where(thisKey);
      if (previous!.operation !== operation) {
        throw unprocessable(
          "IDEMPOTENCY_KEY_REUSED",
          "This Idempotency-Key was already used for a different request",
        );
      }
      return previous!.responseJson as T;
    }

    const response = await work(tx);
    await tx.update(idempotencyKeys).set({ responseJson: response }).where(thisKey);
    return response;
  });
}
