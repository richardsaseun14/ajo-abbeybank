// The shapes the API returns. The web app imports these, so both sides agree.

/** A user as shown to themselves. Never contains the password hash. */
export type PublicUser = {
  id: string;
  email: string;
  username: string;
  displayName: string;
};

/** Another user, as shown in search results. No email: that stays private. */
export type PublicUserSummary = Pick<PublicUser, "id" | "username" | "displayName">;

export type WalletDto = { balanceKobo: number };

/** One line of a wallet's history, seen from that wallet. */
export type WalletTxDto = {
  id: string;
  type: "topup" | "contribution" | "payout";
  /** Positive = money in, negative = money out. */
  amountKobo: number;
  circleId: string | null;
  circleName: string | null;
  roundNumber: number | null;
  createdAt: string;
};

export type WalletTxPage = {
  items: WalletTxDto[];
  /** Send back as ?cursor= to get the next page. Null on the last page. */
  nextCursor: string | null;
};

export type CircleStatus = "forming" | "active" | "completed" | "cancelled";
export type MemberRole = "organizer" | "member";
export type MemberStatus = "invited" | "accepted" | "declined" | "left";

/** A circle as one line in a list, seen by a particular user. */
export type CircleSummaryDto = {
  id: string;
  name: string;
  status: CircleStatus;
  contributionKobo: number;
  /** Seats in the circle, which is also the number of rounds. */
  memberCount: number;
  acceptedCount: number;
  frequency: "weekly" | "monthly";
  myRole: MemberRole;
  myStatus: MemberStatus;
  /** Null until the circle starts, and again once it is completed. */
  currentRound: number | null;
};

export type CircleListDto = { circles: CircleSummaryDto[]; invites: CircleSummaryDto[] };

export type MemberDto = {
  userId: string;
  username: string;
  displayName: string;
  role: MemberRole;
  status: MemberStatus;
  payoutPosition: number | null;
  contributedThisRound: boolean;
};

export type RoundDto = {
  number: number;
  recipientUserId: string;
  status: "open" | "funded" | "paid_out";
  openedAt: string;
  paidOutAt: string | null;
  contributedUserIds: string[];
  expectedDueDate: string;
};

export type CircleDetailDto = CircleSummaryDto & {
  organizerId: string;
  startedAt: string | null;
  potKobo: number;
  /** In payout order, then anyone without a position. */
  members: MemberDto[];
  rounds: RoundDto[];
};
