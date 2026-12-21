import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getCircleDetail, listMyCircles } from "../src/modules/circles/circles.service";
import { findUserIdByUsernameOrEmail } from "../src/modules/auth/users.repository";
import { getWallet } from "../src/modules/wallet/wallet.service";
import { DEMO_PASSWORD, seed } from "../src/db/seed";
import { verifyCredentials } from "../src/modules/auth/auth.service";
import { createTestDb, resetDb } from "./db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const idOf = async (username: string) => (await findUserIdByUsernameOrEmail(db, username))!;

describe("seed", () => {
  it("creates the demo users and circles with a ledger that balances, and is safe to run twice", async () => {
    expect(await seed(db)).toBe("seeded");
    expect(await seed(db)).toBe("skipped");

    const { rows } = await db.execute(sql`SELECT count(*)::int AS n FROM users`);
    expect(rows[0]!.n).toBe(4);
    const totals = await db.execute(
      sql`SELECT coalesce(sum(amount_kobo), 0)::int AS total FROM ledger_entries`,
    );
    expect(totals.rows[0]!.total).toBe(0);

    const ada = await idOf("ada");
    expect(await verifyCredentials(db, "ada@demo.ng", DEMO_PASSWORD)).toMatchObject({
      username: "ada",
    });
    // 500,000 topped up, then round 1 paid at 20,000.
    expect((await getWallet(db, ada)).balanceKobo).toBe(48_000_000);

    const { circles } = await listMyCircles(db, ada);
    const office = await getCircleDetail(db, ada, circles.find((c) => c.name === "Office Ajo")!.id);
    expect(office).toMatchObject({ status: "active", currentRound: 2, currentRoundStatus: "open" });
    expect(office.members.map((m) => m.username)).toEqual(["tunde", "ada", "chioma"]);
    expect(office.rounds[0]).toMatchObject({ status: "paid_out" });
    expect(office.rounds[1]!.contributedUserIds).toEqual([await idOf("tunde")]);
    expect(office.iPaidThisRound).toBe(false);

    const { invites } = await listMyCircles(db, ada);
    expect(invites.map((c) => c.name)).toEqual(["Family Savings"]);
  });
});
