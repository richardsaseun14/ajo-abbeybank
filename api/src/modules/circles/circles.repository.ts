import type { CreateCircleInput, MemberStatus } from "@ajo/shared";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db, DbTx } from "../../db/client";
import { circleMembers, circles, contributions, rounds, users } from "../../db/schema";

// Queries only. The rules about who may do what live in circles.service.ts.

export type CircleRow = typeof circles.$inferSelect;
export type MemberRow = typeof circleMembers.$inferSelect;

export async function insertCircle(
  tx: DbTx,
  organizerId: string,
  input: CreateCircleInput,
): Promise<string> {
  const [row] = await tx
    .insert(circles)
    .values({ ...input, organizerId })
    .returning({ id: circles.id });
  return row!.id;
}

export async function insertOrganizer(tx: DbTx, circleId: string, userId: string): Promise<void> {
  await tx.insert(circleMembers).values({
    circleId,
    userId,
    role: "organizer",
    status: "accepted",
    payoutPosition: 1,
    respondedAt: new Date(),
  });
}

/**
 * Reads the circle and locks its row until the transaction ends. Different
 * circles do not wait for each other. Call it through lockCircleFor.
 */
export async function lockCircle(tx: DbTx, circleId: string): Promise<CircleRow | undefined> {
  const [row] = await tx.select().from(circles).where(eq(circles.id, circleId)).for("update");
  return row;
}

export async function setCircleCancelled(tx: DbTx, circleId: string): Promise<void> {
  await tx.update(circles).set({ status: "cancelled" }).where(eq(circles.id, circleId));
}

export async function findMember(
  tx: DbTx,
  circleId: string,
  userId: string,
): Promise<MemberRow | undefined> {
  const [row] = await tx
    .select()
    .from(circleMembers)
    .where(and(eq(circleMembers.circleId, circleId), eq(circleMembers.userId, userId)));
  return row;
}

/** Seats in use: people who accepted, plus invites still waiting for an answer. */
export function countTakenSeats(tx: DbTx, circleId: string): Promise<number> {
  return tx.$count(
    circleMembers,
    and(
      eq(circleMembers.circleId, circleId),
      inArray(circleMembers.status, ["accepted", "invited"]),
    ),
  );
}

/** Adds an invite, or revives the row of someone who declined or left before. */
export async function upsertInvite(
  tx: DbTx,
  invite: { circleId: string; userId: string; invitedBy: string },
): Promise<void> {
  await tx
    .insert(circleMembers)
    .values(invite)
    .onConflictDoUpdate({
      target: [circleMembers.circleId, circleMembers.userId],
      set: { status: "invited", invitedBy: invite.invitedBy, respondedAt: null },
    });
}

export async function updateMember(
  tx: DbTx,
  circleId: string,
  userId: string,
  values: { status: MemberStatus; payoutPosition: number | null },
): Promise<void> {
  await tx
    .update(circleMembers)
    .set({ ...values, respondedAt: new Date() })
    .where(and(eq(circleMembers.circleId, circleId), eq(circleMembers.userId, userId)));
}

/** User ids of accepted members, first to be paid first. */
export async function listPayoutOrder(tx: DbTx, circleId: string): Promise<string[]> {
  const rows = await tx
    .select({ userId: circleMembers.userId })
    .from(circleMembers)
    .where(and(eq(circleMembers.circleId, circleId), eq(circleMembers.status, "accepted")))
    .orderBy(asc(circleMembers.payoutPosition));
  return rows.map((row) => row.userId);
}

/** Gives the listed members positions 1, 2, 3... and everyone else none. */
export async function writePayoutOrder(
  tx: DbTx,
  circleId: string,
  userIds: string[],
): Promise<void> {
  // Cleared first: the database forbids two members sharing a position, even
  // for the moment it would take to swap them.
  await tx
    .update(circleMembers)
    .set({ payoutPosition: null })
    .where(eq(circleMembers.circleId, circleId));

  for (const [index, userId] of userIds.entries()) {
    await tx
      .update(circleMembers)
      .set({ payoutPosition: index + 1 })
      .where(and(eq(circleMembers.circleId, circleId), eq(circleMembers.userId, userId)));
  }
}

/** Every circle the user was accepted into or is invited to, newest first. */
export function listCirclesForUser(db: Db | DbTx, userId: string) {
  return selectCirclesSeenBy(db, userId).orderBy(desc(circles.createdAt), desc(circles.id));
}

/** One circle as the user sees it, or undefined if they may not see it. */
export async function findCircleForUser(db: Db | DbTx, circleId: string, userId: string) {
  const [row] = await selectCirclesSeenBy(db, userId, circleId);
  return row;
}

/**
 * The join is also the privacy rule: without an accepted or invited membership
 * row there is nothing to join to, so the circle is simply not found.
 */
function selectCirclesSeenBy(db: Db | DbTx, userId: string, circleId?: string) {
  const me = alias(circleMembers, "me");
  const organizer = alias(users, "organizer");
  // The round not yet paid out. There is at most one; none before the start or after the end.
  const current = alias(rounds, "current");
  return (
    db
      .select({
        circle: circles,
        myRole: me.role,
        myStatus: me.status,
        myPayoutPosition: me.payoutPosition,
        organizerName: organizer.displayName,
        acceptedCount: db.$count(
          circleMembers,
          and(eq(circleMembers.circleId, circles.id), eq(circleMembers.status, "accepted")),
        ),
        currentRound: current.number,
        currentRoundStatus: current.status,
        iPaidThisRound: sql<boolean>`EXISTS (
          SELECT 1 FROM ${contributions}
          WHERE ${contributions.roundId} = ${current.id} AND ${contributions.userId} = ${userId}
        )`,
      })
      .from(circles)
      .innerJoin(me, and(eq(me.circleId, circles.id), eq(me.userId, userId)))
      .innerJoin(organizer, eq(organizer.id, circles.organizerId))
      // Left join: only a running circle has a current round.
      .leftJoin(current, and(eq(current.circleId, circles.id), ne(current.status, "paid_out")))
      .where(
        and(
          inArray(me.status, ["accepted", "invited"]),
          circleId ? eq(circles.id, circleId) : undefined,
        ),
      )
  );
}

/** Everyone ever invited, in payout order, then by when they were invited. */
export function listMembers(db: Db | DbTx, circleId: string) {
  return db
    .select({
      userId: users.id,
      username: users.username,
      displayName: users.displayName,
      role: circleMembers.role,
      status: circleMembers.status,
      payoutPosition: circleMembers.payoutPosition,
    })
    .from(circleMembers)
    .innerJoin(users, eq(users.id, circleMembers.userId))
    .where(eq(circleMembers.circleId, circleId))
    .orderBy(sql`${circleMembers.payoutPosition} NULLS LAST`, asc(circleMembers.createdAt));
}
