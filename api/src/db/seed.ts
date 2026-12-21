import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { register } from "../modules/auth/auth.service";
import { findUserIdByUsernameOrEmail } from "../modules/auth/users.repository";
import {
  acceptInvite,
  createCircle,
  inviteMember,
  setPayoutOrder,
} from "../modules/circles/circles.service";
import { contribute, releasePayout, startCircle } from "../modules/circles/rounds.service";
import { topUp } from "../modules/wallet/wallet.service";
import { createDb, type Db } from "./client";

/** Every demo account uses this password. It is printed in the README, never used for real. */
export const DEMO_PASSWORD = "Password123!";

const people = [
  { username: "ada", displayName: "Ada Okafor" },
  { username: "tunde", displayName: "Tunde Bello" },
  { username: "chioma", displayName: "Chioma Eze" },
  { username: "bola", displayName: "Bola Ade" },
] as const;

/**
 * Fills an empty database with demo data for the reviewer to log in to.
 *
 * Everything goes through the same services the API uses, never raw inserts,
 * so the ledger is exactly what real use would produce: every transaction
 * balances and every balance matches its entries.
 *
 * Safe to run on every start: it does nothing once Ada exists.
 */
export async function seed(db: Db): Promise<"seeded" | "skipped"> {
  if (await findUserIdByUsernameOrEmail(db, "ada@demo.ng")) return "skipped";

  const [ada, tunde, chioma, bola] = await Promise.all(
    people.map((p) =>
      register(db, { ...p, email: `${p.username}@demo.ng`, password: DEMO_PASSWORD }),
    ),
  );
  for (const user of [ada!, tunde!, chioma!, bola!]) {
    await topUp(db, user.id, 50_000_000, randomUUID()); // NGN 500,000 each
  }

  // Office Ajo: running. Round 1 paid out to Tunde; round 2 open, Tunde has paid, Ada has not.
  const office = await createCircle(db, ada!.id, {
    name: "Office Ajo",
    contributionKobo: 2_000_000,
    memberCount: 3,
    frequency: "monthly",
  });
  for (const member of [tunde!, chioma!]) {
    await inviteMember(db, ada!.id, office.id, member.username);
    await acceptInvite(db, member.id, office.id);
  }
  await setPayoutOrder(db, ada!.id, office.id, [tunde!.id, ada!.id, chioma!.id]);
  await startCircle(db, ada!.id, office.id);
  for (const member of [ada!, tunde!, chioma!]) {
    await contribute(db, member.id, office.id, randomUUID());
  }
  await releasePayout(db, ada!.id, office.id, randomUUID());
  await contribute(db, tunde!.id, office.id, randomUUID());

  // Family Savings: still forming. Bola has joined; Ada's invite is waiting.
  const family = await createCircle(db, tunde!.id, {
    name: "Family Savings",
    contributionKobo: 5_000_000,
    memberCount: 3,
    frequency: "weekly",
  });
  await inviteMember(db, tunde!.id, family.id, bola!.username);
  await acceptInvite(db, bola!.id, family.id);
  await inviteMember(db, tunde!.id, family.id, ada!.username);

  return "seeded";
}

// Allow `tsx src/db/seed.ts` from the command line.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const { db, pool } = createDb(url);
  seed(db)
    .then((result) =>
      console.log(result === "seeded" ? "Demo data added" : "Demo data already there"),
    )
    .finally(() => pool.end());
}
