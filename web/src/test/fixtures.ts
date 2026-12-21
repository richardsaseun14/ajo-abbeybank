import type { CircleSummaryDto, PublicUser, WalletDto } from "@ajo/shared";

export const ada: PublicUser = {
  id: "00000000-0000-4000-8000-00000000000a",
  email: "ada@test.ng",
  username: "ada",
  displayName: "Ada Okafor",
};

export const wallet = (overrides: Partial<WalletDto> = {}): WalletDto => ({
  balanceKobo: 46_000_000,
  paidIntoCirclesKobo: 4_000_000,
  contributionCount: 2,
  receivedFromCirclesKobo: 6_000_000,
  payoutCount: 1,
  ...overrides,
});

export const circleSummary = (overrides: Partial<CircleSummaryDto> = {}): CircleSummaryDto => ({
  id: "00000000-0000-4000-8000-0000000000c1",
  name: "Office Ajo",
  status: "active",
  contributionKobo: 2_000_000,
  memberCount: 3,
  acceptedCount: 3,
  frequency: "monthly",
  myRole: "member",
  myStatus: "accepted",
  currentRound: 1,
  currentRoundStatus: "open",
  organizerName: "Tunde Bello",
  myPayoutPosition: 3,
  iPaidThisRound: false,
  ...overrides,
});
