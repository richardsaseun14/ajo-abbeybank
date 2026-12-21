import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderPage } from "@/test/render";
import { LoginPage } from "./Login";

afterEach(() => vi.unstubAllGlobals());

async function fillAndSubmit(email: string, password: string) {
  const user = userEvent.setup();
  if (email) await user.type(screen.getByLabelText("Email"), email);
  if (password) await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Log in" }));
}

describe("LoginPage", () => {
  it("shows field errors from the shared schema without calling the API", async () => {
    const fetchMock = mockApi({});
    renderPage(<LoginPage />, "/login");

    await fillAndSubmit("not-an-email", "");

    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Enter your password")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows 'Invalid email or password' when the API says 401", async () => {
    mockApi({
      "POST /auth/login": [
        401,
        { error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" } },
      ],
    });
    renderPage(<LoginPage />, "/login");

    await fillAndSubmit("ada@test.ng", "wrong-password");

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password");
    expect(screen.getByLabelText("Email")).toHaveValue("ada@test.ng"); // never clear what they typed
  });

  it("goes to the dashboard after logging in", async () => {
    const fetchMock = mockApi({
      "POST /auth/login": [
        200,
        { id: "1", email: "ada@test.ng", username: "ada", displayName: "Ada" },
      ],
    });
    renderPage(<LoginPage />, "/login");

    await fillAndSubmit("Ada@Test.ng", "correct-horse");

    expect(await screen.findByRole("heading", { name: "Home page" })).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/auth/login");
    expect(JSON.parse(init.body as string)).toEqual({
      email: "ada@test.ng",
      password: "correct-horse",
    });
  });
});
