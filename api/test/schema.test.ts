import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  accounts,
  circles,
  contributions,
  ledgerTransactions,
  rounds,
  SYSTEM_ACCOUNT_ID,
  users,
} from "../src/db/schema";
import { createTestDb, resetDb } from "./db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

async function insertUser(name: string) {
  const [user] = await db
    .insert(users)
    .values({
      email: `${name}@test.ng`,
      username: name,
      displayName: name,
      passwordHash: "not-a-real-hash",
    })
    .returning();
  return user!;
}

/** Postgres error code for the failed constraint, e.g. 23514 = check, 23505 = unique. */
async function pgErrorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (err) {
    const cause = (err as { cause?: { code?: string } }).cause;
    return cause?.code ?? (err as { code?: string }).code;
  }
}

describe("database schema", () => {
  it("creates the system account during migration", async () => {
    const [system] = await db.select().from(accounts).where(eq(accounts.id, SYSTEM_ACCOUNT_ID));

    expect(system?.kind).toBe("system");
  });

  it("rejects a negative balance on a wallet account", async () => {
    const user = await insertUser("ada");

    const code = await pgErrorCode(
      db.insert(accounts).values({ kind: "wallet", userId: user.id, balanceKobo: -1 }),
    );

    expect(code).toBe("23514");
  });

  it("allows a negative balance on the system account", async () => {
    await db
      .update(accounts)
      .set({ balanceKobo: -500_000 })
      .where(eq(accounts.id, SYSTEM_ACCOUNT_ID));

    const [system] = await db.select().from(accounts).where(eq(accounts.id, SYSTEM_ACCOUNT_ID));
    expect(system?.balanceKobo).toBe(-500_000);
  });

  it("rejects a wallet account with no owner", async () => {
    const code = await pgErrorCode(db.insert(accounts).values({ kind: "wallet" }));

    expect(code).toBe("23514");
  });

  it("rejects duplicate idempotency key for the same user", async () => {
    const user = await insertUser("ada");
    const tx = {
      type: "topup" as const,
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
      createdBy: user.id,
      responseJson: {},
    };
    await db.insert(ledgerTransactions).values(tx);

    const code = await pgErrorCode(db.insert(ledgerTransactions).values(tx));

    expect(code).toBe("23505");
  });

  it("allows the same idempotency key for different users", async () => {
    const ada = await insertUser("ada");
    const tunde = await insertUser("tunde");
    const key = "11111111-1111-4111-8111-111111111111";

    await db.insert(ledgerTransactions).values([
      { type: "topup", idempotencyKey: key, createdBy: ada.id, responseJson: {} },
      { type: "topup", idempotencyKey: key, createdBy: tunde.id, responseJson: {} },
    ]);

    const rows = await db.select().from(ledgerTransactions);
    expect(rows).toHaveLength(2);
  });

  it("rejects a second contribution for the same round and user", async () => {
    const ada = await insertUser("ada");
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
    const [round] = await db
      .insert(rounds)
      .values({ circleId: circle!.id, number: 1, recipientUserId: ada.id })
      .returning();
    const [t1, t2] = await db
      .insert(ledgerTransactions)
      .values([
        { type: "contribution", idempotencyKey: "k1", createdBy: ada.id, responseJson: {} },
        { type: "contribution", idempotencyKey: "k2", createdBy: ada.id, responseJson: {} },
      ])
      .returning();
    await db
      .insert(contributions)
      .values({ roundId: round!.id, userId: ada.id, ledgerTransactionId: t1!.id });

    const code = await pgErrorCode(
      db
        .insert(contributions)
        .values({ roundId: round!.id, userId: ada.id, ledgerTransactionId: t2!.id }),
    );

    expect(code).toBe("23505");
  });

  it("rejects a circle with too few members or too small a contribution", async () => {
    const ada = await insertUser("ada");
    const base = { name: "Bad", organizerId: ada.id, frequency: "weekly" as const };

    expect(
      await pgErrorCode(
        db.insert(circles).values({ ...base, contributionKobo: 2_000_000, memberCount: 1 }),
      ),
    ).toBe("23514");
    expect(
      await pgErrorCode(
        db.insert(circles).values({ ...base, contributionKobo: 99_999, memberCount: 3 }),
      ),
    ).toBe("23514");
  });
});
