import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  json,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

/**
 * The whole database, described in TypeScript. drizzle-kit reads this file and
 * generates the SQL migrations in ./migrations.
 *
 * Money columns are bigint kobo (1 naira = 100 kobo), read as JS numbers.
 * The largest amount this app can produce is 12 x 100,000,000 kobo, far below
 * Number.MAX_SAFE_INTEGER, so no precision is lost.
 */

/** Fixed id of the one "system" account that top-ups are drawn from. */
export const SYSTEM_ACCOUNT_ID = "00000000-0000-0000-0000-000000000001";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const kobo = (name: string) => bigint(name, { mode: "number" });

export const accountKind = pgEnum("account_kind", ["wallet", "circle_pot", "system"]);
export const circleStatus = pgEnum("circle_status", ["forming", "active", "completed", "cancelled"]);
export const memberRole = pgEnum("member_role", ["organizer", "member"]);
export const memberStatus = pgEnum("member_status", ["invited", "accepted", "declined", "left"]);
export const roundStatus = pgEnum("round_status", ["open", "funded", "paid_out"]);
export const ledgerType = pgEnum("ledger_type", ["topup", "contribution", "payout"]);
export const frequency = pgEnum("frequency", ["weekly", "monthly"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

export const circles = pgTable(
  "circles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => users.id),
    contributionKobo: kobo("contribution_kobo").notNull(),
    memberCount: integer("member_count").notNull(),
    frequency: frequency("frequency").notNull(),
    status: circleStatus("status").notNull().default("forming"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check("circles_member_count_range", sql`${t.memberCount} BETWEEN 2 AND 12`),
    check(
      "circles_contribution_range",
      sql`${t.contributionKobo} BETWEEN 100000 AND 100000000`,
    ),
  ],
);

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: accountKind("kind").notNull(),
    // One wallet per user, one pot per circle: enforced by the unique constraints.
    userId: uuid("user_id")
      .unique()
      .references(() => users.id),
    circleId: uuid("circle_id")
      .unique()
      .references(() => circles.id),
    balanceKobo: kobo("balance_kobo").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    // Last line of defence: only the system account may ever go negative.
    check("accounts_no_overdraft", sql`${t.kind} = 'system' OR ${t.balanceKobo} >= 0`),
    // Each kind of account must have exactly the right owner.
    check(
      "accounts_owner_matches_kind",
      sql`(${t.kind} = 'wallet' AND ${t.userId} IS NOT NULL AND ${t.circleId} IS NULL)
       OR (${t.kind} = 'circle_pot' AND ${t.circleId} IS NOT NULL AND ${t.userId} IS NULL)
       OR (${t.kind} = 'system' AND ${t.userId} IS NULL AND ${t.circleId} IS NULL)`,
    ),
  ],
);

export const circleMembers = pgTable(
  "circle_members",
  {
    circleId: uuid("circle_id")
      .notNull()
      .references(() => circles.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    role: memberRole("role").notNull().default("member"),
    status: memberStatus("status").notNull().default("invited"),
    payoutPosition: integer("payout_position"),
    invitedBy: uuid("invited_by").references(() => users.id),
    createdAt: createdAt(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.circleId, t.userId] }),
    // No two members share a payout slot. NULLs (not yet placed) do not clash.
    uniqueIndex("circle_members_position_unique").on(t.circleId, t.payoutPosition),
    index("circle_members_user_idx").on(t.userId),
  ],
);

export const rounds = pgTable(
  "rounds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    circleId: uuid("circle_id")
      .notNull()
      .references(() => circles.id),
    number: integer("number").notNull(),
    recipientUserId: uuid("recipient_user_id")
      .notNull()
      .references(() => users.id),
    status: roundStatus("status").notNull().default("open"),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    paidOutAt: timestamp("paid_out_at", { withTimezone: true }),
  },
  (t) => [unique("rounds_circle_number_unique").on(t.circleId, t.number)],
);

export const ledgerTransactions = pgTable(
  "ledger_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: ledgerType("type").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    circleId: uuid("circle_id").references(() => circles.id),
    roundId: uuid("round_id").references(() => rounds.id),
    createdAt: createdAt(),
  },
  (t) => [
    // Keys are scoped per user: two users can never collide or see each other's results.
    unique("ledger_transactions_idempotency_unique").on(t.createdBy, t.idempotencyKey),
  ],
);

export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => ledgerTransactions.id),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    // Signed: negative = money leaves the account, positive = money arrives.
    amountKobo: kobo("amount_kobo").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("ledger_entries_non_zero", sql`${t.amountKobo} <> 0`),
    index("ledger_entries_account_idx").on(t.accountId, t.createdAt),
    index("ledger_entries_transaction_idx").on(t.transactionId),
  ],
);

/**
 * Remembers the result of each money request, so a retry gets the same answer
 * instead of moving money again. Kept apart from the ledger because the
 * response is filled in after the work is done, and ledger rows never change.
 */
export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    key: text("key").notNull(),
    // What the key was used for, so it cannot be reused for something else.
    operation: text("operation").notNull(),
    responseJson: jsonb("response_json"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

export const contributions = pgTable(
  "contributions",
  {
    roundId: uuid("round_id")
      .notNull()
      .references(() => rounds.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    ledgerTransactionId: uuid("ledger_transaction_id")
      .notNull()
      .unique()
      .references(() => ledgerTransactions.id),
    createdAt: createdAt(),
  },
  // Composite primary key = one contribution per member per round.
  (t) => [primaryKey({ columns: [t.roundId, t.userId] })],
);

/**
 * Logged-in sessions. The columns are dictated by connect-pg-simple, which
 * reads and writes this table; our own code never queries it.
 */
export const session = pgTable(
  "session",
  {
    sid: varchar("sid").primaryKey(),
    sess: json("sess").notNull(),
    expire: timestamp("expire", { precision: 6 }).notNull(),
  },
  (t) => [index("session_expire_idx").on(t.expire)],
);
