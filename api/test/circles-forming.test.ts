import { randomUUID } from "node:crypto";
import type { CircleDetailDto, PublicUser } from "@ajo/shared";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { accounts, circleMembers, circles } from "../src/db/schema";
import { resetDb, waitForBlockedQuery } from "./db";
import { insertUser } from "./fixtures";
import { acceptInvite, createCircle, invite, makeAgent, registerUser, type Agent } from "./helpers";
import { testDeps } from "./test-deps";

const deps = testDeps();
const { db, pool } = deps;
const app = createApp(deps);

// Ada organizes; Bola and Chidi are invited; Dayo is the outsider.
let ada: Agent, bola: Agent, chidi: Agent, dayo: Agent;
let adaUser: PublicUser, bolaUser: PublicUser, chidiUser: PublicUser, dayoUser: PublicUser;

beforeEach(async () => {
  await resetDb(db);
  [ada, bola, chidi, dayo] = [makeAgent(app), makeAgent(app), makeAgent(app), makeAgent(app)];
  adaUser = await registerUser(ada, "ada");
  bolaUser = await registerUser(bola, "bola");
  chidiUser = await registerUser(chidi, "chidi");
  dayoUser = await registerUser(dayo, "dayo");
});
afterAll(() => pool.end());

async function join(agent: Agent, circleId: string, username: string): Promise<CircleDetailDto> {
  await invite(ada, circleId, username).expect(201);
  return (await acceptInvite(agent, circleId).expect(200)).body;
}

/** A circle with Ada, Bola and Chidi accepted, in that payout order. */
async function fullCircle(): Promise<string> {
  const { id } = await createCircle(ada);
  await join(bola, id, "bola");
  await join(chidi, id, "chidi");
  return id;
}

const detail = async (agent: Agent, id: string): Promise<CircleDetailDto> =>
  (await agent.get(`/api/circles/${id}`).expect(200)).body;

/** Usernames in payout order; also proves the positions are exactly 1..k. */
async function payoutOrder(id: string): Promise<string[]> {
  const placed = (await detail(ada, id)).members.filter((m) => m.payoutPosition !== null);
  expect(placed.map((m) => m.payoutPosition)).toEqual(placed.map((_, i) => i + 1));
  return placed.map((m) => m.username);
}

describe("creating a circle", () => {
  it("makes the creator the organizer at position 1, with an empty pot", async () => {
    const circle = await createCircle(ada, { name: "  Office ajo  " });

    expect(circle).toMatchObject({
      name: "Office ajo",
      status: "forming",
      contributionKobo: 1_000_000,
      memberCount: 3,
      acceptedCount: 1,
      frequency: "monthly",
      organizerId: adaUser.id,
      myRole: "organizer",
      myStatus: "accepted",
      currentRound: null,
      startedAt: null,
      potKobo: 0,
      rounds: [],
    });
    expect(circle.members).toEqual([
      {
        userId: adaUser.id,
        username: "ada",
        displayName: "ada",
        role: "organizer",
        status: "accepted",
        payoutPosition: 1,
        contributedThisRound: false,
      },
    ]);
    expect(await db.$count(accounts, eq(accounts.circleId, circle.id))).toBe(1);
  });

  it.each([
    ["contribution too small", { contributionKobo: 99_999 }],
    ["contribution too large", { contributionKobo: 100_000_001 }],
    ["contribution not whole kobo", { contributionKobo: 100_000.5 }],
    ["too few members", { memberCount: 1 }],
    ["too many members", { memberCount: 13 }],
    ["blank name", { name: "     " }],
    ["unknown frequency", { frequency: "daily" }],
  ])("rejects %s with 400", async (_name, overrides) => {
    const res = await ada.post("/api/circles").send({
      name: "Office ajo",
      contributionKobo: 1_000_000,
      memberCount: 3,
      frequency: "monthly",
      ...overrides,
    });

    expect(res.status).toBe(400);
    expect(await db.$count(circles)).toBe(0);
  });

  it("requires login", async () => {
    await request(app).get("/api/circles").expect(401);
  });
});

describe("inviting", () => {
  it("works by username and by email, and the invitee sees the invite", async () => {
    const { id } = await createCircle(ada);

    await invite(ada, id, "Bola").expect(201);
    await invite(ada, id, "chidi@test.ng").expect(201);

    for (const agent of [bola, chidi]) {
      const { body } = await agent.get("/api/circles").expect(200);
      expect(body.circles).toEqual([]);
      expect(body.invites).toHaveLength(1);
      expect(body.invites[0]).toMatchObject({ id, myStatus: "invited", acceptedCount: 1 });
    }
  });

  it("is refused to a member who is not the organizer", async () => {
    const { id } = await createCircle(ada);
    await join(bola, id, "bola");

    const res = await invite(bola, id, "chidi");

    expect(res.status).toBe(403);
  });

  it("returns 404 for an unknown user", async () => {
    const { id } = await createCircle(ada);

    const res = await invite(ada, id, "nobody");

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("User not found");
  });

  it("returns 409 ALREADY_MEMBER for someone invited or accepted", async () => {
    const { id } = await createCircle(ada);
    await invite(ada, id, "bola").expect(201);

    for (const username of ["bola", "ada"]) {
      const res = await invite(ada, id, username);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("ALREADY_MEMBER");
    }
  });

  it("counts pending invites as taken seats", async () => {
    const { id } = await createCircle(ada, { memberCount: 2 });
    await invite(ada, id, "bola").expect(201);

    const res = await invite(ada, id, "chidi");

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CIRCLE_FULL");
  });

  it("cannot overfill a circle when two invites race for the last seat", async () => {
    const { id } = await createCircle(ada, { memberCount: 2 });

    // Hold the circle's row so both invites are in flight at the same time.
    const { racing } = await db.transaction(async (tx) => {
      await tx.select().from(circles).where(eq(circles.id, id)).for("update");
      const racing = Promise.all([
        invite(ada, id, "bola").then((r) => r.status),
        invite(ada, id, "chidi").then((r) => r.status),
      ]);
      await waitForBlockedQuery(db, 2);
      return { racing };
    });

    expect((await racing).sort()).toEqual([201, 409]);
    expect(await db.$count(circleMembers, eq(circleMembers.circleId, id))).toBe(2);
  });
});

describe("answering an invite", () => {
  it("accepting takes the next payout position", async () => {
    const id = await fullCircle();

    expect(await payoutOrder(id)).toEqual(["ada", "bola", "chidi"]);
    const { body } = await bola.get("/api/circles");
    expect(body.invites).toEqual([]);
    expect(body.circles[0]).toMatchObject({ id, myRole: "member", acceptedCount: 3 });
  });

  it("declining frees the seat and leaves positions untouched", async () => {
    const { id } = await createCircle(ada, { memberCount: 2 });
    await invite(ada, id, "bola").expect(201);

    await bola.post(`/api/circles/${id}/invites/decline`).expect(204);

    expect(await payoutOrder(id)).toEqual(["ada"]);
    await bola.get(`/api/circles/${id}`).expect(404);
    await invite(ada, id, "chidi").expect(201);
  });

  it("a declined user can be invited again and accept", async () => {
    const { id } = await createCircle(ada);
    await invite(ada, id, "bola").expect(201);
    await bola.post(`/api/circles/${id}/invites/decline`).expect(204);

    await join(bola, id, "bola");

    expect(await payoutOrder(id)).toEqual(["ada", "bola"]);
  });

  it.each(["accept", "decline"])("cannot %s twice", async (answer) => {
    const { id } = await createCircle(ada);
    await join(bola, id, "bola");

    const res = await bola.post(`/api/circles/${id}/invites/${answer}`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVITE_ALREADY_ANSWERED");
  });

  it("returns 404 to someone who was never invited", async () => {
    const { id } = await createCircle(ada);

    await acceptInvite(dayo, id).expect(404);
  });
});

describe("leaving", () => {
  it("closes the gap in the payout order", async () => {
    const id = await fullCircle();

    await bola.post(`/api/circles/${id}/leave`).expect(204);

    expect(await payoutOrder(id)).toEqual(["ada", "chidi"]);
  });

  it("is refused to the organizer", async () => {
    const { id } = await createCircle(ada);

    await ada.post(`/api/circles/${id}/leave`).expect(403);
  });

  it("is refused while the invite is unanswered", async () => {
    const { id } = await createCircle(ada);
    await invite(ada, id, "bola").expect(201);

    const res = await bola.post(`/api/circles/${id}/leave`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVITE_PENDING");
  });
});

describe("payout order", () => {
  const setOrder = (agent: Agent, id: string, userIds: string[]) =>
    agent.put(`/api/circles/${id}/payout-order`).send({ userIds });

  it("can be rearranged by the organizer", async () => {
    const id = await fullCircle();

    await setOrder(ada, id, [chidiUser.id, adaUser.id, bolaUser.id]).expect(200);

    expect(await payoutOrder(id)).toEqual(["chidi", "ada", "bola"]);
  });

  it("is refused to a member who is not the organizer", async () => {
    const id = await fullCircle();

    await setOrder(bola, id, [bolaUser.id, adaUser.id, chidiUser.id]).expect(403);
  });

  it.each([
    ["a missing member", () => [bolaUser.id, adaUser.id]],
    ["a duplicate", () => [bolaUser.id, adaUser.id, adaUser.id]],
    ["an extra duplicate", () => [bolaUser.id, adaUser.id, chidiUser.id, chidiUser.id]],
    ["an outsider", () => [bolaUser.id, adaUser.id, dayoUser.id]],
  ])("with %s returns 422 and changes nothing", async (_name, userIds) => {
    const id = await fullCircle();

    const res = await setOrder(ada, id, userIds());

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("INVALID_PAYOUT_ORDER");
    expect(await payoutOrder(id)).toEqual(["ada", "bola", "chidi"]);
  });
});

describe("viewing a circle", () => {
  it.each([
    ["exists but is not theirs", async () => (await createCircle(ada)).id],
    ["does not exist", async () => randomUUID()],
    ["has a malformed id", async () => "not-a-uuid"],
  ])("returns the same 404 when the circle %s", async (_name, getId) => {
    const res = await dayo.get(`/api/circles/${await getId()}`);

    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({ code: "NOT_FOUND", message: "Circle not found" });
  });

  it("tells the invitee who organizes the circle", async () => {
    const { id } = await createCircle(ada);
    await bola.patch("/api/me").send({ displayName: "Bola Ade" }).expect(200);
    await ada.patch("/api/me").send({ displayName: "Ada Okafor" }).expect(200);
    await invite(ada, id, "bola").expect(201);

    const [asInvitee] = (await bola.get("/api/circles")).body.invites;
    const [asOrganizer] = (await ada.get("/api/circles")).body.circles;

    expect(asInvitee).toMatchObject({
      organizerName: "Ada Okafor",
      myPayoutPosition: null,
      currentRoundStatus: null,
      iPaidThisRound: false,
    });
    expect(asOrganizer).toMatchObject({ organizerName: "Ada Okafor", myPayoutPosition: 1 });
  });

  it("is allowed while invited, and never shows emails", async () => {
    const { id } = await createCircle(ada);
    await invite(ada, id, "bola").expect(201);

    const res = await bola.get(`/api/circles/${id}`).expect(200);

    expect(res.body.myStatus).toBe("invited");
    expect(JSON.stringify(res.body)).not.toContain("@test.ng");
  });
});

describe("cancelling", () => {
  it("is refused to a member who is not the organizer", async () => {
    const id = await fullCircle();

    await bola.post(`/api/circles/${id}/cancel`).expect(403);
  });

  it("blocks every later change and withdraws pending invites", async () => {
    const { id } = await createCircle(ada);
    await join(bola, id, "bola");
    await invite(ada, id, "chidi").expect(201);
    await insertUser(db, "efe");

    const cancelled = await ada.post(`/api/circles/${id}/cancel`).expect(200);

    expect(cancelled.body.status).toBe("cancelled");
    expect((await chidi.get("/api/circles")).body.invites).toEqual([]);
    const laterChanges = [
      await invite(ada, id, "efe"),
      await acceptInvite(chidi, id),
      await chidi.post(`/api/circles/${id}/invites/decline`),
      await bola.post(`/api/circles/${id}/leave`),
      await ada.put(`/api/circles/${id}/payout-order`).send({ userIds: [adaUser.id] }),
      await ada.post(`/api/circles/${id}/cancel`),
    ];
    for (const res of laterChanges) {
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CIRCLE_NOT_FORMING");
    }
  });
});
