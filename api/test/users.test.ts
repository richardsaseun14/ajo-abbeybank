import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDb } from "./db";
import { insertUser } from "./fixtures";
import { makeAgent, registerUser, type Agent } from "./helpers";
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

const search = (q: string) => ada.get("/api/users/search").query({ q });
const usernames = (body: { username: string }[]) => body.map((u) => u.username);

describe("user search", () => {
  it("finds users by username prefix, ignoring case, sorted by username", async () => {
    await insertUser(db, "adaeze");
    await insertUser(db, "adamu");
    await insertUser(db, "bada"); // contains "ad" but does not start with it

    const res = await search("AD");

    expect(res.status).toBe(200);
    expect(usernames(res.body)).toEqual(["adaeze", "adamu"]);
  });

  it("finds a user by their full email, but not by part of it", async () => {
    await insertUser(db, "tunde");

    expect(usernames((await search("Tunde@Test.ng")).body)).toEqual(["tunde"]);
    expect((await search("tunde@te")).body).toEqual([]);
  });

  it("never returns the caller, and never includes an email", async () => {
    await insertUser(db, "adaeze");

    const res = await search("ada");

    expect(res.body).toHaveLength(1);
    expect(Object.keys(res.body[0]).sort()).toEqual(["displayName", "id", "username"]);
  });

  it("returns at most 10 users", async () => {
    for (let i = 10; i < 22; i++) await insertUser(db, `user${i}`);

    const res = await search("user");

    expect(res.body).toHaveLength(10);
  });

  it("treats % and _ as plain characters, not wildcards", async () => {
    await insertUser(db, "a_b");
    await insertUser(db, "abc");

    expect(usernames((await search("a_")).body)).toEqual(["a_b"]);
    expect((await search("a%")).body).toEqual([]);
  });

  it("treats a backslash as a plain character", async () => {
    await insertUser(db, "abc");

    const res = await search("a\\b"); // unescaped, LIKE would read this as "ab"

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it.each([
    ["missing", undefined],
    ["too short", "a"],
    ["too long", "a".repeat(51)],
    ["only spaces", "   "],
  ])("returns 400 when q is %s", async (_name, q) => {
    const res = await ada.get("/api/users/search").query(q === undefined ? {} : { q });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });

  it("requires login", async () => {
    const res = await request(app).get("/api/users/search").query({ q: "ada" });

    expect(res.status).toBe(401);
  });
});
