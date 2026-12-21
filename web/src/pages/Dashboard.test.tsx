import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ada, circleSummary, wallet } from "@/test/fixtures";
import { mockApi, renderPage, requestsMade } from "@/test/render";
import { DashboardPage } from "./Dashboard";

afterEach(() => vi.unstubAllGlobals());

const invite = circleSummary({
  id: "00000000-0000-4000-8000-0000000000c2",
  name: "Family Savings",
  status: "forming",
  myStatus: "invited",
  frequency: "weekly",
  contributionKobo: 5_000_000,
  currentRound: null,
  currentRoundStatus: null,
  myPayoutPosition: null,
});

function setUp(circles = [circleSummary()]) {
  const fetchMock = mockApi({
    "GET /auth/me": [200, ada],
    "GET /wallet": [200, wallet()],
    "GET /circles": [200, { circles, invites: [invite] }],
    [`POST /circles/${invite.id}/invites/accept`]: [200, { ...invite, myStatus: "accepted" }],
  });
  renderPage(<DashboardPage />, "/");
  return fetchMock;
}

describe("DashboardPage", () => {
  it("shows my balance, what I owe now, and my next payout", async () => {
    setUp();

    expect(await screen.findByText("₦460,000.00")).toBeInTheDocument();
    const due = screen.getByRole("region", { name: "Due now" });
    expect(within(due).getByText("₦20,000.00")).toBeInTheDocument();
    expect(within(due).getByText("Office Ajo · round 1 of 3")).toBeInTheDocument();
    const payout = screen.getByRole("region", { name: "Your next payout" });
    expect(within(payout).getByText("₦60,000.00")).toBeInTheDocument();
    expect(within(payout).getByText("Office Ajo · you receive in round 3")).toBeInTheDocument();
  });

  it("drops Due now once I have paid this round", async () => {
    setUp([circleSummary({ iPaidThisRound: true })]);

    expect(await screen.findByText("Office Ajo")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Due now" })).not.toBeInTheDocument();
  });

  it("lists invites with who sent them, and accepts one", async () => {
    const fetchMock = setUp();

    const card = (await screen.findByText("Family Savings")).closest("article")!;
    expect(card).toHaveTextContent("Invited by Tunde Bello · ₦50,000.00 weekly · 3 members");
    await userEvent.click(
      within(card as HTMLElement).getByRole("button", { name: "Accept invite" }),
    );

    await vi.waitFor(() =>
      expect(requestsMade(fetchMock).map((r) => r.name)).toContain(
        `POST /circles/${invite.id}/invites/accept`,
      ),
    );
  });
});
