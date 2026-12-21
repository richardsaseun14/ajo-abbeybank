# Ajo Savings Circle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A full-stack ajo (rotating savings circle) app with sessions, a simulated wallet on a double-entry ledger, and circles that members join, contribute to, and get paid out from.

**Architecture:** npm-workspaces monorepo. `api/` is an Express + TypeScript app layered routes -> services -> repositories over PostgreSQL (Drizzle). `web/` is a React (Vite) SPA using React Query, talking to the API same-origin through a `/api` proxy (Vite locally, Vercel rewrite in production). `shared/` holds zod schemas and money helpers used by both.

**Tech Stack:** Node 24, TypeScript (strict), Express 5, Drizzle ORM + drizzle-kit, PostgreSQL 16, express-session + connect-pg-simple, argon2, zod, helmet, express-rate-limit, Vitest + Supertest, React 19, Vite, React Router, TanStack Query, Tailwind CSS 4, shadcn/ui, Playwright, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-16-ajo-savings-circle-design.md`

## Global Constraints

- All money is integer kobo. DB columns `bigint` with Drizzle `mode: "number"` (max value in this app is 12 x 100,000,000 = 1.2e9, well inside `Number.MAX_SAFE_INTEGER`). Never use floats for money; NGN formatting only in the UI.
- Contribution amount: 100,000 to 100,000,000 kobo. Member count: 2 to 12. Frequency: `weekly` | `monthly`. Rounds = member count.
- Ledger is append-only: no code path updates or deletes `ledger_transactions` or `ledger_entries`.
- Every money operation: one DB transaction, lock affected `accounts` rows with `SELECT ... FOR UPDATE` ordered by account id, re-check state after locking.
- Money-moving endpoints (`POST /wallet/topups`, contributions, payout) require `Idempotency-Key` header (UUID). Missing/invalid -> 400 `IDEMPOTENCY_KEY_REQUIRED`. Repeat key from same user -> original response, no money moved.
- Error body shape everywhere: `{ "error": { "code": string, "message": string, "details"?: object } }`.
- Non-members requesting a circle get 404 (not 403); members attempting organizer-only actions get 403.
- Session cookie: `httpOnly`, `sameSite=lax`, `secure` in production, 7-day maxAge. Session id regenerated on login/register.
- No emojis in code, comments, docs. Conventional commits (`feat:`, `fix:`, `test:`, `chore:`, `docs:`). No AI attribution in commits.
- Files 200-400 lines typical, 800 max. Immutable data handling (no mutating inputs).
- API test coverage >= 80% (`vitest --coverage`).

## Learning Mode (applies to every task)

The developer wants to understand every line. After each task's final commit, the executor stops and gives a walkthrough before starting the next task: what was built, why, the key concept(s) listed in the task's **Walkthrough** line, with `file:line` pointers, then waits for questions. Code favors readability over cleverness; comments explain *why*, not *what*.

## Review Focus

1. **Retried money request (double-click, network retry) with the same `Idempotency-Key`** -> exactly one ledger transaction, identical response. Tests in Tasks 5 and 8.
2. **Two members contributing at the same instant, completing the round** -> round becomes `funded` exactly once, pot equals N x amount, no deadlock. Test in Task 8.
3. **Contribution with insufficient wallet balance** -> 422 `INSUFFICIENT_FUNDS`, no contribution row, balances unchanged. Test in Task 8.
4. **User types a naira amount with decimals or commas in the UI ("1,500.50")** -> converted to kobo exactly (150050) with string math, never `parseFloat * 100`. Test in Task 9.
5. **Payout-order payload that does not match the accepted members** (missing, duplicate, or foreign user id) -> 422 `INVALID_PAYOUT_ORDER`, order unchanged. Test in Task 7.

---

## File Structure

```
package.json                     workspaces: api, web, shared; root scripts
tsconfig.base.json               strict TS shared config
.nvmrc                           24
.gitignore  .env.example
docker-compose.yml               postgres (+ api, web in Task 11)
docker/postgres-init.sql         creates ajo_test database
shared/
  package.json  tsconfig.json
  src/index.ts                   re-exports
  src/money.ts                   formatNaira, parseNairaToKobo, limits
  src/schemas/auth.ts            registerSchema, loginSchema, updateProfileSchema
  src/schemas/wallet.ts          topupSchema
  src/schemas/circles.ts         createCircleSchema, inviteSchema, payoutOrderSchema
  src/types.ts                   API response DTO types
api/
  package.json  tsconfig.json  vitest.config.ts  drizzle.config.ts
  src/server.ts                  reads env, createApp, listen
  src/app.ts                     createApp(deps)
  src/config.ts                  loadConfig(): Config (zod-validated env)
  src/db/client.ts               createDb, Db, DbTx, withTransaction
  src/db/schema.ts               all Drizzle tables
  src/db/migrations/             drizzle-kit output
  src/db/seed.ts                 demo data
  src/lib/errors.ts              AppError + helpers
  src/lib/idempotency.ts         readIdempotencyKey(req)
  src/middleware/error-handler.ts
  src/middleware/require-auth.ts
  src/middleware/validate.ts     validateBody(schema)
  src/modules/ledger/ledger.service.ts
  src/modules/ledger/accounts.repository.ts
  src/modules/auth/auth.routes.ts  auth.service.ts  users.repository.ts
  src/modules/wallet/wallet.routes.ts  wallet.service.ts
  src/modules/users/users.routes.ts
  src/modules/circles/circles.routes.ts
  src/modules/circles/circles.service.ts     forming-phase rules
  src/modules/circles/rounds.service.ts      start, contribute, payout
  src/modules/circles/circles.repository.ts
  test/setup.ts                  migrate + truncate helpers
  test/helpers.ts                makeAgent, registerUser, topUp
  test/*.test.ts
web/
  package.json  vite.config.ts  index.html  vercel.json
  src/main.tsx  src/App.tsx  src/routes.tsx
  src/styles/tokens.css          design tokens (colors, type, spacing)
  src/lib/api.ts                 fetch wrapper, ApiError
  src/lib/idempotency.ts         newIdempotencyKey()
  src/hooks/                     useMe, useWallet, useCircles, useCircle ...
  src/components/ui/             Button, Input, Card, Money, Badge, EmptyState
  src/components/                AppShell, RequireAuth, PayoutOrderList, RoundProgress
  src/pages/                     Login, Register, Dashboard, Wallet, NewCircle, CircleDetail, Profile
  e2e/journey.spec.ts
postman/ajo.postman_collection.json  postman/ajo.postman_environment.json
README.md
```

---

### Task 1: Monorepo, database, and API skeleton

**Files:**
- Create: root `package.json`, `tsconfig.base.json`, `.nvmrc`, `.gitignore`, `.env.example`, `docker-compose.yml`, `docker/postgres-init.sql`
- Create: `shared/package.json`, `shared/tsconfig.json`, `shared/src/index.ts`
- Create: `api/package.json`, `api/tsconfig.json`, `api/vitest.config.ts`, `api/src/config.ts`, `api/src/app.ts`, `api/src/server.ts`, `api/src/lib/errors.ts`, `api/src/middleware/error-handler.ts`, `api/src/middleware/validate.ts`
- Test: `api/test/health.test.ts`, `api/test/errors.test.ts`

**Interfaces:**
- Produces:
  - `loadConfig(env = process.env): Config` where `Config = { nodeEnv: "development"|"test"|"production"; port: number; databaseUrl: string; sessionSecret: string; webOrigin: string }`. Test env reads `TEST_DATABASE_URL`.
  - `createApp(deps: { db: Db; config: Config }): Express` (Db defined in Task 2; in this task accept `db: unknown`).
  - `class AppError extends Error { status: number; code: string; details?: Record<string, unknown> }` and helpers `badRequest(code, message, details?)`, `unauthorized()`, `forbidden(message?)`, `notFound(what)`, `conflict(code, message)`, `unprocessable(code, message, details?)`.
  - `validateBody(schema: ZodSchema)` middleware: on failure throws `badRequest("VALIDATION_FAILED", "Invalid request body", { issues })`.
  - `errorHandler` middleware: `AppError` -> its status and error shape; anything else -> 500 `INTERNAL_ERROR`, logs the error, never leaks stack.
  - `GET /api/health` -> `200 { status: "ok" }`.

- [ ] **Step 1:** `git init`, create `.gitignore` (node_modules, dist, .env, coverage, playwright-report), commit the existing spec and this plan: `git commit -m "docs: add design and implementation plan"`.
- [ ] **Step 2:** Create root workspace files, `docker-compose.yml` with `postgres:16` on host port 5432 (`POSTGRES_USER=ajo`, `POSTGRES_PASSWORD=ajo`, `POSTGRES_DB=ajo`), mount `docker/postgres-init.sql` (`CREATE DATABASE ajo_test;`). `.env.example` lists `DATABASE_URL`, `TEST_DATABASE_URL`, `SESSION_SECRET`, `WEB_ORIGIN`, `PORT=4000`. Run `docker compose up -d postgres` and `npm install`. Expected: postgres healthy, install succeeds.
- [ ] **Step 3: Write failing tests**

```ts
// api/test/health.test.ts
it("GET /api/health returns ok", async () => {
  const res = await request(createApp(testDeps())).get("/api/health");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ status: "ok" });
});
// api/test/errors.test.ts  (mount throwaway routes on the app for the test)
it("maps AppError to its status and error shape", ...)   // notFound("Circle") -> 404, body.error.code "NOT_FOUND"
it("maps unknown errors to 500 INTERNAL_ERROR without stack", ...)  // body.error.message === "Something went wrong"
it("validateBody rejects bad input with 400 VALIDATION_FAILED and issues", ...)
it("unknown /api route returns 404 NOT_FOUND", ...)
```

- [ ] **Step 4:** Run `npm test -w api`. Expected: FAIL (modules missing).
- [ ] **Step 5:** Implement the files above. `createApp` applies `helmet()`, `cors({ origin: config.webOrigin, credentials: true })`, `express.json({ limit: "100kb" })`, mounts routers under `/api`, then a 404 handler, then `errorHandler`.
- [ ] **Step 6:** Run `npm test -w api`. Expected: PASS.
- [ ] **Step 7:** Commit: `chore: scaffold monorepo, postgres, and api skeleton`.

**Walkthrough:** npm workspaces; why a layered Express app; centralized error handling and the single error shape; how Supertest tests an app without opening a port.

---

### Task 2: Database schema and migrations

**Files:**
- Create: `api/src/db/client.ts`, `api/src/db/schema.ts`, `api/drizzle.config.ts`, `api/src/db/migrations/*` (generated), `api/test/setup.ts`
- Test: `api/test/schema.test.ts`

**Interfaces:**
- Produces:
  - `createDb(url: string): { db: Db; pool: pg.Pool }`; `type Db = NodePgDatabase<typeof schema>`; `type DbTx` = the transaction type; `withTransaction<T>(db: Db, fn: (tx: DbTx) => Promise<T>): Promise<T>`.
  - Tables exactly as spec section 8, with these specifics: uuid primary keys (`gen_random_uuid()`), `timestamptz` defaults `now()`; enums `account_kind(wallet, circle_pot, system)`, `circle_status(forming, active, completed, cancelled)`, `member_role(organizer, member)`, `member_status(invited, accepted, declined, left)`, `round_status(open, funded, paid_out)`, `ledger_type(topup, contribution, payout)`, `frequency(weekly, monthly)`.
  - Constraints: `accounts` CHECK `(kind = 'system' OR balance_kobo >= 0)`; unique `(circle_id, user_id)` on members; unique `(circle_id, number)` on rounds; unique `(round_id, user_id)` on contributions; unique `(created_by, idempotency_key)` on `ledger_transactions`; unique `(circle_id, payout_position)` on members where position not null; `idempotency_keys` (user_id, key, operation, response_json, created_at; primary key `(user_id, key)`) stores responses for idempotent replay (added in Task 3).
  - Migration inserts the single system account with fixed id `00000000-0000-0000-0000-000000000001`, exported as `SYSTEM_ACCOUNT_ID`.
  - `api/test/setup.ts` (vitest `globalSetup`): runs migrations on `TEST_DATABASE_URL`. Exported `resetDb(db)`: truncates all tables except the system account row and resets its balance to 0. Tests run with `fileParallelism: false`.

- [ ] **Step 1: Write failing tests**

```ts
it("rejects a negative balance on a wallet account", ...)   // insert wallet with -1 -> throws check violation
it("allows a negative balance on the system account", ...)
it("rejects duplicate idempotency key for the same user", ...)
it("rejects a second contribution for the same round and user", ...)
```

- [ ] **Step 2:** Run `npm test -w api -- schema`. Expected: FAIL.
- [ ] **Step 3:** Write `schema.ts`, run `npm run db:generate -w api` then `npm run db:migrate -w api`, add the system-account insert to the generated migration (or a follow-up custom migration).
- [ ] **Step 4:** Run `npm test -w api`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(api): add database schema and migrations`.

**Walkthrough:** what a migration is; why constraints live in the database as well as in code (defense in depth); uuid keys; why a CHECK constraint is the last line of defense for "no negative balances".

---

### Task 3: Ledger core

**Files:**
- Create: `api/src/modules/ledger/accounts.repository.ts`, `api/src/modules/ledger/ledger.service.ts`, `api/src/modules/ledger/idempotency.service.ts`
- Test: `api/test/ledger.test.ts`, `api/test/idempotency.test.ts`

**Interfaces:**
- Consumes: `Db`, `DbTx`, `withTransaction`, `SYSTEM_ACCOUNT_ID`, `AppError` helpers.
- Produces:
  - `createWalletAccount(tx: DbTx, userId: string): Promise<string>` (account id)
  - `createCirclePotAccount(tx: DbTx, circleId: string): Promise<string>`
  - `getWalletAccountId(tx: DbTx, userId: string): Promise<string>`
  - `getCirclePotAccountId(tx: DbTx, circleId: string): Promise<string>`
  - `getBalance(tx: DbTx | Db, accountId: string): Promise<number>`
  - `runIdempotent<T>(db: Db, request: { userId: string; key: string; operation: string }, work: (tx: DbTx) => Promise<T>): Promise<T>` opens the transaction, claims the key first, then runs `work`; a repeat returns the saved response; same key with a different `operation` -> 422 `IDEMPOTENCY_KEY_REUSED`. `T` must be plain JSON.
  - `postTransaction(tx: DbTx, input: { type: "topup"|"contribution"|"payout"; idempotencyKey: string; createdBy: string; circleId?: string; roundId?: string; entries: ReadonlyArray<{ accountId: string; amountKobo: number }> }): Promise<{ transactionId: string }>`

  `postTransaction` rules, in order: at least 2 entries; every amount a non-zero integer; amounts sum to 0 (else throw plain `Error` - programmer bug, 500); lock all distinct account ids with `SELECT ... FOR UPDATE` ordered by id; compute new balances; any non-system account going below 0 -> `unprocessable("INSUFFICIENT_FUNDS", "Insufficient wallet balance")`; insert transaction, entries, update balances. Callers run it inside `runIdempotent`.

- [ ] **Step 1: Write failing tests**

```ts
it("moves money between two accounts and keeps balance equal to sum of entries", ...)
  // system -> wallet 500_000; wallet balance 500_000; SUM(entries for wallet) === 500_000
it("throws when entries do not sum to zero", ...)
it("throws when an amount is not an integer", ...)          // 100.5
it("throws INSUFFICIENT_FUNDS and writes nothing when a wallet would go negative", ...)
  // count of ledger_transactions unchanged, balances unchanged
it("runs the work once and replays the saved response for a repeated key", ...)
it("runs the work once when the same request arrives twice at the same moment", ...)
it("keeps the same key from different users separate", ...)
```

- [ ] **Step 2:** Run `npm test -w api -- ledger`. Expected: FAIL.
- [ ] **Step 3:** Implement both files.
- [ ] **Step 4:** Run `npm test -w api`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(api): add double-entry ledger core`.

**Walkthrough:** double-entry bookkeeping (every debit has a credit, so money is never created or lost); cached balance vs sum of entries; row locks and why locking in id order prevents deadlocks; why the key is claimed before the work, inside the transaction.

---

### Task 4: Authentication and sessions

**Files:**
- Create: `shared/src/schemas/auth.ts`, `api/src/modules/auth/users.repository.ts`, `api/src/modules/auth/auth.service.ts`, `api/src/modules/auth/auth.routes.ts`, `api/src/middleware/require-auth.ts`, `api/test/helpers.ts`
- Modify: `api/src/app.ts` (session middleware, rate limit on `/api/auth`, mount routes)
- Test: `api/test/auth.test.ts`

**Interfaces:**
- Consumes: `createWalletAccount`, `withTransaction`.
- Produces:
  - `registerSchema = { email: email, username: /^[a-z0-9_]{3,20}$/ (lowercased), displayName: 1-50 chars trimmed, password: 8-72 chars }`; `loginSchema = { email, password }`; `updateProfileSchema = { displayName }`.
  - `type PublicUser = { id: string; email: string; username: string; displayName: string }` in `shared/src/types.ts`.
  - `register(db, input): Promise<PublicUser>` (creates user + wallet in one transaction; duplicate email or username -> `conflict("EMAIL_TAKEN" | "USERNAME_TAKEN", ...)`).
  - `verifyCredentials(db, email, password): Promise<PublicUser>` (failure -> 401 `INVALID_CREDENTIALS`, message "Invalid email or password", same for unknown email and wrong password).
  - `requireAuth` middleware: sets `req.userId: string` from `req.session.userId` or throws `unauthorized()`.
  - Routes: `POST /api/auth/register` (201, PublicUser), `POST /api/auth/login` (200, PublicUser), `POST /api/auth/logout` (204), `GET /api/auth/me` (200 PublicUser | 401), `PATCH /api/me` (200 PublicUser).
  - Test helpers: `makeAgent(app)` (supertest agent keeps cookies), `registerUser(agent, overrides?): Promise<PublicUser>` with unique defaults.
  - Session: `express-session` with `connect-pg-simple` (`session` table created by our migrations), `trust proxy` = 1 in production, cookie settings from Global Constraints. Rate limit `/api/auth/login` and `/register`: 20 requests / 15 min per IP (disabled when `nodeEnv === "test"`).

- [ ] **Step 1: Write failing tests**

```ts
it("registers, sets a session cookie, and /me returns the user", ...)
it("creates a wallet with zero balance on register", ...)
it("rejects duplicate email with 409 EMAIL_TAKEN", ...)
it("rejects duplicate username with 409 USERNAME_TAKEN", ...)
it("login with wrong password and unknown email both return 401 INVALID_CREDENTIALS", ...)
it("stores an argon2 hash, never the plain password", ...)   // password_hash startsWith "$argon2"
it("logout destroys the session: old cookie gets 401 on /me", ...)
  // capture Set-Cookie, logout, replay captured cookie on fresh request -> 401
it("PATCH /me updates displayName", ...)
it("/me without a session returns 401 UNAUTHORIZED", ...)
```

- [ ] **Step 2:** Run `npm test -w api -- auth`. Expected: FAIL.
- [ ] **Step 3:** Implement. `login` and `register` call `req.session.regenerate` before setting `userId`.
- [ ] **Step 4:** Run `npm test -w api`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(api): add registration, login, logout and sessions`.

**Walkthrough:** server-side sessions vs JWTs and why logout here really revokes access; what httpOnly and sameSite protect against; password hashing with argon2; session fixation and `regenerate`; why the login error never reveals whether the email exists.

---

### Task 5: Wallet (top-up, balance, history)

**Files:**
- Create: `shared/src/schemas/wallet.ts`, `shared/src/money.ts` (limits only in this task), `api/src/lib/idempotency.ts`, `api/src/modules/wallet/wallet.service.ts`, `api/src/modules/wallet/wallet.routes.ts`
- Test: `api/test/wallet.test.ts`

**Interfaces:**
- Consumes: `postTransaction`, `runIdempotent`, `getWalletAccountId`, `getBalance`, `requireAuth`.
- Produces:
  - `topupSchema = { amountKobo: int, 100 (NGN 1) .. 100_000_000 }`. Constants in `shared/src/money.ts`: `MIN_TOPUP_KOBO = 100`, `MAX_TOPUP_KOBO = 100_000_000`, `MIN_CONTRIBUTION_KOBO = 100_000`, `MAX_CONTRIBUTION_KOBO = 100_000_000`, `MIN_MEMBERS = 2`, `MAX_MEMBERS = 12`.
  - `readIdempotencyKey(req): string` (UUID from `Idempotency-Key` header or throws 400 `IDEMPOTENCY_KEY_REQUIRED`).
  - `topUp(db, userId, amountKobo, key): Promise<WalletDto>` where `WalletDto = { balanceKobo: number }`.
  - `listTransactions(db, userId, cursor?: string): Promise<{ items: WalletTxDto[]; nextCursor: string | null }>`; `WalletTxDto = { id; type; amountKobo (signed, from this wallet's entry); circleId: string|null; circleName: string|null; roundNumber: number|null; createdAt: string }`. Page size 20, newest first, cursor = id of last item (Postgres compares its exact `(created_at, id)`).
  - Routes: `GET /api/wallet` -> `WalletDto`; `POST /api/wallet/topups` -> 201 `WalletDto`; `GET /api/wallet/transactions?cursor=`.

- [ ] **Step 1: Write failing tests**

```ts
it("top-up increases balance", ...)                        // 500_000 -> balanceKobo 500_000
it("top-up without Idempotency-Key returns 400 IDEMPOTENCY_KEY_REQUIRED", ...)
it("repeating a top-up with the same key moves money once and returns the same body", ...)
it("rejects 0, negative, fractional, and over-limit amounts with 400", ...)
it("transactions list is newest first, signed amounts, paginates at 20", ...)  // 25 top-ups -> 20 + 5
it("wallet routes require a session", ...)
```

- [ ] **Step 2:** Run `npm test -w api -- wallet`. Expected: FAIL.
- [ ] **Step 3:** Implement. Top-up entries: system `-amount`, wallet `+amount`.
- [ ] **Step 4:** Run `npm test -w api`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(api): add wallet top-up and transaction history`.

**Walkthrough:** idempotency keys and why banks need them; cursor vs offset pagination; how a top-up is just a ledger transaction from the system account.

---

### Task 6: User search

**Files:**
- Create: `api/src/modules/users/users.routes.ts`
- Modify: `api/src/modules/auth/users.repository.ts` (add search)
- Test: `api/test/users.test.ts`

**Interfaces:**
- Produces: `searchUsers(db, q: string, excludeUserId: string): Promise<PublicUserSummary[]>` where `PublicUserSummary = { id; username; displayName }` (no email in results). Route `GET /api/users/search?q=` - case-insensitive prefix match on username, or exact match on the whole email (prefix matching on email would let anyone guess emails letter by letter), `q` 2-50 chars else 400, max 10 results, excludes caller.

- [ ] **Step 1: Write failing tests**

```ts
it("finds users by username prefix and by email prefix, case-insensitive", ...)
it("never returns the caller and never includes email", ...)
it("caps results at 10", ...)
it("treats % and _ in q literally", ...)   // q "a_" does not match "ab"
```

- [ ] **Step 2:** Run `npm test -w api -- users`. Expected: FAIL.
- [ ] **Step 3:** Implement (escape `%`, `_`, `\` before `ILIKE`).
- [ ] **Step 4:** Run `npm test -w api`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(api): add user search for invites`.

**Walkthrough:** LIKE wildcard escaping; not leaking other users' emails.

---

### Task 7: Circles in the forming phase

**Files:**
- Create: `shared/src/schemas/circles.ts`, `api/src/modules/circles/circles.repository.ts`, `api/src/modules/circles/circles.service.ts`, `api/src/modules/circles/circles.routes.ts`
- Test: `api/test/circles-forming.test.ts`

**Interfaces:**
- Consumes: `createCirclePotAccount`, `requireAuth`, `withTransaction`.
- Produces:
  - `createCircleSchema = { name: 3-60 chars trimmed, contributionKobo: int 100_000..100_000_000, memberCount: int 2..12, frequency: "weekly"|"monthly" }`; `inviteSchema = { usernameOrEmail: string 3-254 }`; `payoutOrderSchema = { userIds: uuid[] }`.
  - DTOs in `shared/src/types.ts`:
    - `CircleSummaryDto = { id; name; status; contributionKobo; memberCount; acceptedCount; frequency; myRole; myStatus; currentRound: number|null }`
    - `CircleDetailDto = CircleSummaryDto & { organizerId; startedAt: string|null; potKobo: number; members: MemberDto[]; rounds: RoundDto[] }`
    - `MemberDto = { userId; username; displayName; role; status; payoutPosition: number|null; contributedThisRound: boolean }`
    - `RoundDto = { number; recipientUserId; status; openedAt; paidOutAt: string|null; contributedUserIds: string[]; expectedDueDate: string }` (due date = startedAt + (number-1) weeks/months)
  - Service functions (all take `db`, `actorId`, ...): `createCircle`, `listMyCircles` (returns `{ circles: CircleSummaryDto[]; invites: CircleSummaryDto[] }`), `getCircleDetail`, `inviteMember`, `acceptInvite`, `declineInvite`, `leaveCircle`, `setPayoutOrder`, `cancelCircle`. All return `CircleDetailDto` except list, and decline/leave, which return nothing (204) because the caller can no longer see the circle. Round fields (`currentRound`, `rounds`, `contributedThisRound`) are placeholders until Task 8 fills them in, including `expectedDueDate`.
  - Rules: creator becomes organizer, `accepted`, position 1; pot account created with circle. Invite: organizer only (403), `forming` only (409 `CIRCLE_NOT_FORMING`), target not found 404, already invited/accepted 409 `ALREADY_MEMBER`, declined/left -> re-invite resets to `invited`, invites + accepted must not exceed `memberCount` (409 `CIRCLE_FULL`). Accept assigns next free payout position; decline/leave clears position and compacts positions (1..k) preserving order. Organizer cannot leave (403). `setPayoutOrder`: `userIds` must be exactly the accepted member set, no duplicates (else 422 `INVALID_PAYOUT_ORDER`); writes positions 1..k in one transaction. Cancel: organizer, forming only.
  - Routes as spec section 9. Detail visible to accepted and invited members; others 404.

- [ ] **Step 1: Write failing tests**

```ts
it("creates a circle with the creator as organizer at position 1", ...)
it("rejects contributionKobo below 100_000 and memberCount above 12 with 400", ...)
it("organizer invites by username and by email; invitee sees it in invites", ...)
it("non-organizer invite returns 403; invite to unknown user returns 404", ...)
it("cannot invite beyond memberCount: 409 CIRCLE_FULL", ...)
it("accept assigns the next payout position; decline leaves positions untouched", ...)
it("a declined user can be re-invited", ...)
it("leaving compacts payout positions while preserving order", ...)
it("organizer cannot leave: 403", ...)
it("setPayoutOrder reorders accepted members", ...)
it("setPayoutOrder with missing, duplicate, or foreign id returns 422 INVALID_PAYOUT_ORDER and changes nothing", ...)
it("non-member GET /circles/:id returns 404", ...)
it("cancel by organizer sets status cancelled; actions afterwards return 409 CIRCLE_NOT_FORMING", ...)
```

- [ ] **Step 2:** Run `npm test -w api -- circles-forming`. Expected: FAIL.
- [ ] **Step 3:** Implement repository (queries), service (rules), routes (thin).
- [ ] **Step 4:** Run `npm test -w api`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(api): add circle creation, invites, and payout order`.

**Walkthrough:** circle state machine; where authorization lives (service, not routes); why non-members get 404; keeping routes thin.

---

### Task 8: Starting a circle, contributions, and payouts

**Files:**
- Create: `api/src/modules/circles/rounds.service.ts`
- Modify: `api/src/modules/circles/circles.routes.ts`, `api/src/modules/circles/circles.repository.ts`
- Test: `api/test/rounds.test.ts`

**Interfaces:**
- Consumes: `postTransaction`, `runIdempotent`, `getWalletAccountId`, `getCirclePotAccountId`, `readIdempotencyKey`, `getCircleDetail`.
- Produces:
  - `startCircle(db, actorId, circleId): Promise<CircleDetailDto>` - organizer only; `forming` only; accepted count must equal `memberCount` and positions 1..N complete, else 409 `CIRCLE_NOT_READY`; sets `active`, `started_at`; creates round 1 `open` with recipient = position 1.
  - `contribute(db, actorId, circleId, key): Promise<CircleDetailDto>` - inside `runIdempotent`: lock circle row (`FOR UPDATE`); circle must be `active` (409 `CIRCLE_NOT_ACTIVE`); actor must be accepted member (404 otherwise); current round must be `open` (409 `ROUND_NOT_OPEN`); actor must not have contributed (409 `ALREADY_CONTRIBUTED`); `postTransaction` wallet `-amount`, pot `+amount`; insert contribution; if contributions == N set round `funded`.
  - `releasePayout(db, actorId, circleId, key): Promise<CircleDetailDto>` - organizer only; inside `runIdempotent`: lock circle row; round must be `funded` (409 `ROUND_NOT_FUNDED`); `postTransaction` pot `-N*amount`, recipient wallet `+N*amount`; round `paid_out`; if number < N open next round with recipient at next position, else circle `completed`.
  - Routes: `POST /api/circles/:id/start`, `POST /api/circles/:id/rounds/current/contributions` (201), `POST /api/circles/:id/rounds/current/payout` (200).
  - Locking the circle row first serializes all money operations within one circle; this is what makes the "last two contributions at once" case safe.

- Carried over from Task 7: replace the placeholder round fields in `circles.service.ts` (`currentRound`, `rounds`, `contributedThisRound`) with real data, and compute `expectedDueDate` (month-end safe). Every change must take the circle lock first (`lockCircle`).

- [ ] **Step 1: Write failing tests**

```ts
it("start requires a full, ordered circle: 409 CIRCLE_NOT_READY otherwise", ...)
it("start opens round 1 with recipient at payout position 1", ...)
it("contribute moves amount from wallet to pot and records the contribution", ...)
it("contribute with insufficient balance returns 422 INSUFFICIENT_FUNDS and changes nothing", ...)
it("second contribution in the same round returns 409 ALREADY_CONTRIBUTED", ...)
it("same Idempotency-Key retried returns the same body and debits once", ...)
it("round becomes funded only when all N members have contributed", ...)
it("concurrent final contributions fund the round exactly once", ...)
  // 3-member circle, 1 contributed; fire the other 2 with Promise.all
  // -> both 201, round funded, pot === 3 * amount, ledger sums to zero
it("member cannot release payout: 403; unfunded round: 409 ROUND_NOT_FUNDED", ...)
it("payout credits recipient with N x amount, empties pot, opens next round", ...)
it("after the last round the circle is completed and every member net zero", ...)
  // each member's final balance equals starting balance
it("ledger invariant: sum of all entries is 0 and each balance equals its entry sum", ...)
```

- [ ] **Step 2:** Run `npm test -w api -- rounds`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -w api -- --coverage`. Expected: PASS, statements >= 80%.
- [ ] **Step 5:** Commit: `feat(api): add circle start, contributions, and payouts`.

**Walkthrough:** the full life of a naira through the system (wallet -> pot -> recipient); race conditions and how the circle row lock prevents a double-funded round; why the concurrency test matters to a bank.

---

### Task 8b: API additions the design needs

The user supplied a full frontend design (see "Design source" under Task 9). These read-only additions give each screen its data straight from the API.

**Files:**
- Modify: `shared/src/money.ts`, `shared/src/schemas/auth.ts`, `shared/src/types.ts`, `api/src/modules/wallet/wallet.service.ts`, `api/src/modules/circles/circles.repository.ts`, `api/src/modules/circles/circles.service.ts`
- Test: `api/test/wallet.test.ts`, `api/test/circles-forming.test.ts`, `api/test/rounds.test.ts`, `api/test/auth.test.ts`

**Interfaces:**
- Limits follow the design: `MIN_TOPUP_KOBO = 10_000` (NGN 100); `displayName` 2-60 characters on register and profile.
- `WalletDto` gains `paidIntoCirclesKobo`, `contributionCount`, `receivedFromCirclesKobo`, `payoutCount` (wallet summary cards).
- `WalletTxDto` gains `balanceAfterKobo`: the wallet balance right after that transaction (running sum in Postgres, ordered by created_at, id).
- `CircleSummaryDto` gains `organizerName` (only the organizer invites, so this is also the inviter), `myPayoutPosition: number | null`, `currentRoundStatus: "open" | "funded" | null`, `iPaidThisRound: boolean` (dashboard "Due now", "Your next payout", invite card).

- [ ] **Step 1:** Write failing tests for each addition (limits at their edges, totals and counts after a full circle, running balance across pages, summary fields for organizer, member and invitee).
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -w api -- --coverage`. Expected: PASS, coverage >= 80%.
- [ ] **Step 5:** Commit: `feat(api): add wallet totals, running balance, and circle summary fields`.

**Walkthrough:** window functions (running balance); deriving data in SQL versus in the browser; why limits live in one shared place.

---

### Task 9: Web foundation, design system, and auth pages

**Files:**
- Create: `web/` Vite React TS app, `web/vite.config.ts` (proxy `/api` -> `http://localhost:4000`), `web/src/styles/tokens.css`, `web/src/lib/api.ts`, `web/src/lib/idempotency.ts`, `web/src/components/ui/*`, `web/src/components/AppShell.tsx`, `web/src/components/RequireAuth.tsx`, `web/src/hooks/useMe.ts`, `web/src/pages/Login.tsx`, `web/src/pages/Register.tsx`, `web/src/routes.tsx`
- Modify: `shared/src/money.ts` (add `formatNaira`, `parseNairaToKobo`)
- Test: `shared/test/money.test.ts`, `web/src/pages/Login.test.tsx`

**Interfaces:**
- Consumes: `registerSchema`, `loginSchema`, `PublicUser`.
- Produces:
  - `formatNaira(kobo: number): string` -> `"₦1,500.50"` (en-NG, always 2 decimals).
  - `parseNairaToKobo(input: string): number | null` - strips commas, spaces, leading `₦`; accepts up to 2 decimals; string math only; returns null for invalid.
  - `api<T>(path: string, opts?: { method?; body?; idempotencyKey? }): Promise<T>` - `credentials: "include"`, JSON, throws `ApiError { status; code; message; details }` from the error shape.
  - `newIdempotencyKey(): string` (`crypto.randomUUID()`).
  - `useMe()` React Query hook on `["me"]`; 401 -> `null`.
  - `<RequireAuth>` redirects to `/login` when `useMe()` is null.
  - UI kit: `Button` (primary/secondary/danger, loading state), `Input` (label + error), `Card`, `Money` (renders `formatNaira`), `Badge` (status colors), `EmptyState`. All colors/spacing from `tokens.css` CSS variables consumed via Tailwind theme.
  - Design source: the user's design file (25 boards, kept outside the repo). Tokens map to shadcn/ui CSS variables on Tailwind 4: primary #0A2463, destructive #D11F28, background #F5F5F5, card #FFFFFF, border #E2E2E2, input #D2D2D2, muted text #5F6368, radius 10px (cards 12px). Zalando Sans, with Zalando Sans Expanded for page titles, the wordmark and balances. Money uses tabular figures and a +/- sign, never colour alone. Light theme only.
  - UI kit uses shadcn/ui components (Button, Input, Card, Badge, Dialog, DropdownMenu, Select) restyled by the tokens, plus `Money`, `StatusBadge`, `ConfirmDialog`.

- [ ] **Step 1: Write failing tests**

```ts
// shared/test/money.test.ts
expect(parseNairaToKobo("1,500.50")).toBe(150050);
expect(parseNairaToKobo("₦ 20000")).toBe(2000000);
expect(parseNairaToKobo("0.1")).toBe(10);
expect(parseNairaToKobo("1.234")).toBeNull();
expect(parseNairaToKobo("abc")).toBeNull();
expect(parseNairaToKobo("-5")).toBeNull();
expect(formatNaira(150050)).toBe("₦1,500.50");
// web/src/pages/Login.test.tsx (Testing Library, mocked fetch)
it("shows field errors from the shared schema before submitting", ...)
it("shows 'Invalid email or password' on 401", ...)
```

- [ ] **Step 2:** Run `npm test -w shared && npm test -w web`. Expected: FAIL.
- [ ] **Step 3:** Implement. Login/Register redirect to `/` on success and invalidate `["me"]`. AppShell: top bar with app name, nav (Dashboard, Wallet), user menu with Profile and Log out.
- [ ] **Step 4:** Run tests. Expected: PASS. Run `npm run dev` (root script runs api + web concurrently), register in the browser, see the empty shell, log out. Expected: works end to end.
- [ ] **Step 5:** Commit: `feat(web): add design system, api client, and auth pages`.

**Walkthrough:** how the Vite proxy makes the cookie first-party; React Query as server-state cache; sharing zod schemas between frontend and backend; why money parsing avoids floats (`0.1 + 0.2`).

---

### Task 10: Dashboard, wallet, profile, and circle pages

**Files:**
- Create: `web/src/hooks/useWallet.ts`, `useWalletTransactions.ts`, `useCircles.ts`, `useCircle.ts`, `useCircleActions.ts`; `web/src/pages/Dashboard.tsx`, `Wallet.tsx`, `Profile.tsx`, `NewCircle.tsx`, `CircleDetail.tsx`; `web/src/components/PayoutOrderList.tsx`, `RoundProgress.tsx`, `MemberList.tsx`, `InviteForm.tsx`
- Test: `web/src/components/PayoutOrderList.test.tsx`, `web/src/pages/CircleDetail.test.tsx`

**Interfaces:**
- Consumes: all API routes and DTOs from Tasks 4-8; `api`, `newIdempotencyKey`, UI kit.
- Produces:
  - Dashboard: wallet balance card with Top up link, pending invites (Accept/Decline), my circles list (name, status badge, amount, current round, members), New circle button.
  - Wallet: top-up form (naira input via `parseNairaToKobo`), transaction list with signed amounts, type labels ("Top-up", "Contribution - <circle> round n", "Payout - <circle> round n"), Load more.
  - NewCircle: form on `createCircleSchema`, shows pot size preview (`memberCount x amount`).
  - CircleDetail by status:
    - forming: members with status badges, InviteForm with user search (organizer), PayoutOrderList with arrows and Save order (organizer), Start (enabled when full), Cancel; invitee sees Accept/Decline; member sees Leave.
    - active: RoundProgress (round n of N, recipient, x of N paid, pot), member list with paid/unpaid per member, "Pay my share (₦x)" button for me if unpaid, "Release payout to <name>" for organizer when funded, round history with due dates.
    - completed/cancelled: read-only history.
  - Every money action: generate the idempotency key once per click attempt and reuse it on retry; disable the button while pending; on success invalidate `["circle", id]`, `["wallet"]`, `["walletTransactions"]`, `["circles"]`.
  - `PayoutOrderList` props: `{ members: MemberDto[]; editable: boolean; onChange(userIds: string[]): void }`; reorders with Move up / Move down buttons only (drag-to-reorder cut, agreed 2026-12-21; the design offers arrows too).
  - Scope agreed with the user on 2026-12-21, to keep the project short:
    - Keep: one CircleDetail page rendering by status and role (as the design boards show); one `ConfirmDialog` used for Start, Release payout and Cancel; Pay my share and Top up as modals; "Not enough in your wallet" with a Top up link; responsive layout that stacks on phones.
    - Drop: profile photo (initials avatar instead), skeleton placeholders (plain loading text), form error summary banner (per-field errors only), drag-to-reorder, mobile bottom tab bar, completed circle per-member totals table.

- [ ] **Step 1: Write failing tests**

```ts
it("PayoutOrderList move down emits the reordered user ids", ...)
it("PayoutOrderList is read-only when editable is false", ...)
it("CircleDetail shows Pay my share when active and I have not contributed", ...)
it("CircleDetail shows Release payout only to the organizer when the round is funded", ...)
it("CircleDetail shows INSUFFICIENT_FUNDS as 'Not enough in your wallet' with a Top up link", ...)
```

- [ ] **Step 2:** Run `npm test -w web`. Expected: FAIL.
- [ ] **Step 3:** Implement pages and components.
- [ ] **Step 4:** Run `npm test -w web`. Expected: PASS. Manually run a full 3-user circle in three browser profiles. Expected: balances match the API.
- [ ] **Step 5:** Commit: `feat(web): add dashboard, wallet, and circle screens`.

**Walkthrough:** cache invalidation after mutations; why the idempotency key is created per click attempt on the client; rendering by state machine status.

---

### Task 11: Seed, Docker Compose, and Postman

**Files:**
- Create: `api/src/db/seed.ts`, `api/Dockerfile`, `web/Dockerfile`, `postman/ajo.postman_collection.json`, `postman/ajo.postman_environment.json`
- Modify: `docker-compose.yml` (add `api`, `web`), root `package.json` scripts (`db:seed`, `db:reset`, `dev`)
- Test: `api/test/seed.test.ts`

**Interfaces:**
- Produces:
  - `seed(db)`: idempotent (skips if `ada@demo.ng` exists). Users (password `Password123!` for all): `ada@demo.ng` (ada), `tunde@demo.ng` (tunde), `chioma@demo.ng` (chioma), `bola@demo.ng` (bola). Each topped up NGN 500,000. Circle "Office Ajo" by ada: NGN 20,000 monthly, 3 members (ada, tunde, chioma), order tunde, ada, chioma; started; round 1 paid out to tunde; round 2 open with ada contributed. Circle "Family Savings" by tunde, forming, bola invited. All money via the real services so the ledger is valid.
  - `docker compose up --build`: postgres, api (runs migrations + seed on start, port 4000), web (Vite preview or nginx serving build with `/api` proxy to api, port 5173). Reviewer opens `http://localhost:5173`.
  - Postman collection: folders Auth, Wallet, Users, Circles, Rounds; `{{baseUrl}}` variable; pre-request script sets `Idempotency-Key` to `{{$guid}}` on money requests; cookie jar carries the session.

- [ ] **Step 1: Write failing test**

```ts
it("seed creates demo users and a valid ledger, and is safe to run twice", ...)
  // run seed twice; 4 users; sum of all entries 0; Office Ajo round 2 open
```

- [ ] **Step 2:** Run `npm test -w api -- seed`. Expected: FAIL.
- [ ] **Step 3:** Implement seed, Dockerfiles, compose services, Postman files.
- [ ] **Step 4:** Run `npm test -w api` (PASS); `docker compose down -v && docker compose up --build`; log in as ada at `http://localhost:5173`; run the Postman collection top to bottom. Expected: all requests succeed.
- [ ] **Step 5:** Commit: `chore: add seed data, docker compose app, and postman collection`.

**Walkthrough:** why seeding through services (not raw inserts) keeps the ledger honest; how compose wires the services; how to demo the API in Postman.

---

### Task 12: End-to-end journey

**Files:**
- Create: `web/playwright.config.ts`, `web/e2e/journey.spec.ts`

**Interfaces:**
- Consumes: running stack (`npm run dev` via Playwright `webServer`), test database reset before run.

- [ ] **Step 1: Write the test**

```ts
test("three users complete round 1 of a circle", ...)
  // register A, B, C in separate browser contexts; each tops up 100,000
  // A creates 3-member circle at 20,000; invites B and C; they accept
  // A reorders to B, A, C; starts; all three pay; A releases payout
  // expect B wallet shows ₦140,000.00; A and C show ₦80,000.00; round 2 open
```

- [ ] **Step 2:** Run `npm run e2e -w web`. Expected: PASS (fix UI bugs it surfaces).
- [ ] **Step 3:** Commit: `test(web): add end-to-end circle journey`.

**Walkthrough:** what E2E catches that unit tests cannot; browser contexts as separate users.

---

### Task 13: Deploy and README

**Files:**
- Create: `web/vercel.json`, `README.md`, `render.yaml`
- Modify: `api/src/config.ts` (production checks: `SESSION_SECRET` >= 32 chars)

**Interfaces:**
- Produces:
  - `web/vercel.json`: rewrite `/api/:path*` -> `https://<render-api-host>/api/:path*`; SPA fallback to `/index.html`.
  - `render.yaml`: web service for `api`, build `npm ci && npm run build -w shared -w api`, start runs migrations then server, env `DATABASE_URL` (Neon), `SESSION_SECRET`, `WEB_ORIGIN`, `NODE_ENV=production`.
  - README sections: what it is (ajo explained in two lines), live demo link + demo credentials + cold-start note (~50s), architecture diagram, key decisions (ledger, kobo, idempotency, sessions, same-origin proxy), run locally (`docker compose up --build`), run tests, API overview + Postman import, scope decisions and what I would do next.

- [ ] **Step 0:** Check `trust proxy` against the real proxy chain (browser -> Vercel -> Render). With the current value of 1, `req.ip` may be a Vercel address shared by all visitors, which would make the login rate limit global. Confirm what `req.ip` resolves to and adjust.
- [ ] **Step 1:** Create Neon database, deploy API on Render, run `npm run db:migrate && npm run db:seed` against Neon.
- [ ] **Step 2:** Deploy web to Vercel with the rewrite. Verify in Safari and Chrome: log in as ada, session persists across reload, log out works. Expected: works in both.
- [ ] **Step 3:** Write README. Fresh-clone check: `git clone` to a temp dir, `docker compose up --build`, follow README only. Expected: app runs with no extra steps.
- [ ] **Step 4:** Commit: `docs: add readme and deployment config`. Push to public GitHub repo; share link with Abbey early.

**Walkthrough:** what the Vercel rewrite does; environment variables per environment; cold starts on free tiers.

---

### Task 14: Demo video (developer-led)

- [ ] **Step 1:** Warm the Render API. Record browser: register/login, top-up, create circle, invite, reorder, start, contribute from multiple users, release payout, wallet history, logout.
- [ ] **Step 2:** Record Postman: auth flow, wallet top-up with idempotent retry (same key twice, one debit), circle lifecycle, an error case (insufficient funds).
- [ ] **Step 3:** Add video link to README, commit `docs: add demo video link`, email Abbey.

---

## Scope Fallbacks (from spec section 15)

Cut in order if time runs short: drag-to-reorder (keep up/down buttons, Task 10) -> Task 12 -> mid-way demo circle in seed (Task 11, keep users) -> hosted demo (Task 13 Steps 1-2). Never cut: Tasks 1-8, Postman, README, video.
