import { eq, inArray } from "drizzle-orm";
import type { DbTx } from "../../db/client";
import { accounts, ledgerEntries, ledgerTransactions } from "../../db/schema";
import { unprocessable } from "../../lib/errors";

/** One side of a movement. Negative = leaves the account, positive = arrives. */
export type LedgerEntryInput = { accountId: string; amountKobo: number };

export type PostTransactionInput = {
  type: "topup" | "contribution" | "payout";
  idempotencyKey: string;
  createdBy: string;
  circleId?: string;
  roundId?: string;
  entries: ReadonlyArray<LedgerEntryInput>;
};

/**
 * The only function in the app that changes a balance.
 *
 * It takes a transaction (tx), not the plain database, so callers can save
 * related rows (such as a contribution) in the same all-or-nothing unit.
 */
export async function postTransaction(
  tx: DbTx,
  input: PostTransactionInput,
): Promise<{ transactionId: string }> {
  assertBalanced(input.entries);

  const changes = totalPerAccount(input.entries);
  const accountIds = [...changes.keys()];

  // Lock the accounts until this transaction ends, so nobody else can read or
  // change these balances for a payment of their own in the meantime. Always
  // locking in id order means two payments can never each hold a lock the
  // other one is waiting for (a deadlock).
  const locked = await tx
    .select({ id: accounts.id, kind: accounts.kind, balanceKobo: accounts.balanceKobo })
    .from(accounts)
    .where(inArray(accounts.id, accountIds))
    .orderBy(accounts.id)
    .for("update");

  if (locked.length !== accountIds.length) {
    throw new Error("Ledger transaction refers to an account that does not exist");
  }

  const updated = locked.map((account) => ({
    ...account,
    balanceKobo: account.balanceKobo + changes.get(account.id)!,
  }));

  if (updated.some((account) => account.kind !== "system" && account.balanceKobo < 0)) {
    throw unprocessable("INSUFFICIENT_FUNDS", "Insufficient wallet balance");
  }

  const [transaction] = await tx
    .insert(ledgerTransactions)
    .values({
      type: input.type,
      idempotencyKey: input.idempotencyKey,
      createdBy: input.createdBy,
      circleId: input.circleId,
      roundId: input.roundId,
    })
    .returning({ id: ledgerTransactions.id });
  const transactionId = transaction!.id;

  await tx
    .insert(ledgerEntries)
    .values(input.entries.map((entry) => ({ ...entry, transactionId })));

  for (const account of updated) {
    await tx
      .update(accounts)
      .set({ balanceKobo: account.balanceKobo })
      .where(eq(accounts.id, account.id));
  }

  return { transactionId };
}

/** Plain Errors on purpose: unbalanced entries are our bug, never the user's. */
function assertBalanced(entries: ReadonlyArray<LedgerEntryInput>): void {
  if (entries.length < 2) {
    throw new Error("A ledger transaction needs at least two entries");
  }
  if (!entries.every((entry) => Number.isSafeInteger(entry.amountKobo))) {
    throw new Error("Ledger amounts must be integer kobo");
  }
  if (entries.some((entry) => entry.amountKobo === 0)) {
    throw new Error("Ledger amounts must be non-zero");
  }
  if (entries.reduce((sum, entry) => sum + entry.amountKobo, 0) !== 0) {
    throw new Error("Ledger entries must sum to zero");
  }
}

function totalPerAccount(entries: ReadonlyArray<LedgerEntryInput>): Map<string, number> {
  const totals = new Map<string, number>();
  for (const { accountId, amountKobo } of entries) {
    totals.set(accountId, (totals.get(accountId) ?? 0) + amountKobo);
  }
  return totals;
}
