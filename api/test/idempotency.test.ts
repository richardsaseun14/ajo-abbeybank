import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { runIdempotent } from "../src/modules/ledger/idempotency.service";
import { createTestDb, resetDb, waitForBlockedQuery } from "./db";
import { insertUser } from "./fixtures";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

/** A piece of work that counts how many times it really ran. */
function countedWork() {
  const state = { runs: 0 };
  const work = async () => {
    state.runs += 1;
    return { run: state.runs };
  };
  return { state, work };
}

describe("runIdempotent", () => {
  it("runs the work once and replays the saved response for a repeated key", async () => {
    const ada = await insertUser(db, "ada");
    const request = { userId: ada.id, key: randomUUID(), operation: "topup:500" };
    const { state, work } = countedWork();

    const first = await runIdempotent(db, request, work);
    const second = await runIdempotent(db, request, work);

    expect(first).toEqual({ run: 1 });
    expect(second).toEqual(first);
    expect(state.runs).toBe(1);
  });

  it("runs the work once when the same request arrives twice at the same moment", async () => {
    const ada = await insertUser(db, "ada");
    const request = { userId: ada.id, key: randomUUID(), operation: "topup:500" };
    const { state, work } = countedWork();

    // The first request stays unfinished until its twin is waiting on it.
    let twin: Promise<unknown> | undefined;
    const first = await runIdempotent(db, request, async () => {
      twin = runIdempotent(db, request, work);
      twin.catch(() => {}); // a failure is surfaced by the await below
      await waitForBlockedQuery(db);
      return work();
    });
    const results = [first, await twin];

    expect(results).toEqual([{ run: 1 }, { run: 1 }]);
    expect(state.runs).toBe(1);
  });

  it("keeps the same key from different users separate", async () => {
    const ada = await insertUser(db, "ada");
    const tunde = await insertUser(db, "tunde");
    const key = randomUUID();
    const { state, work } = countedWork();

    await runIdempotent(db, { userId: ada.id, key, operation: "topup:500" }, work);
    await runIdempotent(db, { userId: tunde.id, key, operation: "topup:500" }, work);

    expect(state.runs).toBe(2);
  });

  it("rejects a key reused for a different operation", async () => {
    const ada = await insertUser(db, "ada");
    const key = randomUUID();
    const { state, work } = countedWork();
    await runIdempotent(db, { userId: ada.id, key, operation: "topup:500" }, work);

    await expect(
      runIdempotent(db, { userId: ada.id, key, operation: "topup:900" }, work),
    ).rejects.toMatchObject({ status: 422, code: "IDEMPOTENCY_KEY_REUSED" });

    expect(state.runs).toBe(1);
  });

  it("forgets the key when the work fails, so the user can try again", async () => {
    const ada = await insertUser(db, "ada");
    const request = { userId: ada.id, key: randomUUID(), operation: "topup:500" };
    const { work } = countedWork();

    await expect(
      runIdempotent(db, request, async () => {
        throw new Error("insufficient funds");
      }),
    ).rejects.toThrow("insufficient funds");

    expect(await runIdempotent(db, request, work)).toEqual({ run: 1 });
  });
});
