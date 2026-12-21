import type { CircleDetailDto } from "@ajo/shared";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ada, circleDetail, fundedCircle, tunde, wallet } from "@/test/fixtures";
import { mockApi, renderPage, requestsMade } from "@/test/render";
import { CircleDetailPage } from "./CircleDetail";

afterEach(() => vi.unstubAllGlobals());

type Reply = [number, unknown];

function setUp(
  circle: CircleDetailDto,
  {
    viewer = ada,
    extra = {},
  }: { viewer?: typeof ada; extra?: Record<string, Reply | Reply[]> } = {},
) {
  const fetchMock = mockApi({
    "GET /auth/me": [200, viewer],
    "GET /wallet": [200, wallet()],
    [`GET /circles/${circle.id}`]: [200, circle],
    ...extra,
  });
  renderPage(<CircleDetailPage />, `/circles/${circle.id}`, "/circles/:id");
  return fetchMock;
}

const pay = (circle: CircleDetailDto) => `POST /circles/${circle.id}/rounds/current/contributions`;

describe("CircleDetailPage", () => {
  it("lets me pay my share when the round is open and I have not paid", async () => {
    const circle = circleDetail();
    const fetchMock = setUp(circle, { extra: { [pay(circle)]: [201, fundedCircle()] } });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Pay my share (₦20,000.00)" }));
    const dialog = await screen.findByRole("dialog", { name: "Pay your share" });
    expect(dialog).toHaveTextContent("Balance after: ₦440,000.00");
    await user.click(within(dialog).getByRole("button", { name: "Pay ₦20,000.00" }));

    await vi.waitFor(() =>
      expect(requestsMade(fetchMock).map((r) => r.name)).toContain(pay(circle)),
    );
    const request = requestsMade(fetchMock).find((r) => r.name === pay(circle))!;
    expect(request.headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("has no Pay button once I have paid", async () => {
    setUp(circleDetail({ iPaidThisRound: true }));

    expect(await screen.findByText("Round 2 of 3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pay my share/ })).not.toBeInTheDocument();
  });

  it("still confirms my payment once my share completed the round", async () => {
    setUp(fundedCircle());

    expect(await screen.findByText("You have paid your share for this round.")).toBeInTheDocument();
  });

  it("says when my wallet is short, with a way to top up", async () => {
    const circle = circleDetail();
    const short: Reply = [
      422,
      { error: { code: "INSUFFICIENT_FUNDS", message: "Insufficient wallet balance" } },
    ];
    setUp(circle, { extra: { [pay(circle)]: short } });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Pay my share (₦20,000.00)" }));
    await user.click(await screen.findByRole("button", { name: "Pay ₦20,000.00" }));

    expect(await screen.findByText(/Not enough in your wallet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Top up" })).toHaveAttribute("href", "/wallet");
  });

  it("offers the organizer, and only the organizer, the payout once the round is funded", async () => {
    const circle = fundedCircle({ myRole: "organizer" });
    const release = `POST /circles/${circle.id}/rounds/current/payout`;
    const fetchMock = setUp(circle, { viewer: tunde, extra: { [release]: [200, circle] } });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Release payout to Ada" }));
    const dialog = await screen.findByRole("dialog", { name: "Release payout to Ada?" });
    expect(dialog).toHaveTextContent("₦60,000.00 moves to Ada Okafor's wallet");
    await user.click(within(dialog).getByRole("button", { name: "Release payout" }));

    await vi.waitFor(() => expect(requestsMade(fetchMock).map((r) => r.name)).toContain(release));
  });

  it("hides the payout from a member who is not the organizer", async () => {
    setUp(fundedCircle());

    expect(await screen.findByText("Round 2 of 3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Release payout/ })).not.toBeInTheDocument();
  });

  it("keeps Start disabled while an invite is still pending, and says who it waits on", async () => {
    const forming = circleDetail({
      status: "forming",
      myRole: "organizer",
      acceptedCount: 2,
      currentRound: null,
      currentRoundStatus: null,
      rounds: [],
      members: circleDetail().members.map((m, i) =>
        i === 2 ? { ...m, status: "invited" as const } : m,
      ),
    });
    setUp(forming, { viewer: tunde });

    expect(await screen.findByRole("button", { name: "Start circle" })).toBeDisabled();
    expect(
      screen.getByText("Waiting on 1 invite — Chioma Eze has not accepted yet."),
    ).toBeInTheDocument();
  });
});
