import { and, asc, eq, ne } from "drizzle-orm";
import type { Db, DbTx } from "../../db/client";
import { circles, contributions, rounds } from "../../db/schema";

// Queries for rounds and contributions. Rules live in rounds.service.ts.

export type RoundRow = typeof rounds.$inferSelect;

export async function markCircleStarted(tx: DbTx, circleId: string): Promise<void> {
  await tx
    .update(circles)
    .set({ status: "active", startedAt: new Date() })
    .where(eq(circles.id, circleId));
}

export async function markCircleCompleted(tx: DbTx, circleId: string): Promise<void> {
  await tx.update(circles).set({ status: "completed" }).where(eq(circles.id, circleId));
}

export async function openRound(
  tx: DbTx,
  round: { circleId: string; number: number; recipientUserId: string },
): Promise<void> {
  await tx.insert(rounds).values(round);
}

/** The round that is not paid out yet. There is at most one. */
export async function findCurrentRound(tx: DbTx, circleId: string): Promise<RoundRow | undefined> {
  const [row] = await tx
    .select()
    .from(rounds)
    .where(and(eq(rounds.circleId, circleId), ne(rounds.status, "paid_out")));
  return row;
}

export async function markRound(
  tx: DbTx,
  roundId: string,
  values: { status: "funded" } | { status: "paid_out"; paidOutAt: Date },
): Promise<void> {
  await tx.update(rounds).set(values).where(eq(rounds.id, roundId));
}

export async function hasContributed(tx: DbTx, roundId: string, userId: string): Promise<boolean> {
  const count = await tx.$count(
    contributions,
    and(eq(contributions.roundId, roundId), eq(contributions.userId, userId)),
  );
  return count > 0;
}

export async function insertContribution(
  tx: DbTx,
  contribution: { roundId: string; userId: string; ledgerTransactionId: string },
): Promise<void> {
  await tx.insert(contributions).values(contribution);
}

export function countContributions(tx: DbTx, roundId: string): Promise<number> {
  return tx.$count(contributions, eq(contributions.roundId, roundId));
}

export function listRounds(db: Db | DbTx, circleId: string) {
  return db.select().from(rounds).where(eq(rounds.circleId, circleId)).orderBy(asc(rounds.number));
}

/** Who paid into which round of this circle, oldest first. */
export function listContributions(db: Db | DbTx, circleId: string) {
  return db
    .select({ roundId: contributions.roundId, userId: contributions.userId })
    .from(contributions)
    .innerJoin(rounds, eq(rounds.id, contributions.roundId))
    .where(eq(rounds.circleId, circleId))
    .orderBy(asc(contributions.createdAt));
}
