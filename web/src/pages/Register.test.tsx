import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderPage } from "@/test/render";
import { RegisterPage } from "./Register";

afterEach(() => vi.unstubAllGlobals());

describe("RegisterPage", () => {
  it("checks a field when the person leaves it", async () => {
    renderPage(<RegisterPage />, "/register");
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Username"), "ada okafor");
    await user.tab();

    expect(
      await screen.findByText("Use 3 to 20 letters, numbers or underscores"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Use 2 to 60 characters")).not.toBeInTheDocument(); // untouched fields stay quiet
  });

  it("puts 'email taken' from the API under the email field", async () => {
    mockApi({
      "POST /auth/register": [
        409,
        { error: { code: "EMAIL_TAKEN", message: "An account with this email already exists" } },
      ],
    });
    renderPage(<RegisterPage />, "/register");
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Display name"), "Ada Okafor");
    await user.type(screen.getByLabelText("Username"), "ada");
    await user.type(screen.getByLabelText("Email"), "ada@test.ng");
    await user.type(screen.getByLabelText("Password"), "correct-horse");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByText("An account with this email already exists"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
  });
});
