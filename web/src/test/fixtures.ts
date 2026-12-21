import type {
  CircleDetailDto,
  CircleSummaryDto,
  MemberDto,
  PublicUser,
  WalletDto,
} from "@ajo/shared";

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

export const tunde: PublicUser = {
  id: "00000000-0000-4000-8000-00000000000b",
  email: "tunde@test.ng",
  username: "tunde",
  displayName: "Tunde Bello",
};
export const chioma: PublicUser = {
  id: "00000000-0000-4000-8000-00000000000c",
  email: "chioma@test.ng",
  username: "chioma",
  displayName: "Chioma Eze",
};

const member = (
  user: PublicUser,
  position: number,
  overrides: Partial<MemberDto> = {},
): MemberDto => ({
  userId: user.id,
  username: user.username,
  displayName: user.displayName,
  role: "member",
  status: "accepted",
  payoutPosition: position,
  contributedThisRound: false,
  ...overrides,
});

/**
 * Office Ajo, active, round 2 of 3 and open. Tunde organises and was paid in
 * round 1; Ada (the viewer) receives round 2; Chioma receives round 3.
 * Tunde has paid round 2; Ada and Chioma have not.
 */
export const circleDetail = (overrides: Partial<CircleDetailDto> = {}): CircleDetailDto => ({
  ...circleSummary({ currentRound: 2, myPayoutPosition: 2 }),
  organizerId: tunde.id,
  startedAt: "2025-12-28T09:00:00.000Z",
  potKobo: 2_000_000,
  members: [
    member(tunde, 1, { role: "organizer", contributedThisRound: true }),
    member(ada, 2),
    member(chioma, 3),
  ],
  rounds: [
    {
      number: 1,
      recipientUserId: tunde.id,
      status: "paid_out",
      openedAt: "2025-12-28T09:00:00.000Z",
      paidOutAt: "2026-01-28T09:00:00.000Z",
      contributedUserIds: [tunde.id, ada.id, chioma.id],
      expectedDueDate: "2026-01-28T00:00:00.000Z",
    },
    {
      number: 2,
      recipientUserId: ada.id,
      status: "open",
      openedAt: "2026-01-28T09:00:00.000Z",
      paidOutAt: null,
      contributedUserIds: [tunde.id],
      expectedDueDate: "2026-02-28T00:00:00.000Z",
    },
  ],
  ...overrides,
});

/** The same circle with every share of round 2 paid in. */
export const fundedCircle = (overrides: Partial<CircleDetailDto> = {}): CircleDetailDto => {
  const base = circleDetail();
  return {
    ...base,
    currentRoundStatus: "funded",
    iPaidThisRound: true,
    potKobo: 6_000_000,
    members: base.members.map((m) => ({ ...m, contributedThisRound: true })),
    rounds: base.rounds.map((r) =>
      r.number === 2
        ? { ...r, status: "funded", contributedUserIds: [tunde.id, ada.id, chioma.id] }
        : r,
    ),
    ...overrides,
  };
};
