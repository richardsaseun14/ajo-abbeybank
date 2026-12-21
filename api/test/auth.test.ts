import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { users } from "../src/db/schema";
import { getBalance, getWalletAccountId } from "../src/modules/ledger/accounts.repository";
import { resetDb } from "./db";
import { makeAgent, registerUser, TEST_PASSWORD } from "./helpers";
import { testDeps } from "./test-deps";

const deps = testDeps();
const { db, pool } = deps;
const app = createApp(deps);

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const ada = {
  email: "ada@test.ng",
  username: "ada",
  displayName: "Ada Obi",
  password: TEST_PASSWORD,
};

/** "ajo.sid=abc; Path=/; HttpOnly" -> "ajo.sid=abc", as a browser would send it back. */
function sessionCookie(res: request.Response): string {
  const header = res.headers["set-cookie"] as unknown as string[] | undefined;
  const cookie = header?.find((c) => c.startsWith("ajo.sid="));
  if (!cookie) throw new Error("No session cookie in response");
  return cookie.split(";")[0]!;
}

const getMe = (cookie: string) => request(app).get("/api/auth/me").set("Cookie", cookie);

describe("register", () => {
  it("creates the user, logs them in, and never returns the password hash", async () => {
    const agent = makeAgent(app);

    const res = await agent.post("/api/auth/register").send(ada);
    const me = await agent.get("/api/auth/me");

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      email: "ada@test.ng",
      username: "ada",
      displayName: "Ada Obi",
    });
    expect(me.status).toBe(200);
    expect(me.body).toEqual(res.body);
  });

  it("creates a wallet with zero balance", async () => {
    const user = await registerUser(makeAgent(app), "ada");

    expect(await getBalance(db, await getWalletAccountId(db, user.id))).toBe(0);
  });

  it("stores an argon2 hash, never the plain password", async () => {
    const user = await registerUser(makeAgent(app), "ada");

    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(row!.passwordHash).not.toContain(TEST_PASSWORD);
  });

  it("normalises email and username to lower case", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...ada, email: " Ada@Test.NG ", username: "ADA" });

    expect(res.body).toMatchObject({ email: "ada@test.ng", username: "ada" });
  });

  it.each([
    ["email", { username: "other" }, "EMAIL_TAKEN"],
    ["username", { email: "other@test.ng" }, "USERNAME_TAKEN"],
  ])("rejects a duplicate %s with 409", async (_field, change, code) => {
    await registerUser(makeAgent(app), "ada");

    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...ada, ...change });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe(code);
    expect(await db.$count(users)).toBe(1);
  });

  it.each([
    ["an invalid email", { email: "nope" }],
    ["a username with spaces", { username: "a b c" }],
    ["a short password", { password: "1234567" }],
    ["a blank display name", { displayName: "   " }],
    ["a one-letter display name", { displayName: "A" }],
    ["a display name over 60 characters", { displayName: "a".repeat(61) }],
  ])("rejects %s with 400", async (_name, change) => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...ada, ...change });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });
});

describe("login", () => {
  beforeEach(() => registerUser(makeAgent(app), "ada"));

  it("logs in with the right password, ignoring email case", async () => {
    const agent = makeAgent(app);

    const res = await agent
      .post("/api/auth/login")
      .send({ email: "ADA@test.ng", password: TEST_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.username).toBe("ada");
    expect((await agent.get("/api/auth/me")).status).toBe(200);
  });

  it("answers a wrong password and an unknown email identically", async () => {
    const login = (email: string) =>
      request(app).post("/api/auth/login").send({ email, password: "wrong-password" });

    const wrongPassword = await login("ada@test.ng");
    const unknownEmail = await login("nobody@test.ng");

    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toEqual({
      error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" },
    });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it("issues a new session id and kills the one held before login", async () => {
    const credentials = { email: "ada@test.ng", password: TEST_PASSWORD };
    const before = sessionCookie(await request(app).post("/api/auth/login").send(credentials));

    const res = await request(app).post("/api/auth/login").set("Cookie", before).send(credentials);

    const after = sessionCookie(res);
    expect(after).not.toBe(before);
    expect((await getMe(after)).status).toBe(200);
    expect((await getMe(before)).status).toBe(401);
  });
});

describe("logout", () => {
  it("destroys the session on the server, so a copied cookie stops working", async () => {
    const cookie = sessionCookie(await request(app).post("/api/auth/register").send(ada));
    expect((await getMe(cookie)).status).toBe(200);

    const res = await request(app).post("/api/auth/logout").set("Cookie", cookie);

    expect(res.status).toBe(204);
    expect((await getMe(cookie)).status).toBe(401);
  });

  it("is harmless when nobody is logged in", async () => {
    expect((await request(app).post("/api/auth/logout")).status).toBe(204);
  });
});

describe("me", () => {
  it("returns 401 UNAUTHORIZED without a session", async () => {
    const res = await request(app).get("/api/auth/me");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects a made-up session cookie", async () => {
    expect((await getMe("ajo.sid=s%3Afake.signature")).status).toBe(401);
  });

  it("PATCH /me updates the display name and nothing else", async () => {
    const agent = makeAgent(app);
    const user = await registerUser(agent, "ada");

    const res = await agent
      .patch("/api/me")
      .send({ displayName: "  Ada O.  ", email: "hacker@test.ng" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...user, displayName: "Ada O." });
    expect((await agent.get("/api/auth/me")).body).toEqual(res.body);
  });

  it("PATCH /me accepts 2 to 60 characters", async () => {
    const agent = makeAgent(app);
    await registerUser(agent, "ada");

    expect((await agent.patch("/api/me").send({ displayName: "A" })).status).toBe(400);
    expect((await agent.patch("/api/me").send({ displayName: "Al" })).status).toBe(200);
    expect((await agent.patch("/api/me").send({ displayName: "a".repeat(60) })).status).toBe(200);
  });

  it("PATCH /me requires a session", async () => {
    expect((await request(app).patch("/api/me").send({ displayName: "X" })).status).toBe(401);
  });
});

describe("cookie and rate limit settings", () => {
  it("marks the cookie HttpOnly and SameSite=Lax, valid for 7 days", async () => {
    const res = await request(app).post("/api/auth/register").send(ada);

    const cookie = res.headers["set-cookie"]![0]!;
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).not.toContain("Secure");
    const days = (Date.parse(/Expires=([^;]+)/.exec(cookie)![1]!) - Date.now()) / 86_400_000;
    expect(days).toBeCloseTo(7, 1);
  });

  // loadConfig turns cookieSecure on for production; config.test.ts checks that part.
  it("marks the cookie Secure in production", async () => {
    const prod = createApp({
      ...deps,
      config: { ...deps.config, nodeEnv: "production", cookieSecure: true },
    });

    const res = await request(prod)
      .post("/api/auth/register")
      .set("X-Forwarded-Proto", "https")
      .send(ada);

    expect(res.headers["set-cookie"]![0]).toContain("Secure");
  });

  it("blocks the 21st login attempt with 429 RATE_LIMITED", async () => {
    const limited = createApp({ ...deps, config: { ...deps.config, nodeEnv: "development" } });
    // An empty body fails validation but still counts as an attempt.
    const attempt = () => request(limited).post("/api/auth/login").send({});

    for (let i = 0; i < 20; i++) expect((await attempt()).status).toBe(400);
    const blocked = await attempt();

    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
    expect((await request(limited).get("/api/auth/me")).status).toBe(401); // not limited
  });
});
