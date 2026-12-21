import { randomUUID } from "node:crypto";
import type { CircleDetailDto, PublicUser } from "@ajo/shared";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { circles, contributions, ledgerTransactions } from "../src/db/schema";
import { resetDb, waitForBlockedQuery } from "./db";
import {
  acceptInvite,
  contribute,
  createCircle,
  invite,
  makeAgent,
  registerUser,
  releasePayout,
  topUp,
  type Agent,
} from "./helpers";
import { testDeps } from "./test-deps";

const deps = testDeps();
const { db, pool } = deps;
const app = createApp(deps);

const AMOUNT = 1_000_000; // NGN 10,000 per member per round
const START_BALANCE = 5_000_000;

// Ada organizes. Ada, Bola and Chidi are members, paid in that order. Dayo is outside.
let ada: Agent, bola: Agent, chidi: Agent, dayo: Agent;
let adaUser: PublicUser, bolaUser: PublicUser, chidiUser: PublicUser;

beforeEach(async () => {
  await resetDb(db);
  [ada, bola, chidi, dayo] = [makeAgent(app), makeAgent(app), makeAgent(app), makeAgent(app)];
  adaUser = await registerUser(ada, "ada");
  bolaUser = await registerUser(bola, "bola");
  chidiUser = await registerUser(chidi, "chidi");
  await registerUser(dayo, "dayo");
  for (const agent of [ada, bola, chidi]) await topUp(agent, START_BALANCE).expect(201);
});
afterAll(() => pool.end());

/** Ada, Bola and Chidi accepted, in that payout order, not yet started. */
async function readyCircle(overrides: Record<string, unknown> = {}): Promise<string> {
  const { id } = await createCircle(ada, {
    contributionKobo: AMOUNT,
    memberCount: 3,
    ...overrides,
  });
  for (const [agent, username] of [
    [bola, "bola"],
    [chidi, "chidi"],
  ] as const) {
    await invite(ada, id, username).expect(201);
    await acceptInvite(agent, id).expect(200);
  }
  return id;
}

async function activeCircle(): Promise<string> {
  const id = await readyCircle();
  await ada.post(`/api/circles/${id}/start`).expect(200);
  return id;
}

async function fundRound(id: string): Promise<void> {
  for (const agent of [ada, bola, chidi]) await contribute(agent, id).expect(201);
}

const balance = async (agent: Agent): Promise<number> =>
  (await agent.get("/api/wallet").expect(200)).body.balanceKobo;

const detail = async (id: string, agent: Agent = ada): Promise<CircleDetailDto> =>
  (await agent.get(`/api/circles/${id}`).expect(200)).body;

/** Runs `requests` while the circle's row is locked, so they truly overlap. */
async function race<T>(id: string, requests: () => Promise<T>[]): Promise<T[]> {
  const { all } = await db.transaction(async (tx) => {
    await tx.select().from(circles).where(eq(circles.id, id)).for("update");
    const all = Promise.all(requests());
    await waitForBlockedQuery(db, 2);
    return { all };
  });
  return all;
}

describe("starting a circle", () => {
  it("returns 409 CIRCLE_NOT_READY until every seat is accepted", async () => {
    const { id } = await createCircle(ada, { memberCount: 3 });
    await invite(ada, id, "bola").expect(201);
    await acceptInvite(bola, id).expect(200);
    await invite(ada, id, "chidi").expect(201); // invited, not yet accepted

    const res = await ada.post(`/api/circles/${id}/start`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CIRCLE_NOT_READY");
    expect((await detail(id)).status).toBe("forming");
  });

  it("is refused to a member who is not the organizer", async () => {
    const id = await readyCircle();

    await bola.post(`/api/circles/${id}/start`).expect(403);
  });

  it("opens round 1 for whoever is first in the payout order", async () => {
    const id = await readyCircle();
    await ada
      .put(`/api/circles/${id}/payout-order`)
      .send({ userIds: [chidiUser.id, adaUser.id, bolaUser.id] })
      .expect(200);

    const { body } = await ada.post(`/api/circles/${id}/start`).expect(200);

    expect(body).toMatchObject({ status: "active", currentRound: 1, potKobo: 0 });
    expect(body.rounds).toEqual([
      {
        number: 1,
        recipientUserId: chidiUser.id,
        status: "open",
        openedAt: expect.any(String),
        paidOutAt: null,
        contributedUserIds: [],
        expectedDueDate: body.startedAt,
      },
    ]);
    expect(Date.parse(body.startedAt)).not.toBeNaN();
  });

  it("locks membership once running", async () => {
    const id = await activeCircle();

    const res = await bola.post(`/api/circles/${id}/leave`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CIRCLE_NOT_FORMING");
  });
});

describe("contributing", () => {
  it("moves the amount from the wallet to the pot and records it", async () => {
    const id = await activeCircle();

    const res = await contribute(bola, id);

    expect(res.status).toBe(201);
    expect(res.body.potKobo).toBe(AMOUNT);
    expect(res.body.rounds[0].contributedUserIds).toEqual([bolaUser.id]);
    const contributed = res.body.members.map(
      (m: { username: string; contributedThisRound: boolean }) => [
        m.username,
        m.contributedThisRound,
      ],
    );
    expect(contributed).toEqual([
      ["ada", false],
      ["bola", true],
      ["chidi", false],
    ]);
    expect(await balance(bola)).toBe(START_BALANCE - AMOUNT);

    const history = (await bola.get("/api/wallet/transactions")).body.items;
    expect(history[0]).toMatchObject({
      type: "contribution",
      amountKobo: -AMOUNT,
      circleId: id,
      circleName: "Office ajo",
      roundNumber: 1,
    });
  });

  it("returns 422 INSUFFICIENT_FUNDS without changing anything", async () => {
    const { id } = await createCircle(ada, { contributionKobo: 6_000_000, memberCount: 2 });
    await invite(ada, id, "bola").expect(201);
    await acceptInvite(bola, id).expect(200);
    await ada.post(`/api/circles/${id}/start`).expect(200);

    const res = await contribute(bola, id);

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("INSUFFICIENT_FUNDS");
    expect(await balance(bola)).toBe(START_BALANCE);
    expect((await detail(id)).potKobo).toBe(0);
    expect(await db.$count(contributions)).toBe(0);
  });

  it("returns 409 ALREADY_CONTRIBUTED the second time in a round", async () => {
    const id = await activeCircle();
    await contribute(bola, id).expect(201);

    const res = await contribute(bola, id);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("ALREADY_CONTRIBUTED");
    expect(await balance(bola)).toBe(START_BALANCE - AMOUNT);
  });

  it("charges once when the same request is retried", async () => {
    const id = await activeCircle();
    const key = randomUUID();
    const first = await contribute(bola, id, key).expect(201);

    const retry = await contribute(bola, id, key);

    expect(retry.status).toBe(201);
    expect(retry.body).toEqual(first.body);
    expect(await balance(bola)).toBe(START_BALANCE - AMOUNT);
  });

  it("charges once when one member pays twice at the same moment", async () => {
    const id = await activeCircle();

    const results = await race(id, () => [contribute(bola, id), contribute(bola, id)]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await balance(bola)).toBe(START_BALANCE - AMOUNT);
  });

  it("funds the round only when every member has paid", async () => {
    const id = await activeCircle();
    await contribute(ada, id).expect(201);
    await contribute(bola, id).expect(201);
    expect((await detail(id)).rounds[0]!.status).toBe("open");

    await contribute(chidi, id).expect(201);

    expect((await detail(id)).rounds[0]!.status).toBe("funded");
  });

  it("funds the round exactly once when the last two members pay at the same moment", async () => {
    const id = await activeCircle();
    await contribute(ada, id).expect(201);

    const results = await race(id, () => [contribute(bola, id), contribute(chidi, id)]);

    expect(results.map((r) => r.status)).toEqual([201, 201]);
    const after = await detail(id);
    expect(after.rounds[0]!.status).toBe("funded");
    expect(after.potKobo).toBe(3 * AMOUNT);
    expect(await db.$count(contributions)).toBe(3);
  });

  it.each([
    ["a circle that has not started", readyCircle, 409, "CIRCLE_NOT_ACTIVE"],
    [
      "a round that is already funded",
      async () => {
        const id = await activeCircle();
        await fundRound(id);
        return id;
      },
      409,
      "ROUND_NOT_OPEN",
    ],
  ])("is refused for %s", async (_name, setUp, status, code) => {
    const id = await setUp();

    const res = await contribute(ada, id);

    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it("returns 404 to an outsider and 400 without an Idempotency-Key", async () => {
    const id = await activeCircle();

    await contribute(dayo, id).expect(404);
    await bola.post(`/api/circles/${id}/rounds/current/contributions`).expect(400);
  });
});

describe("paying out", () => {
  it("is refused to a member, and refused before the round is funded", async () => {
    const id = await activeCircle();
    await contribute(ada, id).expect(201);

    await releasePayout(bola, id).expect(403);
    const res = await releasePayout(ada, id);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("ROUND_NOT_FUNDED");
  });

  it("gives the recipient the whole pot and opens the next round", async () => {
    const id = await activeCircle();
    await fundRound(id);

    const { body } = await releasePayout(ada, id).expect(200);

    expect(await balance(ada)).toBe(START_BALANCE - AMOUNT + 3 * AMOUNT);
    expect(body.potKobo).toBe(0);
    expect(body.currentRound).toBe(2);
    expect(body.rounds.map((r: { status: string }) => r.status)).toEqual(["paid_out", "open"]);
    expect(body.rounds[0].paidOutAt).toEqual(expect.any(String));
    expect(body.rounds[1].recipientUserId).toBe(bolaUser.id);
    expect(
      body.members.every((m: { contributedThisRound: boolean }) => !m.contributedThisRound),
    ).toBe(true);
  });

  it("pays once when the same request is retried", async () => {
    const id = await activeCircle();
    await fundRound(id);
    const key = randomUUID();
    const first = await releasePayout(ada, id, key).expect(200);

    const retry = await releasePayout(ada, id, key);

    expect(retry.body).toEqual(first.body);
    expect(await balance(ada)).toBe(START_BALANCE - AMOUNT + 3 * AMOUNT);
  });

  it("pays once when released twice at the same moment", async () => {
    const id = await activeCircle();
    await fundRound(id);

    const results = await race(id, () => [releasePayout(ada, id), releasePayout(ada, id)]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await balance(ada)).toBe(START_BALANCE - AMOUNT + 3 * AMOUNT);
  });
});

describe("my place in the circle list", () => {
  const mine = async (agent: Agent) => (await agent.get("/api/circles")).body.circles[0];

  it("follows my payment through the round", async () => {
    const id = await activeCircle();
    await contribute(ada, id).expect(201); // someone else paying does not count as me
    expect(await mine(bola)).toMatchObject({
      myPayoutPosition: 2,
      currentRound: 1,
      currentRoundStatus: "open",
      iPaidThisRound: false,
    });

    await contribute(bola, id).expect(201);
    expect(await mine(bola)).toMatchObject({ currentRoundStatus: "open", iPaidThisRound: true });

    await contribute(chidi, id).expect(201);
    expect(await mine(bola)).toMatchObject({ currentRoundStatus: "funded", iPaidThisRound: true });

    await releasePayout(ada, id).expect(200);
    expect(await mine(bola)).toMatchObject({
      currentRound: 2,
      currentRoundStatus: "open",
      iPaidThisRound: false,
    });
  });
});

describe("a full circle", () => {
  async function runToTheEnd(id: string): Promise<void> {
    for (let round = 1; round <= 3; round++) {
      await fundRound(id);
      await releasePayout(ada, id).expect(200);
    }
  }

  it("completes after the last round, leaving everyone where they started", async () => {
    const id = await activeCircle();

    await runToTheEnd(id);

    const after = await detail(id, chidi);
    expect(after).toMatchObject({ status: "completed", currentRound: null, potKobo: 0 });
    expect(after.rounds.map((r) => [r.number, r.status])).toEqual([
      [1, "paid_out"],
      [2, "paid_out"],
      [3, "paid_out"],
    ]);
    for (const agent of [ada, bola, chidi]) expect(await balance(agent)).toBe(START_BALANCE);
    expect((await bola.get("/api/wallet")).body).toEqual({
      balanceKobo: START_BALANCE,
      paidIntoCirclesKobo: 3 * AMOUNT,
      contributionCount: 3,
      receivedFromCirclesKobo: 3 * AMOUNT,
      payoutCount: 1,
    });
    const listed = (await bola.get("/api/circles")).body.circles[0];
    expect(listed).toMatchObject({
      status: "completed",
      currentRound: null,
      currentRoundStatus: null,
      iPaidThisRound: false,
    });
    expect((await contribute(bola, id)).body.error.code).toBe("CIRCLE_NOT_ACTIVE");
  });

  it("keeps the ledger balanced: entries sum to zero, balances match entries", async () => {
    const id = await activeCircle();
    await runToTheEnd(id);

    const { rows } = await db.execute<{ total: string; mismatched: string }>(sql`
      SELECT
        (SELECT COALESCE(SUM(amount_kobo), 0) FROM ledger_entries) AS total,
        (SELECT COUNT(*) FROM accounts a
          WHERE a.balance_kobo <> (SELECT COALESCE(SUM(amount_kobo), 0)
                                   FROM ledger_entries e WHERE e.account_id = a.id)) AS mismatched
    `);

    expect(rows[0]).toEqual({ total: "0", mismatched: "0" });
    // 3 top-ups + 3 rounds x (3 contributions + 1 payout)
    expect(await db.$count(ledgerTransactions)).toBe(15);
  });
});
