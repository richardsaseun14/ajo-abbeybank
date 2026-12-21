import type { CircleDetailDto } from "@ajo/shared";
import { withTransaction, type Db } from "../../db/client";
import { conflict } from "../../lib/errors";
import { getCirclePotAccountId, getWalletAccountId } from "../ledger/accounts.repository";
import { runIdempotent } from "../ledger/idempotency.service";
import { postTransaction } from "../ledger/ledger.service";
import { lockCircleFor } from "./circle-access";
import { listPayoutOrder } from "./circles.repository";
import { getCircleDetail } from "./circles.service";
import * as repo from "./rounds.repository";

/** Locks membership and the payout order, and opens round 1. */
export function startCircle(db: Db, actorId: string, circleId: string): Promise<CircleDetailDto> {
  return withTransaction(db, async (tx) => {
    const { circle } = await lockCircleFor(tx, actorId, circleId, {
      status: "forming",
      role: "organizer",
    });

    // Positions are always 1..k with no gaps, so k accepted members fill them.
    const order = await listPayoutOrder(tx, circleId);
    if (order.length !== circle.memberCount) {
      throw conflict("CIRCLE_NOT_READY", "Every seat must be accepted before the circle starts");
    }

    await repo.markCircleStarted(tx, circleId);
    await repo.openRound(tx, { circleId, number: 1, recipientUserId: order[0]! });
    return getCircleDetail(tx, actorId, circleId);
  });
}

/** Pays the actor's share of the current round from their wallet into the pot. */
export function contribute(
  db: Db,
  actorId: string,
  circleId: string,
  key: string,
): Promise<CircleDetailDto> {
  const request = { userId: actorId, key, operation: `contribution:${circleId}` };

  return runIdempotent(db, request, async (tx) => {
    // Everything below is checked while holding the circle's lock, so the
    // answers cannot change before this transaction commits.
    const { circle } = await lockCircleFor(tx, actorId, circleId, { status: "active" });
    const round = await repo.findCurrentRound(tx, circleId);
    if (round?.status !== "open") {
      throw conflict("ROUND_NOT_OPEN", "This round is not taking contributions");
    }
    if (await repo.hasContributed(tx, round.id, actorId)) {
      throw conflict("ALREADY_CONTRIBUTED", "You have already paid for this round");
    }

    const amount = circle.contributionKobo;
    const { transactionId } = await postTransaction(tx, {
      type: "contribution",
      idempotencyKey: key,
      createdBy: actorId,
      circleId,
      roundId: round.id,
      entries: [
        { accountId: await getWalletAccountId(tx, actorId), amountKobo: -amount },
        { accountId: await getCirclePotAccountId(tx, circleId), amountKobo: amount },
      ],
    });
    await repo.insertContribution(tx, {
      roundId: round.id,
      userId: actorId,
      ledgerTransactionId: transactionId,
    });

    if ((await repo.countContributions(tx, round.id)) === circle.memberCount) {
      await repo.markRound(tx, round.id, { status: "funded" });
    }
    return getCircleDetail(tx, actorId, circleId);
  });
}

/**
 * Sends a funded round's whole pot to its recipient, then opens the next
 * round, or completes the circle after the last one.
 */
export function releasePayout(
  db: Db,
  actorId: string,
  circleId: string,
  key: string,
): Promise<CircleDetailDto> {
  const request = { userId: actorId, key, operation: `payout:${circleId}` };

  return runIdempotent(db, request, async (tx) => {
    const { circle } = await lockCircleFor(tx, actorId, circleId, {
      status: "active",
      role: "organizer",
    });
    const round = await repo.findCurrentRound(tx, circleId);
    if (round?.status !== "funded") {
      throw conflict("ROUND_NOT_FUNDED", "Every member must pay before the pot is released");
    }

    const pot = circle.contributionKobo * circle.memberCount;
    await postTransaction(tx, {
      type: "payout",
      idempotencyKey: key,
      createdBy: actorId,
      circleId,
      roundId: round.id,
      entries: [
        { accountId: await getCirclePotAccountId(tx, circleId), amountKobo: -pot },
        { accountId: await getWalletAccountId(tx, round.recipientUserId), amountKobo: pot },
      ],
    });
    await repo.markRound(tx, round.id, { status: "paid_out", paidOutAt: new Date() });

    if (round.number < circle.memberCount) {
      const order = await listPayoutOrder(tx, circleId);
      const next = round.number + 1;
      await repo.openRound(tx, { circleId, number: next, recipientUserId: order[next - 1]! });
    } else {
      await repo.markCircleCompleted(tx, circleId);
    }
    return getCircleDetail(tx, actorId, circleId);
  });
}
