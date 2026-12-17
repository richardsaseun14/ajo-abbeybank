import { eq } from "drizzle-orm";
import type { Db, DbTx } from "../../db/client";
import { accounts } from "../../db/schema";

// These throw a plain Error when a row is missing: every user has a wallet and
// every circle has a pot, so a missing one is a bug on our side, not user error.

export async function createWalletAccount(tx: DbTx, userId: string): Promise<string> {
  const [row] = await tx
    .insert(accounts)
    .values({ kind: "wallet", userId })
    .returning({ id: accounts.id });
  return row!.id;
}

export async function createCirclePotAccount(tx: DbTx, circleId: string): Promise<string> {
  const [row] = await tx
    .insert(accounts)
    .values({ kind: "circle_pot", circleId })
    .returning({ id: accounts.id });
  return row!.id;
}

export async function getWalletAccountId(db: Db | DbTx, userId: string): Promise<string> {
  const [row] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.userId, userId));
  if (!row) throw new Error(`No wallet account for user ${userId}`);
  return row.id;
}

export async function getCirclePotAccountId(db: Db | DbTx, circleId: string): Promise<string> {
  const [row] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.circleId, circleId));
  if (!row) throw new Error(`No pot account for circle ${circleId}`);
  return row.id;
}

export async function getBalance(db: Db | DbTx, accountId: string): Promise<number> {
  const [row] = await db
    .select({ balanceKobo: accounts.balanceKobo })
    .from(accounts)
    .where(eq(accounts.id, accountId));
  if (!row) throw new Error(`Account ${accountId} does not exist`);
  return row.balanceKobo;
}
