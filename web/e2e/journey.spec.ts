import { expect, test, type Browser, type Page } from "@playwright/test";

// The whole point of the app, in a real browser against the real API and
// database: three people save together and one of them is paid.

type Person = { displayName: string; username: string };

const ayo: Person = { displayName: "Ayo Adeyemi", username: "ayo" };
const bisi: Person = { displayName: "Bisi Bello", username: "bisi" };
const chidi: Person = { displayName: "Chidi Obi", username: "chidi" };

/** A separate browser context per person: its own cookies, so its own session. */
async function signUp(browser: Browser, person: Person): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/register");
  await page.getByLabel("Display name").fill(person.displayName);
  await page.getByLabel("Username").fill(person.username);
  await page.getByLabel("Email").fill(`${person.username}@e2e.ng`);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  return page;
}

async function topUp(page: Page, naira: string) {
  await page.getByRole("button", { name: "Top up", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Top up wallet" });
  await dialog.getByLabel("Amount").fill(naira);
  await dialog.getByRole("button", { name: "Top up wallet" }).click();
  await expect(dialog).toBeHidden();
}

async function invite(page: Page, person: Person) {
  await page.getByRole("searchbox", { name: "Invite people" }).fill(person.username);
  await page.getByRole("button", { name: `Invite ${person.displayName}` }).click();
  // The person now holds a seat, waiting on their answer. (Filling the last
  // seat also hides the invite form, so check the seat, not the search box.)
  const seat = page
    .getByRole("region", { name: "Seats" })
    .getByRole("listitem")
    .filter({ hasText: `@${person.username}` });
  await expect(seat).toContainText("Invited");
}

async function acceptInvite(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Accept invite" }).click();
  await expect(page.getByRole("button", { name: "Leave circle" })).toBeVisible();
}

async function payMyShare(page: Page, circleUrl: string) {
  await page.goto(circleUrl);
  await page.getByRole("button", { name: "Pay my share (₦20,000.00)" }).click();
  const dialog = page.getByRole("dialog", { name: "Pay your share" });
  await dialog.getByRole("button", { name: "Pay ₦20,000.00" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("You have paid your share for this round.")).toBeVisible();
}

async function confirm(page: Page, opener: string, title: string, verb: string) {
  await page.getByRole("button", { name: opener }).click();
  await page.getByRole("dialog", { name: title }).getByRole("button", { name: verb }).click();
  await expect(page.getByRole("dialog", { name: title })).toBeHidden();
}

async function expectBalance(page: Page, naira: string) {
  await page.goto("/wallet");
  await expect(page.getByRole("region", { name: "Available balance" })).toContainText(naira);
}

test("three people complete round 1 of a circle", async ({ browser }) => {
  const [a, b, c] = await Promise.all([
    signUp(browser, ayo),
    signUp(browser, bisi),
    signUp(browser, chidi),
  ]);
  for (const page of [a, b, c]) await topUp(page, "100,000");

  // Ayo organises a three-person circle at 20,000 a round.
  await a.getByRole("button", { name: "New circle", exact: true }).click();
  const form = a.getByRole("dialog", { name: "New circle" });
  await form.getByLabel("Circle name").fill("E2E Ajo");
  await form.getByLabel("Contribution each round").fill("20,000");
  await form.getByLabel("Members").fill("3");
  await form.getByRole("button", { name: "Create circle" }).click();
  await expect(a.getByRole("heading", { name: "E2E Ajo" })).toBeVisible();
  const circleUrl = a.url();

  await invite(a, bisi);
  await invite(a, chidi);
  await acceptInvite(b);
  await acceptInvite(c);

  // Bisi is paid first: move her above Ayo, save, and start.
  await a.reload();
  await a.getByRole("button", { name: "Move Bisi Bello up" }).click();
  await a.getByRole("button", { name: "Save order" }).click();
  await expect(a.getByText("Unsaved changes")).toBeHidden();
  await confirm(a, "Start circle", "Start E2E Ajo?", "Start circle");
  await expect(a.getByText("Round 1 of 3")).toBeVisible();

  for (const page of [a, b, c]) await payMyShare(page, circleUrl);

  await a.reload();
  await confirm(a, "Release payout to Bisi", "Release payout to Bisi?", "Release payout");
  await expect(a.getByText("Round 2 of 3")).toBeVisible();
  await expect(a.getByText("Ayo Adeyemi receives this round")).toBeVisible();

  // 100,000 in, 20,000 paid; Bisi also received the 60,000 pot.
  await expectBalance(a, "₦80,000.00");
  await expectBalance(b, "₦140,000.00");
  await expectBalance(c, "₦80,000.00");
});
