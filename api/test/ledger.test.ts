import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { withTransaction, type DbTx } from "../src/db/client";
import { circles, ledgerEntries, ledgerTransactions, SYSTEM_ACCOUNT_ID } from "../src/db/schema";
import {
  createCirclePotAccount,
  createWalletAccount,
  getBalance,
  getCirclePotAccountId,
  getWalletAccountId,
} from "../src/modules/ledger/accounts.repository";
import { postTransaction, type LedgerEntryInput } from "../src/modules/ledger/ledger.service";
import { createTestDb, resetDb, waitForBlockedQuery } from "./db";
import { insertUser } from "./fixtures";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

async function userWithWallet(name: string, openingKobo = 0) {
  const user = await insertUser(db, name);
  const walletId = await withTransaction(db, (tx) => createWalletAccount(tx, user.id));
  if (openingKobo > 0) {
    await post(user.id, [
      { accountId: SYSTEM_ACCOUNT_ID, amountKobo: -openingKobo },
      { accountId: walletId, amountKobo: openingKobo },
    ]);
  }
  return { userId: user.id, walletId };
}

function post(createdBy: string, entries: LedgerEntryInput[]) {
  return withTransaction(db, (tx) =>
    postTransaction(tx, { type: "topup", idempotencyKey: randomUUID(), createdBy, entries }),
  );
}

async function sumOfEntries(accountId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<string>`COALESCE(SUM(${ledgerEntries.amountKobo}), 0)` })
    .from(ledgerEntries)
    .where(eq(ledgerEntries.accountId, accountId));
  return Number(row!.total);
}

describe("accounts", () => {
  it("creates a wallet with zero balance that can be found by its owner", async () => {
    const { userId, walletId } = await userWithWallet("ada");

    expect(await getWalletAccountId(db, userId)).toBe(walletId);
    expect(await getBalance(db, walletId)).toBe(0);
  });

  it("creates a circle pot that can be found by its circle", async () => {
    const ada = await insertUser(db, "ada");
    const [circle] = await db
      .insert(circles)
      .values({
        name: "Office Ajo",
        organizerId: ada.id,
        contributionKobo: 2_000_000,
        memberCount: 3,
        frequency: "monthly",
      })
      .returning();

    const potId = await withTransaction(db, (tx) => createCirclePotAccount(tx, circle!.id));

    expect(await getCirclePotAccountId(db, circle!.id)).toBe(potId);
    expect(await getBalance(db, potId)).toBe(0);
  });

  it("throws when an account does not exist", async () => {
    await expect(getWalletAccountId(db, randomUUID())).rejects.toThrow(/wallet/i);
    await expect(getCirclePotAccountId(db, randomUUID())).rejects.toThrow(/pot/i);
    await expect(getBalance(db, randomUUID())).rejects.toThrow(/account/i);
  });
});

describe("postTransaction", () => {
  it("moves money and keeps each balance equal to the sum of its entries", async () => {
    const ada = await userWithWallet("ada", 500_000);

    expect(await getBalance(db, ada.walletId)).toBe(500_000);
    expect(await sumOfEntries(ada.walletId)).toBe(500_000);
    expect(await getBalance(db, SYSTEM_ACCOUNT_ID)).toBe(-500_000);
    expect(await sumOfEntries(SYSTEM_ACCOUNT_ID)).toBe(-500_000);
  });

  it.each([
    ["do not sum to zero", [-500, 400], /sum to zero/],
    ["contain a fractional amount", [-100.5, 100.5], /integer/],
    ["contain a zero amount", [0, 0], /non-zero/],
    ["have only one side", [500], /two entries/],
  ])("throws when entries %s", async (_name, amounts, message) => {
    const ada = await userWithWallet("ada");
    const ids = [SYSTEM_ACCOUNT_ID, ada.walletId];
    const entries = amounts.map((amountKobo, i) => ({ accountId: ids[i]!, amountKobo }));

    await expect(post(ada.userId, entries)).rejects.toThrow(message);

    expect(await db.$count(ledgerTransactions)).toBe(0);
  });

  it("throws when an account does not exist", async () => {
    const ada = await userWithWallet("ada");

    await expect(
      post(ada.userId, [
        { accountId: SYSTEM_ACCOUNT_ID, amountKobo: -100 },
        { accountId: randomUUID(), amountKobo: 100 },
      ]),
    ).rejects.toThrow(/does not exist/);
  });

  it("throws INSUFFICIENT_FUNDS and writes nothing when a wallet would go negative", async () => {
    const ada = await userWithWallet("ada", 1_000);
    const tunde = await userWithWallet("tunde");

    await expect(
      post(ada.userId, [
        { accountId: ada.walletId, amountKobo: -1_001 },
        { accountId: tunde.walletId, amountKobo: 1_001 },
      ]),
    ).rejects.toMatchObject({ status: 422, code: "INSUFFICIENT_FUNDS" });

    expect(await getBalance(db, ada.walletId)).toBe(1_000);
    expect(await getBalance(db, tunde.walletId)).toBe(0);
    expect(await db.$count(ledgerTransactions)).toBe(1); // only the opening top-up
  });

  it("adds up several entries for the same account before checking funds", async () => {
    const ada = await userWithWallet("ada", 1_000);
    const tunde = await userWithWallet("tunde");

    await expect(
      post(ada.userId, [
        { accountId: ada.walletId, amountKobo: -600 },
        { accountId: ada.walletId, amountKobo: -600 },
        { accountId: tunde.walletId, amountKobo: 1_200 },
      ]),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_FUNDS" });
  });

  it("lets only one of two simultaneous payments spend the same money", async () => {
    const ada = await userWithWallet("ada", 1_000);
    const tunde = await userWithWallet("tunde");
    const payAll = (tx: DbTx) =>
      postTransaction(tx, {
        type: "topup",
        idempotencyKey: randomUUID(),
        createdBy: ada.userId,
        entries: [
          { accountId: ada.walletId, amountKobo: -1_000 },
          { accountId: tunde.walletId, amountKobo: 1_000 },
        ],
      });

    // The first payment stays uncommitted until the second is waiting on it.
    let second: Promise<unknown> | undefined;
    const first = withTransaction(db, async (tx) => {
      await payAll(tx);
      second = withTransaction(db, payAll);
      second.catch(() => {}); // its failure is asserted below
      await waitForBlockedQuery(db);
    });
    const results = await Promise.allSettled([first, first.then(() => second)]);

    const failures = results.filter((r) => r.status === "rejected");
    expect(failures).toHaveLength(1);
    expect(failures[0]!.reason).toMatchObject({ code: "INSUFFICIENT_FUNDS" });
    expect(await getBalance(db, ada.walletId)).toBe(0);
    expect(await getBalance(db, tunde.walletId)).toBe(1_000);
  });

  it("does not deadlock when payments cross in opposite directions", async () => {
    const ada = await userWithWallet("ada", 10_000);
    const tunde = await userWithWallet("tunde", 10_000);
    const pay = (from: typeof ada, to: typeof ada) =>
      post(from.userId, [
        { accountId: from.walletId, amountKobo: -100 },
        { accountId: to.walletId, amountKobo: 100 },
      ]);

    await Promise.all(
      Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? pay(ada, tunde) : pay(tunde, ada))),
    );

    expect(await getBalance(db, ada.walletId)).toBe(10_000);
    expect(await getBalance(db, tunde.walletId)).toBe(10_000);
    expect(await sumOfEntries(ada.walletId)).toBe(10_000);
  });
});
