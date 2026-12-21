import type { WalletTxDto } from "@ajo/shared";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { wallet } from "@/test/fixtures";
import { mockApi, renderPage, requestsMade } from "@/test/render";
import { WalletPage } from "./Wallet";

afterEach(() => vi.unstubAllGlobals());

const contribution: WalletTxDto = {
  id: "00000000-0000-4000-8000-0000000000e1",
  type: "contribution",
  amountKobo: -2_000_000,
  circleId: "00000000-0000-4000-8000-0000000000c1",
  circleName: "Office Ajo",
  roundNumber: 2,
  balanceAfterKobo: 40_000_000,
  createdAt: "2026-02-02T10:00:00.000Z",
};

const ok201 = [201, wallet()] as [number, unknown];
const serverDown = [
  500,
  { error: { code: "INTERNAL_ERROR", message: "Something went wrong" } },
] as [number, unknown];

function setUp(topupReplies: [number, unknown][] = [ok201]) {
  const fetchMock = mockApi({
    "GET /wallet": [200, wallet()],
    "GET /wallet/transactions": [200, { items: [contribution], nextCursor: null }],
    "POST /wallet/topups": topupReplies,
  });
  renderPage(<WalletPage />, "/wallet");
  return fetchMock;
}

async function topUp(amount: string) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Top up" }));
  const input = await screen.findByLabelText("Amount");
  await user.clear(input);
  await user.type(input, amount);
  await user.click(screen.getByRole("button", { name: "Top up wallet" }));
}

const topups = (fetchMock: ReturnType<typeof mockApi>) =>
  requestsMade(fetchMock).filter((r) => r.name === "POST /wallet/topups");

describe("WalletPage", () => {
  it("describes each transaction with its sign and the balance after it", async () => {
    setUp();

    expect(await screen.findByText("Contribution — Office Ajo round 2")).toBeInTheDocument();
    expect(screen.getByText("−₦20,000.00")).toBeInTheDocument();
    expect(screen.getByText("₦400,000.00")).toBeInTheDocument();
  });

  it("tops up the typed naira amount as kobo, with an Idempotency-Key", async () => {
    const fetchMock = setUp();

    await topUp("1,500.50");

    await vi.waitFor(() => expect(topups(fetchMock)).toHaveLength(1));
    const [request] = topups(fetchMock);
    expect(request!.body).toEqual({ amountKobo: 150_050 });
    expect(request!.headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("reuses the same key when retrying after a failure, so it cannot charge twice", async () => {
    const fetchMock = setUp([serverDown, ok201]);

    await topUp("500");
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
    await userEvent.click(screen.getByRole("button", { name: "Top up wallet" }));

    await vi.waitFor(() => expect(topups(fetchMock)).toHaveLength(2));
    const [first, retry] = topups(fetchMock);
    expect(retry!.headers["Idempotency-Key"]).toBe(first!.headers["Idempotency-Key"]);
  });

  it("refuses an amount below ₦100 without calling the API", async () => {
    const fetchMock = setUp();

    await topUp("99.99");

    expect(await screen.findByText("The smallest top-up is ₦100.00")).toBeInTheDocument();
    expect(topups(fetchMock)).toHaveLength(0);
  });
});
