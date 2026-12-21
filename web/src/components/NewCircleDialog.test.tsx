import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { circleSummary } from "@/test/fixtures";
import { mockApi, renderPage, requestsMade } from "@/test/render";
import { NewCircleDialog } from "./NewCircleDialog";

afterEach(() => vi.unstubAllGlobals());

describe("NewCircleDialog", () => {
  it("previews the pot, sends kobo, and opens the new circle", async () => {
    const created = { ...circleSummary({ status: "forming" }), members: [], rounds: [] };
    const fetchMock = mockApi({ "POST /circles": [201, created] });
    renderPage(<NewCircleDialog open onOpenChange={() => {}} />, "/");
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Circle name"), "Office Ajo");
    await user.type(screen.getByLabelText("Contribution each round"), "50,000");
    await user.clear(screen.getByLabelText("Members"));
    await user.type(screen.getByLabelText("Members"), "3");
    await user.selectOptions(screen.getByLabelText("Frequency"), "weekly");

    expect(screen.getByText("₦150,000.00")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create circle" }));

    expect(await screen.findByRole("heading", { name: "Circle page" })).toBeInTheDocument();
    expect(requestsMade(fetchMock)[0]!.body).toEqual({
      name: "Office Ajo",
      contributionKobo: 5_000_000,
      memberCount: 3,
      frequency: "weekly",
    });
  });

  it("explains each rule a field breaks", async () => {
    mockApi({});
    renderPage(<NewCircleDialog open onOpenChange={() => {}} />, "/");
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Circle name"), "Fa");
    await user.type(screen.getByLabelText("Contribution each round"), "900");
    await user.clear(screen.getByLabelText("Members"));
    await user.type(screen.getByLabelText("Members"), "14");
    await user.click(screen.getByRole("button", { name: "Create circle" }));

    expect(await screen.findByText("Use between 3 and 60 characters")).toBeInTheDocument();
    expect(screen.getByText("Minimum contribution is ₦1,000.00")).toBeInTheDocument();
    expect(screen.getByText("Between 2 and 12 members, including you")).toBeInTheDocument();
  });
});
