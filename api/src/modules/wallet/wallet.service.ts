import type { WalletDto, WalletTxPage } from "@ajo/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Db, DbTx } from "../../db/client";
import {
  circles,
  ledgerEntries,
  ledgerTransactions,
  rounds,
  SYSTEM_ACCOUNT_ID,
} from "../../db/schema";
import { getBalance, getWalletAccountId } from "../ledger/accounts.repository";
import { runIdempotent } from "../ledger/idempotency.service";
import { postTransaction } from "../ledger/ledger.service";

const PAGE_SIZE = 20;

export async function getWallet(db: Db | DbTx, userId: string): Promise<WalletDto> {
  const walletId = await getWalletAccountId(db, userId);
  const ofType = (type: "contribution" | "payout") => sql`${ledgerTransactions.type} = ${type}`;
  const sum = (type: "contribution" | "payout") =>
    sql`COALESCE(SUM(${ledgerEntries.amountKobo}) FILTER (WHERE ${ofType(type)}), 0)`;
  const count = (type: "contribution" | "payout") => sql`COUNT(*) FILTER (WHERE ${ofType(type)})`;

  // One pass over the wallet's entries. Contributions are stored as negative
  // amounts (money leaving), so their sum is negated to report a positive total.
  const [totals] = await db
    .select({
      paidIntoCirclesKobo: sql`-${sum("contribution")}`.mapWith(Number),
      contributionCount: count("contribution").mapWith(Number),
      receivedFromCirclesKobo: sum("payout").mapWith(Number),
      payoutCount: count("payout").mapWith(Number),
    })
    .from(ledgerEntries)
    .innerJoin(ledgerTransactions, eq(ledgerTransactions.id, ledgerEntries.transactionId))
    .where(eq(ledgerEntries.accountId, walletId));

  return { balanceKobo: await getBalance(db, walletId), ...totals! };
}

/** Adds play money: a ledger transaction from the system account to the wallet. */
export function topUp(db: Db, userId: string, amountKobo: number, key: string): Promise<WalletDto> {
  const request = { userId, key, operation: `topup:${amountKobo}` };

  return runIdempotent(db, request, async (tx) => {
    const walletId = await getWalletAccountId(tx, userId);
    await postTransaction(tx, {
      type: "topup",
      idempotencyKey: key,
      createdBy: userId,
      entries: [
        { accountId: SYSTEM_ACCOUNT_ID, amountKobo: -amountKobo },
        { accountId: walletId, amountKobo },
      ],
    });
    return getWallet(tx, userId);
  });
}

/**
 * The wallet's history, newest first. `cursor` is the id of the last item the
 * caller already has; we return what comes after it.
 */
export async function listTransactions(
  db: Db,
  userId: string,
  cursor?: string,
): Promise<WalletTxPage> {
  const walletId = await getWalletAccountId(db, userId);

  // Postgres looks up the cursor's exact time itself. Sending the time through
  // JavaScript would round it to milliseconds and could skip or repeat rows.
  // The account_id check makes another user's cursor match nothing.
  const afterCursor = cursor
    ? sql`(${ledgerEntries.createdAt}, ${ledgerEntries.id}) < (
        SELECT c.created_at, c.id FROM ledger_entries c
        WHERE c.id = ${cursor} AND c.account_id = ${walletId}
      )`
    : undefined;

  const rows = await db
    .select({
      id: ledgerEntries.id,
      type: ledgerTransactions.type,
      amountKobo: ledgerEntries.amountKobo,
      circleId: ledgerTransactions.circleId,
      circleName: circles.name,
      roundNumber: rounds.number,
      // A running total: this entry plus every older one. Older rows always
      // pass the cursor filter, so the total is right on every page.
      balanceAfterKobo: sql<number>`SUM(${ledgerEntries.amountKobo}) OVER (
        ORDER BY ${ledgerEntries.createdAt}, ${ledgerEntries.id}
      )`.mapWith(Number),
      createdAt: ledgerEntries.createdAt,
    })
    .from(ledgerEntries)
    .innerJoin(ledgerTransactions, eq(ledgerTransactions.id, ledgerEntries.transactionId))
    // Left joins: a top-up has no circle or round, but must still be listed.
    .leftJoin(circles, eq(circles.id, ledgerTransactions.circleId))
    .leftJoin(rounds, eq(rounds.id, ledgerTransactions.roundId))
    .where(and(eq(ledgerEntries.accountId, walletId), afterCursor))
    .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
    .limit(PAGE_SIZE + 1); // one extra row tells us whether another page exists

  const items = rows
    .slice(0, PAGE_SIZE)
    .map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
  const hasMore = rows.length > PAGE_SIZE;
  return { items, nextCursor: hasMore ? items.at(-1)!.id : null };
}
