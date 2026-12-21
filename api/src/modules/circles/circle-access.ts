import type { DbTx } from "../../db/client";
import { conflict, forbidden, notFound } from "../../lib/errors";
import { findMember, lockCircle, type CircleRow, type MemberRow } from "./circles.repository";

export type CircleRule = {
  /** The stage the circle must be at for this action. */
  status: "forming" | "active";
  role?: "organizer";
};

const wrongStage = {
  forming: () => conflict("CIRCLE_NOT_FORMING", "This circle can no longer be changed"),
  active: () => conflict("CIRCLE_NOT_ACTIVE", "This circle is not running"),
};

/**
 * The gate every change to a circle passes through. It locks the circle's row
 * until the transaction ends, so changes to one circle happen one at a time,
 * then checks in this order: may you know the circle exists (404), may you do
 * this (403), and is the circle at the right stage for it (409).
 */
export async function lockCircleFor(
  tx: DbTx,
  actorId: string,
  circleId: string,
  rule: CircleRule,
): Promise<{ circle: CircleRow; me: MemberRow }> {
  const circle = await lockCircle(tx, circleId);
  const me = await findMember(tx, circleId, actorId);
  if (!circle || !me || !isInCircle(me)) throw notFound("Circle");

  if (rule.role === "organizer" && me.role !== "organizer") {
    throw forbidden("Only the organizer can do that");
  }
  if (circle.status !== rule.status) throw wrongStage[rule.status]();
  return { circle, me };
}

/** Accepted members and people with an open invite. Nobody else sees the circle. */
export const isInCircle = (member: MemberRow) =>
  member.status === "accepted" || member.status === "invited";
