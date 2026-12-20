import type {
  CircleDetailDto,
  CircleListDto,
  CircleSummaryDto,
  CreateCircleInput,
} from "@ajo/shared";
import { withTransaction, type Db, type DbTx } from "../../db/client";
import { conflict, forbidden, notFound, unprocessable } from "../../lib/errors";
import { findUserIdByUsernameOrEmail } from "../auth/users.repository";
import {
  createCirclePotAccount,
  getBalance,
  getCirclePotAccountId,
} from "../ledger/accounts.repository";
import * as repo from "./circles.repository";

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

  const members = await repo.listMembers(db, circleId);
  const potKobo = await getBalance(db, await getCirclePotAccountId(db, circleId));
  return {
    ...toSummary(found),
    organizerId: found.circle.organizerId,
    startedAt: found.circle.startedAt?.toISOString() ?? null,
    potKobo,
    members: members.map((member) => ({ ...member, contributedThisRound: false })),
    rounds: [], // No circle can start yet, so there are no rounds to read.
  };
}

export function inviteMember(
  db: Db,
  actorId: string,
  circleId: string,
  usernameOrEmail: string,
): Promise<CircleDetailDto> {
  return withTransaction(db, async (tx) => {
    const { circle } = await lockFormingCircle(tx, actorId, circleId, "organizer");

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
    const { me } = await lockFormingCircle(tx, actorId, circleId);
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
    const { me } = await lockFormingCircle(tx, actorId, circleId);
    assertInvited(me);
    await repo.updateMember(tx, circleId, actorId, { status: "declined", payoutPosition: null });
  });
}

export function leaveCircle(db: Db, actorId: string, circleId: string): Promise<void> {
  return withTransaction(db, async (tx) => {
    const { me } = await lockFormingCircle(tx, actorId, circleId);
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
    await lockFormingCircle(tx, actorId, circleId, "organizer");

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
    await lockFormingCircle(tx, actorId, circleId, "organizer");
    await repo.setCircleCancelled(tx, circleId);
    return getCircleDetail(tx, actorId, circleId);
  });
}

/**
 * The gate every change passes through. It locks the circle, then checks in
 * this order: may you know it exists (404), may you do this (403), and is the
 * circle still at a stage where it can be done (409).
 */
async function lockFormingCircle(
  tx: DbTx,
  actorId: string,
  circleId: string,
  requiredRole?: "organizer",
): Promise<{ circle: repo.CircleRow; me: repo.MemberRow }> {
  const circle = await repo.lockCircle(tx, circleId);
  const me = await repo.findMember(tx, circleId, actorId);
  if (!circle || !me || !isInCircle(me)) throw notFound("Circle");

  if (requiredRole === "organizer" && me.role !== "organizer") {
    throw forbidden("Only the organizer can do that");
  }
  if (circle.status !== "forming") {
    throw conflict("CIRCLE_NOT_FORMING", "This circle can no longer be changed");
  }
  return { circle, me };
}

const isInCircle = (member: repo.MemberRow) =>
  member.status === "accepted" || member.status === "invited";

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

function toSummary({ circle, myRole, myStatus, acceptedCount }: CircleForUser): CircleSummaryDto {
  return {
    id: circle.id,
    name: circle.name,
    status: circle.status,
    contributionKobo: circle.contributionKobo,
    memberCount: circle.memberCount,
    acceptedCount,
    frequency: circle.frequency,
    myRole,
    myStatus,
    currentRound: null, // No circle can start yet.
  };
}
