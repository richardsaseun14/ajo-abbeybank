# Architecture and design

This document covers the reasoning behind Ajo. To run the project, see the [README](../README.md). For the endpoint reference, see [API.md](API.md).

## Contents

1. [How the challenge requirements map to the app](#how-the-challenge-requirements-map-to-the-app)
2. [System overview](#system-overview)
3. [Repository layout](#repository-layout)
4. [Domain rules](#domain-rules)
5. [Money: ledger, atomicity, idempotency](#money-ledger-atomicity-idempotency)
6. [Authentication and security](#authentication-and-security)
7. [Testing](#testing)
8. [Design decisions and trade-offs](#design-decisions-and-trade-offs)
9. [What I would do next](#what-i-would-do-next)

---

## How the challenge requirements map to the app

| Requirement | What it means here | Where to look |
|---|---|---|
| **Authentication** (login, logout, session handling) | Register, log in and log out. Sessions live on the server in Postgres. The browser holds only a signed, `httpOnly` cookie. The session id is replaced at login and the session row is deleted at logout. | `api/src/modules/auth/`, `api/src/middleware/session.ts` |
| **Accounts** (each user stores and retrieves their own data) | Every user has a profile (display name they can edit), a naira wallet, a full transaction history, and their circles. Each request reads and writes only the logged-in user's data. | `api/src/modules/wallet/`, `PATCH /api/me`, `web/src/pages/Wallet.tsx`, `Profile.tsx` |
| **Relationships** (connections between users) | Circle membership. Users find each other by username or email, invite, accept or decline, take on roles (organizer or member), share an agreed payout order, and can see who has paid each round. | `api/src/modules/circles/`, `web/src/pages/CircleDetail.tsx` |

---

## System overview

```mermaid
flowchart LR
  subgraph Browser
    SPA["React SPA<br/>(Vite, React Query, shadcn/ui)"]
  end
  PM["Postman"]

  subgraph Web["web: nginx (Docker) or Vite (dev)"]
    Static["static files"]
    Proxy["/api proxy"]
  end

  subgraph API["api: Express 5"]
    MW["helmet, CORS, JSON,<br/>session, rate limit, zod"]
    Routes["routes (thin)"]
    Services["services<br/>(rules, transactions, auth checks)"]
    Repos["repositories<br/>(Drizzle queries)"]
  end

  DB[("PostgreSQL 16<br/>users, sessions, accounts,<br/>circles, rounds, ledger")]
  Shared["shared/<br/>zod schemas, money helpers"]

  SPA --> Static
  SPA -- "same-origin /api, cookie" --> Proxy --> MW
  PM -- "direct :4000/api" --> MW
  MW --> Routes --> Services --> Repos --> DB
  Shared -. used by .-> SPA
  Shared -. used by .-> Routes
```

### Layers in the API

- **Routes** stay thin. They validate the body with the shared zod schema, read the user from the session, call one service function, and pick the status code.
- **Services** own the business rules: state transitions, who may do what, and database transactions. Authorization checks happen here, so no route can skip them.
- **Repositories** hold the queries (Drizzle over `pg`).
- **Errors.** Expected failures are thrown as `AppError(status, code, message)`. One error handler turns them into the shared error shape. Anything else becomes a 500 and its details are never leaked to the client.

### Shared validation

`shared/` holds the zod schemas for every request body (register, login, top-up, create circle, invite, payout order, search) and the money helpers. The API uses them to validate requests and the web app uses them to validate forms, so the rules and messages can never disagree.

---

## Repository layout

```
.
├── api/                      Express API
│   ├── src/
│   │   ├── app.ts            builds the Express app (tests use it without listening)
│   │   ├── server.ts         listens on PORT
│   │   ├── config.ts         validated environment variables
│   │   ├── db/               Drizzle schema, SQL migrations, migrate and seed scripts
│   │   ├── lib/              AppError helpers, idempotency key parsing
│   │   ├── middleware/       session, requireAuth, zod validation, error handler
│   │   └── modules/
│   │       ├── auth/         register, login, logout, me, users repository
│   │       ├── users/        user search
│   │       ├── wallet/       balance, top-ups, transaction history
│   │       ├── ledger/       double-entry posting, accounts, idempotency
│   │       └── circles/      circles, membership, payout order, rounds
│   └── test/                 integration tests against Postgres
├── web/                      React SPA
│   ├── src/
│   │   ├── pages/            Login, Register, Dashboard, Wallet, CircleDetail, Profile
│   │   ├── components/       app shell, dialogs, circle views, ui/ (shadcn)
│   │   ├── hooks/            React Query hooks (useMe, useWallet, useCircles, ...)
│   │   └── lib/              fetch client, formatting, idempotency keys
│   ├── e2e/                  Playwright journey
│   └── nginx.conf            production serving and /api proxy
├── shared/                   zod schemas and money helpers, used by both sides
├── postman/                  collection and environment
├── docker/                   Postgres init (creates ajo_test)
├── docs/                     this file, API.md, design spec and plan
└── docker-compose.yml        postgres + api + web
```

---

## Domain rules

### Circle lifecycle

```
forming ──(organizer starts: every seat accepted, payout order set)──▶ active ──(last round paid out)──▶ completed
   │
   └──(organizer cancels)──▶ cancelled
```

- **Forming:** the organizer invites people by username or email. Invitees accept or decline. Members may leave. The organizer arranges the payout order (up and down arrows) and can cancel the circle.
- **Active:** membership and payout order are locked. Exactly one round is open at a time.
- **Completed / cancelled:** read-only history.

### Round lifecycle

```
open ──(every member has paid)──▶ funded ──(organizer releases)──▶ paid_out ──▶ next round opens, or the circle completes
```

### Rules

- A circle has **2 to 12 seats**, including the organizer. The number of rounds equals the number of seats.
- The contribution is fixed per circle, between **NGN 1,000 and NGN 1,000,000**.
- Every member pays **once per round**, including in the round where they receive the pot. The pot is seats x contribution.
- A payment needs enough wallet balance. Otherwise the API returns **422** with a clear message.
- Weekly or monthly frequency is used to show due dates. Nothing is enforced on a timer: the organizer moves rounds forward by hand.
- Only members can see a circle. Anyone else gets **404**, so the API does not reveal that the circle exists.
- A user cannot be invited twice while an invite is pending. Someone who declined can be invited again.

---

## Money: ledger, atomicity, idempotency

This is a banking challenge, so money handling got the most care.

- **Integers only.** Every amount is an integer number of **kobo** (`BIGINT`). Formatting as NGN happens only in the UI (`shared/src/money.ts`).
- **Double-entry ledger.** Every money event (`topup`, `contribution`, `payout`) is one `ledger_transactions` row with two or more signed `ledger_entries` that **sum to zero**. There are three kinds of account: one wallet per user, one pot per circle, and one system funding account, which is the source of top-ups.
- **Balances cannot drift.** `accounts.balance_kobo` is a cached balance, updated in the **same database transaction** as the entries. A `CHECK (balance_kobo >= 0)` constraint protects every non-system account. The tests check that each balance equals the sum of its entries after every money operation.
- **Atomic and safe under concurrency.** Each money operation runs in one database transaction. It locks the affected account rows with `SELECT ... FOR UPDATE` **in a fixed order** (by account id) so two operations cannot deadlock, then re-checks state after locking (is the round still open? has this member already paid?). A test fires two contributions at the same time and confirms only one succeeds.
- **Idempotency.** Top-ups, contributions and payouts require an `Idempotency-Key` header (a UUID the client generates once per action). The key is claimed in `idempotency_keys` inside the same transaction:
  - A **retry with the same key** returns the original response and moves no money.
  - **Simultaneous duplicates** cannot both run.
  - **Reusing a key for a different request** returns 422.
- **Append-only.** No code path updates or deletes ledger rows.

---

## Authentication and security

- **Passwords** are hashed with **argon2**. Login failures always return the same generic "invalid email or password" message.
- **Sessions** use `express-session` with `connect-pg-simple`, so sessions live in the Postgres `session` table and expired rows are cleaned up every 15 minutes. The cookie `ajo.sid` is `httpOnly`, `sameSite=lax`, `secure` in production, and lasts 7 days.
  - **At login:** the session id is regenerated, which prevents session fixation.
  - **At logout:** the session row is destroyed, so a stolen cookie stops working.
  - **Before login:** no session row or cookie is created (`saveUninitialized: false`).
- **Same origin everywhere.** The browser only calls its own origin's `/api`: Vite proxies it in development and nginx in Docker. The cookie is therefore always first-party, so browsers that block third-party cookies (such as Safari) still work. CORS allows only `WEB_ORIGIN`.
- **Hardening:**
  - `helmet` sets security headers.
  - Login and register are rate limited to 20 attempts per IP every 15 minutes.
  - JSON bodies are capped at 100 kb.
  - Malformed UUIDs in URLs return 404 rather than a database error.
  - User search never returns email addresses.
- **Secrets** come only from environment variables. `.env.example` is committed and `.env` is ignored by git. Configuration is validated at startup (`api/src/config.ts`), so a missing secret stops the API before it serves anything.

---

## Testing

| Suite | Tool | What it covers | Result |
|---|---|---|---|
| API | Vitest + Supertest against a **real Postgres** (`ajo_test`) | Auth and sessions, wallet, ledger invariants, idempotency, circle lifecycle, rounds, authorization, a concurrent double-contribution, seed | 13 files, **156 tests**, **93% line coverage** |
| Web | Vitest + Testing Library (jsdom) | Login, register, dashboard, wallet, circle detail, the new circle dialog, payout order | 7 files, 24 tests |
| Shared | Vitest | Kobo and naira parsing and formatting | 27 tests |
| E2E | Playwright (Chromium) | One full journey in a real browser: register users, create a circle, invite, accept, reorder, start, everyone pays, release the payout, check balances | 1 journey |

The e2e run starts its own API on port 4100 and web server on port 5174, both using the test database, so it never touches your dev data or a running dev server.

---

## Design decisions and trade-offs

| Decision | Why | Trade-off |
|---|---|---|
| **React SPA + separate Express API**, not Next.js | Matches Abbey's listed stack. Gives a clean frontend/backend boundary that can be tested and shown in Postman on its own | Two apps to deploy instead of one |
| **Relationship = circle membership**, not a friends graph | Gives the relationship a real job: roles, invites, a shared payout order and shared payment status | No follow or friend feature |
| **Server-side sessions in Postgres**, not JWT | Logout and revocation really work, nothing sensitive lives in the browser, and no extra infrastructure is needed (no Redis) | One session lookup per request, which is fine at this scale |
| **Double-entry ledger + cached balance** | Auditable, and balances can always be checked against the entries | More tables than a single `balance` column |
| **Idempotency keys on money endpoints** | Retries and double clicks cannot move money twice | The client generates and keeps a key per action (`useIdempotencyKey`) |
| **Drizzle + hand-written SQL migrations** | Typed queries and an easy-to-read schema without a heavy ORM | Fewer built-in conveniences than Prisma |
| **npm workspaces**, `shared/` package | One source of truth for validation and money formatting | Slightly more build wiring (Docker builds from the repo root) |
| **Manual round advancement** | No scheduler or queue to run or explain. The brief values simplicity | Due dates are informational only |
| **Simulated wallet** | Demonstrates the money logic without a payment provider | Top-ups are play money |
| **Payout order set with arrows**, not drag-and-drop | Simpler, easier to use from a keyboard, and less code | Slower for a 12-person circle |

**Visual design:** imperial blue `#0A2463` on light grey, the Zalando Sans font, and shadcn/ui components on Tailwind CSS v4. The same tokens and components are used on every page.

---

## What I would do next

- **Hosting:** deploy the web app (Vercel, rewriting `/api/*` to the API to keep the cookie first-party), the API (Render or Azure App Service) and Postgres (Neon or Azure Database for PostgreSQL).
- **Mobile:** an Expo / React Native client against the same API and shared schemas.
- **Notifications:** in-app or email reminders when a round opens or a member has not paid.
- **Real money:** a payment provider for top-ups and withdrawals, with webhooks reconciled into the ledger.
- **Ajo rules:** handling defaults, late penalties and organizer handover.
- **Operations:** structured logging and request ids, a CI pipeline (typecheck, tests, e2e on every PR), and OAuth sign-in.

For the original planning documents, see the [design spec](superpowers/specs/2026-12-16-ajo-savings-circle-design.md) and the [implementation plan](superpowers/plans/2026-12-16-ajo-savings-circle.md).
