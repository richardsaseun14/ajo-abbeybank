import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ada, chioma, circleDetail, tunde } from "@/test/fixtures";
import { PayoutOrderList } from "./PayoutOrderList";

const { members } = circleDetail();

describe("PayoutOrderList", () => {
  it("moves a member down and reports the new order", async () => {
    const onChange = vi.fn();
    render(<PayoutOrderList members={members} meId={ada.id} editable onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name: "Move Tunde Bello down" }));

    expect(onChange).toHaveBeenCalledWith([ada.id, tunde.id, chioma.id]);
  });

  it("cannot move the first member up or the last one down", () => {
    render(<PayoutOrderList members={members} meId={ada.id} editable onChange={() => {}} />);

    expect(screen.getByRole("button", { name: "Move Tunde Bello up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move Chioma Eze down" })).toBeDisabled();
  });

  it("is read-only when not editable", () => {
    render(
      <PayoutOrderList members={members} meId={ada.id} editable={false} onChange={() => {}} />,
    );

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("Ada Okafor (you)")).toBeInTheDocument();
  });
});
