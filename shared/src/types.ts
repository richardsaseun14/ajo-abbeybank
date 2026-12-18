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
