import type {
  CircleDetailDto,
  CircleListDto,
  CircleSummaryDto,
  CreateCircleInput,
  RoundDto,
} from "@ajo/shared";
import { withTransaction, type Db, type DbTx } from "../../db/client";
import { conflict, forbidden, notFound, unprocessable } from "../../lib/errors";
import { findUserIdByUsernameOrEmail } from "../auth/users.repository";
import {
  createCirclePotAccount,
  getBalance,
  getCirclePotAccountId,
} from "../ledger/accounts.repository";
import { isInCircle, lockCircleFor } from "./circle-access";
import * as repo from "./circles.repository";
import { expectedDueDate } from "./due-date";
import { listContributions, listRounds } from "./rounds.repository";

/** Creates the circle, its organizer and its pot together. */
export function createCircle(
  db: Db,
  actorId: string,
  input: CreateCircleInput,
): Promise<CircleDetailDto> {
  return withTransaction(db, async (tx) => {
    const circleId = await repo.insertCircle(tx, actorId, input);
    await repo.insertOrganizer(tx, circleId, actorId);
    await createCirclePotAccount(tx, circleId);
    return getCircleDetail(tx, actorId, circleId);
  });
}

export async function listMyCircles(db: Db, actorId: string): Promise<CircleListDto> {
  const summaries = (await repo.listCirclesForUser(db, actorId)).map(toSummary);
  return {
    circles: summaries.filter((c) => c.myStatus === "accepted"),
    // An invite to a cancelled circle can no longer be answered.
    invites: summaries.filter((c) => c.myStatus === "invited" && c.status === "forming"),
  };
}

export async function getCircleDetail(
  db: Db | DbTx,
  actorId: string,
  circleId: string,
): Promise<CircleDetailDto> {
  const found = await repo.findCircleForUser(db, circleId, actorId);
  if (!found) throw notFound("Circle");

  const { circle } = found;
  const members = await repo.listMembers(db, circleId);
  const roundRows = await listRounds(db, circleId);
  const paid = await listContributions(db, circleId);
  const potKobo = await getBalance(db, await getCirclePotAccountId(db, circleId));

  const rounds: RoundDto[] = roundRows.map((round) => ({
    number: round.number,
    recipientUserId: round.recipientUserId,
    status: round.status,
    openedAt: round.openedAt.toISOString(),
    paidOutAt: round.paidOutAt?.toISOString() ?? null,
    contributedUserIds: paid.filter((c) => c.roundId === round.id).map((c) => c.userId),
    // startedAt is always set once a round exists.
    expectedDueDate: expectedDueDate(
      circle.startedAt!,
      circle.frequency,
      round.number,
    ).toISOString(),
  }));
  const current = rounds.find((round) => round.number === found.currentRound);

  return {
    ...toSummary(found),
    organizerId: circle.organizerId,
    startedAt: circle.startedAt?.toISOString() ?? null,
    potKobo,
    members: members.map((member) => ({
      ...member,
      contributedThisRound: current?.contributedUserIds.includes(member.userId) ?? false,
    })),
    rounds,
  };
}

export function inviteMember(
  db: Db,
  actorId: string,
  circleId: string,
  usernameOrEmail: string,
): Promise<CircleDetailDto> {
  return withTransaction(db, async (tx) => {
    const { circle } = await lockCircleFor(tx, actorId, circleId, {
      status: "forming",
      role: "organizer",
    });

    const userId = await findUserIdByUsernameOrEmail(tx, usernameOrEmail);
    if (!userId) throw notFound("User");

    const existing = await repo.findMember(tx, circleId, userId);
    if (existing && isInCircle(existing)) {
      throw conflict("ALREADY_MEMBER", "This person is already in the circle or invited to it");
    }
    if ((await repo.countTakenSeats(tx, circleId)) >= circle.memberCount) {
      throw conflict("CIRCLE_FULL", "Every seat is taken or has a pending invite");
    }

    await repo.upsertInvite(tx, { circleId, userId, invitedBy: actorId });
    return getCircleDetail(tx, actorId, circleId);
  });
}

export function acceptInvite(db: Db, actorId: string, circleId: string): Promise<CircleDetailDto> {
  return withTransaction(db, async (tx) => {
    const { me } = await lockCircleFor(tx, actorId, circleId, { status: "forming" });
    assertInvited(me);

    const order = await repo.listPayoutOrder(tx, circleId);
    await repo.updateMember(tx, circleId, actorId, {
      status: "accepted",
      payoutPosition: order.length + 1,
    });
    return getCircleDetail(tx, actorId, circleId);
  });
}

export function declineInvite(db: Db, actorId: string, circleId: string): Promise<void> {
  return withTransaction(db, async (tx) => {
    const { me } = await lockCircleFor(tx, actorId, circleId, { status: "forming" });
    assertInvited(me);
    await repo.updateMember(tx, circleId, actorId, { status: "declined", payoutPosition: null });
  });
}

export function leaveCircle(db: Db, actorId: string, circleId: string): Promise<void> {
  return withTransaction(db, async (tx) => {
    const { me } = await lockCircleFor(tx, actorId, circleId, { status: "forming" });
    if (me.role === "organizer") {
      throw forbidden("The organizer cannot leave. Cancel the circle instead");
    }
    if (me.status === "invited") {
      throw conflict("INVITE_PENDING", "You have not joined yet. Decline the invite instead");
    }

    await repo.updateMember(tx, circleId, actorId, { status: "left", payoutPosition: null });
    // Renumber whoever is left, so positions stay 1, 2, 3 with no gap.
    await repo.writePayoutOrder(tx, circleId, await repo.listPayoutOrder(tx, circleId));
  });
}

export function setPayoutOrder(
  db: Db,
  actorId: string,
  circleId: string,
  userIds: string[],
): Promise<CircleDetailDto> {
  return withTransaction(db, async (tx) => {
    await lockCircleFor(tx, actorId, circleId, { status: "forming", role: "organizer" });

    if (!hasSameMembers(userIds, await repo.listPayoutOrder(tx, circleId))) {
      throw unprocessable(
        "INVALID_PAYOUT_ORDER",
        "The order must list every accepted member exactly once",
      );
    }
    await repo.writePayoutOrder(tx, circleId, userIds);
    return getCircleDetail(tx, actorId, circleId);
  });
}

export function cancelCircle(db: Db, actorId: string, circleId: string): Promise<CircleDetailDto> {
  return withTransaction(db, async (tx) => {
    await lockCircleFor(tx, actorId, circleId, { status: "forming", role: "organizer" });
    await repo.setCircleCancelled(tx, circleId);
    return getCircleDetail(tx, actorId, circleId);
  });
}

function assertInvited(member: repo.MemberRow): void {
  if (member.status !== "invited") {
    throw conflict("INVITE_ALREADY_ANSWERED", "You have already answered this invite");
  }
}

/**
 * True when `userIds` is a rearrangement of `expected`. With equal lengths and
 * everyone expected present, there is no room for a duplicate or an outsider.
 */
function hasSameMembers(userIds: string[], expected: string[]): boolean {
  return userIds.length === expected.length && expected.every((id) => userIds.includes(id));
}

type CircleForUser = NonNullable<Awaited<ReturnType<typeof repo.findCircleForUser>>>;

function toSummary({ circle, currentRoundStatus, ...mine }: CircleForUser): CircleSummaryDto {
  return {
    id: circle.id,
    name: circle.name,
    status: circle.status,
    contributionKobo: circle.contributionKobo,
    memberCount: circle.memberCount,
    frequency: circle.frequency,
    ...mine,
    // A paid-out round is never current, so only these two can appear.
    currentRoundStatus: currentRoundStatus as CircleSummaryDto["currentRoundStatus"],
  };
}
