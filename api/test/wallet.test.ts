import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { ledgerTransactions } from "../src/db/schema";
import { resetDb } from "./db";
import { makeAgent, registerUser, topUp, type Agent } from "./helpers";
import { testDeps } from "./test-deps";

const deps = testDeps();
const { db, pool } = deps;
const app = createApp(deps);

let ada: Agent;

beforeEach(async () => {
  await resetDb(db);
  ada = makeAgent(app);
  await registerUser(ada, "ada");
});
afterAll(() => pool.end());

const balance = async (agent: Agent) => (await agent.get("/api/wallet")).body.balanceKobo;

describe("top-up", () => {
  it("increases the balance", async () => {
    const res = await topUp(ada, 500_000);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      balanceKobo: 500_000,
      paidIntoCirclesKobo: 0,
      contributionCount: 0,
      receivedFromCirclesKobo: 0,
      payoutCount: 0,
    });
    expect(await balance(ada)).toBe(500_000);
  });

  it.each([
    ["missing", undefined],
    ["not a UUID", "abc"],
  ])("returns 400 IDEMPOTENCY_KEY_REQUIRED when the key is %s", async (_name, key) => {
    const req = ada.post("/api/wallet/topups");
    if (key) req.set("Idempotency-Key", key);

    const res = await req.send({ amountKobo: 500_000 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
    expect(await balance(ada)).toBe(0);
  });

  it("moves money once when retried, and repeats the original response", async () => {
    const key = randomUUID();
    const first = await topUp(ada, 500_000, key);
    await topUp(ada, 100_000); // the balance moves on before the retry

    const retry = await topUp(ada, 500_000, key);

    expect(retry.status).toBe(first.status);
    expect(retry.body).toEqual(first.body);
    expect(await balance(ada)).toBe(600_000);
    expect(await db.$count(ledgerTransactions)).toBe(2);
  });

  it("rejects the same key with a different amount", async () => {
    const key = randomUUID();
    await topUp(ada, 500_000, key);

    const res = await topUp(ada, 900_000, key);

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    expect(await balance(ada)).toBe(500_000);
  });

  it.each([0, 9_999, -500, 10_000.5, 100_000_001, "500000"])(
    "rejects amount %s with 400",
    async (amount) => {
      const res = await topUp(ada, amount as number);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_FAILED");
    },
  );

  it("accepts the smallest and largest amounts", async () => {
    await topUp(ada, 10_000).expect(201);
    await topUp(ada, 100_000_000).expect(201);

    expect(await balance(ada)).toBe(100_010_000);
  });
});

describe("transaction history", () => {
  const history = (agent: Agent, cursor?: string) =>
    agent.get("/api/wallet/transactions").query(cursor ? { cursor } : {});

  it("is empty for a new user", async () => {
    expect((await history(ada)).body).toEqual({ items: [], nextCursor: null });
  });

  it("describes a top-up from the wallet's point of view", async () => {
    await topUp(ada, 500_000);

    const res = await history(ada);

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([
      {
        id: expect.any(String),
        type: "topup",
        amountKobo: 500_000,
        circleId: null,
        circleName: null,
        roundNumber: null,
        balanceAfterKobo: 500_000,
        createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
      },
    ]);
  });

  it("pages newest first, 20 at a time, without gaps or repeats", async () => {
    for (let i = 0; i < 25; i++) await topUp(ada, 10_000 + i);
    // Put all 25 within the same millisecond. Postgres stores microseconds but
    // JavaScript dates do not, so a date-based cursor would skip or repeat rows.
    await db.execute(sql`
      UPDATE ledger_entries
      SET created_at = timestamptz '2026-01-01 00:00:00+00'
                     + abs(amount_kobo) % 1000 * interval '1 microsecond'
    `);

    const page1 = (await history(ada)).body;
    const page2 = (await history(ada, page1.nextCursor)).body;

    expect(page1.items).toHaveLength(20);
    expect(page2.items).toHaveLength(5);
    expect(page2.nextCursor).toBeNull();
    const items: { amountKobo: number; balanceAfterKobo: number }[] = [
      ...page1.items,
      ...page2.items,
    ];
    expect(items.map((t) => t.amountKobo)).toEqual(
      Array.from({ length: 25 }, (_, i) => 10_024 - i),
    );
    // Each row's balance is everything up to and including it, even across pages.
    items.forEach((t, i) => {
      const upToHere = items.slice(i).reduce((sum, older) => sum + older.amountKobo, 0);
      expect(t.balanceAfterKobo).toBe(upToHere);
    });
    expect(items[0]!.balanceAfterKobo).toBe(await balance(ada));
  });

  it("has no next page when exactly 20 items exist", async () => {
    for (let i = 0; i < 20; i++) await topUp(ada, 10_000);

    const res = await history(ada);

    expect(res.body.items).toHaveLength(20);
    expect(res.body.nextCursor).toBeNull();
  });

  it("keeps users apart, and ignores a cursor taken from someone else", async () => {
    const tunde = makeAgent(app);
    await registerUser(tunde, "tunde");
    await topUp(tunde, 200_000); // older than Ada's, so her cursor would reach it
    await topUp(ada, 500_000);
    const adasItems = (await history(ada)).body.items;

    const tundesItems = (await history(tunde)).body.items;
    const withAdasCursor = (await history(tunde, adasItems[0].id)).body.items;

    expect(adasItems.map((t: { amountKobo: number }) => t.amountKobo)).toEqual([500_000]);
    expect(tundesItems.map((t: { amountKobo: number }) => t.amountKobo)).toEqual([200_000]);
    expect(withAdasCursor).toEqual([]);
  });

  it("rejects a malformed cursor with 400", async () => {
    const res = await history(ada, "nonsense");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });
});

it("every wallet route requires a session", async () => {
  expect((await request(app).get("/api/wallet")).status).toBe(401);
  expect((await request(app).get("/api/wallet/transactions")).status).toBe(401);
  expect((await topUp(makeAgent(app), 500_000)).status).toBe(401);
});
