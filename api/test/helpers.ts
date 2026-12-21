import { randomUUID } from "node:crypto";
import type { CircleDetailDto, PublicUser } from "@ajo/shared";
import type { Express } from "express";
import request from "supertest";

export const TEST_PASSWORD = "correct-horse-battery";

/** A pretend browser: it remembers cookies between requests. */
export function makeAgent(app: Express) {
  return request.agent(app);
}
export type Agent = ReturnType<typeof makeAgent>;

/** Registers through the real API, which also logs the agent in. */
export async function registerUser(
  agent: Agent,
  username: string,
  overrides: Record<string, unknown> = {},
): Promise<PublicUser> {
  const res = await agent.post("/api/auth/register").send({
    email: `${username}@test.ng`,
    username,
    displayName: username,
    password: TEST_PASSWORD,
    ...overrides,
  });
  if (res.status !== 201) {
    throw new Error(`registerUser failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

/** Tops up the agent's wallet. Pass a key to imitate a retry. */
export function topUp(agent: Agent, amountKobo: number, key: string = randomUUID()) {
  return agent.post("/api/wallet/topups").set("Idempotency-Key", key).send({ amountKobo });
}

/** Creates a circle through the API. The agent becomes its organizer. */
export async function createCircle(
  agent: Agent,
  overrides: Record<string, unknown> = {},
): Promise<CircleDetailDto> {
  const res = await agent.post("/api/circles").send({
    name: "Office ajo",
    contributionKobo: 1_000_000,
    memberCount: 3,
    frequency: "monthly",
    ...overrides,
  });
  if (res.status !== 201) {
    throw new Error(`createCircle failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

export function invite(organizer: Agent, circleId: string, usernameOrEmail: string) {
  return organizer.post(`/api/circles/${circleId}/invites`).send({ usernameOrEmail });
}

export function acceptInvite(agent: Agent, circleId: string) {
  return agent.post(`/api/circles/${circleId}/invites/accept`);
}

export function contribute(agent: Agent, circleId: string, key: string = randomUUID()) {
  return agent
    .post(`/api/circles/${circleId}/rounds/current/contributions`)
    .set("Idempotency-Key", key);
}

export function releasePayout(agent: Agent, circleId: string, key: string = randomUUID()) {
  return agent.post(`/api/circles/${circleId}/rounds/current/payout`).set("Idempotency-Key", key);
}
