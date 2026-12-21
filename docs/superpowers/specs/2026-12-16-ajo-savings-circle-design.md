# Ajo Savings Circle - Design

Date: 2026-12-16
Context: Abbey FullStack Engineer Challenge (3-day take-home for a bank).

## 1. Intent

Build a small, functional full-stack app for digital ajo (rotating savings circles). A group of
people each contribute a fixed amount every round; each round, one member receives the whole pot.

The app exists to demonstrate, to a bank's engineering team:

- Clean architecture from database to browser, easy to read and debug.
- The three required capabilities: authentication with sessions, per-user account data, and
  relationships between users.
- Financial rigor: correct money handling, atomic balance changes, an auditable ledger.
- A firm, consistent visual style.

Reviewers must be able to spin it up with minimal effort, and the API must be demo-able in
Postman (the challenge asks for a video showing frontend in the browser and backend in Postman).

## 2. Goals, non-goals, anti-goals

Goals

- Sign up, log in, log out, server-side sessions.
- Simulated wallet with top-ups and a full transaction history.
- Create circles, invite members, accept/decline, organizer arranges payout order, start circle.
- Members contribute each round from their wallet; organizer releases the pot to that round's
  recipient once fully funded; circle completes after the last round.
- Every money movement recorded in a double-entry ledger.
- One-command local startup; publicly hosted demo.

Non-goals

- Real payment providers, KYC, real bank accounts.
- Email or push notifications (invites are in-app only).
- Scheduled jobs or automatic round advancement.
- Penalties, defaults, late fees, partial contributions.
- A separate friends/followers graph (circle membership is the relationship).
- Mobile app (possible later stretch: Expo client against the same API).
- Admin back office, multi-currency (NGN only).

Anti-goals (would make this a failure even if it works)

- Money stored as floats, or balances that can drift from the ledger.
- A balance change that can half-complete, or a retried request that moves money twice.
- Over-engineered code: extra services, queues, or abstractions the brief does not need.
- A setup that takes a reviewer more than a few minutes to run.
- Inconsistent or default-looking UI.

## 3. Constraints

Challenge brief (source: Abbey Notion page), in summary:

- Required: Authentication (login/logout, session handling); Accounts (user can store and retrieve
  information specific to their account); Relationships (connections between users of some form).
- Full licence over what the app is for. Not expected to be production-ready; judged on
  architectural thinking. Functional end to end beats new libraries or complex code. Keep it as
  simple as possible with firm, consistent aesthetic choices.
- Must be easy to spin up. Up to 3 days; share the GitHub repo as early as possible.
- Deliverables: production-ready code on public GitHub, and a demo video (frontend in browser,
  backend in Postman). No length or format given for the video.
- Listed technologies: React, Node.js, React Native, Express, TypeScript, Go, Java, MSSQL,
  PostgreSQL, Kafka, Azure, OAuth, Astro.

Project constraints:

- Up to 3 days. Repo shared early on public GitHub.
- Deliverables: public repo with README, hosted demo, demo video (browser + Postman), Postman
  collection exported into the repo.
- Stack (decided): React (Vite) + TypeScript frontend, Express + TypeScript API, PostgreSQL.
- No emojis in code, comments, or docs. Conventional commits. TDD, 80% coverage target on the API.

## 4. Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| A. React (Vite) SPA + separate Express API + Postgres, monorepo | Two deployables, but matches Abbey's listed stack exactly, API is independently testable in Postman, clear frontend/backend boundary for an architecture review | **Chosen** |
| B. Next.js full-stack (route handlers) + Postgres | One deploy, less wiring; backend hidden inside the frontend framework, shows less architectural thinking, Next.js not on Abbey's list | Rejected |
| C. React Native (Expo) + Express + Postgres | Matches "mobile (emulator)" video option; harder for reviewers to run, slower to polish in 3 days | Rejected (stretch later) |

## 5. Product decisions (agreed)

- Domain: ajo savings circle.
- Wallet is simulated; users top up with play money.
- Relationship model = circle membership: invite, accept/decline, roles (organizer, member),
  visibility of other members' payment status.
- Payout order: **the organizer arranges it before the circle starts** (reorderable list while
  the circle is forming; locked on start).
- Rounds are advanced manually (no timers): a round cannot pay out until every member has
  contributed.

## 6. Domain model

### Circle lifecycle

```
forming --(organizer starts; all seats accepted)--> active --(last round paid out)--> completed
forming --(organizer cancels)--> cancelled
```

- `forming`: organizer invites, invitees accept/decline, organizer reorders payout order.
  Members (not the organizer) may leave. Organizer may cancel.
- `active`: payout order and membership locked. Exactly one open round at a time.
- `completed`: read-only history.

### Round lifecycle

```
open --(all members contributed)--> funded --(organizer releases)--> paid_out
```

On `paid_out`, the next round opens automatically, or the circle becomes `completed` if it was
the last.

### Rules

- Seats: organizer chooses member count N (2 to 12). Number of rounds = N. The organizer is a
  member and holds a position in the payout order.
- Contribution amount: fixed per circle, in kobo, between 100,000 (NGN 1,000) and
  100,000,000 (NGN 1,000,000).
- Frequency: `weekly` or `monthly`. Informational only: used to display expected due dates from
  the start date; not enforced.
- Each member contributes exactly once per round, including the round where they are the
  recipient (standard ajo).
- Pot per round = N x amount.
- Contribution requires sufficient wallet balance; otherwise 422 with a clear error.
- Invites target existing users by username or email. Inviting an unknown user returns 404;
  there is no email sending.
- A user cannot be invited twice to the same circle; a declined invitee may be re-invited.

## 7. Money and ledger

- All amounts are integers in kobo (`BIGINT`). Formatting to NGN happens only in the UI.
- Double-entry ledger:
  - `accounts`: one per user wallet, one per circle pot, one system `funding` account
    (source of top-ups, allowed to go negative).
  - `ledger_transactions`: one row per business event (`topup`, `contribution`, `payout`), with
    a unique `idempotency_key`.
  - `ledger_entries`: two or more signed entries per transaction; entries in a transaction sum
    to zero (enforced in the service and asserted in tests).
- `accounts.balance_kobo` is a cached balance updated in the same DB transaction as the entries,
  with `CHECK (balance_kobo >= 0)` on non-system accounts. Tests assert
  balance == sum(entries) after every money operation.
- Concurrency: every money operation runs in one DB transaction, locks the affected account rows
  with `SELECT ... FOR UPDATE` in a consistent order (by account id), and re-checks state
  (round status, already contributed) after locking.
- Idempotency: money-moving endpoints require an `Idempotency-Key` header (UUID generated by the
  client). A repeated key returns the original result and moves no money. The key is claimed in
  `idempotency_keys` before the work, in the same DB transaction, so simultaneous duplicates
  cannot both run; reusing a key for a different request returns 422.
- Ledger rows are append-only: no update or delete paths in the code.

## 8. Data model (tables)

- `users` (id, email unique, username unique, display_name, password_hash, created_at)
- `sessions` (managed by `connect-pg-simple`)
- `accounts` (id, kind: `wallet` | `circle_pot` | `system`, user_id nullable, circle_id nullable,
  balance_kobo, created_at)
- `circles` (id, name, organizer_id, contribution_kobo, member_count, frequency, status,
  started_at, created_at)
- `circle_members` (circle_id, user_id, role: `organizer` | `member`,
  status: `invited` | `accepted` | `declined` | `left`, payout_position nullable, invited_by,
  created_at, responded_at; unique (circle_id, user_id))
- `rounds` (id, circle_id, number, recipient_user_id, status, opened_at, paid_out_at;
  unique (circle_id, number))
- `contributions` (round_id, user_id, ledger_transaction_id, created_at;
  unique (round_id, user_id))
- `ledger_transactions` (id, type, idempotency_key unique, created_by, circle_id nullable,
  round_id nullable, created_at)
- `idempotency_keys` (user_id, key, operation, response_json, created_at;
  primary key (user_id, key))
- `ledger_entries` (id, transaction_id, account_id, amount_kobo signed, created_at)

## 9. API (Express, JSON, cookie session)

All routes under `/api`. Errors use one shape: `{ "error": { "code": string, "message": string,
"details"?: object } }`. Request bodies validated with zod schemas shared with the frontend.

Auth

- `POST /auth/register` - creates user and wallet, starts session
- `POST /auth/login` - starts session (session id regenerated)
- `POST /auth/logout` - destroys session server-side
- `GET /auth/me` - current user or 401

Wallet / account

- `GET /wallet` - balance
- `POST /wallet/topups` - `{ amountKobo }`, requires `Idempotency-Key`
- `GET /wallet/transactions?cursor=` - paginated ledger history for the user's wallet
- `PATCH /me` - update display name

Users

- `GET /users/search?q=` - find users to invite (username prefix or exact email, max 10, excludes self, never returns emails)

Circles

- `POST /circles` - create (organizer auto-added as accepted, position 1)
- `GET /circles` - circles I belong to, plus pending invites
- `GET /circles/:id` - detail: members, statuses, payout order, rounds, current round contributions
  (members of the circle only; others get 404)
- `POST /circles/:id/invites` - `{ usernameOrEmail }` (organizer, forming only)
- `POST /circles/:id/invites/accept` / `.../decline` (invitee)
- `POST /circles/:id/leave` (member, forming only)
- `PUT /circles/:id/payout-order` - `{ userIds: [...] }` full ordered list of accepted members
  (organizer, forming only)
- `POST /circles/:id/start` - requires N accepted members and a complete payout order; opens round 1
- `POST /circles/:id/cancel` (organizer, forming only)
- `POST /circles/:id/rounds/current/contributions` - pay my share; requires `Idempotency-Key`
- `POST /circles/:id/rounds/current/payout` - organizer releases a funded round; requires
  `Idempotency-Key`

## 10. Auth and security

- Passwords hashed with argon2 (bcrypt acceptable fallback).
- `express-session` + `connect-pg-simple`; cookie `httpOnly`, `sameSite=lax`, `secure` in
  production, 7-day expiry.
- Same-origin in every environment, so the cookie is always first-party (Safari blocks
  third-party cookies): Vite dev server proxies `/api` locally; in production a Vercel rewrite
  forwards `/api/*` to the API host. No cross-site cookies. CORS stays restricted to the frontend
  origin for direct calls. Postman can target either the API host or the web host's `/api`.
- `helmet`, rate limit on auth routes, generic "invalid email or password" message.
- Authorization checked in the service layer (organizer-only and member-only actions).
- Secrets only via environment variables; `.env.example` committed, `.env` ignored.

## 11. Code structure

```
/
  api/        Express app: routes -> services -> repositories (SQL), db migrations, seed
  web/        React (Vite) SPA: pages, components, API client, React Query
  shared/     zod schemas and types used by both
  docker-compose.yml   postgres + api + web
  postman/    exported collection + environment
  README.md
```

- Services own business rules and transactions; routes stay thin; repositories hold queries.
- Builder's call: query layer (Drizzle recommended), frontend styling approach (Tailwind
  recommended) and component library, workspace tool (npm workspaces recommended).

## 12. Frontend

Pages: Login, Register, Dashboard (wallet balance, my circles, pending invites), Wallet (top-up,
transaction history), New Circle, Circle Detail (members and statuses, payout order with
drag-to-reorder while forming, current round progress, contribute and release buttons, round
history), Profile.

- Server state via React Query; forms validated with the shared zod schemas.
- One small design system (colors, type scale, spacing) applied everywhere; NGN formatting helper.
- Visual design: supplied by the user (2026-12-21) and followed: imperial blue #0A2463 on light
  grey, Zalando Sans, shadcn/ui on Tailwind. Agreed cuts to keep the project short: no profile
  photo (initials avatar), payout order reordered with arrows not drag, no skeleton loaders, no
  mobile tab bar. Start, Release payout and Cancel each ask for confirmation.

## 13. Testing

- API: Vitest + Supertest against a real Postgres (test database). Heaviest coverage on ledger,
  contributions, payouts, state transitions, authorization, idempotency, and a concurrent
  double-contribution test. Target 80%+.
- Web: component tests for money formatting and key forms.
- E2E: one Playwright journey - register three users, create circle, invite, accept, reorder,
  start, all contribute, release payout, verify balances.

## 14. Running and hosting

- Local: `docker compose up` starts Postgres, runs migrations and seed, serves API and web.
  Seed creates demo users with known passwords (listed in README) and a circle mid-way through.
- Hosted (my call, free tiers): web on Vercel with `/api/*` rewrite; API on Render free web
  service; Postgres on Neon free tier (does not expire, unlike Render's free Postgres). Render
  free services sleep, so the README warns about a ~50s first request and the video is recorded
  against a warmed-up instance. A `npm run db:reset` script re-seeds the hosted DB if needed.
- README: what it is, architecture diagram, decisions and trade-offs, run instructions, demo
  credentials, API overview, Postman instructions, what I would do next.

## 15. Scope fallbacks (agreed)

If time runs short, cut in this order (first cut first):

1. Drag-to-reorder payout order -> replace with up/down buttons.
2. Playwright E2E journey (API tests still cover the money logic).
3. Mid-way demo circle in the seed (seed users only).
4. Hosted demo (fall back to `docker compose` only).

Never cut: auth and sessions, ledger, contributions and payouts, API tests on money logic,
Postman collection, README, demo video.

## 16. Left to the builder

Query library, styling library, exact visual design, pagination
details, and file-level structure within the layout above.
