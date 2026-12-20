import { sql } from "drizzle-orm";
import { createDb, type Db } from "../src/db/client";
import { SYSTEM_ACCOUNT_ID } from "../src/db/schema";
import { loadConfig } from "../src/config";

/** One connection pool per test file, pointed at the test database. */
export function createTestDb() {
  return createDb(loadConfig().databaseUrl);
}

/**
 * Empties every table so each test starts from a clean slate, then puts back
 * the single system account that migrations normally create.
 */
export async function resetDb(db: Db): Promise<void> {
  await db.execute(sql`
    TRUNCATE users, accounts, circles, circle_members, rounds, contributions,
             ledger_transactions, ledger_entries, idempotency_keys, session
    RESTART IDENTITY CASCADE
  `);
  await db.execute(
    sql`INSERT INTO accounts (id, kind, balance_kobo) VALUES (${SYSTEM_ACCOUNT_ID}, 'system', 0)`,
  );
}

/**
 * Resolves once `count` queries in this database are stuck waiting for a lock.
 * Lets concurrency tests guarantee that two transactions really overlap,
 * instead of hoping the timing works out.
 */
export async function waitForBlockedQuery(db: Db, count = 1): Promise<void> {
  for (;;) {
    const { rows } = await db.execute(sql`
      SELECT 1 FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
    `);
    if (rows.length >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
